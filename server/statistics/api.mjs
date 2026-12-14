import {catalog,intelligenceFlags,STAT_VERSION} from './policy.mjs';
import {historyReader} from './history.mjs';
import {reasoningPacket} from '../reasoning/packet.mjs';

const known=new Map(catalog.map(s=>[s.id,s]));
export function statisticalRead(db,path,{id}={},flags=intelligenceFlags(),now=Date.now()){
  const enabled=flags.statistics&&!!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='si_state'").get();
  if(!enabled)return {enabled:false,flags};
  if(path==='stat-overview'){
    const rows=db.prepare('SELECT series,stamp,configuration,profile,result FROM si_state ORDER BY stamp DESC LIMIT 64').all();
    const series=rows.map(({series,stamp,configuration,profile,result})=>({id:series,stamp,...JSON.parse(configuration),
      profile:JSON.parse(profile),result:result?JSON.parse(result):null}));
    const signals=db.prepare(`SELECT s.id,s.series,s.evidence,s.period,s.observed,s.expires,s.status,s.method,s.detail,e.url
      FROM si_signals s JOIN kg_evidence e ON e.id=s.evidence ORDER BY s.observed DESC,s.id LIMIT 40`).all()
      .map(row=>({...row,status:row.status==='active'&&row.expires<=now?'expired':row.status,detail:JSON.parse(row.detail)}));
    const active=db.prepare("SELECT count(*) n FROM si_signals WHERE status='active' AND expires>?").get(now).n;
    return {enabled:true,flags,version:STAT_VERSION,active,total:catalog.length,series,signals,at:now};
  }
  const def=known.get(id);
  if(!def)return null;
  if(path==='stat-context'){
    if(!flags.reasoning)return {enabled:false,flags};
    return {enabled:true,...reasoningPacket(db,{entity:def.target,cutoff:now})};
  }
  if(path==='stat-history'){
    const state=db.prepare('SELECT result FROM si_state WHERE series=? AND stamp<=?').get(id,now);
    return {enabled:true,definition:def,rows:historyReader(db)(def,now).map(r=>({
      period:r.period_start,end:r.period_end,value:r.value,evidence:r.evidence,published:r.published_at,available:r.available_at,url:r.url,quality:r.quality
    })),baseline:state?.result?JSON.parse(state.result).baseline:null};
  }
  return null;
}

export function statisticsApi(app,worker,flags){
  let cached;
  const report=async(req,res,path)=>{
    const id=req.query.id;
    if(path!=='stat-overview'&&(typeof id!=='string'||!known.has(id)))return res.sendStatus(400);
    if(!flags.statistics||path==='stat-context'&&!flags.reasoning)return res.json({enabled:false,flags});
    try{
      if(path==='stat-overview'){
        if(!cached||cached.until<=Date.now())cached={until:Date.now()+10_000,promise:worker.read(path,{})};
        res.json(await cached.promise);
      }else res.json(await worker.read(path,{id}));
    }catch{cached=null;res.status(503).json({error:'Odczyt statystyk chwilowo niedostępny.'});}
  };
  app.get('/api/statistics',(req,res)=>report(req,res,'stat-overview'));
  app.get('/api/statistics/history',(req,res)=>report(req,res,'stat-history'));
  app.get('/api/statistics/context',(req,res)=>report(req,res,'stat-context'));
}
