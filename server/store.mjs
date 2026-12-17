import {englishArticle} from './news-language.mjs';
import {portLayers,latestDay} from './freshness.mjs';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { statfsSync } from 'node:fs';
import { dirname } from 'node:path';
import { countries, countryAt } from './reference.mjs';
import { enforcePageBudget,storageAdmission,resourceLimits,retention as dataRetention,thresholds } from './knowledge/resources.mjs';

export const DAY = 86_400_000;
const digest = (s) => createHash('sha256').update(s).digest('hex');
const normalize = (s) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const trim = (s,n) => String(s ?? '').trim().slice(0,n);
const bounded = (n,low,high) => typeof n === 'number' && Number.isFinite(n) && n>=low && n<=high;
const setting = (key, fallback, min, max) => {
  const num=Number(process.env[key]);
  return Number.isInteger(num) && num>=min && num<=max ? num : fallback;
};
function safeUrl(link) {
  try {
    const u=new URL(link);
    if (!['https:','http:'].includes(u.protocol)||u.username||u.password||u.href.length>1800) return null;
    u.hash='';
    for (const key of [...u.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$|ocid$)/i.test(key)) u.searchParams.delete(key);
    return u.href;
  } catch { return null; }
}

export function openStore(path) {
  const retention=setting('GP_RETENTION_DAYS',dataRetention.events,1,dataRetention.events);
  const aggregates=setting('GP_AGGREGATE_DAYS',dataRetention.aggregates,retention,dataRetention.aggregates);
  const limit=setting('GP_EVENT_LIMIT',dataRetention.eventLimit,100,dataRetention.eventLimit);
  const minFree=thresholds.minFree;
  const db=new DatabaseSync(path);
  db.function('english_article',{deterministic:true},(title,summary,language)=>Number(englishArticle(title,summary,language)));
  db.exec(`PRAGMA auto_vacuum=INCREMENTAL; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=2500;
    PRAGMA cache_size=-${resourceLimits.mainCache*1024}; PRAGMA wal_autocheckpoint=256; PRAGMA journal_size_limit=1048576;
    CREATE TABLE IF NOT EXISTS source_cursor(id TEXT PRIMARY KEY,state TEXT);
    CREATE TABLE IF NOT EXISTS source_perf(id TEXT PRIMARY KEY, attempts INTEGER, successes INTEGER,elapsed INTEGER);
    CREATE TABLE IF NOT EXISTS events (
      key TEXT PRIMARY KEY, source TEXT NOT NULL, ref TEXT, ts INTEGER NOT NULL, fetched INTEGER NOT NULL,
      cat TEXT NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL, summary TEXT NOT NULL,
      location TEXT NOT NULL, lat REAL, lon REAL, accuracy TEXT NOT NULL, detail TEXT NOT NULL, high INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS event_time ON events(ts DESC);
    CREATE INDEX IF NOT EXISTS event_cat_time ON events(cat,ts DESC);
    CREATE TABLE IF NOT EXISTS daily(day INTEGER,cat TEXT,total INTEGER,high INTEGER,PRIMARY KEY(day,cat));
    CREATE TABLE IF NOT EXISTS limits(name TEXT PRIMARY KEY, value INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS quotes(symbol TEXT,source TEXT,ts INTEGER,value REAL,fetched INTEGER,PRIMARY KEY(symbol,ts));
    CREATE TABLE IF NOT EXISTS status(id TEXT PRIMARY KEY,last INTEGER,attempt INTEGER,count INTEGER DEFAULT 0,error TEXT,next INTEGER,failures INTEGER DEFAULT 0);
  `);
  enforcePageBudget(db);
  // Additive migration from v0.1.0, preserving the existing event keys and rows.
  const columns=new Set(db.prepare('PRAGMA table_info(events)').all().map(row=>row.name));
  const additions={country:"TEXT NOT NULL DEFAULT ''",region:"TEXT NOT NULL DEFAULT ''",
    language:"TEXT NOT NULL DEFAULT ''",publisher:"TEXT NOT NULL DEFAULT ''",subcategory:"TEXT NOT NULL DEFAULT ''",
    verification:"TEXT NOT NULL DEFAULT 'reported'",published:"INTEGER"};
  for (const [field,type] of Object.entries(additions)) if (!columns.has(field)) db.exec('ALTER TABLE events ADD COLUMN '+field+' '+type);
  db.exec(`CREATE INDEX IF NOT EXISTS event_country_time ON events(country,ts DESC);
    CREATE INDEX IF NOT EXISTS event_region_time ON events(region,ts DESC);
    CREATE INDEX IF NOT EXISTS event_lat_lon ON events(lat,lon) WHERE lat IS NOT NULL;
    CREATE INDEX IF NOT EXISTS event_url ON events(url);
    CREATE TABLE IF NOT EXISTS event_sources(key TEXT NOT NULL,source TEXT NOT NULL,url TEXT NOT NULL,publisher TEXT NOT NULL,
      language TEXT NOT NULL,published INTEGER,PRIMARY KEY(key,source,url),FOREIGN KEY(key) REFERENCES events(key) ON DELETE CASCADE);
    CREATE INDEX IF NOT EXISTS event_origin ON event_sources(source,key);
    CREATE INDEX IF NOT EXISTS event_publisher ON event_sources(publisher,key);
    CREATE TABLE IF NOT EXISTS news_keys(signature TEXT NOT NULL,key TEXT PRIMARY KEY,FOREIGN KEY(key) REFERENCES events(key) ON DELETE CASCADE);
    CREATE INDEX IF NOT EXISTS news_signature ON news_keys(signature);
    CREATE TABLE IF NOT EXISTS source_control(id TEXT PRIMARY KEY, disabled INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS source_hour(hour INTEGER,source TEXT,received INTEGER,added INTEGER,duplicates INTEGER,PRIMARY KEY(hour,source));
    CREATE TABLE IF NOT EXISTS supply_transits(date TEXT NOT NULL,route TEXT NOT NULL,value INTEGER NOT NULL,
      transport TEXT NOT NULL,PRIMARY KEY(date,route)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS snapshots(layer TEXT,source TEXT,key TEXT,title TEXT,country TEXT,ts INTEGER,lat REAL,lon REAL,value REAL,detail TEXT,url TEXT,expires INTEGER,PRIMARY KEY(layer,source,key));
    CREATE INDEX IF NOT EXISTS snapshots_expiry ON snapshots(expires);
    CREATE VIRTUAL TABLE IF NOT EXISTS search USING fts5(title,summary,location,detail,content='events',content_rowid='rowid',tokenize='unicode61 remove_diacritics 2');
    CREATE TRIGGER IF NOT EXISTS event_fts_insert AFTER INSERT ON events BEGIN
      INSERT INTO search(rowid,title,summary,location,detail) VALUES (new.rowid,new.title,new.summary,new.location,new.detail); END;
    CREATE TRIGGER IF NOT EXISTS event_fts_delete AFTER DELETE ON events BEGIN
      INSERT INTO search(search,rowid,title,summary,location,detail) VALUES ('delete',old.rowid,old.title,old.summary,old.location,old.detail); END;
    CREATE TRIGGER IF NOT EXISTS event_fts_update AFTER UPDATE OF title,summary,location,detail ON events
      WHEN old.title<>new.title OR old.summary<>new.summary OR old.location<>new.location OR old.detail<>new.detail BEGIN
      INSERT INTO search(search,rowid,title,summary,location,detail) VALUES ('delete',old.rowid,old.title,old.summary,old.location,old.detail);
      INSERT INTO search(rowid,title,summary,location,detail) VALUES (new.rowid,new.title,new.summary,new.location,new.detail); END;
    PRAGMA foreign_keys=ON;`);
  const canWrite=storageAdmission(path,minFree);
  if (!db.prepare("SELECT value FROM limits WHERE name='fts-ready'").get()) {
    db.exec("BEGIN; INSERT INTO search(search) VALUES('rebuild'); INSERT INTO limits VALUES('fts-ready',1); COMMIT;");
  }
  const insert=db.prepare(`INSERT INTO events(key,source,ref,ts,fetched,cat,title,url,summary,location,lat,lon,accuracy,detail,high,
      country,region,language,publisher,subcategory,verification,published) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(key) DO UPDATE SET ts=MAX(ts,excluded.ts), fetched=excluded.fetched,
      title=excluded.title, url=excluded.url, location=excluded.location, lat=excluded.lat, lon=excluded.lon,
      summary=excluded.summary, accuracy=excluded.accuracy, detail=excluded.detail, high=excluded.high,
      country=excluded.country,region=excluded.region,subcategory=excluded.subcategory,verification=excluded.verification
    WHERE source=excluded.source AND cat=excluded.cat AND (events.lat IS NOT NULL OR excluded.lat IS NOT NULL
       OR events.source IN ('nvd','kevcisa','nws') AND (events.detail<>excluded.detail OR events.summary<>excluded.summary OR events.title<>excluded.title))
    RETURNING key`);
  const exists=db.prepare('SELECT ts,cat,high FROM events WHERE key=?');
  const aggregate=db.prepare(`INSERT INTO daily VALUES(?,?,?,?)
    ON CONFLICT(day,cat) DO UPDATE SET total=total+excluded.total,high=high+excluded.high`);
  const addQuote=db.prepare(`INSERT INTO quotes VALUES(?,?,?,?,?)
    ON CONFLICT(symbol,ts) DO UPDATE SET value=excluded.value,fetched=excluded.fetched WHERE source=excluded.source AND excluded.fetched>=quotes.fetched`);
  const transaction = (work) => {
    db.exec('BEGIN IMMEDIATE');
    try {const result=work(); db.exec('COMMIT'); return result;}
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };
  const free = () => {
    if (path === ':memory:') return Infinity;
    const info=statfsSync(dirname(path));
    return info.bavail*info.bsize;
  };
  const effective = () => retention;
  const originMatch=db.prepare('SELECT key FROM events WHERE url=? AND ts>=? AND cat=? LIMIT 1');
  const groupMatch=db.prepare('SELECT e.key,e.title FROM news_keys n JOIN events e ON e.key=n.key WHERE n.signature=? AND e.ts>=? ORDER BY e.ts DESC LIMIT 20');
  const putOrigin=db.prepare('INSERT OR IGNORE INTO event_sources VALUES(?,?,?,?,?,?)');
  const putSignature=db.prepare('INSERT OR IGNORE INTO news_keys VALUES(?,?)');
  const aisSampleTime=db.prepare("SELECT ts FROM snapshots WHERE layer='ais-area-sample' AND source=? AND key=?");
  const transitWrite=db.prepare(`INSERT INTO supply_transits VALUES(?,?,?,?)
    ON CONFLICT(date,route) DO UPDATE SET value=excluded.value,transport=excluded.transport`);
  const transitRows=db.prepare('SELECT date,route,value,transport FROM supply_transits ORDER BY date DESC,route LIMIT 4000');
  const latestTransit=db.prepare('SELECT max(date) date FROM supply_transits');
  const putSnapshot=db.prepare('INSERT OR REPLACE INTO snapshots VALUES(?,?,?,?,?,?,?,?,?,?,?,?)');
  // Touch only expiry for identical PortWatch snapshots. The INSERT trigger
  // queues new and corrected measurements, while a touch keeps the rowid.
  const refreshSnapshotExpiry=db.prepare(`UPDATE snapshots SET expires=max(expires,?)
    WHERE (layer,source,key)=(?,?,?)
      AND (title,country,ts,lat,lon,value,detail,url) IS (?,?,?,?,?,?,?,?)`);
  const putMetric=db.prepare(`INSERT INTO source_hour VALUES(?,?,?,?,?) ON CONFLICT(hour,source) DO UPDATE SET
    received=received+excluded.received,added=added+excluded.added,duplicates=duplicates+excluded.duplicates`);
  const keywords=s=>new Set(normalize(s).split(' ').filter(x=>x.length>3));
  // Keep the hard cap inexpensive even with a multi-million row archive.
  transaction(()=>{
    if(!db.prepare("SELECT 1 FROM limits WHERE name='event_rows'").get())
      db.exec("INSERT INTO limits SELECT 'event_rows',count(*) FROM events");
    db.exec(`CREATE TRIGGER IF NOT EXISTS event_limit_insert AFTER INSERT ON events BEGIN
    UPDATE limits SET value=value+1 WHERE name='event_rows'; END;
    CREATE TRIGGER IF NOT EXISTS event_limit_delete AFTER DELETE ON events BEGIN
    UPDATE limits SET value=value-1 WHERE name='event_rows'; END;`);
  });
  const eventRows=db.prepare("SELECT value FROM limits WHERE name='event_rows'");
  const record = (id,{events=[],quotes=[],snapshots=[],transits=[],transitTransport,nvd,ngaBatch,completeNga=false},now=Date.now()) => {
    if (!canWrite()) throw new Error('Zapis wstrzymany · Storage Guard');
    const cutoff=Math.max(now-effective()*DAY,(db.prepare("SELECT value FROM limits WHERE name='event_floor'").get()?.value??0)+1);
    if (!nvd&&!completeNga&&!events.length&&!quotes.length&&!snapshots.length&&!transits.length) return 0;
    return transaction(()=>{
      const eventRoom=events.length?Math.max(0,limit-eventRows.get().value):0;
      let count=0,added=0,duplicates=0;
      for (const event of events.slice(0,8000)) {
        const {ts,cat}=event;
        const url=safeUrl(event.url),title=trim(event.title,340),ref=trim(event.id,200);
        if (!url || !title || !bounded(ts,cutoff,now+300_000) || !/^[a-z]{2,20}$/.test(cat)) continue;
        const stable=Boolean(ref)&&(!event.news);
        const identity=stable?id+':'+ref:normalize(title)||url;
        let key=digest(identity);
        const words=event.news?keywords(title):new Set();
        const signature=[...words].sort().slice(0,2).join(' ');
        if (event.news) {
          const recent=now-3*DAY;
          const urlMatch=originMatch.get(url,recent,cat);
          if (urlMatch) key=urlMatch.key;
          else if (words.size>=5&&!exists.get(key)) {
            const near=groupMatch.all(signature,recent).find(x=>{
              const candidate=keywords(x.title);
              const common=[...words].filter(word=>candidate.has(word)).length;
              return common/(words.size+candidate.size-common)>=.82;
            });
            if (near) key=near.key;
          }
        }
        const point=bounded(event.lat,-90,90)&&bounded(event.lon,-180,180)&&Boolean(event.accuracy);
        const high=Number(Boolean(event.high));
        const old=exists.get(key);
        if(!old&&added>=eventRoom)throw Error('Limit wydarzeń · wymagane zwiększenie pojemności');
        const country=(/^[A-Z]{2}$/.test(event.country)?event.country:'')||(point?countryAt(event.lon,event.lat):'');
        const published=Number.isFinite(event.published)?event.published:null;
        const result=insert.get(key,id,ref,ts,now,cat,title,url,trim(event.summary,640),trim(event.location,140),
          point?event.lat:null,point?event.lon:null,point?trim(event.accuracy,130):'',trim(event.detail,140),high,
          country,countries.get(country)?.region||'',trim(event.language,12),trim(event.publisherCountry,2),trim(event.subcategory,44),
          trim(event.verification||(event.news?'media':event.accuracy?'official':'reported'),22),published);
        if (old) duplicates++;
        else if (result) added++;
        if (event.news && (old||result)) {
          putOrigin.run(key,id,url,trim(event.publisherCountry,2),trim(event.language,12),published);
          if (signature) putSignature.run(signature,key);
        }
        if (!result) continue;
        const day=Math.floor(Math.max(ts,old?.ts??ts)/DAY);
        if (!old) aggregate.run(day,cat,1,high);
        else if (Math.floor(old.ts/DAY)!==day || old.high!==high) {
          aggregate.run(Math.floor(old.ts/DAY),old.cat,-1,-old.high);
          aggregate.run(day,cat,1,high);
        }
        count++;
      }
      for (const q of quotes.slice(0,6500)) {
        if (!q.symbol || !bounded(q.ts,now-aggregates*DAY,now) || !Number.isFinite(q.value)) continue;
        count+=Number(addQuote.run(trim(q.symbol,40),id,q.ts,q.value,now).changes);
      }
      for(const row of transits)count+=Number(transitWrite.run(row.date,row.route,row.value,transitTransport).changes);
      if(completeNga&&id==='nga-navigation'){
        db.prepare("DELETE FROM snapshots WHERE source=? AND layer IN ('navigation-warnings','nga-warning-archive')").run(id);
        if(ngaBatch)db.prepare("INSERT OR REPLACE INTO source_cursor VALUES(?,?)").run(id,JSON.stringify(ngaBatch));
      }
      for (const x of snapshots.slice(0,3000)) {
        if (!/^[a-z0-9-]{2,30}$/.test(x.layer)||!Number.isFinite(x.value)) continue;
        const timestamp=x.ts??now;
        const latitude=bounded(x.lat,-90,90)?x.lat:null,longitude=bounded(x.lon,-180,180)?x.lon:null;
        const key=digest(x.title+':'+(x.merge?[latitude,longitude].join(','):x.country||''));
        if(x.layer==='ais-area-sample'&&Math.floor(timestamp/3_600_000)===Math.floor((aisSampleTime.get(id,key)?.ts??-1)/3_600_000))continue;
        const row=[x.layer,id,key,trim(x.title,160),trim(x.country,2),timestamp,latitude,longitude,x.value,
          trim(x.detail,200),safeUrl(x.url)||''];
        const expires=now+(x.expires??(x.layer==='population'?7*DAY:6*60*60_000));
        if(!portLayers.includes(x.layer)||!refreshSnapshotExpiry.run(expires,...row).changes)
          putSnapshot.run(...row,expires);
        count++;
      }
      if(nvd)db.prepare("INSERT OR REPLACE INTO source_cursor VALUES('nvd',?)").run(JSON.stringify(nvd));
      putMetric.run(Math.floor(now/3_600_000),id,events.length+quotes.length+snapshots.length,added,duplicates);
      return count;
    });
  };
  const maintain = (now=Date.now()) => {
    if (free()<minFree) return false;
    const cutoff=now-effective()*DAY;
    transaction(()=>{
      db.prepare(`DELETE FROM events WHERE rowid IN (SELECT rowid FROM events WHERE ts<? ORDER BY ts LIMIT 2000)`).run(cutoff);
      db.prepare('DELETE FROM daily WHERE day<? OR total<=0').run(Math.floor(now/DAY)-aggregates+1);
      db.prepare('DELETE FROM quotes WHERE ts<?').run(now-aggregates*DAY);
      db.prepare('DELETE FROM supply_transits WHERE date<?').run(new Date(now-730*DAY).toISOString().slice(0,10));
      db.prepare('DELETE FROM snapshots WHERE expires<?').run(now);
      db.prepare('DELETE FROM source_hour WHERE hour<?').run(Math.floor((now-aggregates*DAY)/3_600_000));
    });
    db.exec('PRAGMA incremental_vacuum(128); PRAGMA wal_checkpoint(PASSIVE)');
    return true;
  };
  const status = (id) => db.prepare('SELECT * FROM status WHERE id=?').get(id);
  const report = (id,now,next,count,error) => {
    if (!canWrite()) return;
    db.prepare(`INSERT INTO source_perf VALUES(?,1,?,?) ON CONFLICT(id) DO UPDATE SET attempts=attempts+1,
       successes=successes+excluded.successes,elapsed=excluded.elapsed`).run(id,Number(!error),Math.max(0,Date.now()-now));
    db.prepare(`INSERT INTO status VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET last=coalesce(excluded.last,status.last),attempt=excluded.attempt,
        count=CASE WHEN excluded.error IS NULL THEN excluded.count ELSE status.count END,
        error=excluded.error,next=excluded.next,failures=CASE WHEN excluded.error IS NULL THEN 0 ELSE status.failures+1 END`)
      .run(id,error?null:now,now,count,error,next,error?1:0);
  };
  const disabled=()=>new Set(db.prepare('SELECT id FROM source_control WHERE disabled=1').all().map(x=>x.id));
  const toggle=(id,value)=>transaction(()=>{
    db.prepare('INSERT OR REPLACE INTO source_control VALUES(?,?)').run(id,value?1:0);
    if (!value) db.prepare('UPDATE status SET next=0 WHERE id=?').run(id);
  });
  const events = ({since,until,cat,search,mode,limit:pageLimit,offset,country,publisher,region,source,bbox,sort,section}) => {
    const clauses=['e.ts>=?'],args=[since];
    if (section) clauses.push("(e.source<>'gdelt' OR e.verification='media')");
    if (section==='news') {
      clauses.push("e.cat<>'aviation' AND e.verification='media' AND (e.language='en' OR (e.language='' AND e.source IN ('bbc','bbceu','un','nasa'))) AND english_article(e.title,e.summary,'en')=1");
    } else if (section) {
      clauses.push("(e.verification<>'media' OR ((e.language='en' OR (e.language='' AND e.source IN ('bbc','bbceu','un','nasa'))) AND english_article(e.title,e.summary,'en')=1)"+(section==='natural'?" OR e.cat='aviation'":"")+")");
    }
    if (until) {clauses.push('e.ts<=?');args.push(until);}
    if (mode==='map') clauses.push('e.lat IS NOT NULL');
    if (bbox) {
      const [west,south,east,north]=bbox;
      clauses.push('e.lat BETWEEN ? AND ?');
      args.push(south,north);
      clauses.push(west<=east?'e.lon BETWEEN ? AND ?':'(e.lon>=? OR e.lon<=?)');
      args.push(west,east);
    }
    if (country) {clauses.push('e.country=?');args.push(country);}
    if (region) {clauses.push('e.region=?');args.push(region);}
    if (source) {
      clauses.push('(e.source=? OR EXISTS (SELECT 1 FROM event_sources o WHERE o.key=e.key AND o.source=?))');
      args.push(source,source);
    }
    if (publisher) {
      clauses.push('(e.publisher=? OR EXISTS (SELECT 1 FROM event_sources o WHERE o.key=e.key AND o.publisher=?))');
      args.push(publisher,publisher);
    }
    if (cat.length) {
      clauses.push('e.cat IN ('+cat.map(()=>'?').join(',')+')');
      args.push(...cat);
    }
    if (search) {
      const terms=search.normalize('NFKC').match(/[\p{L}\p{N}]+/gu)?.slice(0,9);
      if (terms?.length) {clauses.push('e.rowid IN (SELECT rowid FROM search WHERE search MATCH ?)');args.push(terms.map(x=>'"'+x+'"*').join(' AND '));}
    }
    const order=mode==='map'?'e.high DESC, ROW_NUMBER() OVER (PARTITION BY e.cat ORDER BY e.high DESC,e.ts DESC),e.ts DESC':sort==='old'?'e.ts ASC':sort==='priority'?'e.high DESC,e.ts DESC':'e.ts DESC';
    return db.prepare(`SELECT e.key,e.source,e.ts,e.cat,e.title,e.url,e.summary,e.location,e.lat,e.lon,e.accuracy,e.detail,e.high,
      e.country,e.region,e.language,e.publisher,e.verification,e.subcategory,e.published,e.ref,e.fetched,
      max(1,(SELECT count(DISTINCT source) FROM event_sources o WHERE o.key=e.key)) sourceCount FROM events e WHERE `+
      clauses.join(' AND ')+' ORDER BY '+order+',e.key LIMIT ? OFFSET ?').all(...args,pageLimit,offset);
  };
  const currentSnapshots=db.prepare('SELECT * FROM snapshots WHERE layer=? AND expires>? ORDER BY ts DESC,value DESC LIMIT 1600');
  const portSnapshots=db.prepare('SELECT * FROM snapshots WHERE layer=? ORDER BY ts DESC,value DESC LIMIT 3000');
  const maritime=layer=>latestDay(portSnapshots.all(layer));
  const snapshots=layer=>{
    const now=Date.now();
    if(layer==='navigation-warnings'){
      const archive=currentSnapshots.all('nga-warning-archive',now);
      if(archive.length)return archive.map(row=>({...row,layer}));
    }
    return portLayers.includes(layer)?maritime(layer).rows.filter(row=>row.expires>now).slice(0,1600):currentSnapshots.all(layer,now);
  };
  const coverage=(now)=> {
    const bounds=db.prepare("SELECT count(*) total,coalesce(sum(lat IS NOT NULL),0) located,count(DISTINCT nullif(country,'')) countries FROM events").get();
    const hour=Math.floor(now/3_600_000);
    const series=db.prepare('SELECT hour,sum(received) received,sum(added) added,sum(duplicates) duplicates FROM source_hour WHERE hour>=? GROUP BY hour ORDER BY hour').all(hour-23);
    const bySource=new Map(db.prepare('SELECT source,count(*) stored,sum(length(title)+length(summary)+length(url)+length(detail)+length(location)) bytes FROM events GROUP BY source').all().map(x=>[x.source,x]));
    const ingested=db.prepare('SELECT coalesce(sum(received),0) received,coalesce(sum(duplicates),0) duplicates FROM source_hour').get();
    return {...bounds,series,bySource,ingested,receivedHour:series.at(-1)?.hour===hour?series.at(-1).received:0,
      receivedDay:series.reduce((n,x)=>n+x.received,0)};
  };
  const layerStats=(since)=>{
    const eventCounts=db.prepare('SELECT cat id,count(*) n,max(fetched) updated FROM events WHERE lat IS NOT NULL AND ts>=? GROUP BY cat').all(since);
    const current=db.prepare("SELECT CASE WHEN layer='nga-warning-archive' THEN 'navigation-warnings' ELSE layer END id,count(*) n,max(ts) updated FROM snapshots WHERE expires>? AND lat IS NOT NULL GROUP BY id").all(Date.now());
    return [...eventCounts,...current];
  };
  const countryStats=(code,now)=>({
    counts:db.prepare('SELECT coalesce(sum(ts>=?),0) day,coalesce(sum(ts>=?),0) week,coalesce(sum(ts>=?),0) month FROM events WHERE country=? AND ts>=?').get(now-DAY,now-7*DAY,now-30*DAY,code,now-30*DAY),
    categories:db.prepare('SELECT cat,count(*) n FROM events WHERE country=? AND ts>=? GROUP BY cat ORDER BY n DESC').all(code,now-30*DAY),
    sources:db.prepare('SELECT source,count(*) n FROM events WHERE country=? AND ts>=? GROUP BY source ORDER BY n DESC LIMIT 8').all(code,now-30*DAY),
    daily:db.prepare('SELECT CAST(ts/86400000 AS INT) day,count(*) n FROM events WHERE country=? AND ts>=? GROUP BY 1 ORDER BY 1').all(code,now-30*DAY),
    population:db.prepare("SELECT value,detail year FROM snapshots WHERE layer='population' AND title=?").get(code)
  });
  const market=symbol=>db.prepare('SELECT ts,value FROM quotes WHERE symbol=? ORDER BY ts LIMIT 2000').all(symbol);
  const dashboard = (now) => {
    const window=now-DAY;
    const counts=db.prepare(`SELECT count(*) n,coalesce(sum(high),0) high FROM events WHERE ts>=?`).get(window);
    const previous=db.prepare('SELECT count(*) n FROM events WHERE ts>=? AND ts<?').get(window-DAY,window).n;
    const categories=db.prepare('SELECT cat,count(*) n FROM events WHERE ts>=? GROUP BY cat ORDER BY n DESC').all(window);
    const regions=db.prepare("SELECT location,count(*) n FROM events WHERE ts>=? AND location!='' AND source!='usgs' GROUP BY location ORDER BY n DESC LIMIT 8").all(window);
    const hourly=db.prepare('SELECT CAST(ts/3600000 AS INTEGER) hour,count(*) n FROM events WHERE ts>=? GROUP BY hour').all(window);
    const daily=db.prepare('SELECT day,sum(total) n,sum(high) high FROM daily GROUP BY day ORDER BY day DESC LIMIT 90').all().reverse();
    const rows=db.prepare('SELECT symbol,source,ts,value,fetched FROM quotes WHERE ts>=? ORDER BY ts ASC').all(now-365*DAY);
    const markets=Object.values(Object.groupBy(rows,q=>q.symbol)).map(series=>{
      const last=series.at(-1),previous=series.at(-2);
      return {...last,change:previous?.value ? (last.value/previous.value-1)*100:null,stale:now-last.ts>(series.length<20?80:4)*DAY,
        history:series.slice(-30).map(({ts,value})=>({ts,value}))};
    });
    return {counts,previous,categories,regions,hourly,daily,markets,retention:effective(),diskLow:free()<thresholds.shorten||!canWrite()||eventRows.get().value>=limit};
  };
  return {db,canWrite,record,maintain,status,report,events,transitRows:()=>transitRows.all(),latestTransitDate:()=>latestTransit.get()?.date,ngaBatch:()=>JSON.parse(
    db.prepare("SELECT state FROM source_cursor WHERE id='nga-navigation'").get()?.state??'null'),dashboard,market,disabled,toggle,snapshots,maritime,coverage,layerStats,countryStats,close:()=>db.close()};
}
