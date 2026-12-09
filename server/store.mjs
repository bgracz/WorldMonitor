import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { statfsSync } from 'node:fs';
import { dirname } from 'node:path';
import { natural } from './sources.mjs';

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
  const retention=setting('GP_RETENTION_DAYS',30,1,30);
  const aggregates=setting('GP_AGGREGATE_DAYS',365,retention,730);
  const limit=setting('GP_EVENT_LIMIT',60_000,100,100_000);
  const minFree=setting('GP_MIN_FREE_MB',200,50,1000)*1024*1024;
  const db=new DatabaseSync(path);
  db.exec(`PRAGMA auto_vacuum=INCREMENTAL; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=2500;
    PRAGMA cache_size=-8192; PRAGMA wal_autocheckpoint=256; PRAGMA journal_size_limit=1048576;
    PRAGMA max_page_count=57344;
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
  const insert=db.prepare(`INSERT INTO events VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(key) DO UPDATE SET ts=MAX(ts,excluded.ts), fetched=excluded.fetched,
      title=excluded.title, url=excluded.url, location=excluded.location, lat=excluded.lat, lon=excluded.lon,
      accuracy=excluded.accuracy, detail=excluded.detail, high=excluded.high
    WHERE source=excluded.source AND cat=excluded.cat AND (events.lat IS NOT NULL OR excluded.lat IS NOT NULL)
    RETURNING key`);
  const exists=db.prepare('SELECT ts,cat,high FROM events WHERE key=?');
  const aggregate=db.prepare(`INSERT INTO daily VALUES(?,?,?,?)
    ON CONFLICT(day,cat) DO UPDATE SET total=total+excluded.total,high=high+excluded.high`);
  const addQuote=db.prepare(`INSERT INTO quotes VALUES(?,?,?,?,?)
    ON CONFLICT(symbol,ts) DO UPDATE SET value=excluded.value,fetched=excluded.fetched WHERE source=excluded.source`);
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
  const effective = () => free()<minFree*2 ? Math.min(retention,7) : retention;
  const record = (id,{events=[],quotes=[]},now=Date.now()) => {
    if (free()<minFree) throw new Error('Zapis wstrzymany · wolne miejsce');
    const cutoff=Math.max(now-effective()*DAY,(db.prepare("SELECT value FROM limits WHERE name='event_floor'").get()?.value??0)+1);
    return transaction(()=>{
      let count=0;
      for (const event of events.slice(0,8000)) {
        const {ts,cat}=event;
        const url=safeUrl(event.url),title=trim(event.title,340),ref=trim(event.id,200);
        if (!url || !title || !bounded(ts,cutoff,now+300_000) || !/^[a-z]{2,20}$/.test(cat)) continue;
        const isNatural=natural.includes(cat), identity=isNatural && ref ? id+':'+ref : normalize(title)||url;
        const key=digest(identity);
        const point=bounded(event.lat,-90,90)&&bounded(event.lon,-180,180)&&Boolean(event.accuracy);
        const high=Number(Boolean(event.high));
        const old=exists.get(key);
        const result=insert.get(key,id,ref,ts,now,cat,title,url,trim(event.summary,640),trim(event.location,140),
          point?event.lat:null,point?event.lon:null,point?trim(event.accuracy,130):'',trim(event.detail,140),high);
        if (!result) continue;
        const day=Math.floor(Math.max(ts,old?.ts??ts)/DAY);
        if (!old) aggregate.run(day,cat,1,high);
        else if (Math.floor(old.ts/DAY)!==day || old.high!==high) {
          aggregate.run(Math.floor(old.ts/DAY),old.cat,-1,-old.high);
          aggregate.run(day,cat,1,high);
        }
        count++;
      }
      for (const q of quotes.slice(0,1000)) {
        if (!q.symbol || !bounded(q.ts,now-aggregates*DAY,now) || !Number.isFinite(q.value)) continue;
        count+=Number(addQuote.run(trim(q.symbol,40),id,q.ts,q.value,now).changes);
      }
      return count;
    });
  };
  const maintain = (now=Date.now()) => {
    if (free()<minFree) return false;
    transaction(()=>{
      db.prepare('DELETE FROM events WHERE ts<?').run(now-effective()*DAY);
      const overflow=db.prepare('SELECT max(count(*)-?,0) AS n FROM events').get(limit).n;
      if (overflow) {
        const oldest=db.prepare('SELECT ts FROM events ORDER BY ts ASC LIMIT 1 OFFSET ?').get(overflow-1);
        db.prepare('DELETE FROM events WHERE ts<=?').run(oldest.ts);
        db.prepare("INSERT INTO limits VALUES('event_floor',?) ON CONFLICT(name) DO UPDATE SET value=max(value,excluded.value)").run(oldest.ts);
      }
      db.prepare('DELETE FROM daily WHERE day<? OR total<=0').run(Math.floor(now/DAY)-aggregates+1);
      db.prepare('DELETE FROM quotes WHERE ts<?').run(now-aggregates*DAY);
    });
    db.exec('PRAGMA incremental_vacuum(128); PRAGMA wal_checkpoint(TRUNCATE)');
    return true;
  };
  const status = (id) => db.prepare('SELECT * FROM status WHERE id=?').get(id);
  const report = (id,now,next,count,error) => {
    if (free()<minFree) return;
    db.prepare(`INSERT INTO status VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET last=coalesce(excluded.last,status.last),attempt=excluded.attempt,
        count=CASE WHEN excluded.error IS NULL THEN excluded.count ELSE status.count END,
        error=excluded.error,next=excluded.next,failures=CASE WHEN excluded.error IS NULL THEN 0 ELSE status.failures+1 END`)
      .run(id,error?null:now,now,count,error,next,error?1:0);
  };
  const events = ({since,cat,search,mode,limit:pageLimit,offset}) => {
    const clauses=['ts>=?'],args=[since];
    if (mode==='map') clauses.push('lat IS NOT NULL');
    if (cat.length) {
      clauses.push('cat IN ('+cat.map(()=>'?').join(',')+')');
      args.push(...cat);
    }
    if (search) { clauses.push("instr(lower(title||' '||summary||' '||location||' '||detail),lower(?))>0"); args.push(search); }
    return db.prepare('SELECT key,source,ts,cat,title,url,summary,location,lat,lon,accuracy,detail,high FROM events WHERE '+
      clauses.join(' AND ')+' ORDER BY ts DESC LIMIT ? OFFSET ?').all(...args,pageLimit,offset);
  };
  const dashboard = (now) => {
    const window=now-DAY;
    const counts=db.prepare(`SELECT count(*) n,coalesce(sum(high),0) high FROM events WHERE ts>=?`).get(window);
    const previous=db.prepare('SELECT count(*) n FROM events WHERE ts>=? AND ts<?').get(window-DAY,window).n;
    const categories=db.prepare('SELECT cat,count(*) n FROM events WHERE ts>=? GROUP BY cat ORDER BY n DESC').all(window);
    const regions=db.prepare("SELECT location,count(*) n FROM events WHERE ts>=? AND location!='' AND source!='usgs' GROUP BY location ORDER BY n DESC LIMIT 8").all(window);
    const hourly=db.prepare('SELECT CAST(ts/3600000 AS INTEGER) hour,count(*) n FROM events WHERE ts>=? GROUP BY hour').all(window);
    const daily=db.prepare('SELECT day,sum(total) n,sum(high) high FROM daily GROUP BY day ORDER BY day DESC LIMIT 30').all().reverse();
    const rows=db.prepare('SELECT symbol,source,ts,value,fetched FROM quotes WHERE ts>=? ORDER BY ts ASC').all(now-45*DAY);
    const markets=Object.values(Object.groupBy(rows,q=>q.symbol)).map(series=>{
      const last=series.at(-1),previous=series.at(-2);
      return {...last,change:previous?.value ? (last.value/previous.value-1)*100:null,stale:now-last.ts>4*DAY,
        history:series.slice(-30).map(({ts,value})=>({ts,value}))};
    });
    return {counts,previous,categories,regions,hourly,daily,markets,retention:effective(),diskLow:free()<minFree};
  };
  return {record,maintain,status,report,events,dashboard,close:()=>db.close()};
}
