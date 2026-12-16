import {check,day} from './public.mjs';
import {compare} from './lists.mjs';

export function install(db){
 db.exec(`CREATE TABLE IF NOT EXISTS dx_jobs(id TEXT PRIMARY KEY,source TEXT,next INTEGER DEFAULT 0,anchor INTEGER,cursor INTEGER,
 due INTEGER DEFAULT 0,attempt INTEGER,success INTEGER,error TEXT,errors INTEGER DEFAULT 0,failures INTEGER DEFAULT 0,etag TEXT,modified TEXT,
 paused INTEGER DEFAULT 0,hold INTEGER DEFAULT 0,duplicates INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS dx_series(id TEXT PRIMARY KEY,job TEXT,domain TEXT,geo TEXT,dimensions TEXT,label TEXT,unit TEXT,frequency TEXT);
 CREATE TABLE IF NOT EXISTS dx_pending(id INTEGER PRIMARY KEY,payload TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS dx_lists(job TEXT,id TEXT,data TEXT,PRIMARY KEY(job,id));
 CREATE TABLE IF NOT EXISTS dx_missing(job TEXT,id TEXT,PRIMARY KEY(job,id));
 CREATE TABLE IF NOT EXISTS dx_changes(id INTEGER PRIMARY KEY,job TEXT,at INTEGER,kind TEXT,data TEXT,prior TEXT);
 CREATE TABLE IF NOT EXISTS dx_usage(source TEXT,day TEXT,n INTEGER,PRIMARY KEY(source,day));`);
 if(!db.prepare('PRAGMA table_info(dx_jobs)').all().some(x=>x.name==='note'))db.exec('ALTER TABLE dx_jobs ADD COLUMN note TEXT');

}
export function stage(db,job,rows,t){
 const push=db.prepare('INSERT INTO dx_pending(payload) VALUES(?)');
 const enqueue=db.prepare("INSERT INTO kg_inbox VALUES('dx',?,?)");
 const queue=item=>enqueue.run(push.run(JSON.stringify(item)).lastInsertRowid,t);
 if(job.min){
  const prev=new Map(db.prepare('SELECT id,data FROM dx_lists WHERE job=?').all(job.id).map(r=>[r.id,JSON.parse(r.data)]));
  const changes=compare(prev,rows,job.min);
  const missing=new Set(db.prepare('SELECT id FROM dx_missing WHERE job=?').all(job.id).map(x=>x.id));
  db.prepare('DELETE FROM dx_missing WHERE job=?').run(job.id);
  const put=db.prepare('INSERT OR REPLACE INTO dx_lists VALUES(?,?,?)');
  if(!prev.size)for(const r of rows)put.run(job.id,r[0],JSON.stringify(r));
  for(const [kind,r,old] of changes){
   if(kind==='usunięto'&&!missing.has(r[0])){
    db.prepare('INSERT INTO dx_missing VALUES(?,?)').run(job.id,r[0]);
    continue;
   }
   if(kind==='usunięto')db.prepare('DELETE FROM dx_lists WHERE job=? AND id=?').run(job.id,r[0]);
   else put.run(job.id,r[0],JSON.stringify(r));
   const id=db.prepare('INSERT INTO dx_changes(job,at,kind,data,prior) VALUES(?,?,?,?,?)').run(job.id,t,kind,JSON.stringify(r),old?.[2]??null).lastInsertRowid;
   queue({change:id,kind,row:r,url:job.url,source:job.source,fetched:t});
  }
  return changes.length;
 }
 check(rows.length<3000);
 const unique=new Map();
 for(const x of rows){
  if(x.value===null||x.ts<t-730*day||x.ts>t)continue;
  const k=x.entity.id+':'+x.ts;
  check(!unique.has(k)||unique.get(k).value===x.value);
  unique.set(k,x);
 }
 const add=db.prepare('INSERT OR IGNORE INTO dx_series VALUES(?,?,?,?,?,?,?,?)');
 const current=db.prepare(`SELECT o.value,o.quality,e.published_at FROM kg_observations o JOIN kg_evidence e ON e.id=o.evidence
   WHERE o.target=? AND o.metric=? AND o.source=? AND o.period_start=? AND o.current=1`);
 let count=0;
 for(const x of unique.values()){
  add.run(x.entity.id,job.id,x.domain,x.geo,JSON.stringify(x.dimensions),x.metric,x.unit,x.frequency);
  const prior=current.get(x.entity.id,x.metric,x.source,x.ts);
  const published=Number.isSafeInteger(x.published)&&x.published<=t?x.published:null;
  if(prior?.value===x.value&&prior.quality===x.quality&&(published===null||prior.published_at===published))continue;
  queue({...x,fetched:t});count++;
 }
 db.prepare('UPDATE dx_jobs SET duplicates=duplicates+? WHERE id=?').run(unique.size-count,job.id);
 return count;
}
export function ingestData(graph,item,t){
 if(!item.change)return graph.observe(item,t);
 const [id,name,programme,hash,law,date,url]=item.row;
 const ev=graph.evidence({source:item.source,url:/^https:\/\/eur-lex\.europa\.eu\//.test(url)?url:item.url,identity:item.change,
  kind:'official',quality:94,fetched:item.fetched,available:item.fetched,indexed:t,precision:'detection',
  title:item.source+' · '+item.kind+' · '+name,excerpt:[programme,law,date,hash.slice(0,12)].join(' · ')});
 const make=(type,code,label)=>graph.entity({type,id:item.source.replace(' ','-')+':'+encodeURIComponent(code).replaceAll('%','_').slice(0,120),name:label,confidence:100,aliases:[]},t);
 const event=make('EVENT','change:'+item.change,item.kind+' · '+name);
 for(const target of [make('ORGANIZATION','org:'+id,name),make('TOPIC','program:'+programme,programme)])
  graph.relation(target,event,'MENTIONED_IN',[ev],t,{reason:'Oficjalna zmiana listy · '+item.kind+'. Czas wykrycia przez GlobalPulse.'});
}
