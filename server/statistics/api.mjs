import {catalog,intelligenceFlags,STAT_VERSION} from './policy.mjs';
import {eligibleSeries} from './discovery.mjs';
import {verifiedProof} from './publication.mjs';
import {historyReader} from './history.mjs';
import {reasoningPacket} from '../reasoning/packet.mjs';
import {eventOverview} from './event-jobs.mjs';
import {exploratoryRead} from './exploratory.mjs';
import {prospectiveDetails,prospectiveOverview} from './prospective.mjs';
import {studyNotices} from './study-publication.mjs';

const sorts=new Map([
  ['recent','c.discovered DESC'],['history',"json_extract(s.profile,'$.qualification.spanDays') DESC"],
  ['coverage',"json_extract(s.profile,'$.completeness') DESC"],['name',"json_extract(c.configuration,'$.name') COLLATE NOCASE"]
]);
const methodNames=new Set(['trend','momentum','ewma','anomaly','seasonality','correlation','laggedCorrelation','eventStudy']);
const statuses=new Set(['READY','LIMITED','INSUFFICIENT_HISTORY','LOW_COVERAGE','STALE','INVALID_DATA','INCOMPATIBLE','PENDING']);
const known=new Map(catalog.map(s=>[s.id,s]));
const catalogSnapshots=new WeakMap();
function catalogSummary(db,now){
  const cached=catalogSnapshots.get(db);
  if(cached&&now>=cached.at&&now-cached.at<15_000)return cached;
  const counts=db.prepare(`SELECT
    (SELECT count(*) FROM si_catalog) total,
    (SELECT count(*) FROM si_catalog_profile_facet) assessed,
    (SELECT count(*) FROM si_catalog_facets WHERE kind='source' AND label<>'') sources,
    (SELECT count(*) FROM si_catalog_facets WHERE kind='domain' AND label<>'') domains`).get();
  const queued=db.prepare('SELECT count(*) n FROM si_dirty').get().n;
  const profiling=db.prepare('SELECT count(*) n FROM si_profile_queue').get().n;
  const cursor=db.prepare('SELECT scanned FROM si_catalog_cursor WHERE id=1').get();
  const decisions=db.prepare("SELECT label method,status,n FROM si_catalog_facets WHERE kind='method' AND n>0").all();
  const growth=db.prepare(`SELECT CAST(label AS INTEGER) day,n FROM si_catalog_facets
    WHERE kind='day' ORDER BY day DESC LIMIT 30`).all().reverse();
  const summary={...counts,queued,profiling,historyComplete:!!cursor.scanned,decisions,growth,at:now};
  catalogSnapshots.set(db,summary);
  return summary;
}

export function statisticalRead(db,path,{id,page=0,q="",sort="recent",method="",status="",a,b}={},flags=intelligenceFlags(),now=Date.now()){
  const enabled=flags.statistics&&!!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='si_state'").get();
  if(!enabled)return {enabled:false,flags};
  const dynamic=flags.dynamicCatalog&&!!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='si_catalog'").get();
  const entry=({series,stamp,configuration,profile,result})=>({id:series,stamp,...JSON.parse(configuration),
    profile:profile?JSON.parse(profile):{status:'PENDING',count:0,missing:null,completeness:null,issues:[],revisions:0,publicationCount:0},
    result:result?JSON.parse(result):null});
  if(path==='stat-events')return flags.eventStudy?eventOverview(db):{enabled:false};
  if(path==='stat-exploratory')return dynamic?exploratoryRead(db,a,b,now):{enabled:false};
  if(path==='stat-discovery'){
    if(flags.prospective)return {...prospectiveOverview(db,now,flags.studyProfile,flags.publication),
      notices:flags.publication?studyNotices(db,now):[]};
    if(!flags.advanced||!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='si_family'").get())return {enabled:false};
    const states=db.prepare('SELECT status,count(*) n FROM si_trial GROUP BY status').all();
    const families=db.prepare('SELECT status,count(*) n,max(finished) finished FROM si_family GROUP BY status').all();
    const recent=db.prepare(`SELECT f.id,t.a,t.b,t.status,f.as_of,f.finished,
      json_extract(x.configuration,'$.name') labelA,json_extract(y.configuration,'$.name') labelB,
      json_array_length(t.result,'$.tests') tests
      FROM si_family f JOIN si_trial t ON t.family=f.id
      LEFT JOIN si_catalog x ON x.series=t.a LEFT JOIN si_catalog y ON y.series=t.b
      WHERE f.status='COMPLETE' ORDER BY f.as_of DESC,f.id,t.a,t.b LIMIT 12`).all();
    const eligible=db.prepare(`SELECT count(*) n FROM si_catalog c JOIN si_state s USING(series)
      WHERE ${eligibleSeries} AND json_extract(c.configuration,'$.calendar') IN ('daily','weekly','monthly')`).get().n;
    const plan=db.prepare('SELECT last,round,next FROM si_discovery_plan WHERE id=1').get();
    const covered=db.prepare('SELECT count(*) n FROM si_peer_cursor').get().n;
    const published=db.prepare('SELECT count(*) n FROM si_publication').get().n;
    const history=db.prepare('SELECT * FROM si_discovery_daily ORDER BY day DESC LIMIT 30').all().reverse();
    const queued=db.prepare("SELECT count(*) n FROM si_trial WHERE family IN (SELECT id FROM si_family WHERE status='WAITING')").get().n;
    const events=flags.eventStudy?db.prepare('SELECT status,count(*) n FROM si_event_study GROUP BY status').all():null;
    return {enabled:true,states,families,recent,eligible,plan,covered,published,history,queued,at:now,publication:flags.publication,events};
  }
  if(path==='stat-pair'){
    if(!flags.advanced)return {enabled:false};
    if(flags.prospective){
      const current=prospectiveDetails(db,id,a,b);
      if(current)return current;
    }
    const row=db.prepare(`SELECT f.as_of,f.split,f.finished,t.status,t.result
      FROM si_trial t JOIN si_family f ON f.id=t.family
      WHERE f.status='COMPLETE' AND t.family=? AND t.a=? AND t.b=?`).get(id,a,b);
    if(!row)return null;
    const configs=[a,b].map(series=>db.prepare('SELECT configuration FROM si_catalog WHERE series=?').get(series))
      .map(item=>item?JSON.parse(item.configuration):null);
    const result=JSON.parse(row.result);
    const series=configs.map(def=>{
      if(!def)return null;
      const read=historyReader(db);
      const rows=[...read(def,row.split),...read(def,row.as_of,row.split)];
      return {id:def.id,name:def.name,unit:def.unit,source:def.source,rows:rows.map(p=>({period:p.period_start,value:p.value}))};
    });
    const publications=db.prepare('SELECT id,method,lag FROM si_publication WHERE family=? AND a=? AND b=?').all(id,a,b);
    const tests=result.tests.map(({discovery,validation,...test})=>{
      const ids=[...new Set([...(discovery.evidence??[]),...(validation?.evidence??[])])];
      const data=verifiedProof(db,ids,row.as_of);
      const witnesses=data.slice(-4);
      const {evidence:unused,...inSample}=discovery;
      const {evidence:alsoUnused,...outOfSample}=validation??{};
      return {...test,discovery:inSample,validation:validation?outOfSample:null,proofs:ids.length,
        archivedEvidence:discovery.evidenceCount!=null||validation?.evidenceCount!=null,
        availableProofs:data.length,witnesses};
    });
    return {enabled:true,series,split:row.split,validationStart:result.validationStart,asOf:row.as_of,status:row.status,version:result.version,
      frequency:result.frequency,reason:result.reason,transformation:result.transformation,limitations:result.limitations,tests,publications};
  }
  if(path==='stat-catalog'){
    if(!dynamic)return {enabled:false};
    const series=db.prepare(`SELECT c.series,c.configuration,s.stamp,s.profile,s.result
      FROM si_catalog c LEFT JOIN si_state s ON s.series=c.series
      WHERE (?='' OR instr(lower(c.configuration),lower(?))>0)
      AND (?='' OR coalesce(json_extract(s.profile,?), 'PENDING')=?)
      ORDER BY ${sorts.get(sort)??sorts.get('recent')},c.series LIMIT 26 OFFSET ?`)
      .all(q,q,status,'$.qualification.methods.'+method+'.status',status,25*page);
    return {enabled:true,series:series.slice(0,25).map(entry),more:series.length>25,...catalogSummary(db,now)};
  }
  if(path==='stat-overview'){
    const rows=db.prepare('SELECT series,stamp,configuration,profile,result FROM si_state ORDER BY stamp DESC LIMIT 64').all();
    const series=rows.map(entry);
    const signals=db.prepare(`SELECT s.id,s.series,s.evidence,s.period,s.observed,s.expires,s.status,s.method,s.detail,e.url
      FROM si_signals s JOIN kg_evidence e ON e.id=s.evidence ORDER BY s.observed DESC,s.id LIMIT 40`).all()
      .map(row=>({...row,status:row.status==='active'&&row.expires<=now?'expired':row.status,detail:JSON.parse(row.detail)}));
    const active=db.prepare("SELECT count(*) n FROM si_signals WHERE status='active' AND expires>?").get(now).n;
    return {enabled:true,flags,version:STAT_VERSION,active,total:dynamic?db.prepare('SELECT count(*) n FROM si_catalog').get().n:catalog.length,series,signals,at:now};
  }
  const row=dynamic?db.prepare("SELECT configuration FROM si_catalog WHERE series=?").get(id):null;
  const def=row?JSON.parse(row.configuration):known.get(id);
  if(!def)return null;
  if(path==='stat-context'){
    if(!flags.reasoning)return {enabled:false,flags};
    return {enabled:true,...reasoningPacket(db,{entity:def.target,cutoff:now,statisticalEvidence:flags.statisticalEvidence})};
  }
  if(path==='stat-profile'){
    if(!row)return null;
    const history=db.prepare('SELECT stamp,payload FROM si_profile_history WHERE series=? ORDER BY day DESC LIMIT 60')
      .all(id).map(v=>({stamp:v.stamp,...JSON.parse(v.payload)}));
    return {history};
  }
  if(path==='stat-history'){
    const state=db.prepare('SELECT result FROM si_state WHERE series=? AND stamp<=?').get(id,now);
    return {enabled:true,definition:def,rows:historyReader(db)(def,now).map(r=>({
      period:r.period_start,end:r.period_end,value:r.value,evidence:r.evidence,published:r.published_at,publicationPrecision:r.evidence_precision==='publication-date'?'day':null,available:r.available_at,url:r.url,quality:r.quality
    })),baseline:state?.result?JSON.parse(state.result).baseline:null};
  }
  return null;
}

export function statisticsApi(app,worker,flags){
  const cached=new Map();
  const report=async(req,res,path)=>{
    const id=req.query.id;
    const {q='',page='0',sort='recent',method='',status='',a,b}=req.query;
    const seriesKey=/^series:[a-f0-9]{32}$/;
    if(['stat-pair','stat-exploratory'].includes(path)&&(path==='stat-pair'&&(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id))||typeof a!=='string'||
      typeof b!=='string'||!seriesKey.test(a)||!seriesKey.test(b)||a>=b))return res.sendStatus(400);
    if(path==='stat-catalog'&&(typeof q!=='string'||q.length>80||typeof page!=='string'||!/^\d{1,3}$/.test(page)||!sorts.has(sort)||
      method!==''&&!methodNames.has(method)||status!==''&&(!method||!statuses.has(status))))
      return res.sendStatus(400);
    if(!['stat-overview','stat-catalog','stat-discovery','stat-pair','stat-exploratory','stat-events'].includes(path)&&(typeof id!=='string'||
      !known.has(id)&&(!flags.dynamicCatalog||!/^series:[a-f0-9]{32}$/.test(id))))return res.sendStatus(400);
    if(!flags.statistics||path==='stat-context'&&!flags.reasoning)return res.json({enabled:false,flags});
    const query={id,q,page:Number(page),sort,method,status,a,b};
    const cacheable=['stat-overview','stat-catalog','stat-discovery'].includes(path);
    const key=cacheable?JSON.stringify([path,q,page,sort,method,status]):null;
    try{
      let cachedRead=key&&cached.get(key);
      if(!cachedRead||cachedRead.until<=Date.now()){
        cachedRead={until:Date.now()+10_000,promise:worker.read(path,query)};
        if(key){
          cached.delete(key);
          if(cached.size>=8)cached.delete(cached.keys().next().value);
          cached.set(key,cachedRead);
        }
      }
      const result=await cachedRead.promise;
      if(!result)return res.sendStatus(404);
      return res.json(result);
    }catch{
      if(key)cached.delete(key);
      res.status(503).json({error:'Odczyt statystyk chwilowo niedostępny.'});
    }
  };
  app.get('/api/statistics',(req,res)=>report(req,res,'stat-overview'));
  app.get('/api/statistics/pair',(req,res)=>report(req,res,'stat-pair'));
  app.get('/api/statistics/events',(req,res)=>report(req,res,'stat-events'));
  app.get('/api/statistics/exploratory',(req,res)=>report(req,res,'stat-exploratory'));
  app.get('/api/statistics/discovery',(req,res)=>report(req,res,'stat-discovery'));
  app.get('/api/statistics/catalog',(req,res)=>report(req,res,'stat-catalog'));
  app.get('/api/statistics/profile',(req,res)=>report(req,res,'stat-profile'));
  app.get('/api/statistics/history',(req,res)=>report(req,res,'stat-history'));
  app.get('/api/statistics/context',(req,res)=>report(req,res,'stat-context'));
}
