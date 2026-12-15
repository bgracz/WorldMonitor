import {PortWatchError} from './portwatch.mjs';
import {readFileSync} from 'node:fs';
import {publicJobs,iso,day,check} from './public.mjs';
import {privateJobs,files,ComtradeError} from './licensed.mjs';
import {lists,readList} from './lists.mjs';
import {stage,install} from './store.mjs';
import {transaction} from '../knowledge/storage.mjs';
import {makeResourceGuard,systemSample,thresholds} from '../knowledge/resources.mjs';

export const jobs=[...publicJobs(),...lists,...files,...privateJobs()];
export const requestCap=j=>j.cap??({'UN Comtrade':80,'Open-Meteo':50,'ENTSO-E':650}[j.source]||150);
const featureJobs=jobs.filter(j=>j.flag);
export function archiveFeatureJobs(db){
 // Older releases assume that every registered source has a matching adapter.
 // Save only the dispatcher rows. Evidence, pending input and observations stay live.
 transaction(db,()=>{
  db.exec('CREATE TABLE IF NOT EXISTS dx_rollout_archive(id TEXT PRIMARY KEY, payload TEXT NOT NULL)');
  const load=db.prepare('SELECT * FROM dx_jobs WHERE id=?');
  const archive=db.prepare('INSERT OR REPLACE INTO dx_rollout_archive VALUES(?,?)');
  const remove=db.prepare('DELETE FROM dx_jobs WHERE id=?');
  for(const job of featureJobs){
   const row=load.get(job.id);
   if(!row)continue;
   archive.run(job.id,JSON.stringify(row));
   remove.run(job.id);
  }
 });
}
function credential(j){
 if(j.flag&&process.env[j.flag]!=='1')return null;
 if(!j.key)return true;
 try{return readFileSync(process.env.CREDENTIALS_DIRECTORY+'/'+j.key,'utf8').trim();}
 catch{return process.env[j.key]||null;}
}
export function span(j,state,now,history){
 const anchor=state.anchor||Math.floor(now/day)*day;
 const high=history?state.cursor:Math.floor(now/day)*day-(j.lag||0)*day;
 const floor=history?anchor-729*day:Math.floor(now/day)*day-729*day;
 const low=j.chunk?Math.max(floor,high-(j.chunk-1)*day):floor;
 return {anchor,from:iso(low),to:iso(high),next:j.chunk&&low>floor?low-day:-1};
}
export function ready(store){
 install(store.db);
 const add=store.db.prepare('INSERT OR IGNORE INTO dx_jobs(id,source) VALUES(?,?)');
 transaction(store.db,()=>{
  if(store.db.prepare("SELECT 1 FROM sqlite_schema WHERE name='dx_rollout_archive'").get()){
   const columns=store.db.prepare('PRAGMA table_info(dx_jobs)').all().map(row=>row.name).filter(name=>/^[a-z_]+$/.test(name));
   const load=store.db.prepare('SELECT payload FROM dx_rollout_archive WHERE id=?');
   const restore=store.db.prepare('INSERT OR IGNORE INTO dx_jobs('+columns.join(',')+') VALUES('+columns.map(()=>'?').join(',')+')');
   for(const job of featureJobs){
    const archived=load.get(job.id);
    if(!archived)continue;
    const row=JSON.parse(archived.payload);
    if(row.id===job.id&&row.source===job.source)restore.run(...columns.map(name=>row[name]??null));
   }
  }
  jobs.forEach(j=>add.run(j.id,j.source));
  store.db.exec("INSERT OR IGNORE INTO kg_inbox SELECT 'dx',id,CAST(unixepoch('subsec')*1000 AS INTEGER) FROM dx_pending");
 });
}
export function dataEngine(store,path){
 const {db}=store;
 const lookup=db.prepare('SELECT * FROM dx_jobs WHERE id=?');
 const keys=new Map(jobs.map(j=>[j.id,credential(j)]));
 const usage=db.prepare('SELECT sum(n) n FROM dx_usage WHERE source=? AND day>=?');
 const shared=db.prepare("SELECT sum(n) n FROM dx_usage WHERE source IN ('GIE ALSI','GIE AGSI') AND day>=?");
 const family=s=>s.startsWith('GIE ')?'GIE':s;
 const lock=new Set();
 const protectResources=makeResourceGuard();
 function offer(now){
  if(!store.canWrite()||db.prepare('SELECT count(*) n FROM dx_pending').get().n>600)return [];
  const sample=systemSample(path),guard=protectResources(sample,now);
  if(guard.pause)return [];
  const selected=new Set(),out=[];
  for(const history of [false,true]){
   if(history&&(out.length||!guard.backfill||sample.disk.total>=thresholds.warning||sample.disk.free<1500*1024**2))break;
   const pending=db.prepare('SELECT * FROM dx_jobs WHERE paused=0 AND due<=? ORDER BY next, cursor DESC, (select count(*) from dx_jobs z where z.source=dx_jobs.source and z.success is not null)').all(now);
   for(const s of pending){
    const j=jobs.find(x=>x.id===s.id);
    if(!j||!keys.get(s.id)||selected.has(family(s.source))||lock.has(family(s.source)))continue;
    if(history?(s.hold||!(s.cursor>0)||s.next<=now):s.next>now)continue;
    if(history&&db.prepare("SELECT count(*) n FROM kg_observations WHERE target GLOB 'dx:*'").get().n>=115000)break;
    const source=j.source;
    if(usage.get(source,iso(now)).n>=requestCap(j)||
      usage.get(source,iso(now).slice(0,7)).n>=20000)continue;
    if(family(source)==='GIE'&&(shared.get(iso(now)).n>=(history?100:150)||shared.get(iso(now).slice(0,7)).n>=20000))continue;
    selected.add(family(source));
    out.push({provider:source,history,runData:async()=>{
     lock.add(family(source));
     try{return await pull(j,s,history);}finally{lock.delete(family(source));}
    }});
    if(out.length>=(history||guard.memory.stage>=3?1:2))break;
   }
  }
  return out;
 }
 async function pull(j,s,history){
  const at=Date.now(),{anchor,from,to,next}=span(j,s,at,history);
  const [url,auth]=j.request(from,to,keys.get(j.id));
  const headers={'user-agent':'GlobalPulse/0.3.0',...auth};
  const fixed=!history&&!j.chunk&&!(j.min&&db.prepare('SELECT 1 FROM dx_missing WHERE job=?').get(j.id));
  if(fixed&&s.etag)headers['if-none-match']=s.etag;
  if(fixed&&s.modified)headers['if-modified-since']=s.modified;
  let error='Sieć',retry=0;
  try{
   db.prepare('INSERT INTO dx_usage VALUES(?,?,1) ON CONFLICT(source,day) DO UPDATE SET n=n+1').run(j.source,iso(at));
   db.prepare('DELETE FROM dx_usage WHERE day<?').run(iso(at-62*day));
   db.prepare('UPDATE dx_jobs SET attempt=?,due=? WHERE id=?').run(at,at+120000,j.id);
   const options={headers,redirect:'manual',signal:AbortSignal.timeout(j.min?65000:35000)};
   let res=await fetch(url,options);
   if(res.status===302&&!j.key){
    const target=new URL(res.headers.get('location'),url);
    await res.body?.cancel();
    check(!target.username&&!target.password&&(
      j.id==='ofac'&&target.origin==='https://wc2h-sls-prod-public-published.s3.us-gov-west-1.amazonaws.com'&&/^\/Published\/[a-f0-9-]+\/(?:[0-9-]+\/[a-f0-9-]+\/)?SDN\.CSV$/i.test(target.pathname)||
      j.source==='EIA WPSR'&&target.origin==='https://ir.eia.gov'&&target.pathname==='/secure/wpsr/'+j.id+'.csv'));
    res=await fetch(target,{...options,redirect:'error'});
   }
   const unchanged=res.status===304&&fixed&&s.success;
   let rows=[],partial=null,note=null;
   if(!unchanged){
    if(!res.ok){
     error='HTTP '+res.status;
     const r=res.headers.get('retry-after');
     retry=r?(Number(r)*1000||Date.parse(r)-at||0):0;
     if(j.source==='UN Comtrade'&&res.status===429)retry=Math.max(retry,900000);
     await res.body?.cancel();throw Error();
    }
    error='Niepełny plik lub zmiana schematu';
    if(j.min)rows=await readList(j,res.body);
    else{
     const chunks=[];let size=0;
     for await(const buf of res.body){
      size+=buf.length;
      if(j.source==='UN Comtrade'&&size>4e6)throw new ComtradeError('Comtrade · przekroczony limit wielkości odpowiedzi');
      check(size<=4e6);chunks.push(buf);
     }
     const text=Buffer.concat(chunks).toString();
     if(j.source==='UN Comtrade'){
      let decoded;
      try{decoded=JSON.parse(text);}
      catch{throw new ComtradeError('Comtrade · nieprawidłowy JSON');}
      ({rows,partial,note}=j.parse(j,decoded,from,to));
     }else rows=j.parse(j,j.format?text:JSON.parse(text),from,to);
     if(!rows.some(x=>x.value!==null)&&!history&&j.source!=='UN Comtrade'){error='Brak odczytów w oknie';throw Error();}
    }
   }
   if(!store.canWrite())return;
   const t=Date.now();
   transaction(db,()=>{
    const live=lookup.get(j.id);
    if(live.paused||history&&live.hold)return;
    if(!unchanged)stage(db,j,rows,t);
    if(partial){
     db.prepare('UPDATE dx_jobs SET error=?,note=?,errors=errors+1,failures=failures+1,due=? WHERE id=?')
       .run(partial,note,t+21600000,j.id);
     return;
    }
    db.prepare(`UPDATE dx_jobs SET success=?,error=NULL,failures=0,anchor=?,cursor=?,next=?,due=?,etag=?,modified=?,note=? WHERE id=?`).run(t,anchor,
     history||!s.anchor?next:s.cursor,history?s.next:t+(j.hours||24)*3600000+Math.random()*30000,
     t+(history?240000:30000),fixed&&!unchanged?res.headers.get('etag'):s.etag,fixed&&!unchanged?res.headers.get('last-modified'):s.modified,unchanged?s.note:note,j.id);
   });
  }catch(e){
   if(e instanceof ComtradeError||e instanceof PortWatchError)error=e.message;
   if(e instanceof PortWatchError)retry=Math.max(retry,e.retryAfter);
   if(j.source==='IMF PortWatch'&&error==='HTTP 429')retry=Math.max(retry,60_000);
   if(e.name==='TimeoutError')error='Timeout';
   if(String(e.code).startsWith('ERR_SQLITE'))error='SQLite';
   const delay=Math.max(retry,Math.min(21600000,300000*2**Math.min(6,s.failures)));
   db.prepare('UPDATE dx_jobs SET error=?,errors=errors+1,failures=failures+1,due=? WHERE id=?').run(error,Date.now()+delay,j.id);
   if(retry)db.prepare('UPDATE dx_jobs SET due=max(due,?) WHERE source=?').run(Date.now()+retry,j.source);
   if(j.source==='IMF PortWatch'&&error==='HTTP 429')return retry;
  }
 }
 return {offer,configured:id=>!!keys.get(id)};
}
