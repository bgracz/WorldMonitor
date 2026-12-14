import {freshness} from '../freshness.mjs';
import {jobs,requestCap} from './engine.mjs';
import {iso,day} from './public.mjs';
export function completeness(freq,start,end,n){
 const months=d=>new Date(d).getUTCFullYear()*12+new Date(d).getUTCMonth();
 const intervals=['daily','weekly'].includes(freq)?(end-start)/day/(freq==='weekly'?7:1):(months(end)-months(start))/({annual:12,monthly:1,quarterly:3}[freq]);
 return Number.isInteger(intervals)?Math.max(0,intervals+1-n):null;
}
export function summary(db){
 const at=Date.now();
 const data=db.prepare(`SELECT s.id,s.job,s.domain,s.geo,s.label,s.frequency,s.unit,j.source,
  count(*) n,sum(o.current) periods,min(o.period_start) first,max(o.period_start) last
  FROM dx_series s JOIN dx_jobs j ON j.id=s.job JOIN kg_observations o ON o.target=s.id GROUP BY s.id`).all();
 const last=db.prepare('SELECT value,quality,fetched_at,period_start ts FROM kg_observations WHERE target=? AND metric=? AND source=? AND current=1 ORDER BY period_start DESC LIMIT 2');
 const jobStatus=db.prepare('SELECT success,error FROM dx_jobs WHERE id=?');
 for(const s of data){
  const [a,b]=last.all(s.id,s.label,s.source);
  s.gaps=s.source==='US Treasury Fiscal Data'?null:completeness(s.frequency,s.first,s.last,s.periods);
  s.stale=at-s.last>day*({daily:15,weekly:23,monthly:100,quarterly:185,annual:730}[s.frequency]);
  s.value=a?.value;s.quality=a?.quality;
  const job=jobStatus.get(s.job);
  s.freshness=freshness({at:a?.ts,fetched:job?.success??a?.fetched_at,now:at,error:job?.error,
    cadence:day*({daily:1,weekly:7,monthly:31,quarterly:92,annual:365}[s.frequency]||1),
    policy:s.source==='IMF PortWatch'?'port':'publication'});
  s.delta=a&&b&&(s.source==='US Treasury Fiscal Data'?a.ts>b.ts&&a.ts-b.ts<=4*day:completeness(s.frequency,b.ts,a.ts,2)===0)?
   Number((a.value-b.value).toFixed(8)):null;
 }
 const status=db.prepare(`SELECT source,max(attempt) attempt,max(success) success,sum(errors) errors,sum(duplicates) duplicates,
 group_concat(distinct error) error,group_concat(distinct note) note,count(*) jobs,sum(cursor=-1) done,min(CASE WHEN cursor>0 THEN cursor END) oldest,min(paused) paused,min(hold) hold,
 (SELECT n FROM dx_usage u WHERE u.source=j.source AND day=?) requests,
 (SELECT count(*) FROM dx_lists l WHERE l.job=j.id) baseline FROM dx_jobs j GROUP BY source`).all(iso(at));
 for(const s of status){
  const rows=data.filter(x=>x.source===s.source);
  s.series=rows.length;s.n=rows.reduce((n,x)=>n+x.n,0);s.last=rows.length?Math.max(...rows.map(x=>x.last)):null;
  s.first=rows.length?Math.min(...rows.map(x=>x.first)):null;
  const job=jobs.find(j=>j.source===s.source);
  s.hours=job.hours||24;s.url=job.url;s.chunk=job.chunk||null;
  s.cap=requestCap(job);
  s.featureFlag=job.flag??null;
 }
 return {at,status,data,changes:db.prepare('SELECT id,job,at,kind,data,prior FROM dx_changes ORDER BY id DESC LIMIT 80').all().map(r=>({...r,data:JSON.parse(r.data)}))};
}
export function dataApi(app,store,engine,worker){
 const {db}=store;let cache;
 app.get('/api/data',async(req,res)=>{
  try{
   if(!cache||cache.until<Date.now())cache={until:Date.now()+90000,promise:worker.read('data',{})};
   const result=await cache.promise;
   res.json({...result,status:result.status.map(s=>({...s,configured:engine.configured(jobs.find(j=>j.source===s.source).id)}))});
  }catch{cache=null;res.status(503).json({error:'Odświeżanie danych'});}
 });
 app.get('/api/data/history',(req,res)=>{
  const id=req.query.id;
  if(typeof id!=='string'||!/^dx:[a-f0-9]{32}$/.test(id))return res.sendStatus(400);
  res.json(db.prepare('SELECT period_start ts,value FROM kg_observations WHERE target=? AND current=1 ORDER BY period_start DESC LIMIT 730').all(id).reverse());
 });
 app.post('/api/data/control',(req,res)=>{
  const {source,field,value}=req.body||{};
  if(!jobs.some(j=>j.source===source)||!['paused','hold'].includes(field)||typeof value!=='boolean')return res.sendStatus(400);
  if(!store.canWrite())return res.sendStatus(503);
  db.prepare('UPDATE dx_jobs SET '+field+'=? WHERE source=?').run(+value,source);
  cache=null;res.json({ok:true});
 });
}
