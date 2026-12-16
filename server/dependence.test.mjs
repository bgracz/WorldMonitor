import test from 'node:test';
import assert from 'node:assert/strict';
import {DAY} from './statistics/policy.mjs';
import {adjustFamily,assessPair,pearson,spearman} from './statistics/dependence.mjs';

const start=Date.UTC(2025,0,1), split=start+96*DAY, asOf=start+192*DAY;
function fixture(seed,transform=x=>x){
  let level=0;
  return Array.from({length:192},(_,i)=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    level+=seed/2**32-.5;
    const t=start+i*DAY;
    return {period_start:t,period_end:t+DAY,value:transform(level,i),indexed_at:t+DAY,evidence:'e'+i};
  });
}
function evaluate(x,y,more={}){
  return assessPair({train:[x,y],holdout:[x,y],frequency:'daily',split,asOf,...more});
}

test('Correlation matches reference values and handles ties and zero variance',()=>{
  // python statistics.correlation([1,2,3,7],[2,4,1,6]).
  assert.ok(Math.abs(pearson([1,2,3,7],[2,4,1,6])-.7287945631063639)<1e-12);
  assert.equal(pearson([1,1,1],[1,2,3]),null);
  assert.equal(spearman([1,1,3,4],[4,4,2,0]),-1);
  assert.ok(Math.abs(spearman([1,2,3,4],[4,1,3,2])+.4)<1e-12);
  // Independently calculated with scipy.stats.pearsonr and spearmanr, including ties.
  const a=[1,1,3,7,9,10],b=[2,4,1,6,6,4];
  assert.ok(Math.abs(pearson(a,b)-.6376373917039128)<1e-12);
  assert.ok(Math.abs(spearman(a,b)-.49259218307188896)<1e-12);
  const adjusted=adjustFamily([0,.01,undefined]);
  assert.equal(adjusted[0],0);
  assert.ok(Math.abs(adjusted[1]-.0275)<1e-12);
  assert.equal(adjusted[2],1);
});

test('Independent wandering levels do not validate and common drift is removed',()=>{
  const x=fixture(38009,(v,i)=>v+i*10),y=fixture(7901,(v,i)=>v+i*12);
  assert.ok(pearson(x.map(p=>p.value),y.map(p=>p.value))>.99);
  assert.equal(evaluate(x,y).status,'INCONCLUSIVE');
});

test('Positive, negative and exactly shifted relationships validate on separated histories',()=>{
  const x=fixture(38009);
  for(const sign of [-1,1]){
    const y=x.map((p,i)=>({...p,value:sign*(x[Math.max(0,i-1)].value)}));
    const result=evaluate(x,y);
    const match=result.tests.find(t=>t.method==='pearson'&&t.lag===1);
    assert.equal(match.status,'VALIDATED');
    assert.ok(Math.abs(match.discovery.r-sign)<1e-12);
    assert.ok(match.discovery.last<=split);
    assert.ok(match.validation.first>=split+8*DAY);
  }
});

test('Regime break, missing periods, incompatible frequency and future revisions cannot validate',()=>{
  const x=fixture(38009),y=x.map((p,i)=>({...p,value:i<96?p.value:-p.value}));
  assert.equal(evaluate(x,y).status,'INCONCLUSIVE');
  assert.equal(evaluate(x,x.filter((_,i)=>i%20!==0)).status,'INCONCLUSIVE');
  assert.equal(evaluate(x,x,{holdoutFrequency:'weekly'}).status,'INCOMPATIBLE');
  const late=x.map(p=>({...p,indexed_at:asOf+DAY}));
  assert.ok(evaluate(late,late).tests.every(t=>t.status==='INSUFFICIENT_HISTORY'));
  assert.equal(evaluate(x,[...x,x[0]]).status,'INVALIDATED');
});

test('Autocorrelated and zero-variance differences are not assigned inferential p-values',()=>{
  const trend=fixture(38009,(_,i)=>i*i),flat=fixture(7901,(_,i)=>i);
  assert.ok(evaluate(trend,trend).tests.every(t=>t.discovery.p==null));
  assert.ok(evaluate(flat,flat).tests.every(t=>t.discovery.p==null));
});

test('Frozen families survive reopening the runner, count preparation failures and reconcile once',async()=>{
 const {DatabaseSync}=await import('node:sqlite');
 const {migrate}=await import('./knowledge/storage.mjs');
 const {migrateCatalog}=await import('./statistics/catalog.mjs');
 const {migrateStatistics}=await import('./statistics/storage.mjs');
 const {migrateDiscovery,openDiscovery,correctDiscoveryFamily}=await import('./statistics/discovery.mjs');
 const db=new DatabaseSync(':memory:');
 try{
  db.exec('PRAGMA foreign_keys=ON');
  migrate(db);
  migrateStatistics(db);migrateCatalog(db);migrateDiscovery(db);migrateDiscovery(db);
  const a='series:'+'a'.repeat(32),b='series:'+'b'.repeat(32),c='series:'+'c'.repeat(32);
  const schedule=openDiscovery(db);
  const id=schedule.schedule([[a,b],[a,c]],split,asOf);
  assert.ok(id);
  assert.equal(schedule.schedule([[c,a],[b,a]],split,asOf),null);
  assert.equal(openDiscovery(db).tick(asOf),1);
  assert.equal(db.prepare("SELECT count(*) n FROM si_trial WHERE status='TESTED'").get().n,1);
  assert.equal(openDiscovery(db).tick(asOf+1),1);
  assert.equal(openDiscovery(db).tick(asOf+2),1);
  assert.equal(openDiscovery(db).tick(asOf+3),0);
  assert.equal(db.prepare('SELECT status FROM si_family').get().status,'COMPLETE');
  assert.equal(db.prepare("SELECT count(*) n FROM si_trial WHERE status='INVALIDATED'").get().n,2);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  const passes={status:'VALIDATED',tests:[{status:'VALIDATED',discovery:{p:.003},validation:{p:.003}}]};
  assert.equal(correctDiscoveryFamily([passes])[0].status,'VALIDATED');
  assert.equal(correctDiscoveryFamily([passes,{status:'INVALIDATED',tests:[]}])[0].status,'REJECTED');
 }finally{db.close();}
});

test('Event-study uses a pre-event benchmark and rejects overlapping or premature outcomes',async()=>{
 const {studyEvent}=await import('./statistics/event-study.mjs');
 const market=fixture(38009,v=>Math.exp(v/10));
 const asset=market.map((p,i)=>({...p,value:p.value**1.25*Math.exp(i>=150?.12:0)}));
 const event={at:start+149*DAY-1,available:start+149*DAY-1,evidence:'event-proof',precision:'exact'};
 const args={event,overlaps:[],train:[asset,market],outcome:[asset,market],asOf,horizon:3};
 const result=studyEvent(args);
 assert.equal(result.status,'DISCOVERED');
 assert.ok(Math.abs(result.effect-.12)<1e-10);
 assert.equal(result.p,1/25);
 assert.equal(studyEvent({...args,overlaps:[start+150*DAY]}).status,'INCONCLUSIVE');
 assert.equal(studyEvent({...args,asOf:start+150*DAY}).status,'VALIDATION_PENDING');
 assert.ok(Math.abs(studyEvent({...args,outcome:[market,market],train:[market,market]}).effect)<1e-10);
});

test('Lifetime alpha spending is summable under arbitrary dependence and survivors reserve fresh slots',async()=>{
 const {applyFamilyAdmission}=await import('./statistics/discovery.mjs');
 const record=[{status:'VALIDATED',tests:[{status:'VALIDATED',discovery:{p:.003},validation:{p:.003}}]}];
 assert.equal(applyFamilyAdmission(record,1)[0].status,'VALIDATED');
 assert.equal(applyFamilyAdmission(record,2)[0].status,'INCONCLUSIVE');
 assert.equal(applyFamilyAdmission(record,null)[0].status,'INCONCLUSIVE');
 const sum=Array.from({length:400},(_,i)=>applyFamilyAdmission(record,i+1)[0].tests[0].admission.alpha)
   .reduce((a,b)=>a+b,0);
 assert.ok(sum<.05&&sum>.049);
 const badValidation=[{...record[0],tests:[{...record[0].tests[0],validation:{p:.04}}]}];
 assert.equal(applyFamilyAdmission(badValidation,1)[0].status,'INCONCLUSIVE');
});

test('Publication is transactional, versioned and gated by retained point-in-time proof',async()=>{
  const {DatabaseSync}=await import('node:sqlite');
  const {migrate,transaction}=await import('./knowledge/storage.mjs');
  const {buildGraph}=await import('./knowledge/graph.mjs');
  const {migrateStatistics}=await import('./statistics/storage.mjs');
  const {migrateCatalog}=await import('./statistics/catalog.mjs');
  const {migrateDiscovery,openDiscovery}=await import('./statistics/discovery.mjs');
  const {publishedAssociations,publishRelationships}=await import('./statistics/publication.mjs');
  const {reasoningPacket}=await import('./reasoning/packet.mjs');
  const {briefingPacket}=await import('./reasoning/briefings.mjs');
  const db=new DatabaseSync(':memory:');
  try{
    db.exec('PRAGMA foreign_keys=ON');
    migrate(db);migrateStatistics(db);migrateCatalog(db);migrateDiscovery(db);
    const graph=buildGraph(db),a='series:'+'a'.repeat(32),b='series:'+'b'.repeat(32);
    for(const [id,target,name] of [[a,'left','Szereg A'],[b,'right','Szereg B']]){
      graph.entity({id:target,type:'COMMODITY',name,aliases:[],confidence:100},split);
      db.prepare('INSERT INTO si_catalog VALUES(?,?,?,?,?)').run(id,id,JSON.stringify({target,name}),split,split);
    }
    const proofs=[1,2,3].map(i=>graph.evidence({source:'official',url:'https://example.com/data',title:'Odczyt '+i,
      kind:'measurement',quality:90,indexed:i===3?asOf+1:split,precision:'day'}));
    const family=openDiscovery(db).schedule([[a,b]],split,asOf);
    const result={status:'VALIDATED',asOf,frequency:'daily',transformation:'first-difference',tests:[{
      status:'VALIDATED',method:'pearson',lag:0,admission:{reason:'passed',adjusted:.001},
      discovery:{first:start,evidence:[proofs[0]]},validation:{first:split,last:asOf,r:.9,n:60,evidence:[proofs[1]]}
    }]};
    db.prepare('UPDATE si_trial SET status=?,result=?').run('VALIDATED',JSON.stringify(result));
    const job={family,a,b,result,now:asOf};
    result.tests[0].validation.evidence.push(proofs[2]);
    transaction(db,()=>publishRelationships(db,graph,job));
    assert.equal(publishedAssociations(db,asOf).length,0);
    result.tests[0].validation.evidence.pop();
    transaction(db,()=>publishRelationships(db,graph,job));
    transaction(db,()=>publishRelationships(db,graph,job));
    assert.equal(publishedAssociations(db,asOf).length,1);
    assert.equal(db.prepare("SELECT count(*) n FROM kg_relations WHERE type='STATISTICAL_ASSOCIATION'").get().n,2);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
    const input={entity:'left',cutoff:asOf,statisticalEvidence:true};
    const packet=reasoningPacket(db,input);
    assert.equal(packet.associations.length,1);
    assert.equal(packet.facts[0].coefficient,.9);
    assert.equal(reasoningPacket(db,{...input,entity:'unrelated'}).associations.length,0);
    assert.equal(reasoningPacket(db,{...input,statisticalEvidence:false}).associations.length,0);
    const report=briefingPacket(db,{scope:'morning',end:asOf,evidence:[],job:{payload:{}}},true);
    assert.equal(report.sections.reasoning.associations[0].knowledgeId,packet.associations[0].knowledgeId);
    assert.equal(report.evidence[0].id,packet.associations[0].id);
    db.prepare('DELETE FROM kg_relations').run();
    assert.equal(publishedAssociations(db,asOf).length,0);
    assert.equal(db.prepare('SELECT count(*) n FROM si_publication').get().n,1);
  }finally{db.close();}
});

test('The event worker resumes confirmed candidates and records insufficient data honestly',async()=>{
  const {DatabaseSync}=await import('node:sqlite');
  const {migrate}=await import('./knowledge/storage.mjs');
  const {buildGraph}=await import('./knowledge/graph.mjs');
  const {migrateCatalog}=await import('./statistics/catalog.mjs');
  const {migrateEventStudies,openEventStudies}=await import('./statistics/event-jobs.mjs');
  const db=new DatabaseSync(':memory:');
  try{
    db.exec('PRAGMA foreign_keys=ON');migrate(db);migrateCatalog(db);migrateEventStudies(db);migrateEventStudies(db);
    const graph=buildGraph(db),at=split+123;
    for(const [id,target] of [['a','coinbase:BTC/USD'],['b','coinbase:ETH/USD']]){
      graph.entity({id:target,type:'MARKET_INSTRUMENT',name:target,aliases:[],confidence:100},at);
      db.prepare('INSERT INTO si_catalog VALUES(?,?,?,?,?)').run(id,id,JSON.stringify({id,target,calendar:'daily',currency:'USD',frequency:'daily',metric:'daily-close'}),at,at);
    }
    graph.entity({id:'subject',type:'EVENT',name:'Komunikat',aliases:[],confidence:100},at);
    const record=graph.evidence({source:'official',url:'https://example.com/report',title:'Dokładny czas',
      kind:'official',eventAt:at,available:at+10,quality:90,indexed:at+10,precision:'event'});
    graph.relation('coinbase:ETH/USD','subject','MENTIONED_IN',[record],at+10);
    assert.equal(openEventStudies(db).tick(at+100),1);
    const task=db.prepare('SELECT * FROM si_event_study').get();
    assert.equal(task.status,'VALIDATION_PENDING');
    assert.equal(openEventStudies(db).tick(task.due),1);
    assert.equal(db.prepare('SELECT status FROM si_event_study').get().status,'INSUFFICIENT_HISTORY');
    assert.equal(openEventStudies(db).tick(task.due+DAY),0);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{db.close();}
});

test('The planner rotates every eligible anchor and advances peers beyond the first page after restart',async()=>{
  const {DatabaseSync}=await import('node:sqlite');
  const {migrate}=await import('./knowledge/storage.mjs');
  const {migrateStatistics}=await import('./statistics/storage.mjs');
  const {migrateCatalog}=await import('./statistics/catalog.mjs');
  const {migrateDiscovery,openDiscovery}=await import('./statistics/discovery.mjs');
  const db=new DatabaseSync(':memory:');
  try{
    db.exec('PRAGMA foreign_keys=ON');migrate(db);migrateStatistics(db);migrateCatalog(db);migrateDiscovery(db);
    const count=26;
    for(let i=0;i<count;i++){
      const id='series:'+i.toString(16).padStart(32,'0');
      const config=JSON.stringify({id,target:'target:'+i,domain:'domain:'+i%3,country:'PL',calendar:'daily',frequency:'daily'});
      const profile=JSON.stringify({qualification:{methods:{correlation:{status:'PENDING'}}},count:120,first:start,last:asOf-DAY});
      db.prepare('INSERT INTO si_catalog VALUES(?,?,?,?,?)').run(id,id,config,start,start);
      db.prepare('INSERT INTO si_state VALUES(?,?,?,?,?,?,?)').run(id,'target:'+i,start,null,config,profile,null);
    }
    const profile={automatic:true,evaluate:()=>({status:'INCONCLUSIVE',tests:[]})};
    const first='series:'+'0'.repeat(32);
    const peer=()=>db.prepare('SELECT peer FROM si_peer_cursor WHERE anchor=?').get(first)?.peer;
    let t=asOf;
    const visited=new Set();
    let runner;
    for(let round=0;round<count;round++){
      runner=openDiscovery(db,profile);
      for(let i=0;i<=count;i++){
        runner.tick(t);
        for(let j=1;j<=3;j++)runner.tick(t+j*60_000);
        t+=15*60_000;
      }
      visited.add(peer());
      assert.equal(db.prepare('SELECT count(*) n FROM si_peer_cursor').get().n,count);
    }
    assert.equal(visited.size,count-1);
    assert.ok(visited.has('series:'+(count-1).toString(16).padStart(32,'0')));
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{db.close();}
});

test('Event-study removes a simultaneous common benchmark movement',async()=>{
 const {studyEvent}=await import('./statistics/event-study.mjs');
 const market=fixture(38009,(v,i)=>Math.exp(v/10+(i>=150?.25:0)));
 const asset=market.map(p=>({...p,value:p.value**1.25}));
 const event={at:start+149*DAY-1,available:start+149*DAY-1,evidence:'event-proof',precision:'exact'};
 const evaluation=studyEvent({event,overlaps:[],train:[asset,market],outcome:[asset,market],asOf,horizon:3});
 assert.equal(evaluation.status,'DISCOVERED');
 assert.ok(Math.abs(evaluation.targetChange)>.20);
 assert.ok(Math.abs(evaluation.effect)<1e-10);
});

test('Event Study v2 pins a fixed three-window placebo family and remains observational',async()=>{
  const {studyEventFamily}=await import('./statistics/event-study.mjs');
  const at=start+365*DAY, asOf=at+10*DAY, events={at,available:at+DAY,precision:'exact',evidence:'official-utc'};
  let seed=910847;
  const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return ((seed>>>0)/2**32-.5)*.02;};
  let own=100,bench=100;
  const market=[],asset=[];
  for(let i=0;i<375;i++){
    const move=rand(),period_start=start+i*DAY,period_end=period_start+DAY;
    bench*=Math.exp(move);own*=Math.exp(move*1.1+rand()+Number(i===367)*.4);
    market.push({period_start,period_end,value:bench,indexed_at:period_end,evidence:'market:'+i});
    asset.push({period_start,period_end,value:own,indexed_at:period_end,evidence:'asset:'+i});
  }
  const input={event:events,overlaps:[],train:[asset,market],outcome:[asset,market],asOf};
  const result=studyEventFamily(input);
  assert.equal(result.status,'OBSERVED');
  assert.deepEqual(result.windows.map(w=>w.horizon),[1,3,5]);
  assert.ok(result.windows.every(w=>w.withinEventUpperBound===null||w.withinEventUpperBound>=3/49));
  assert.ok(result.windows.every(w=>w.placebos===48));
  assert.ok(result.proof.includes(events.evidence));
  assert.ok(!result.windows.some(w=>w.status==='VALIDATED'));
  assert.ok(studyEventFamily({...input,overlaps:[at+2*DAY]}).windows.every(w=>w.status==='INCONCLUSIVE'));
});
