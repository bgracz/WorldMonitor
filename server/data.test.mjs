import test from 'node:test';
import assert from 'node:assert/strict';
import {openStore} from './store.mjs';
import {initIntelligence} from './intelligence/storage.mjs';
import {migrate,transaction} from './knowledge/storage.mjs';
import {knowledgeScheduler} from './knowledge/scheduler.mjs';
import {iso,day,point} from './data/public.mjs';
import {stage} from './data/store.mjs';
import {ready,jobs,span} from './data/engine.mjs';
import {summary} from './data/api.mjs';
import {compare,readList} from './data/lists.mjs';
import {picks} from './data/context.mjs';
import {indicators} from './intelligence/briefing.mjs';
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
test('Comtrade reported flows and estimated mass',()=>{
 const j=get('HS616M'),r={reporterCode:616,partnerCode:0,flowCode:'M',cmdCode:'2709',classificationCode:'H6',period:202601,isReported:true,primaryValue:12,netWgt:4,isNetWgtEstimated:true};
 assert.equal(parse(j,{data:[r]})[1].quality,'estimate');assert.throws(()=>parse(j,{data:[{...r,period:2026}]}));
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
 assert.equal(parse(j,csv)[0].value,24491);
 assert.throws(()=>parse(j,csv.replace('Weekly','4-Week')));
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
