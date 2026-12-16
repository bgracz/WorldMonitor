import {catalog,dimensions,seriesId} from './policy.mjs';
import {transaction} from '../knowledge/storage.mjs';

const americanIndices=new Set(["fred:SP500","fred:DJIA","fred:NASDAQCOM","fred:VIXCLS"]);
const legacy=new Map(catalog.map(row=>[row.id,row]));
const frequencies=new Set(['daily','weekly','monthly','quarterly','annual']);
const targets=new Set(['MARKET_INSTRUMENT','ECONOMIC_INDICATOR','PORT','TRANSPORT_ROUTE','CITY','LOCATION','INFRASTRUCTURE','COUNTRY','REGION']);
const identity=prefix=>'json_array('+dimensions.map(k=>prefix+'.'+k).join(',')+')';

export function migrateCatalog(db){
  const firstFacets=!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='si_catalog_facets'").get();
  db.exec(`
    CREATE TABLE IF NOT EXISTS si_catalog(
      series TEXT PRIMARY KEY, identity TEXT NOT NULL UNIQUE, configuration TEXT NOT NULL,
      discovered INTEGER NOT NULL, due INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS si_catalog_due ON si_catalog(due,series);
    CREATE INDEX IF NOT EXISTS si_catalog_recent ON si_catalog(discovered DESC,series);
    CREATE TABLE IF NOT EXISTS si_catalog_facets(
      kind TEXT NOT NULL, label TEXT NOT NULL, status TEXT NOT NULL DEFAULT '', n INTEGER NOT NULL,
      PRIMARY KEY(kind,label,status)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS si_catalog_profile_facet(
      series TEXT PRIMARY KEY REFERENCES si_catalog(series), methods TEXT NOT NULL
    ) WITHOUT ROWID;
    CREATE TRIGGER IF NOT EXISTS si_catalog_facet_insert AFTER INSERT ON si_catalog BEGIN
      INSERT INTO si_catalog_facets(kind,label,n) VALUES
        ('source',coalesce(json_extract(new.configuration,'$.source'),''),1),
        ('domain',coalesce(json_extract(new.configuration,'$.domain'),''),1),('day',new.discovered/86400000,1)
      ON CONFLICT(kind,label,status) DO UPDATE SET n=n+1;
    END;
    CREATE TABLE IF NOT EXISTS si_profile_history(
      series TEXT NOT NULL REFERENCES si_catalog(series), day INTEGER NOT NULL,
      stamp INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(series,day)
    );
    CREATE INDEX IF NOT EXISTS si_profile_history_day ON si_profile_history(day);
    CREATE TABLE IF NOT EXISTS si_dirty(identity TEXT PRIMARY KEY, queued INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS si_dirty_queue ON si_dirty(queued,identity);
    CREATE TABLE IF NOT EXISTS si_profile_queue(series TEXT PRIMARY KEY REFERENCES si_catalog(series), queued INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS si_profile_queue_age ON si_profile_queue(queued,series);
    CREATE TABLE IF NOT EXISTS si_catalog_cursor(id INTEGER PRIMARY KEY CHECK(id=1), row_number INTEGER NOT NULL, scanned INTEGER NOT NULL);
    INSERT OR IGNORE INTO si_catalog_cursor VALUES(1,0,0);
    CREATE TRIGGER IF NOT EXISTS si_observation_insert AFTER INSERT ON kg_observations BEGIN
      INSERT INTO si_dirty VALUES(${identity('new')},new.indexed_at) ON CONFLICT(identity) DO NOTHING;
    END;
    CREATE TRIGGER IF NOT EXISTS si_observation_delete AFTER DELETE ON kg_observations BEGIN
      INSERT INTO si_dirty VALUES(${identity('old')},CAST(unixepoch('subsec')*1000 AS INTEGER)) ON CONFLICT(identity) DO NOTHING;
    END;
  `);
  if(firstFacets)db.exec(`
    INSERT INTO si_catalog_facets(kind,label,n)
      SELECT 'source',coalesce(json_extract(configuration,'$.source'),''),count(*) FROM si_catalog GROUP BY 2
      UNION ALL SELECT 'domain',coalesce(json_extract(configuration,'$.domain'),''),count(*) FROM si_catalog GROUP BY 2
      UNION ALL SELECT 'day',discovered/86400000,count(*) FROM si_catalog GROUP BY 2;
  `);
  const repair=db.prepare(`UPDATE si_catalog SET configuration=json_set(configuration,'$.calendar','nbp-a'), due=0
    WHERE series=? AND json_extract(configuration,'$.calendar') IS NOT 'nbp-a'`);
  const ready=db.prepare("SELECT 1 FROM sqlite_schema WHERE name='si_state'").get();
  const refresh=ready?db.prepare("UPDATE si_state SET revision=NULL,configuration=json_set(configuration,'$.calendar','nbp-a') WHERE series=?"):null;
  for(const entry of catalog){
    if(entry.calendar!=='nbp-a')continue;
    if(repair.run(entry.id).changes)refresh?.run(entry.id);
  }
}

// The caller commits facets in the same transaction as the profile.
export function catalogProfileFacets(db){
  const current=db.prepare('SELECT methods FROM si_catalog_profile_facet WHERE series=?');
  const save=db.prepare(`INSERT INTO si_catalog_profile_facet VALUES(?,?)
    ON CONFLICT(series) DO UPDATE SET methods=excluded.methods`);
  const count=db.prepare(`INSERT INTO si_catalog_facets VALUES('method',?,?,?)
    ON CONFLICT(kind,label,status) DO UPDATE SET n=n+excluded.n`);
  return (series,methods)=>{
    const row=current.get(series);
    const previous=row?JSON.parse(row.methods):{};
    const serialized=JSON.stringify(methods);
    if(row?.methods===serialized)return;
    for(const [method,status] of Object.entries(methods)){
      if(previous[method]===status)continue;
      if(previous[method])count.run(method,previous[method],-1);
      count.run(method,status,1);
    }
    save.run(series,serialized);
  };
}

export function seriesDefinition(values,entity){
  const def=Object.fromEntries(dimensions.map((k,i)=>[k,values[i]]));
  const id=seriesId(def);
  const known=legacy.get(id);
  const semantic=!!entity&&targets.has(entity.type)&&!!def.unit&&!!def.metric&&frequencies.has(def.frequency);
  const market=def.frequency==='daily'&&(
    entity?.type==='MARKET_INSTRUMENT'||def.source==='US Treasury Fiscal Data');
  const continuous=def.metric==='daily-close'&&def.frequency==='daily'&&/^coinbase:[A-Z]{3}\/USD$/.test(def.target);
  const calendar=continuous?'daily':known?.calendar==='nbp-a'?'nbp-a':market?(americanIndices.has(def.target)?'nyse':'market-unverified'):known?.calendar??(frequencies.has(def.frequency)?def.frequency:'irregular');
  const freshDays=known?.freshDays??({daily:8,weekly:21,monthly:65,quarterly:150,annual:550})[def.frequency]??8;
  return {...def,id,calendar,freshDays,semantic,name:entity?.name??def.metric,
    domain:entity?.namespace?.replace(/^dx:/,'')??'other',country:entity?.country??null,region:entity?.region??null};
}

export function openCatalog(db){
  const load=db.prepare('SELECT row_number,scanned FROM si_catalog_cursor WHERE id=1');
  const cursor=db.prepare('UPDATE si_catalog_cursor SET row_number=?,scanned=? WHERE id=1');
  const scan=db.prepare(`SELECT rowid, ${identity('o')} identity FROM kg_observations o WHERE rowid>? ORDER BY rowid LIMIT 96`);
  const take=db.prepare('SELECT identity,queued FROM si_dirty ORDER BY queued,identity LIMIT 32');
  const drop=db.prepare('DELETE FROM si_dirty WHERE identity=?');
  const entity=db.prepare('SELECT type,name,namespace,country,region FROM kg_entities WHERE id=?');
  const insert=db.prepare('INSERT INTO si_catalog VALUES(?,?,?,?,?) ON CONFLICT(identity) DO NOTHING');
  const renew=db.prepare('UPDATE si_catalog SET due=min(due,?) WHERE series=?');
  const enqueue=db.prepare('INSERT OR IGNORE INTO si_profile_queue VALUES(?,?)');
  const dequeue=db.prepare('DELETE FROM si_profile_queue WHERE series=?');
  const priority=db.prepare('SELECT c.configuration FROM si_profile_queue q JOIN si_catalog c USING(series) ORDER BY q.queued,q.series LIMIT 1');
  const next=db.prepare('SELECT configuration FROM si_catalog WHERE due<=? ORDER BY due,series LIMIT 1');
  const later=db.prepare('UPDATE si_catalog SET due=? WHERE series=?');
  function add(row,t){
    const values=JSON.parse(row.identity);
    const def=seriesDefinition(values,entity.get(values[0]));
    insert.run(def.id,row.identity,JSON.stringify(def),t,t);
    return def.id;
  }
  function discover(t){
    const state=load.get(),page=scan.all(state.row_number);
    if(!page.length&&state.scanned)return false;
    transaction(db,()=>{
      for(const row of new Map(page.map(row=>[row.identity,row])).values())add(row,t);
      cursor.run(page.at(-1)?.rowid??state.row_number,Number(page.length<96));
    });
    return page.length>0;
  }
  function refresh(t){
    const page=take.all();
    if(!page.length)return false;
    transaction(db,()=>{
      for(const row of page){
        const id=add(row,t);
        renew.run(t,id);
        enqueue.run(id,row.queued);
        drop.run(row.identity);
      }
    });
    return true;
  }
  return {discover,refresh,next:(t,preferRecent=false)=>{
    const row=(preferRecent&&priority.get())||next.get(t);
    return row?JSON.parse(row.configuration):null;
  },defer:(id,t)=>{later.run(t,id);dequeue.run(id);}};
}
