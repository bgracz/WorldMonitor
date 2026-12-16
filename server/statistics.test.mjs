import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {migrate} from './knowledge/storage.mjs';
import {migrateCatalog,openCatalog} from './statistics/catalog.mjs';
import {migrateStatistics} from './statistics/storage.mjs';
import {DAY,catalog,dimensions,intelligenceFlags,seriesId} from './statistics/policy.mjs';
import {historyReader,qualify} from './statistics/history.mjs';
import {analyzeSeries,baseline} from './statistics/methods.mjs';
import {statisticsEngine} from './statistics/engine.mjs';

const base=Date.UTC(2026,1,1);
const series=catalog.find(s=>s.source==='GIE ALSI');
const weekday=catalog.find(s=>s.source==='nbp-eur');

function setup(t){
  const db=new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  t.after(()=>db.close());
  migrate(db);
  migrateStatistics(db);
  return db;
}

test('Feature activation is opt-in and gated by prerequisites',()=>{
  assert.deepEqual(intelligenceFlags({GP_BRIEFING_V031:'1',GP_STATISTICS:'1'}),{statistics:true,reasoning:false,evidence:false,dynamicCatalog:false,advanced:false,prospective:false,studyProfile:'LONG-TERM',publication:false,statisticalEvidence:false,eventStudy:false,briefing:false});
  assert.equal(new Set(catalog.map(s=>s.id)).size,catalog.length);
  assert.notEqual(series.id,seriesId({...series,unit:'m³'}));
});

test('Migration is additive and idempotent on a populated knowledge schema',t=>{
  const db=setup(t);
  db.prepare('INSERT INTO kg_state VALUES (?,?)').run('cursor','42');
  db.prepare("INSERT INTO si_state VALUES('persist','target',1,'revision','v1','{}',NULL)").run();
  migrate(db);
  migrateStatistics(db);
  assert.equal(db.prepare('SELECT value FROM kg_state WHERE key=?').get('cursor').value,'42');
  assert.equal(db.prepare('SELECT count(*) n FROM si_state').get().n,1);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

function observations(db) {
  // Seed the existing graph using its real constraints, including evidence.
  const source=db.prepare('INSERT INTO kg_sources(id,label,kind,last_seen) VALUES(?,?,?,?)');
  source.run(series.source,'GIE ALSI','official',base);
  const entity=db.prepare(`INSERT INTO kg_entities(id,type,namespace,name,norm,status,confidence,first_seen,last_seen)
    VALUES(?, 'ECONOMIC_INDICATOR','test',?,?,'active',90,?,?)`);
  entity.run(series.target,series.target,series.target,base,base);
  const proof=db.prepare(`INSERT INTO kg_evidence(id,source,origin,fingerprint,title,excerpt,kind,quality,published_at,indexed_at,precision,version)
    VALUES(?,?,'gie',?,'Pomiar','Odczyt','observation',90,?,?,'day','test')`);
  const insert=db.prepare(`INSERT INTO kg_observations(id,target,source,metric,unit,currency,frequency,value,period_start,
    period_end,fetched_at,available_at,indexed_at,evidence,quality,version,current,supersedes)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,'official','test',?,?)`);
  return function observation(id,{value,indexed,fetched=0,available=0,published=null,unit=series.unit,period=0,current=1,previous=null}){
    entity.run(id,id,id,base,base);
    proof.run('proof:'+id,series.source,id,published===null?null:base+published*DAY,base+indexed*DAY);
    insert.run(id,...dimensions.map(k=>k==='unit'?unit:series[k]),value,
      base+period*DAY,base+(period+1)*DAY,base+fetched*DAY,available===null?null:base+available*DAY,
      base+indexed*DAY,'proof:'+id,current,previous);
  };
}
test('Historical read fences all clocks and uses the latest eligible revision per exact series',t=>{
  const db=setup(t),observation=observations(db);
  observation('old',{value:0,indexed:1,current:0});
  observation('late',{value:4,indexed:1,fetched:3,available:1,previous:'old'});
  observation('correction',{value:5,indexed:4,fetched:4,available:4,published:5,previous:'late'});
  observation('other-unit',{value:500,indexed:1,unit:'m³/day'});
  observation('future-available',{value:8,indexed:1,period:1,available:7});
  observation('inferred',{value:3,indexed:6,period:3,available:null});
  const read=historyReader(db);
  assert.deepEqual(read(series,base+2*DAY).map(x=>x.value),[0]);
  assert.deepEqual(read(series,base+4*DAY).map(x=>x.value),[4]);
  assert.deepEqual(read(series,base+5*DAY).map(x=>x.value),[5]);
  assert.deepEqual(read(series,base+7*DAY).map(x=>x.value),[5,8,3]);
  assert.equal(read(series,base+7*DAY)[0].versions,3);
  assert.equal(read(series,base+8*DAY,base+3*DAY)[0].id,'inferred');
});

const points=(days)=>days.map((n,i)=>({period_start:base+n*DAY,period_end:base+(n+1)*DAY,value:i,versions:1,available_at:base+(n+1)*DAY}));
const consecutive=Array.from({length:36},(_,i)=>i);
test('Readiness preserves missing periods, zeroes, holidays and short or irregular series',()=>{
  const ready=qualify(series,points(consecutive),base+36*DAY);
  assert.equal(ready.status,'READY');
  assert.equal(ready.count,36);
  assert.equal(qualify(series,points(consecutive.slice(0,17)),base+36*DAY).status,'INSUFFICIENT_HISTORY');
  const gaps=qualify(series,points(consecutive.filter(i=>i%4!==0)),base+36*DAY);
  assert.equal(gaps.status,'DATA_QUALITY_ISSUE');
  assert.ok(gaps.missing>0);
  assert.equal(qualify(series,points([...consecutive,35]),base+36*DAY).status,'DATA_QUALITY_ISSUE');
  const trading=Array.from({length:55},(_,n)=>n).filter(n=>n%7>0&&n%7<6&&n!==10);
  const fixing=qualify(weekday,points(trading),base+55*DAY);
  assert.equal(fixing.status,'LIMITED');
  assert.equal(fixing.missing,1);
  assert.equal(qualify({...series,frequency:'irregular'},[],base).status,'UNSUPPORTED');
});

test('Baseline formulas, previous-window EWMA, trend, changes and sparse samples',()=>{
  assert.deepEqual(baseline([1,2,3].map(value=>({value})),4),
    {mean:2,median:2,stddev:1,mad:1,z:2,robustZ:2/1.4826});
  const ordered=points(consecutive);
  const result=analyzeSeries(series,ordered,qualify(series,ordered,base+36*DAY),base+36*DAY);
  assert.equal(result.value,35);
  assert.ok(Math.abs(result.baseline.mean-19.5)<1e-12);
  assert.ok(Math.abs(result.trend.slopePerDay-1)<1e-12);
  assert.ok(result.trend.rSquared>.999);
  assert.equal(result.change.absolute,1);
  assert.equal(result.momentum.absolute,5);
  assert.ok(result.ewma.value<result.value);
  const previousZero=ordered.map((p,i)=>i===34?{...p,value:0}:p);
  assert.equal(analyzeSeries(series,previousZero,qualify(series,previousZero,base+36*DAY),base+36*DAY).change.percent,null);
  const fixed=ordered.map(p=>({...p,value:0}));
  assert.equal(analyzeSeries(series,fixed,qualify(series,fixed,base+36*DAY),base+36*DAY).signal,null);
  assert.equal(analyzeSeries(series,ordered.slice(0,12),qualify(series,ordered.slice(0,12),base+36*DAY),base+36*DAY),null);
});

test('Signal registry is stable across restart, detects a new revision and suppresses superseded signals',t=>{
  const db=setup(t),put=observations(db);
  for(let i=0;i<35;i++)put('past:'+i,{period:i,indexed:i+1,value:i%5,available:i+1});
  put('spike',{period:35,indexed:36,value:40,available:36,current:0});
  assert.equal(statisticsEngine(db,{series:[series]}).tick(base+36*DAY),1);
  const history=()=>db.prepare('SELECT id,status FROM si_signals').all();
  assert.equal(history()[0].status,'active');
  const id=history()[0].id;
  assert.equal(statisticsEngine(db,{series:[series]}).tick(base+36*DAY+30000),0);
  assert.equal(history().length,1);
  put('corrected',{period:35,indexed:37,fetched:37,value:2,available:37,previous:'spike'});
  assert.equal(statisticsEngine(db,{series:[series]}).tick(base+37*DAY),1);
  assert.deepEqual({...history()[0]},{id,status:'superseded'});
  assert.equal(JSON.parse(db.prepare('SELECT result FROM si_state').get().result).value,2);
});

test('Dynamic catalog resumes historical scans, coalesces new revisions and keeps source dimensions',t=>{
  const db=setup(t),put=observations(db);
  put('historical',{value:1,indexed:1,unit:'m³'});
  migrateCatalog(db);migrateCatalog(db);
  const at=base+2*DAY;
  assert.equal(openCatalog(db).discover(at),true);
  assert.equal(openCatalog(db).discover(at),false);
  put('new',{value:2,indexed:2});
  put('next',{value:3,indexed:2,period:1});
  assert.equal(db.prepare('SELECT count(*) n FROM si_dirty').get().n,1);
  assert.equal(openCatalog(db).refresh(at),true);
  assert.equal(db.prepare('SELECT count(*) n FROM si_catalog').get().n,2);
  assert.ok(db.prepare('SELECT 1 FROM si_catalog WHERE series=?').get(series.id));
  const engine=statisticsEngine(db,{dynamic:true});
  for(let i=0;i<5;i++)engine.tick(at+i*16000);
  const profile=JSON.parse(db.prepare('SELECT profile FROM si_state WHERE series=?').get(series.id).profile);
  assert.equal(profile.qualification.methods.trend.status,'INSUFFICIENT_HISTORY');
  assert.equal(profile.qualification.uniquePeriods,2);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('NYSE early closes remain sessions and verified holidays are not missing observations',async()=>{
  const {nysePublicationDay}=await import('./freshness.mjs');
  assert.equal(nysePublicationDay(Date.UTC(2026,10,26)),false);
  assert.equal(nysePublicationDay(Date.UTC(2026,10,27)),true);
  assert.equal(nysePublicationDay(Date.UTC(2025,10,27)),null);
  const from=Date.UTC(2026,10,1);
  const rows=Array.from({length:50},(_,i)=>from+i*DAY).filter(nysePublicationDay)
    .map(t=>({period_start:t,period_end:t+DAY,value:0,available_at:t+DAY}));
  assert.equal(qualify({...weekday,calendar:'nyse'},rows,rows.at(-1).period_end).missing,0);
});

test('Authenticated statistics route delegates to bounded worker reads, including catalog filters',async()=>{
  const {statisticsApi}=await import('./statistics/api.mjs');
  const handlers=new Map(),reads=[];
  statisticsApi({get:(name,fn)=>handlers.set(name,fn)},{read:async(...a)=>{reads.push(a);return {ok:true};}},
    {statistics:true,dynamicCatalog:true,reasoning:true});
  const res={json:value=>value,sendStatus:code=>code,status:()=>res};
  assert.deepEqual(await handlers.get('/api/statistics')({query:{}},res),{ok:true});
  const catalog=handlers.get('/api/statistics/catalog');
  assert.equal(await catalog({query:{sort:'invalid'}},res),400);
  assert.equal(await catalog({query:{page:'2000'}},res),400);
  const filter={query:{sort:'coverage',method:'trend',status:'READY'}};
  assert.deepEqual(await Promise.all([catalog(filter,res),catalog(filter,res)]),[{ok:true},{ok:true}]);
  const pair=handlers.get('/api/statistics/pair');
  const a='series:'+'a'.repeat(32),b='series:'+'b'.repeat(32),id='c'.repeat(64);
  assert.equal(await pair({query:{id,a:b,b:a}},res),400);
  assert.deepEqual(await pair({query:{id,a,b}},res),{ok:true});
  assert.equal(reads.length,3);
  assert.equal(reads[2][0],'stat-pair');
  assert.equal(reads[1][1].sort,'coverage');
});

test('Catalog facets track revised method outcomes and survive migration and restart',async t=>{
  const {catalogProfileFacets}=await import('./statistics/catalog.mjs');
  const {statisticalRead}=await import('./statistics/api.mjs');
  const db=setup(t),put=observations(db);
  put('facet-example',{value:1,indexed:1});
  migrateCatalog(db);
  const at=base+2*DAY;
  assert.equal(openCatalog(db).discover(at),true);
  const apply=catalogProfileFacets(db);
  apply(series.id,{trend:'READY'});
  apply(series.id,{trend:'READY'});
  migrateCatalog(db);
  catalogProfileFacets(db)(series.id,{trend:'STALE'});
  const data=statisticalRead(db,'stat-catalog',{}, {statistics:true,dynamicCatalog:true},at);
  assert.equal(data.total,1);
  assert.equal(data.sources,1);
  assert.equal(data.assessed,1);
  assert.deepEqual(data.decisions.map(row=>({...row})),[{method:'trend',status:'STALE',n:1}]);
  assert.equal(data.growth[0].n,1);
});

test('NBP publication calendars migrate existing IDs and distinguish holidays from missing fixings',async t=>{
  const {nbpPublicationDay}=await import('./freshness.mjs');
  const {exploreHistory}=await import('./statistics/exploratory.mjs');
  const {seriesDefinition}=await import('./statistics/catalog.mjs');
  const db=setup(t);
  const a=catalog.find(row=>row.source==='nbp-eur'), b=catalog.find(row=>row.source==='nbp-usd');
  migrateCatalog(db);
  const legacy=JSON.stringify({...a,calendar:'market-unverified'});
  db.prepare('INSERT INTO si_catalog VALUES(?,?,?,?,?)').run(a.id,'a',legacy,5,50);
  db.prepare('INSERT INTO si_state VALUES(?,?,?,?,?,?,?)').run(a.id,a.target,5,'previous',legacy,'{}',null);
  migrateCatalog(db);
  migrateCatalog(db);
  const config=db.prepare('SELECT series,configuration,due FROM si_catalog').get();
  assert.equal(config.series,a.id);
  assert.equal(config.due,0);
  assert.equal(JSON.parse(config.configuration).calendar,'nbp-a');
  const state=db.prepare('SELECT revision,configuration FROM si_state').get();
  assert.equal(state.revision,null);
  assert.equal(JSON.parse(state.configuration).calendar,'nbp-a');
  assert.equal(seriesDefinition(dimensions.map(k=>a[k]),{type:'MARKET_INSTRUMENT'}).calendar,'nbp-a');

  assert.equal(nbpPublicationDay(Date.UTC(2026,3,6)),false);
  assert.equal(nbpPublicationDay(Date.UTC(2026,11,24)),false);
  assert.equal(nbpPublicationDay(Date.UTC(2028,0,2)),null);
  const rows=[];
  for(let day=Date.UTC(2026,2,16);day<=Date.UTC(2026,4,8);day+=DAY){
    if(nbpPublicationDay(day))rows.push({period_start:day,period_end:day+DAY,evidence:String(day),value:4+.001*rows.length});
  }
  const profile=qualify(a,rows,rows.at(-1).period_end);
  assert.equal(profile.missing,0);
  assert.equal(profile.completeness,1);
  const defs=[{...a,semantic:true},{...b,semantic:true}];
  const full=exploreHistory(defs,[rows,rows]);
  assert.equal(full.reason,null);
  assert.equal(full.tests[0].n,rows.length-1);
  assert.deepEqual(full.transformations,['log-return','log-return']);
  const missing=rows.filter(row=>row.period_start!==Date.UTC(2026,3,7));
  assert.equal(qualify(a,missing,rows.at(-1).period_end).missing,1);
  assert.equal(exploreHistory(defs,[rows,missing]).tests[0].n,rows.length-3);
});

test('Event Study qualification reports the number of periods needed by the joint version',async()=>{
  const {methodQualifications}=await import('./statistics/history.mjs');
  const {eventJointTrainingPeriods}=await import('./statistics/event-study.mjs');
  const definition={target:'coinbase:ETH/USD',calendar:'daily',frequency:'daily',unit:'USD',freshDays:8};
  const rows=Array.from({length:136},(_,i)=>({period_start:base+i*DAY,period_end:base+(i+1)*DAY,value:i}));
  const status=methodQualifications(definition,{status:'READY',issues:[],methods:[]},rows,rows.at(-1).period_end).methods.eventStudy;
  assert.equal(status.status,'INSUFFICIENT_HISTORY');
  assert.match(status.reason,new RegExp(String(eventJointTrainingPeriods)));
});

test('NBP anomaly permits a holiday but refuses an unobserved recent fixing',async()=>{
  const {nbpPublicationDay}=await import('./freshness.mjs');
  const definition=catalog.find(row=>row.source==='nbp-eur');
  const rows=[];
  const observed=Date.UTC(2026,5,5);
  for(let day=observed-60*DAY;day<=observed;day+=DAY){
    if(nbpPublicationDay(day))rows.push({period_start:day,period_end:day+DAY,evidence:String(day),
      value:day===observed?8:4+(rows.length%7)*.001});
  }
  const until=observed+DAY;
  assert.ok(analyzeSeries(definition,rows,qualify(definition,rows,until),until).signal);
  const gap=rows.filter(row=>row.period_start!==Date.UTC(2026,5,3));
  assert.equal(analyzeSeries(definition,gap,qualify(definition,gap,until),until).signal,null);
});
