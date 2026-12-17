import {warningCoverage,ngaSource} from './navigation-warnings.mjs';
import {freightReading} from './freight-csv.mjs';
import {bottleneckReport,transitRoutes,transitSource} from './supply-bottlenecks.mjs';
import {aisData,aisCoverage,openWatersStatus} from './ais.mjs';
import {freight} from './maritime-sources.mjs';
import {liveMarkets} from './live-markets.mjs';
import {freshness,marketPolicy,portLayers} from './freshness.mjs';
import {instrument, snapshot as normalizeSnapshot} from './knowledge/normalization.mjs';
import {expirySQL} from './intelligence/alerts.mjs';
import {admission} from './boundaries.mjs';
import {relevance} from './intelligence/relevance.mjs';
import {ready,dataEngine} from './data/engine.mjs';
import {dataApi} from './data/api.mjs';
import express from 'express';
import compression from 'compression';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { DAY, openStore } from './store.mjs';
import { schedule } from './scheduler.mjs';
import { createAgent } from './intelligence/agent.mjs';
import { startKnowledge } from './knowledge/controller.mjs';
import { knowledgeApi } from './knowledge/api.mjs';
import { migrate,registerInputs,transaction } from './knowledge/storage.mjs';
import { intelligenceFlags,seriesId } from './statistics/policy.mjs';
import { migrateEventStudies } from './statistics/event-jobs.mjs';
import { migrateDiscovery } from './statistics/discovery.mjs';
import { migrateProspective } from './statistics/prospective.mjs';
import { migrateCatalog } from './statistics/catalog.mjs';
import { migrateStatistics } from './statistics/storage.mjs';
import { statisticsApi } from './statistics/api.mjs';
import { intelligenceApi,intelligenceLayer } from './intelligence/api.mjs';
import { sources,value } from './sources.mjs';
import { countries, countryInfrastructure, findPlaces, reference, world, layerFeatures, within } from './reference.mjs';
import { countryEconomy } from './expansion.mjs';
import { areaCounts, areaLayer, countryArea } from './situational.mjs';

const origin=new URL(process.env.GP_ORIGIN||'http://127.0.0.1:8793');
if (origin.protocol!=='https:' && origin.hostname!=='127.0.0.1') throw Error('GP_ORIGIN requires HTTPS');
const secure=origin.protocol==='https:';
const credential=JSON.parse(readFileSync(process.env.GP_CREDENTIAL||resolve(process.env.CREDENTIALS_DIRECTORY||'.','login.json'),'utf8'));
if (!/^[\da-f]{32}$/i.test(credential.salt)||!(/^[\da-f]{128}$/i.test(credential.hash))) throw Error('Invalid login credential');
const data=resolve(process.env.GP_DATA||'.gp-data');
mkdirSync(data,{recursive:true,mode:0o700});
const database=resolve(data,'globalpulse.sqlite');
const store=openStore(database);
const live=liveMarkets({enabled:process.env.GP_PAUSE_SOURCES!=='1'});
const agent=createAgent(store,{liveReadings:live.rows,auto:process.env.GP_PAUSE_INTELLIGENCE!=='1'});
const knowledgeEnabled=process.env.GP_PAUSE_KNOWLEDGE!=='1';
const flags=intelligenceFlags();
if(knowledgeEnabled)transaction(store.db,()=>{
  migrate(store.db);
  registerInputs(store.db);
  // Replay observations already saved by the initial supply-chain build.
  // The key used by quotes is capped at 40 characters. Preserve capture times.
  const freightPpi=freight[0],ppiSource='f-'+freightPpi.id.toLowerCase();
  store.db.prepare(`INSERT OR IGNORE INTO kg_inbox(kind,source_row,queued)
    SELECT 'quote',q.rowid,q.fetched FROM quotes q WHERE q.symbol=? AND q.source=?
      AND NOT EXISTS (SELECT 1 FROM kg_observations o WHERE o.target=? AND o.source=q.source
        AND o.metric='producer-price-index' AND o.period_start=q.ts AND o.current=1)`)
    .run(freightPpi.symbol.slice(0,40),ppiSource,'fred:'+freightPpi.id);
  if(flags.statistics)migrateStatistics(store.db);
  if(flags.dynamicCatalog)migrateCatalog(store.db);
  else store.db.exec('DROP TRIGGER IF EXISTS si_observation_insert; DROP TRIGGER IF EXISTS si_observation_delete');
  if(flags.advanced)migrateDiscovery(store.db);
  if(flags.prospective)migrateProspective(store.db);
  if(flags.eventStudy)migrateEventStudies(store.db);
});
if(knowledgeEnabled)ready(store);
const expansion=knowledgeEnabled?dataEngine(store,database):null;
const knowledge=startKnowledge(store,database,{enabled:knowledgeEnabled,statistics:flags.statistics});
const scheduler=process.env.GP_PAUSE_SOURCES==='1'?null:schedule(store,expansion,database);
const app=express();
app.disable('x-powered-by');
const cookie=secure?'__Host-gp':'gp';
const sessions=new Map();
const attempts=admission();
let deriving=0;
const ttl=12*3_600_000;
const hash=(token)=>createHash('sha256').update(token).digest('hex');
const derive=promisify(scrypt);
const dashboard=resolve('dist/index.html');
const headers=(req,res,next)=>{
  if (req.headers.host!==origin.host || (secure&&req.headers['x-forwarded-proto']!=='https')) return res.sendStatus(421);
  res.set({
    'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
    'X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-src https://www.youtube-nocookie.com; frame-ancestors 'none'"
  });
  if (secure) res.set('Strict-Transport-Security','max-age=31536000');
  next();
};
app.use(headers);
app.use(compression({threshold:2048}));
app.use('/api',express.json({limit:'4kb',strict:true}));
app.use((req,res,next)=>{
  if (req.method==='POST' && (req.get('origin')!==origin.origin || !req.is('application/json'))) return res.sendStatus(403);
  const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1);
  if (token&&/^[\da-f]{64}$/.test(token)) {
    req.sessionKey=hash(token);
    req.authorized=(sessions.get(req.sessionKey)||0)>Date.now();
  }
  next();
});
const cookieOptions={httpOnly:true,secure,sameSite:'strict',path:'/'};
app.get('/api/session',(req,res)=>res.json({ok:Boolean(req.authorized)}));
app.post('/api/login',async(req,res)=>{
  const now=Date.now();
  const known=hash(req.headers.cookie?.match(/(?:^|; *)gp-return=([a-f0-9]{64})(?:;|$)/)?.[1]||"");
  if (deriving>=3||!attempts.take(known,now)) return res.status(429).json({error:'Limit prób. Spróbuj ponownie za 15 minut.'});

  const password=req.body?.password;
  if (typeof password!=='string'||password.length<1||password.length>256) return res.status(400).json({error:'Nieprawidłowe hasło.'});
  deriving++;
  const actual=await derive(password,Buffer.from(credential.salt,'hex'),64).finally(()=>deriving--);
  if (!timingSafeEqual(actual,Buffer.from(credential.hash,'hex'))) return res.status(401).json({error:'Nieprawidłowe hasło.'});
  const hint=randomBytes(32).toString('hex');
  attempts.remember(hash(hint),now);
  res.cookie('gp-return',hint,{...cookieOptions,maxAge:7*86400000});
  for (const [id,expiry] of sessions) if (expiry<now||sessions.size>=32) sessions.delete(id);
  if (req.sessionKey) sessions.delete(req.sessionKey);
  const token=randomBytes(32).toString('hex');
  sessions.set(hash(token),now+ttl);
  res.cookie(cookie,token,{...cookieOptions,maxAge:ttl}).json({ok:true});
});
app.use('/api',(req,res,next)=>req.authorized?next():res.status(401).json({error:'Zaloguj się.'}));
intelligenceApi(app,agent);
knowledgeApi(app,store,knowledge);
statisticsApi(app,knowledge,flags);
if(expansion)dataApi(app,store,expansion,knowledge);
app.post('/api/logout',(req,res)=>{
  sessions.delete(req.sessionKey);
  res.clearCookie(cookie,cookieOptions).json({ok:true});
});
app.post('/api/refresh',(req,res)=>{
  void live.refresh();
  if (!scheduler?.refresh()) return res.status(429).json({error:'Aktualizacja trwa lub obowiązuje limit. Spróbuj za 2 minuty.'});
  res.status(202).json({ok:true});
});
const string=(v,n=100)=>typeof v==='string'?v.slice(0,n):'';
const iso=v=>/^[A-Z]{2}$/.test(v||'')?v:'';
function bbox(value) {
  const box=string(value,160).split(',').map(Number);
  return box.length===4&&box.every((v,i)=>Number.isFinite(v)&&Math.abs(v)<=(i%2?90:180))&&box[1]<=box[3]?box:undefined;
}
const allowedHours=[1,6,24,72,168,720,2160];
function filters(query) {
  const hours=allowedHours.includes(Number(query.hours))?Number(query.hours):24;
  const from=Date.parse(string(query.from,24)), to=Date.parse(string(query.to,24));
  return {
    since:Number.isFinite(from)?Math.max(Date.now()-90*DAY,from):Date.now()-hours*DAY/24,
    until:Number.isFinite(to)?to+DAY-1:undefined,cat:string(query.cat,500).split(',').filter(x=>/^[a-z]{2,20}$/.test(x)).slice(0,40),
    search:string(query.q),mode:query.mode==='map'?'map':'list',bbox:bbox(query.bbox),country:iso(query.country),publisher:iso(query.publisher),
    section:['news','geo','natural','tech','cyber','energy'].includes(query.section)?query.section:'',
    region:string(query.region,40),source:string(query.source,60),sort:string(query.sort,12),
    offset:Math.min(350_000,Math.max(0,Math.floor(Number(query.offset)||0)))
  };
}
function rankRows(rows){
  const settings=agent.settings();
  const ranks=new Map(rows.map(r=>[r,relevance(r,settings).rank]));
  return rows.sort((a,b)=>ranks.get(b)-ranks.get(a));
}
app.get('/api/events',(req,res)=>{
  const query=filters(req.query),zoom=Math.max(1,Math.min(10,Number(req.query.zoom)||2));
  const limit=query.mode==='map'?(zoom>=5?1501:zoom>=3?1051:701):51;
  const rows=store.events({...query,limit});
  const items=rows.slice(0,limit-1);
  if(query.mode==='map'&&query.cat.length!==1)rankRows(items);
  res.json({items,more:rows.length===limit});
});
app.get('/api/export',(req,res)=>{
  const query=filters(req.query);
  const rows=store.events({...query,offset:0,limit:1001}).slice(0,1000)
    .map(({key,source,cat,subcategory,title,url,ts,country,region,language,verification,sourceCount})=>
      ({key,source,cat,subcategory,title,url,date:new Date(ts).toISOString(),country,region,language,verification,sourceCount}));
  const format=req.query.format==='csv'?'csv':'json';
  res.attachment('globalpulse-events.'+format);
  if (format==='json') return res.json(rows);
  const fields=['key','source','cat','subcategory','title','url','date','country','region','language','verification','sourceCount'];
  const cell=value=>{ const x=String(value??''); return '"'+(/^[\s]*[=+@-]/.test(x)?"'":"")+x.replaceAll('"','""')+'"'; };
  res.type('text/csv').send([fields.join(','),...rows.map(row=>fields.map(k=>cell(row[k])).join(','))].join('\r\n'));
});
app.get('/api/catalog',(req,res)=>res.json({
  ...reference,countries:[...countries.values()].map(({code,name,region,center})=>({code,name,region,center}))
}));
app.get('/api/layer-counts',(req,res)=>res.json([
  ...store.layerStats(filters(req.query).since),
  ...['intel-events','intel-alerts'].map(id=>{const x=intelligenceLayer(agent,id,null,Number(req.query.hours));return {id,n:x.length,updated:Math.max(0,...x.map(p=>p.ts))};}),
  ...areaCounts(store),
  {id:'ais',n:aisData().length,updated:Math.max(0,...aisData().map(x=>x.ts)),reason:'Brak aktualnej próbki AIS o wystarczającej liczebności'}
]));
app.get('/api/layers/:name',(req,res)=>{
  const id=string(req.params.name,40),area=bbox(req.query.bbox);
  const zoom=Math.max(1,Math.min(12,Number(req.query.zoom)||1));
  const intelligence=intelligenceLayer(agent,id,area,Number(req.query.hours));
  if (intelligence) return res.json({snapshots:intelligence});
  const polygons=areaLayer(id,store,area);
  if (polygons) return res.json({features:polygons});
  if (id==='ais') return res.json({snapshots:aisData(area)});
  if (reference.layers.some(x=>x.id===id)) return res.json({features:layerFeatures(id,area,zoom)});
  if(id==='navigation-warnings'){
    const rows=store.snapshots(id),{stale}=warningCoverage([],rows,store.status(ngaSource),store.ngaBatch());
    return res.json({snapshots:rows.filter(x=>x.lat!==null&&within([x.lon,x.lat,x.lon,x.lat],area))
      .map(row=>stale?{...row,title:row.title+' · nieaktualne'}:row)});
  }
  res.json({snapshots:store.snapshots(id).filter(x=>x.lat!==null&&within([x.lon,x.lat,x.lon,x.lat],area)).slice(0,id==='port-activity'?1600:zoom<4?700:1500)});
});
function maritimeSignal(def,source,period){
  if(!knowledgeEnabled||!flags.statistics||!def||!Number.isFinite(period))return null;
  const id=seriesId({...def,target:def.entity.id,source});
  return store.db.prepare(`SELECT method FROM si_signals WHERE series=? AND period=? AND status='active'
    AND expires>? ORDER BY observed DESC LIMIT 1`).get(id,period)?.method??null;
}
function freightIndices() {
  return freight.map(index=>{
    const source='f-'+index.id.toLowerCase();
    const history=store.market(index.symbol.slice(0,40)).slice(-24);
    const reading=freightReading(index,history,store.status(source));
    return {...reading,signal:maritimeSignal(instrument(source,index.symbol),source,reading.at)};
  });
}
const openWatersConfig=openWatersStatus();
function aisReport(now=Date.now()){
  const disabled=store.disabled();
  const snapshots=store.snapshots('ais-area-sample');
  const providers=aisCoverage().map(p=>{
    const status=store.status(p.id);
    const open=p.id==='ais-openwaters'?openWatersConfig:null;
    const state=disabled.has(p.id)||open?.mode==='off'?'wyłączone':open&&!open.available?'wymaga tokenu':
      status?.error||(p.at?'aktualna próbka':status?.last?'brak świeżej próbki':'oczekiwanie');
    const samples=snapshots.filter(s=>s.source===p.id).map(({title,ts,value})=>({title,ts,value,
      stale:!!status?.error||now-ts>8*60_000}));
    return {...p,status:state,mode:open?.mode??null,fetched:status?.last??null,samples};
  });
  const at=Math.max(0,...providers.map(p=>p.at||0))||null;
  const fetched=Math.max(0,...providers.map(p=>p.fetched||0))||null;
  return {at,providers,freshness:freshness({at,fetched,now,cadence:240_000,policy:'trade'})};
}
app.get('/api/maritime/:layer',(req,res)=>{
  const layer=req.params.layer;
  if(layer==='bottlenecks'||layer==='bottleneck-status'){
    const report={...bottleneckReport(store.transitRows(),store.status(transitSource)),
      nga:warningCoverage(transitRoutes,store.snapshots('navigation-warnings'),store.status(ngaSource),store.ngaBatch())};
    if(layer==='bottleneck-status')return res.json({...report,ais:aisReport().providers.map(({label,status,at,mode})=>({label,status,at,mode})),
      freight:freightIndices().map(({id,at,freshness,error})=>({id,at,freshness,error}))});
    return res.json(report);
  }
  if(layer==='freight')return res.json({indices:freightIndices()});
  if(layer==='navigation-warnings'||layer==='disruptions'){
    const status=store.status(layer==='disruptions'?'port-disruptions':'nga-navigation');
    const warnings=layer==='navigation-warnings';
    const rows=warnings?store.snapshots(layer):store.events({since:Date.now()-90*DAY,cat:['maritime'],
      source:'port-disruptions',limit:80,offset:0}).map(x=>({...x,value:0,detail:[x.detail,x.summary].filter(Boolean).join(' · ')}));
    const query=string(req.query.q,80).toLowerCase();
    const nga=warnings?warningCoverage([],rows,status,store.ngaBatch()):null;
    const at=warnings?nga.asOf:rows[0]?.ts||null;
    const current=freshness({at,fetched:status?.last,error:status?.error,cadence:warnings?3*3_600_000:90*DAY,policy:'publication'});
    return res.json({rows:rows.filter(x=>!query||(x.title+' '+x.detail).toLowerCase().includes(query)).slice(0,80),at,
      nga,freshness:nga?.stale?{...current,state:'nieaktualne'}:current});
  }
  if(layer==='ais')return res.json({rows:aisData().slice(0,120),...aisReport()});
  if(!portLayers.includes(layer))return res.sendStatus(404);
  const {at,rows}=store.maritime(layer);
  const status=rows[0]?store.status(rows[0].source):store.status(layer==='chokepoints'?'portwatch':layer);
  const q=string(req.query.q,80).toLowerCase();
  const match=rows.filter(row=>!q||row.title.toLowerCase().includes(q));
  const key=string(req.query.key,80);
  const selected=key&&rows.find(row=>row.key===key);
  let history=[],signal=null;
  if(selected&&knowledgeEnabled){
    const definition=normalizeSnapshot(selected)[0];
    signal=maritimeSignal(definition,selected.source,at);
    if(definition)history=store.db.prepare(`SELECT period_start ts,value FROM kg_observations
      WHERE target=? AND metric=? AND source=? AND current=1 AND period_start<=? ORDER BY period_start DESC LIMIT 60`)
      .all(definition.entity.id,definition.metric,selected.source,at).reverse();
  }
  res.json({at,rows:match.slice(0,80),total:rows.length,aggregate:rows.length?rows.reduce((sum,row)=>sum+row.value,0):null,history,signal,freshness:freshness({
    at,fetched:status?.last,cadence:86400000,policy:'port',error:status?.error
  })});
});
app.get('/api/places',(req,res)=>res.json(findPlaces(string(req.query.q,60))));
app.get('/api/countries/:code',(req,res)=>{
  const code=iso(req.params.code),country=countries.get(code);
  if (!country) return res.sendStatus(404);
  const now=Date.now();
  res.json({country,...countryArea(code,store),...store.countryStats(code,now),infrastructure:countryInfrastructure(code),
    events:rankRows(store.events({country:code,since:now-30*DAY,cat:[],limit:180,offset:0})).slice(0,20)});
});
app.get('/api/countries/:code/economy',async(req,res)=>{
  const code=iso(req.params.code);
  if (!countries.has(code)) return res.sendStatus(404);
  res.json(await countryEconomy(code,value));
});
app.get('/api/market',(req,res)=>res.json(store.market(string(req.query.symbol,90))));
app.post('/api/sources/:id',(req,res)=>{
  if (!sources.some(x=>x.id===req.params.id)||typeof req.body?.disabled!=='boolean') return res.sendStatus(400);
  store.toggle(req.params.id,req.body.disabled);
  scheduler?.changed(req.params.id);
  res.json({ok:true});
});
app.get('/api/dashboard',(req,res)=>{
  const now=Date.now(),disabled=store.disabled();
  const perf=new Map(store.db.prepare('SELECT * FROM source_perf').all().map(row=>[row.id,row]));
  const status=sources.map(({id,name,interval,kind,country,region,cat,provider})=>{
    const row=store.status(id);
    return {...perf.get(id),id,name,last:row?.last??null,count:row?.count??0,error:row?.error??null,interval,kind,country,region,cat,provider,
      state:disabled.has(id)?'disabled':!row?'pending':row.error?'error':now-row.last>interval*2.5?'stale':'ok'};
  });
  const dash=store.dashboard(now),bySource=new Map(status.map(row=>[row.id,row]));
  const marketRows=dash.markets.map(row=>({...row,freshness:freshness({
    at:row.ts,fetched:bySource.get(row.source)?.last??row.fetched,now,error:bySource.get(row.source)?.error,
    access:!disabled.has(row.source),...marketPolicy(row.source,row.symbol)
  })}));
  const ks=knowledge.status(),as=agent.settings();
  const relevant=store.db.prepare(`SELECT count(*) n FROM intel_alerts WHERE level>=3 AND seen=0 AND archived=0 AND ${expirySQL}>?`).get(now).n;
  res.json({...dash,markets:marketRows,liveMarkets:live.rows(),command:{alerts:relevant,
    ai:!as.active?'Pauza':agent.router.status().automatic?'Aktywne':'Tryb reguł',
    knowledge:!ks.enabled?'Pauza':ks.error?'Błąd':ks.latest?.guard?.pause?'Wstrzymany':ks.ready?'Gotowy':'Start'},status,busy:scheduler?.active()??false,lastManual:scheduler?.lastManual()??0,
    version:process.env.GP_RELEASE||'dev',revision:'GlobalPulse v0.3.1.1 — Statistical Foundation'});
});
let cachedCoverage;
app.get('/api/coverage',(req,res)=>{
  const now=Date.now();
  if (!cachedCoverage||now-cachedCoverage.at>25_000) {
    const {bySource,...stats}=store.coverage(now);
    cachedCoverage={at:now,data:{...stats,storedBySource:Object.fromEntries(bySource),staticCount:reference.layers.reduce((n,x)=>n+x.count,0)}};
  }
  res.json(cachedCoverage.data);
});
app.use('/api',(req,res)=>res.sendStatus(404));
app.use('/assets',express.static(resolve('dist/assets'),{index:false,immutable:true,maxAge:'1y',setHeaders(res){res.setHeader('Cache-Control','public, max-age=31536000, immutable');}}));
app.get('/world.geojson',(req,res)=>req.authorized?(world?res.json(world):res.sendFile(resolve('dist/world.geojson'))):res.sendStatus(401));
app.get('/',(req,res)=>res.sendFile(dashboard));
app.use((req,res)=>res.sendStatus(404));
app.use((error,req,res,next)=>{
  if (res.headersSent) return next(error);
  if (!error.status) console.error('HTTP:',error.code||error.name);
  res.status(error.status||500).json({error:'Nie udało się wykonać żądania.'});
});
const port=Number(process.env.GP_PORT||8793);
const listener=app.listen(port,'127.0.0.1',()=>console.log('GlobalPulse listening on loopback',port));
listener.requestTimeout=15_000;
process.on('SIGTERM',()=>{
  live.stop();
  agent.stop();
  knowledge.stop();
  scheduler?.stop();
  listener.close(()=>process.exit(0));
});
