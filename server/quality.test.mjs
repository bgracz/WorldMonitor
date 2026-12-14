import test from 'node:test';
import assert from 'node:assert/strict';
import {relevance,seismicMatch} from './intelligence/relevance.mjs';
const quake=m=>({title:'M '+m,cat:'earthquake',source:'usgs',verification:'official',detail:'M '+m,summary:'{"depth":10}',ts:100000,lat:60,lon:40});
test('seismic escalation, distinct aftershocks and a possible Russian duplicate',()=>{
  for(const m of [1,2.1,3,4.9,5.1])assert.equal(relevance(quake(m)).eligible,false);
  assert.ok(relevance({...quake(2),summary:'confirmed damage'}).urgent);
  assert.ok(relevance(quake(7)).urgent);
  const a=quake(4.5),b={...a,source:'emsc',ts:101082,lon:40.31};
  assert.equal(seismicMatch(a,b),'possible');
  assert.equal(seismicMatch(a,{...b,lon:40.01}),'shared');
  assert.equal(seismicMatch(a,{...b,ts:170000}),undefined);
  assert.equal(seismicMatch(a,{...a,ts:101000}),undefined);
});
test('routine FAA, CVSS and local readings do not displace substantive economic policy',()=>{
  const policy={cat:'economy',title:'Central bank raises interest rate'};
  for(const row of [quake(1),{source:'nvd',detail:'CVSS 9.9'}, {source:'faastatus',detail:'PPR'}]){
    assert.equal(relevance(row).eligible,false);
    assert.ok(relevance(policy).rank>relevance(row).rank);
  }
});
import {assessment,page} from './intelligence/alerts.mjs';
import {openStore} from './store.mjs';
import {initIntelligence} from './intelligence/storage.mjs';
test('expiry, KEV qualification and tied cursor',()=>{
  const s=openStore(':memory:');initIntelligence(s.db);
  const e={source:'nvd',title:'CVE-2026-1234',detail:'CVSS 9.9',url:'https://example.org'};
  const g={title:e.title,verification:'official',cat:'cyber',last:1,evidence:[e]};
  assert.equal(assessment(g,2),null);
  g.evidence.unshift({...e,source:'kevcisa',title:e.title+' · Example Product'});
  assert.equal(assessment(g,2,{},['Product']).scope,'obserwowany produkt');
  assert.equal(assessment(g,90000000),null);
  for(const id of ['a','b','c'])s.db.prepare("INSERT INTO intel_alerts VALUES(?,null,'geo','',1,1,0,0,4,'{}','r')").run(id);
  assert.deepEqual(page(s.db,'active','',2,2,'',2).map(x=>x.id),['c','b']);
  assert.deepEqual(page(s.db,'active','',1,2,'b',2).map(x=>x.id),['a']);
  s.close();
});
import {unsupported,classifyResult} from './intelligence/quality.mjs';
import {relevance as brief} from './intelligence/briefing.mjs';
test('semantic veto and conservative document labels',()=>{
 assert.equal(unsupported('Ostrzeżenie o 12 CST','12 PST'),'strefa');
 for(const s of ['Typowa aktywność','Odczuwalne trzęsienie','Aktywne wykorzystanie CVE'])assert.ok(unsupported(s,'M 2'));
 assert.equal(classifyResult({mode:'llm',interpretation:[{text:'Ta sama wiadomość'}]}),'streszczenie źródeł');
 assert.equal(brief({cat:'world',title:'Las Vegas today',last:1,independent:1,level:0,evidence:[{detail:''}]},1,{watches:[],regions:[]},null,new Set()),null);
});
import {nvdPage,nvdRequest} from './nvd.mjs';
test('NVD fixed window, interrupted and repeated pages, incomplete response',()=>{
 const s=openStore(':memory:'),now=Date.now(),a=nvdRequest(null,now);
 const item={cve:{id:'CVE-2025-11122',lastModified:new Date(now).toISOString(),published:new Date(now-3000).toISOString()}};
 const v=nvdPage(a,{startIndex:0,totalResults:2,vulnerabilities:[item]});
 s.record('nvd',v);s.record('nvd',v);
 assert.equal(s.db.prepare('select count(*) n from events').get().n,1);
 const b=nvdRequest(JSON.parse(s.db.prepare('select state from source_cursor').get().state),now+9000);
 assert.equal(b.to,a.to);assert.equal(b.start,1);
 assert.throws(()=>nvdPage(b,{startIndex:1,totalResults:2,vulnerabilities:[]}));
 assert.equal(nvdPage(b,{startIndex:1,totalResults:2,vulnerabilities:[item]}).more,false);
 s.close();
});
import {guardDecision,MiB} from './knowledge/resources.mjs';
test('storage pressure first stops history, then writes, independent of CPU',()=>{
 const guard=(total,free)=>guardDecision({disk:{total:total*MiB,free:free*MiB},available:500*MiB,memoryMax:null,cpu:1,cores:1,load:0});
 assert.equal(guard(1600,2000).backfill,false);
 assert.equal(guard(1000,1200).backfill,false);
 assert.equal(guard(1952,3000).pause,true);
 assert.equal(guard(600,749).pause,true);
});
import {admission,redirectTarget,publicError} from './boundaries.mjs';
import {accumulate} from './knowledge/monitor.mjs';
test('redirect scope, safe errors and independent returning login reserve',()=>{
 const url='https://example.org/rss';
 assert.equal(redirectTarget(url,url,'/new').pathname,'/new');
 for(const bad of ['//example.net','http://example.org','https://user@example.org','//127.0.0.1'])assert.throws(()=>redirectTarget(url,url,bad));
 assert.doesNotMatch(publicError(Error('HTTP 503 token=secret')),/secret/);
 const a=admission();a.remember('return',1);
 for(let i=0;i<8;i++)assert.ok(a.take('',2));
 assert.ok(!a.take('other',3));assert.ok(a.take('return',3));assert.ok(a.take('',900003));
});
test('guard durations exclude restart and telemetry gap',()=>{
 let prev;
 for(const [run,at] of [[1,1],[1,5001],[1,60000],[2,61000]])
  prev=accumulate(prev,{run,at,reason:'manual',paused:true,slow:false,queue:1,lag:1,ms:0,live:0,history:0});
 assert.deepEqual(prev.duration,{manual:5000});
});
import {picks} from './data/context.mjs';
import {install} from './data/store.mjs';
import {createAgent} from './intelligence/agent.mjs';
test('unseen product, currency, period and reporter cannot borrow a nearby observation',()=>{
 const s=openStore(':memory:'),{db}=s;
 install(db);
 db.exec("CREATE TABLE kg_observations(target TEXT,indexed_at INTEGER,available_at INTEGER,period_start INTEGER)");
 const at=Date.UTC(2026,1,1);
 for(const unit of ['kg','USD']){
  db.prepare("INSERT INTO dx_series VALUES(?, 'HS616M','trade','PL',?,'M','" + unit + "','monthly')").run(unit,JSON.stringify({code:'8542',partner:0,flow:'M'}));
  db.prepare('INSERT INTO kg_observations VALUES(?,?,?,?)').run(unit,at+1,at+1,at);
 }
 for(const unit of ['kg','USD'])assert.deepEqual(picks(db,at+3,'import HS8542 2026-02 '+unit,'PL'),[unit]);
 for(const q of ['import HS8541','eksport HS8542','import HS8542 EUR','import HS8542 2026-01','import HS8542 2026-13'])
  assert.deepEqual(picks(db,at+3,q,'PL'),[]);
 assert.deepEqual(picks(db,at,'import HS8542','PL'),[]);
 assert.deepEqual(picks(db,at+3,'import HS8542','DE'),[]);
 s.close();
});
test('full ordinary pool, separate catalogs, offline critical escalation and retention of measurements',async()=>{
 const s=openStore(':memory:'),now=Date.now();
 const agent=createAgent(s,{now:()=>now,auto:false,env:{},fetcher:()=>assert.fail()});
 for(let i=0;i<14;i++)s.db.prepare("INSERT INTO intel_alerts VALUES(?,null,'geo','',?,?,0,0,3,'{}','r')").run(String(i),now,now);
 for(const [i,source] of ['usgs','emsc','usgs'].entries()){
  s.record(source,{events:[{...quake(i===2?1.6:7.3),accuracy:"epicentre",id:'event'+i,ts:now-120000+(i===2?90000:i*500),high:i!==2,url:'https://example.net/'+i}]},now);
 }
 agent.job({id:'review',kind:'cluster'});
 await agent.tick({scheduler:false});
 assert.equal(s.db.prepare('select count(*) n from events').get().n,3);
 const groups=agent.memory.groups({since:now-150000,until:now});
 assert.equal(groups.length,2);
 assert.equal(groups.find(x=>x.level===4).evidence.length,2);
 assert.equal(agent.operations().metrics.alerts,15);
 assert.equal(s.db.prepare('select count(*) n from intel_premium_calls').get().n,0);
 agent.stop();s.close();
});
test('NWS across categories and holdout evacuation',()=>{
 for(const cat of ['temperature','flood','warning']){
  const g={source:'nws',cat,verification:'official',level:2,title:'Cold Weather Advisory'};
  assert.equal(relevance(g).eligible,false);
  assert.equal(relevance({...g,title:'Mass evacuation'}).urgent,true);
 }
});
import {rss} from './sources.mjs';
test('valid weekend RSS feed without entries, broken response and HTML', async t=>{
 let body='<rss version="2.0"><channel><title>ML</title><link>https://example.org</link><description>ML</description></channel></rss>';
 t.mock.method(globalThis,'fetch',async()=>new Response(body));
 const load=rss('https://example.org/feed','science');
 assert.deepEqual(await load(),{events:[]});
 body=body.slice(0,-7);
 await assert.rejects(load);
 body='<html>Unavailable</html>';
 await assert.rejects(load);
});
import {freshness,latestDay} from './freshness.mjs';
import {ticker} from './live-markets.mjs';
import {makeBudget,CAPS} from './intelligence/budget.mjs';

test('freshness uses measurement time, regular market holidays and the common PortWatch day',()=>{
 const now=Date.UTC(2026,11,25,17),hour=3600000;
 assert.equal(freshness({at:now-hour*25,fetched:now,now,cadence:5*60000,policy:'trade'}).state,'nieaktualne');
 assert.equal(freshness({at:now-hour*25,now,cadence:hour*24,policy:'market-close'}).state,'rynek zamknięty');
 assert.equal(freshness({at:now-hour*25,now,cadence:hour*24,policy:'port'}).state,'oczekiwanie na publikację');
 assert.deepEqual(latestDay([{ts:1,value:8},{ts:2,value:0},{ts:2,value:3}]),{at:2,rows:[{ts:2,value:0},{ts:2,value:3}]});
 assert.throws(()=>ticker({price:'0',time:new Date(now).toISOString()},now));
});
test('weekly retry uses one automation credit and keeps the evening and Analyst pools',()=>{
 const {db,close}=openStore(':memory:');
 const budget=makeBudget(db,CAPS),now=Date.UTC(2026,11,13,19);
 const job='brief:weekly:2026-12-13';
 for(const offset of [-10800000,-7200000,-3600000,0]){
  const event=budget.reserve(now+offset,'event',3,'event:'+offset);
  assert.ok(event.id);
  budget.settle(event.id,{cost:3,elapsed:100,status:'ok',stage:4},now+offset+1000);
 }
 const first=budget.reserve(now,'brief',3,job,{report:'weekly'});
 budget.settle(first.id,{cost:3,elapsed:100,status:'odpowiedź-ucięta',stage:1},now);
 const retry=budget.reserve(now+60000,'brief',3,job+':retry',{retryOf:first.id});
 assert.ok(retry.id);
 budget.settle(retry.id,{cost:3,elapsed:100,status:'ok',stage:4},now+61000);
 assert.equal(budget.reserve(now+120000,'brief',3,job+':retry',{retryOf:first.id}).reason,'próba-już-zapisana');
 assert.equal(budget.overview(now+120000).scheduler.pools.find(x=>x.pool==='event').used,5);
 assert.equal(budget.overview(now+120000).history.find(row=>row.retry_of===first.id).slot,now+3600000);
 const evening=budget.reserve(now+3600000,'brief',3,'brief:evening:2026-12-13',{report:'evening'});
 assert.ok(evening.id);
 budget.settle(evening.id,{cost:3,elapsed:100,status:'ok',stage:4},now+3601000);
 assert.ok(budget.reserve(now+3600000,'analyst',3,'query').id);
 close();
});
import {contract} from './intelligence/contracts.mjs';
import {validatePoints} from './intelligence/validation.mjs';
test('Regional analysis cannot borrow an FAA weather cause from another airport',()=>{
 const spec=contract('country');
 const evidence=[
  {id:'E2',source:'faastatus',title:'DFW · Ground Stop Programs',detail:'Dallas Fort Worth International Airport · STAFFING'},
  {id:'E8',source:'faastatus',title:'MIA · Ground Stop Programs',detail:'Miami International Airport · thunderstorms'},
  {id:'E9',source:'faastatus',title:'FLL · Ground Stop Programs',detail:'Fort Lauderdale Hollywood International Airport · thunderstorms'}
 ];
 const valid={text:'Zgłoszono zatrzymanie lotów w MIA z powodu burz.',refs:['E8']};
 const demand={text:'W DFW wprowadzono ground stop z powodu problemów z personelem.',refs:['E2']};
 const unsupported={text:'Wprowadzono programy ground stop w lotniskach DFW, MIA i FLL z powodu burz.',refs:['E2','E8','E9']};
 const data={interpretation:[unsupported,valid,demand],hypotheses:[],uncertainties:[{text:'Brak danych o liczbie opóźnionych rejsów.',refs:['E2']}]};
 const result=validatePoints(data,evidence,spec,Date.now(),[]);
 assert.equal(result.issues[0]?.cause,'sprzeczna-przyczyna-FAA');
 assert.deepEqual(result.result.interpretation,[valid,demand]);
 assert.throws(()=>validatePoints({...data,interpretation:[unsupported]},evidence,spec,Date.now(),[]),{code:'brak-podstawy'});
});
test('weekly v3 requires a substantive summary object and preserves the report format',()=>{
 const spec=contract('weekly'),evidence=[{id:'E1',title:'Kontekst do sprawdzenia'}];
 assert.equal(spec.schema(['E1']).properties.summary.type,'object');
 assert.throws(()=>validatePoints({...spec.example,summary:[]},evidence,spec,Date.now(),[]),{diagnostic:{issue:'schema.invalid_type',step:'schema',path:'$.summary',expected:'object',actual:'array'}});
 const result=validatePoints(spec.example,evidence,spec,Date.now(),[]);
 assert.equal(result.result.summary.length,1);
});
