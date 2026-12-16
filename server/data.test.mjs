import test from 'node:test';
import assert from 'node:assert/strict';
import {openStore} from './store.mjs';
import {initIntelligence} from './intelligence/storage.mjs';
import {migrate,transaction} from './knowledge/storage.mjs';
import {knowledgeScheduler} from './knowledge/scheduler.mjs';
import {iso,day,point} from './data/public.mjs';
import {stage} from './data/store.mjs';
import {ready,jobs,span,dataEngine,archiveFeatureJobs} from './data/engine.mjs';
import {summary} from './data/api.mjs';
import {compare,readList} from './data/lists.mjs';
import {picks} from './data/context.mjs';
import {indicators} from './intelligence/briefing.mjs';
import {tradePeriods} from './data/licensed.mjs';
const get=id=>jobs.find(x=>x.id===id),date='2026-03-29';
const parse=(j,d)=>j.parse(j,d);
test('Eurostat JSON-stat · zero, flag, missing, unit and date',()=>{
 const j=jobs[0],dims={...j.filters,geo:'PL',time:'2026-01'};
 const d={id:Object.keys(dims),dimension:Object.fromEntries(Object.entries(dims).map(([k,v])=>[k,{category:{index:{[v]:0}}}])),size:Object.keys(dims).map(()=>1),value:{0:0},status:{0:'p'}};
 assert.equal(parse(j,d)[0].value,0);assert.equal(parse(j,d)[0].quality,'p');
 d.value={};assert.equal(parse(j,d).length,0);
 d.dimension.unit.category.index={USD:0};assert.throws(()=>parse(j,d));
 assert.throws(()=>point(j,'2026-02-29','x',1,'kg','EU'));
});
test('NY Fed CSV latest vintage only',()=>{
 const j=get('gscpi');
 const r=parse(j,'Date,1/1/2025,2/1/2025\n31-Dec-24,2,-0.5\n31-Jan-25,0,#N/A');
 assert.equal(r.length,1);assert.equal(r[0].value,-.5);assert.equal(iso(r[0].ts),'2024-12-01');
 assert.throws(()=>parse(j,'<html>'));
});
test('ERA5 HDD18, CDD18, no temperature, wrong units',()=>{
 const j=jobs.find(x=>x.city),daily_units={temperature_2m_mean:'°C',temperature_2m_min:'°C',temperature_2m_max:'°C',precipitation_sum:'mm',wind_speed_10m_max:'km/h',shortwave_radiation_sum:'MJ/m²'};
 const daily={time:[date],...Object.fromEntries(Object.keys(daily_units).map(k=>[k,[0]]))};
 const r=parse(j,{daily,daily_units});assert.equal(r.at(-2).value,18);assert.equal(r.at(-1).value,0);
 daily.temperature_2m_mean=[null];assert.equal(parse(j,{daily,daily_units}).length,6);
 daily_units.precipitation_sum='in';assert.throws(()=>parse(j,{daily,daily_units}));
});
test('PortWatch real ID and partial page',()=>{
 const j=get('Daily_Chokepoints_Data'),d={features:[{attributes:{date,portid:'chokepoint1',n_total:8,n_tanker:0,n_container:1}}]};
 assert.equal(parse(j,d)[0].geo,'Suez');assert.throws(()=>parse(j,{...d,exceededTransferLimit:true}));
});
test('EIA weekly ending on provider date',()=>{
 const j=get('petroleum/stoc/wstk'),r={series:'WCESTUS1',value:'10',period:'2026-04-03',units:'MBBL'},d={response:{data:[r]}};
 assert.equal(iso(parse(j,d)[0].end),'2026-04-04');r.units='BCF';assert.throws(()=>parse(j,d));
});
test('GIE injections and LNG inventory are distinct',()=>{
 const d={data:[{gasDayStart:date,full:'40',injection:0,lngInventory:{energy:'123'}}]};
 assert.equal(parse(get('agsiPL'),d)[1].value,0);assert.equal(parse(get('alsiPL'),d)[0].unit,'GWh');
});
test('ENTSO-E 15 and 60 minute resolution, UTC day on both DST transitions',()=>{
 for(const a of [date,'2026-10-25']){
 const xml=`<doc><type>A65</type><TimeSeries><quantity_Measure_Unit.name>MAW</quantity_Measure_Unit.name><curveType>A03</curveType>${[15,60].map((n,i)=>`<Period><timeInterval><start>${a}T${i?'12':'00'}:00Z</start><end>${i?iso(Date.parse(a)+day)+'T00':a+'T12'}:00Z</end></timeInterval><resolution>PT${n}M</resolution><Point><position>1</position><quantity>2</quantity></Point></Period>`).join('')}</TimeSeries></doc>`;
 const j=get('A65PL');assert.equal(j.parse(j,xml,a,a)[0].value,48);
 assert.throws(()=>j.parse(j,'<!DOCTYPE x>'+xml,a,a));assert.throws(()=>j.parse(j,xml.replace('MAW','MWH'),a,a));
 }
});
const comtradePeriod=['2026-01-01','2026-02-01'];
const comtradeRow={
 typeCode:'C',freqCode:'M',reporterCode:616,partnerCode:0,partner2Code:0,customsCode:'C00',motCode:0,mosCode:'0',
 flowCode:'M',cmdCode:'2709',classificationCode:'H6',classificationSearchCode:'HS',isOriginalClassification:true,
 period:'202601',isReported:false,isAggregate:true,primaryValue:12,netWgt:4,isNetWgtEstimated:true,qty:0,qtyUnitCode:-1
};
const comtradeBody=(...data)=>({count:data.length,data,error:''});
const parseTrade=(...rows)=>get('HS616M').parse(get('HS616M'),comtradeBody(...rows),...comtradePeriod);
test('Comtrade keeps officially published aggregates with their provenance and distinct estimated weight',()=>{
 const result=parseTrade(comtradeRow,{...comtradeRow,cmdCode:'8541',qty:3,qtyUnitCode:5,qtyUnitAbbr:'u',isQtyEstimated:false});
 assert.equal(result.partial,null);
 assert.deepEqual(result.rows.slice(0,2).map(x=>[x.value,x.unit,x.quality]),[
  [12,'USD','agregat UN Comtrade'],[4,'kg','agregat UN Comtrade · estimate']
 ]);
 assert.equal(result.rows.at(-1).unit,'u');
 const reported=parseTrade({...comtradeRow,isReported:true,isAggregate:false,primaryValue:0,netWgt:0});
 assert.deepEqual(reported.rows.map(x=>[x.value,x.quality]),[[0,'reported']]);
});
test('Comtrade validates periods, actual dimensions, original HS version and rejects ambiguous duplicates individually',()=>{
 const result=parseTrade(
  comtradeRow,{...comtradeRow,primaryValue:13},
  {...comtradeRow,cmdCode:'87',period:'202613'},{...comtradeRow,cmdCode:'84',partner2Code:156},
  {...comtradeRow,cmdCode:'10',isOriginalClassification:false},{...comtradeRow,cmdCode:'27',classificationCode:'HS'},
  {...comtradeRow,cmdCode:'72',netWgt:-5},{...comtradeRow,cmdCode:'8542',isAggregate:false},
  {...comtradeRow,cmdCode:'74',qty:7,qtyUnitCode:7,qtyUnitAbbr:'u'}
 );
 assert.match(result.partial,/sprzeczny duplikat/);
 assert.match(result.partial,/okres poza zakresem/);
 assert.match(result.partial,/wymiary poza zakresem/);
 assert.match(result.partial,/nieznana klasyfikacja/);
 assert.match(result.partial,/niepoprawna wartość/);
 assert.match(result.note,/konwersja HS/);
 assert.match(result.note,/pochodzenia/);
 assert.match(result.note,/jednostki/);
 assert.deepEqual(result.rows.map(x=>x.dimensions.code+' '+x.unit),['2709 kg','72 USD','74 USD','74 kg']);
});
test('Comtrade rejects truncated pages and bad provider counts, accepts explicitly empty responses',()=>{
 const j=get('HS616M');
 assert.throws(()=>j.parse(j,comtradeBody(...Array(500).fill(comtradeRow)),...comtradePeriod),/limit 500/);
 assert.throws(()=>j.parse(j,{...comtradeBody(comtradeRow),count:2},...comtradePeriod),/licznik/);
 assert.throws(()=>j.parse(j,{...comtradeBody(comtradeRow),error:'possibly sensitive'},...comtradePeriod),/błąd w treści/);
 assert.match(parseTrade().note,/Brak rekordów/);
 const params=new URL(j.request('2026-01-27','2026-05-26','fixture')[0]).searchParams;
 assert.deepEqual(tradePeriods(j,'2026-01-27','2026-05-26'),['202601','202602','202603','202604','202605']);
 assert.equal(params.get('period'),'202601,202602,202603,202604,202605');
 assert.equal(params.get('maxRecords'),'500');
 assert.ok(params.get('period').split(',').length*params.get('partnerCode').split(',').length*
  params.get('cmdCode').split(',').length*params.get('flowCode').split(',').length<500);
});
test('Comtrade stages valid subset with no cursor advance and respects 80 requests after restart',async t=>{
 const store=openStore(':memory:');const {db}=store;initIntelligence(db);migrate(db);ready(store);
 const key=process.env.GP_COMTRADE_API_KEY;
 process.env.GP_COMTRADE_API_KEY='fixture-only-key';
 const fetch=globalThis.fetch;
 t.after(()=>{
  globalThis.fetch=fetch;
  if(key===undefined)delete process.env.GP_COMTRADE_API_KEY;
  else process.env.GP_COMTRADE_API_KEY=key;
  store.close();
 });
 const at=Date.now(),cursor=at-180*day;
 db.exec("UPDATE dx_jobs SET paused=1 WHERE id!='HS616M'");
 db.prepare("UPDATE dx_jobs SET anchor=?,cursor=?,success=? WHERE id='HS616M'").run(at-2*day,cursor,at-2*day);
 db.prepare("INSERT INTO dx_usage VALUES('UN Comtrade',?,79)").run(iso(at));
 globalThis.fetch=async url=>{
  const period=new URL(url).searchParams.get('period').split(',')[0];
  return Response.json(comtradeBody({...comtradeRow,period},{...comtradeRow,period,partner2Code:156}));
 };
 const [job]=dataEngine(store,':memory:').offer(at);
 assert.ok(job);
 await job.runData();
 const state=db.prepare("SELECT * FROM dx_jobs WHERE id='HS616M'").get();
 assert.match(state.error,/część odrzucona/);
 assert.equal(state.success,at-2*day);assert.equal(state.cursor,cursor);
 assert.equal(db.prepare('SELECT count(*) n FROM dx_pending').get().n,2);
 assert.equal(db.prepare("SELECT n FROM dx_usage WHERE source='UN Comtrade'").get().n,80);
 db.exec("UPDATE dx_jobs SET due=0 WHERE id='HS616M'");
 assert.equal(dataEngine(store,':memory:').offer(at).length,0);
});
test('OFAC bounded CSV and baseline, no deletion from incomplete list',async()=>{
 const rows=await readList(get('ofac'),[Buffer.from('1,"A, B",-0- ,CUBA,,,,,,,,\n')]);
 assert.equal(rows[0][1],'A, B');assert.deepEqual(compare(new Map(),rows,1),[]);
 const prev=new Map([['1',rows[0]]]);assert.deepEqual(compare(prev,rows,1),[]);
 assert.deepEqual(compare(prev,[['2','Corp','ABC','x']],1).map(x=>x[0]),['dodano','usunięto']);
 assert.throws(()=>compare(prev,[],1));assert.throws(()=>compare(prev,[...rows,...rows],1));
});
test('EU enterprise only and no entities',async()=>{
 const rows=await readList(get('eu'),[Buffer.from('<export xmlns="urn:test"><sanctionEntity logicalId="15"><subjectType code="enterprise"/><regulation programme="ABC"/><nameAlias wholeName="Corp"/></sanctionEntity></export>')]);
 assert.equal(rows[0][2],'ABC');await assert.rejects(readList(get('eu'),[Buffer.from('<!DOCTYPE root><root/>')]));
});
test('atomic inbox, worker restart, repeat, reverted revision, proofs, no future context',()=>{
 const store=openStore(':memory:'),{db}=store;initIntelligence(db);migrate(db);ready(store);
 const j=get('gscpi'),now=Date.now(),a=iso(now-day*40).slice(0,7)+'-01';
 const emit=(v,n)=>transaction(db,()=>stage(db,j,[point(j,a,'GSCPI',v,'σ','Global',{},'source','monthly')],now+n));
 const run=n=>knowledgeScheduler(db,':memory:').live(10,now+n);
 emit(0,0);ready(store);run(1);assert.equal(emit(0,2),0);emit(-1,3);run(4);emit(0,5);run(6);
 const s=summary(db).data[0];assert.equal(s.n,3);assert.equal(s.periods,1);assert.equal(s.value,0);
 assert.equal(picks(db,now-1).length,0);
 assert.equal(indicators(db,now+7,false,picks(db,now+7))[0].value,0);
 assert.deepEqual(db.prepare('pragma foreign_key_check').all(),[]);
 assert.equal(db.prepare("select count(*) n from kg_relations where type='OBSERVED_FOR'").get().n,3);
 store.close();
});
test('backfill checkpoint and independent daily rolling window',()=>{
 const j=get('Daily_Ports_Data'),now=Date.parse(date);
 const r=span(j,{},now,false),state={anchor:r.anchor,cursor:r.next};
 assert.equal(span(j,state,now+day,true).to,iso(Date.parse(r.from)-day));
 assert.equal(span(j,state,now+day,false).to,date);
});
test('EIA WPSR weekly stocks only, quoted description, no rolling average',()=>{
 const j=get('psw02.2');
 const csv='Release_Date,Date,Description,Sourcekey,Frequency,Value,Units,Suppression_Flag\n2026-12-09,2026-12-04,"Cushing, OK",W_EPC0_SAX_YCUOK_MBBL,Weekly,24491.0,thousand barrels,';
 const [row]=parse(j,csv);
 assert.equal(row.value,24491);
 assert.equal(row.published,Date.parse('2026-12-09'));
 assert.equal(row.publicationPrecision,'day');
 assert.notEqual(row.ts,row.published);
 assert.throws(()=>parse(j,csv.replace('Weekly','4-Week')));
});
test('WPSR publication date is versioned without making an observation available before fetching',()=>{
 const store=openStore(':memory:'),{db}=store;initIntelligence(db);migrate(db);ready(store);
 try{
  const j=get('psw02.2'),csv='Release_Date,Date,Description,Sourcekey,Frequency,Value,Units,Suppression_Flag\n2026-12-09,2026-12-04,"Cushing, OK",W_EPC0_SAX_YCUOK_MBBL,Weekly,24491.0,thousand barrels,';
  const [reading]=parse(j,csv),t0=Date.parse('2026-12-10T12:00Z'),t1=t0+day;
  const worker=knowledgeScheduler(db,':memory:');
  transaction(db,()=>stage(db,j,[{...reading,published:undefined,publicationPrecision:undefined}],t0));
  worker.live(10,t0);
  transaction(db,()=>stage(db,j,[reading],t1));
  worker.live(10,t1);
  const versions=db.prepare(`SELECT o.period_start,o.available_at,o.indexed_at,o.current,e.published_at,e.precision
    FROM kg_observations o JOIN kg_evidence e ON e.id=o.evidence ORDER BY o.indexed_at`).all();
  assert.equal(versions.length,2);
  assert.equal(versions[0].published_at,null);
  assert.equal(versions[0].available_at,t0);
  assert.equal(versions[1].published_at,Date.parse('2026-12-09'));
  assert.equal(versions[1].available_at,t1);
  assert.equal(versions[1].indexed_at,t1);
  assert.equal(versions[1].precision,'publication-date');
  assert.equal(transaction(db,()=>stage(db,j,[reading],t1+day)),0);
 }finally{store.close();}
});
test('list removal needs two valid downloads, reappearance cancels pending removal',()=>{
 const store=openStore(':memory:'),{db}=store;initIntelligence(db);migrate(db);ready(store);
 const job={...get('ofac'),min:1},a=['1','First','P','xyz','','',''],b=['2','Second','Q','abc','','',''];
 const submit=rows=>transaction(db,()=>stage(db,job,rows,Date.now()));
 submit([a,b]);submit([a]);submit([a,b]);submit([a]);
 assert.equal(summary(db).changes.length,0);submit([a]);assert.equal(summary(db).changes[0].kind,'usunięto');
 knowledgeScheduler(db,':memory:').live(10,Date.now());assert.equal(db.prepare("select count(*) n from kg_relations where type='MENTIONED_IN'").get().n,2);
 store.close();
});
test('failed request, Retry-After, timeout, paused source, no key disclosure',async t=>{
 const store=openStore(':memory:');initIntelligence(store.db);migrate(store.db);ready(store);
 const {dataEngine}=await import('./data/engine.mjs');
 const engine=dataEngine(store,':memory:');
 store.db.exec("UPDATE dx_jobs SET paused=1 WHERE id!='gscpi'");
 const state=()=>store.db.prepare("select * from dx_jobs where id='gscpi'").get();
 const orig=globalThis.fetch;t.after(()=>{globalThis.fetch=orig;store.close();});
 globalThis.fetch=async()=>new Response('private',{status:429,headers:{'retry-after':'900'}});
 const one=engine.offer(Date.now())[0];
 if(!one)return t.skip('resource guard');
 await one.runData();assert.equal(state().error,'HTTP 429');assert.ok(state().due>Date.now()+890000);
 assert.equal(engine.offer(Date.now()).length,0);
 globalThis.fetch=async()=>{throw new DOMException('private','TimeoutError');};
 await engine.offer(Date.now()+910000)[0].runData();assert.equal(state().error,'Timeout');
 store.db.exec('UPDATE dx_jobs SET paused=1');assert.equal(engine.offer(Date.now()+9000000).length,0);
});

test('Treasury nominal debt: official source, exact periods and full graph, statistics and Analyst path',async()=>{
 const j=get('treasury-debt-to-penny'),at=Date.UTC(2026,11,14,10),store=openStore(':memory:');
 try{
  const {db}=store;
  initIntelligence(db);migrate(db);ready(store);
  const fields={record_date:'DATE',debt_held_public_amt:'CURRENCY',tot_pub_debt_out_amt:'CURRENCY'};
  const data=Array.from({length:64},(_,i)=>new Date(at-(65-i)*day)).filter(d=>d.getUTCDay()>0&&d.getUTCDay()<6)
   .map((d,i)=>({record_date:iso(d.getTime()),debt_held_public_amt:(30000+i*2)+'.00',tot_pub_debt_out_amt:(40000+i*2)+'.00'}));
  const body={data,meta:{'total-pages':1,'total-count':data.length,dataTypes:fields}};
  const rows=j.parse(j,body,'2026-09-16','2026-12-14');
  assert.equal(rows.length,data.length*2);
  assert.throws(()=>j.parse(j,{...body,meta:{...body.meta,'total-pages':2}},'2026-09-16','2026-12-14'));
  assert.throws(()=>j.parse(j,{...body,data:[{...data[0],record_date:'2027-01-15'},...data.slice(1)]},'2026-09-16','2026-12-14'));
  assert.throws(()=>j.parse(j,{...body,meta:{...body.meta,dataTypes:{...fields,tot_pub_debt_out_amt:'NUMBER'}}},'2026-09-16','2026-12-14'));
  assert.equal(rows[0].currency,'USD');
  assert.equal(rows[0].dimensions.valuation,'nominal');
  assert.equal(dataEngine(store,':memory:').configured(j.id),false);
  transaction(db,()=>stage(db,j,rows,at));
  const worker=knowledgeScheduler(db,':memory:');
  let processed=0;
  for(let batch=0;processed<rows.length&&batch<10;batch++)processed+=worker.live(30,at);
  assert.equal(processed,rows.length);
  assert.equal(transaction(db,()=>stage(db,j,rows,at)),0);
  assert.equal(summary(db).data.filter(s=>s.source===j.source).length,2);
  const ids=picks(db,at,'Jaki jest dług federalny USA?', 'US');
  assert.deepEqual(ids,[rows[0].entity.id]);
  assert.equal(indicators(db,at,false,ids)[0].source,j.source);
  const {migrateStatistics}=await import('./statistics/storage.mjs');
  const {statisticsEngine}=await import('./statistics/engine.mjs');
  const {catalog}=await import('./statistics/policy.mjs');
  const {reasoningPacket}=await import('./reasoning/packet.mjs');
  migrateStatistics(db);
  const series=catalog.filter(s=>s.source===j.source);
  const tick=statisticsEngine(db,{series});
  assert.equal(tick.tick(at),1);
  assert.equal(reasoningPacket(db,{entity:ids[0],cutoff:at}).facts[0].source,j.source);
  db.prepare('UPDATE dx_jobs SET cursor=1734568600000,paused=1 WHERE id=?').run(j.id);
  archiveFeatureJobs(db);
  archiveFeatureJobs(db);
  assert.ok(!db.prepare('SELECT * FROM dx_jobs WHERE id=?').get(j.id));
  assert.equal(db.prepare('SELECT count(*) n FROM kg_observations WHERE source=?').get(j.source).n,rows.length);
  ready(store);
  assert.deepEqual({...db.prepare('SELECT cursor,paused FROM dx_jobs WHERE id=?').get(j.id)},{cursor:1734568600000,paused:1});
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{store.close();}
});

test('ArcGIS HTTP 200 quota envelope is not a schema failure or an empty success',()=>{
 const job=get('Daily_Ports_Data');
 const envelope={error:{code:429,message:'Unable to perform query. Too many requests.',
   details:['API calls quota exceeded (64997 request units)! maximum allowed request units (6000) per Minute. Retry after 60 sec.']}};
 assert.throws(()=>job.parse(job,envelope),{message:'HTTP 429',retryAfter:60000});
 assert.throws(()=>job.parse(job,{features:[],exceededTransferLimit:true}),{message:'PortWatch · niepełna strona ArcGIS'});
});
