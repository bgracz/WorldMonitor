import {thresholds} from './resources.mjs';
import {DAY,state} from './storage.mjs';
const hour=3600000;
const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw',dateStyle:'short'});
export const localDay=t=>clock.format(t);
export const keys=['entities','relations','observations','evidence'];
export function installMonitor(db){
  db.exec(`CREATE TABLE IF NOT EXISTS kg_flow(name TEXT PRIMARY KEY,created INTEGER,removed INTEGER,base INTEGER,since INTEGER);
    CREATE TABLE IF NOT EXISTS kg_rollup(period TEXT,bucket TEXT,body TEXT,PRIMARY KEY(period,bucket));
    CREATE INDEX IF NOT EXISTS kg_inactive ON kg_entities(status) WHERE status<>'active';
    CREATE INDEX IF NOT EXISTS kg_catalog ON kg_entities(type,id) WHERE merged_into IS NULL AND type NOT IN ('CLAIM','OBSERVATION');
    CREATE INDEX IF NOT EXISTS kg_visible ON kg_entities(last_seen DESC,id) WHERE merged_into IS NULL;
    CREATE INDEX IF NOT EXISTS kg_edge_type_time ON kg_relations(type,updated DESC);`);
  for(const name of keys){
    if(!db.prepare('SELECT 1 FROM kg_flow WHERE name=?').get(name))
      db.prepare('INSERT INTO kg_flow VALUES(?,0,0,(SELECT count(*) FROM kg_'+name+'),?)').run(name,Date.now());
    for(const [op,col] of [['INSERT','created'],['DELETE','removed']])
      db.exec(`CREATE TRIGGER IF NOT EXISTS kg_flow_${name}_${col} AFTER ${op} ON kg_${name}
        BEGIN UPDATE kg_flow SET ${col}=${col}+1 WHERE name='${name}'; END;`);
  }
}
export function totals(db){
  const values={},created={},removed={};
  for(const r of db.prepare('SELECT * FROM kg_flow').all()){
    values[r.name]=r.base+r.created-r.removed;created[r.name]=r.created;removed[r.name]=r.removed;
  }
  values.entities-=db.prepare("SELECT count(*) n FROM kg_entities WHERE status<>'active'").get().n;
  return {values,created,removed};
}
export function accumulate(prev,x){
  const a=prev||{start:x.at,n:0,sum:0,peak:0,lag:0,live:0,history:0,pauses:0,slow:0,ms:0};
  const dt=x.at-a.at;
  if(x.run&&a.run===x.run&&dt>0&&dt<=30000){
    a.duration??={};
    a.duration[a.reason]=(a.duration[a.reason]||0)+dt;
  }
  a.n++;a.sum+=x.queue;a.peak=Math.max(a.peak,x.queue);a.lag=Math.max(a.lag,x.lag);
  a.live+=x.live;a.history+=x.history;a.ms+=x.ms;a.pauses+=+x.paused;a.slow+=+x.slow;
  return {...a,run:x.run,reason:x.reason,at:x.at,queue:x.queue,values:x.values,created:x.created,removed:x.removed,status:x.status};
}
export function monitor(db){
  const run=Date.now();
  const saved=state(db),buckets=new Map();
  const previous=saved.get('quality-v1');
  const qualityInterval=30*60_000;
  let qualityAt=previous?.at??null,flush=0,status=previous?.status;
  return (t,s,task,count,guard,paused,ms)=>{
    if(s.disk.total>=thresholds.stop||s.disk.free<thresholds.minFree)return;
    const due=qualityAt===null||t-qualityAt>=qualityInterval;
    if(due&&guard.backfill&&!paused&&s.queue===0){
      status=Object.fromEntries(db.prepare('SELECT status,count(*) n FROM kg_relations GROUP BY status').all().map(r=>[r.status,r.n]));
      saved.set('quality-v1',{at:t,status,types:db.prepare('SELECT type,count(*) n FROM kg_relations GROUP BY type').all(),
        distribution:db.prepare(`SELECT proofs,against,count(*) n FROM (SELECT r.id,
          count(CASE WHEN l.polarity='support' THEN 1 END) proofs,max(iif(l.polarity='oppose',1,0)) against
          FROM kg_relations r LEFT JOIN kg_relation_evidence l ON r.id=l.relation GROUP BY r.id) GROUP BY proofs,against`).all(),
        origins:db.prepare("SELECT count(DISTINCT origin) n FROM kg_evidence WHERE origin<>'media-origin-undetermined'").get().n,
        sources:db.prepare('SELECT count(*) n FROM kg_sources').get().n,
        unresolved:db.prepare('SELECT count(*) n FROM kg_unresolved').get().n});
      qualityAt=t;
    }
    const x={run,reason:paused?"manual":guard.resource,...totals(db),at:t,status:status&&Math.floor(qualityAt/hour)===Math.floor(t/hour)?{...status,at:qualityAt}:undefined,queue:s.queue,lag:s.lag,
      live:task==='nowe dane'?count:0,history:task.startsWith('historia')?count:0,ms:count?ms:0,
      paused:guard.pause||paused,slow:!guard.pause&&guard.resource!=='normal'};
    for(const [p,key] of [['h',String(Math.floor(t/hour))],['d',localDay(t)]]){
      const old=buckets.get(p);
      const put=(k,b)=>db.prepare('INSERT OR REPLACE INTO kg_rollup VALUES(?,?,?)').run(p,k,JSON.stringify(b));
      const change=old?.key!==key;
      if(change&&old)put(old.key,old.b);
      const prev=change?JSON.parse(db.prepare('SELECT body FROM kg_rollup WHERE period=? AND bucket=?').get(p,key)?.body||'null'):old.b;
      const b=accumulate(prev,x);
      buckets.set(p,{key,b});
      if(change||t>=flush)put(key,b);
      if(change)db.prepare('DELETE FROM kg_rollup WHERE period=? AND bucket<?').run(p,p==='h'?String(Math.floor(t/hour)-2159):localDay(t-729*DAY));
    }
    if(t>=flush)flush=t+60000;
  };
}
export function history(db,days,t){
  const short=days<=7,from=t-days*DAY;
  const rows=db.prepare('SELECT body FROM kg_rollup WHERE period=? AND bucket>=? ORDER BY bucket').all(short?'h':'d',short?String(Math.floor(from/hour)):localDay(from)).map(r=>JSON.parse(r.body));
  const daily=db.prepare("SELECT body FROM kg_rollup WHERE period='d' AND bucket>=? ORDER BY bucket").all(localDay(from-DAY)).map(r=>JSON.parse(r.body));
  const table=short?'kg_resource_metrics':'kg_daily_resources';
  const unit=short?hour:DAY;
  const old=db.prepare('SELECT info FROM '+table+' WHERE '+(short?'hour':'day')+'>=?').all(Math.floor(from/unit)).map(r=>JSON.parse(r.info))
    .filter(r=>r.at>=from&&r.at<(rows[0]?.start??Infinity)).map(r=>({at:r.at,legacy:true,queue:r.sample.queue,lag:r.sample.lag,status:{at:r.at,udokumentowana:r.valuable,sporna:r.contested},
      values:{entities:r.entities,observations:r.observations,relations:r.counts.reduce((a,b)=>a+b.n,0)}}));
  const utc=db.prepare('SELECT day,info FROM kg_daily_resources WHERE day>=? ORDER BY day').all(Math.floor(from/DAY)-1)
    .map(r=>JSON.parse(r.info)).filter(r=>r.at<(daily[0]?.start??Infinity)).map(r=>({at:r.at,legacy:true,
      values:{entities:r.entities,observations:r.observations,relations:r.counts.reduce((a,b)=>a+b.n,0)}}));
  return {at:t,utc,rows:[...old,...rows].filter(x=>x.at>=from).sort((a,b)=>a.at-b.at),daily};
}
