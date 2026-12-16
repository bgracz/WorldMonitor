import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync,writeFileSync,truncateSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from './store.mjs';
import { initIntelligence } from './intelligence/storage.mjs';
import { migrate,registerInputs,state,DAY } from './knowledge/storage.mjs';
import { knowledgeScheduler } from './knowledge/scheduler.mjs';
import { identify,instrument,quote,snapshot,eventEvidence,tradeTopic,mentions,themes,node } from './knowledge/normalization.mjs';
import { assess,candidate } from './knowledge/graph.mjs';
import { reviseTradeMentions } from './knowledge/corrections.mjs';
import { safeGraphContext } from './knowledge/context.mjs';
import { graphQueries,graphFilters } from './knowledge/queries.mjs';
import { guardDecision,MiB,thresholds,enforcePageBudget,storageAdmission,graphLimits,profiles } from './knowledge/resources.mjs';

export const sampleTime=Date.UTC(2026,11,10,12);
function fixture() {
  const store=openStore(':memory:');
  initIntelligence(store.db);
  migrate(store.db);
  registerInputs(store.db);
  return {...store,knowledge:knowledgeScheduler(store.db,':memory:',{now:()=>sampleTime})};
}

test('typed identities, FX and source-defined periods',()=>{
  assert.equal(identify('USA','COUNTRY').entity.id,identify('US','COUNTRY').entity.id);
  assert.equal(identify('Georgia','COUNTRY').status,'ambiguous');
  assert.equal(identify('United States','COMPANY').status,'unresolved');
  assert.notEqual(instrument('nbp-usd','USD/PLN').entity.id,instrument('nbp-eur','EUR/PLN').entity.id);
  assert.notEqual(instrument('fred-brent','Brent USD').entity.id,instrument('f-dcoilwtico','WTI USD').entity.id);
  assert.equal(instrument('fred-brent','Brent futures'),null);
  const cpi=quote({source:'f-cpiaucsl',symbol:'USA · CPI',ts:Date.UTC(2026,10,1),value:322,fetched:sampleTime});
  assert.equal(cpi.end,Date.UTC(2026,11,1));
  assert.equal(cpi.fetched,sampleTime);
  assert.equal(eventEvidence({source:'news',title:'News',url:'https://example.com',ts:sampleTime},sampleTime).eventAt,null);
  assert.equal(snapshot({layer:'population',country:'PL',source:'wbworld',key:'pl',title:'Polska',detail:'2025',ts:sampleTime,
    value:1,url:'https://example.com'})[0].fetched,null);
});
test('incremental observations, replay and source revisions',()=>{
  const {db,record,knowledge,close}=fixture();
  const row={symbol:'Brent USD',ts:sampleTime-DAY,value:70};
  record('fred-brent',{quotes:[row,{...row,ts:row.ts-DAY,value:69}]},sampleTime);
  assert.equal(knowledge.live(20,sampleTime),2);
  assert.equal(knowledge.live(20,sampleTime),0);
  assert.equal(db.prepare("SELECT count(*) n FROM kg_relations WHERE type='PRECEDES'").get().n,1);
  record('fred-brent',{quotes:[{...row,value:71}]},sampleTime+1000);
  knowledge.live(20,sampleTime+1000);
  assert.equal(db.prepare('SELECT count(*) n FROM kg_observations').get().n,3);
  assert.equal(db.prepare('SELECT count(*) n FROM kg_observations WHERE current=0').get().n,1);
  assert.equal(db.prepare("SELECT count(*) n FROM kg_relations WHERE type='REVISES'").get().n,1);
  assert.equal(db.prepare("SELECT count(*) n FROM kg_relations WHERE status='sporna'").get().n,0);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  close();
});
test('syndication, contextual relation gates and pressure thresholds',()=>{
  const a={id:'a',seen:sampleTime,fingerprint:'fact',country:'PL',category:'energy'};
  const b={id:'b',seen:sampleTime+1,fingerprint:'copy',country:'DE',category:'economy'};
  const shared={type:'COMMODITY',name:'Ropa naftowa',confidence:100};
  assert.equal(candidate(a,b,shared,7).type,'RELATED_TO');
  assert.equal(candidate(a,{...b,fingerprint:'fact'},shared,7),null);
  assert.equal(candidate(a,b,{type:'COUNTRY'},7),null);
  assert.equal(candidate(a,{...b,seen:sampleTime+8*DAY},shared,7),null);
  const evidence={quality:52,origin:'media-origin-undetermined',fingerprint:'same',url:'https://example.com',excerpt:'A'};
  assert.equal(assess([evidence,{...evidence}],[]).components.independentOrigins,0);
  const args={disk:{total:0,free:2*1024*MiB},available:400*MiB,memoryMax:320*MiB,memoryCurrent:180*MiB,cores:1,cpu:15,load:0.1};
  assert.equal(guardDecision(args).backfill,true);
  assert.equal(guardDecision({...args,memoryCurrent:260*MiB}).pause,true);
  assert.equal(guardDecision({...args,disk:{...args.disk,total:thresholds.optimization}}).backfill,false);
  assert.equal(guardDecision({...args,disk:{...args.disk,total:thresholds.limit-MiB}}).pause,true);
});


test('bounded traversal finds evidence-backed paths and respects time cutoffs',()=>{
  const {db,record,knowledge,close}=fixture();
  const t=sampleTime;
  record('fred-brent',{quotes:[{symbol:'Brent USD',ts:t-DAY,value:70}]},t);
  record('f-dcoilwtico',{quotes:[{symbol:'WTI USD',ts:t-DAY,value:65}]},t);
  knowledge.live(20,t);
  const queries=graphQueries(db);
  const p=queries.traverse('fred:DCOILBRENTEU','fred:DCOILWTICO',graphFilters({depth:'2'},t));
  assert.equal(p.path.length,2);
  assert.ok(p.edges.every(e=>e.proof.length));
  assert.equal(queries.traverse('fred:DCOILBRENTEU','fred:DCOILWTICO',graphFilters({depth:'1'},t)).path.length,0);
  assert.equal(queries.series('fred:DCOILBRENTEU',{cutoff:t-1}).length,0);
  assert.equal(queries.search('brent spot')[0].id,'fred:DCOILBRENTEU');
  assert.equal(queries.relation(p.path[0]).evidence.length,1);
  close();
});

test('durable cursor and bankable work after a rolled-back batch',()=>{
  const directory=mkdtempSync(join(tmpdir(),'gp-kg-checkpoint-'));
  const path=join(directory,'main.sqlite');
  let original=openStore(path);
  try {
    const db=original.db;
    initIntelligence(db);migrate(db);registerInputs(db);
    const t=sampleTime;
    original.record('fred-brent',{quotes:[{symbol:'Brent USD',ts:t-DAY,value:70}]},t);
    knowledgeScheduler(db,path,{now:()=>t}).history(1,t);
    const saved=state(db).get('backfill');
    const interrupted=new DatabaseSync(path);
    interrupted.exec('BEGIN IMMEDIATE');
    state(interrupted).set('backfill',{processed:999});
    interrupted.exec('DELETE FROM kg_inbox');
    interrupted.close();
    original.close();
    original=openStore(path);
    const resumed=state(original.db).get('backfill');
    assert.deepEqual(resumed,saved);
    assert.equal(knowledgeScheduler(original.db,path).live(10,t),1);
    assert.equal(original.db.prepare('SELECT count(*) n FROM kg_observations').get().n,1);
    const page=original.db.prepare('PRAGMA page_size').get().page_size;
    enforcePageBudget(original.db);
    assert.equal(original.db.prepare('PRAGMA max_page_count').get().max_page_count*page,thresholds.sqlite);
    assert.equal(original.db.prepare('PRAGMA quick_check').get().quick_check,'ok');
  } finally {original.close();rmSync(directory,{recursive:true,force:true});}
});

test('older observations are pruned and new source traces survive maintenance',()=>{
  const directory=mkdtempSync(join(tmpdir(),'gp-kg-retention-'));
  const path=join(directory,'main.sqlite');
  const {db,close,record}=openStore(path);
  try {
    initIntelligence(db);migrate(db);registerInputs(db);
    const t=sampleTime;
    record('fred-brent',{quotes:[{symbol:'Brent USD',ts:t-95*DAY,value:72},{symbol:'Brent USD',ts:t-DAY,value:71}]},t);
    const runner=knowledgeScheduler(db,path,{now:()=>t});
    db.prepare('INSERT INTO quotes VALUES(?,?,?,?,?)').run('Brent USD','fred-brent',t-731*DAY,70,t);
    runner.live(10,t);
    assert.equal(db.prepare('SELECT count(*) n FROM kg_observations').get().n,3);
    runner.cycle({maintenance:true});
    const rows=db.prepare('SELECT value FROM kg_observations ORDER BY value').all();
    assert.deepEqual(rows.map(x=>x.value),[71,72]);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
    assert.equal(db.prepare(`SELECT count(*) n FROM kg_relations r WHERE NOT EXISTS
      (SELECT 1 FROM kg_relation_evidence l WHERE l.relation=r.id)`).get().n,0);
  } finally {close();rmSync(directory,{recursive:true,force:true});}
});

test('graph context uses source links and known observations within existing evidence limits',()=>{
  const {db,record,knowledge,close}=fixture();
  const t=sampleTime;
  const previous=process.env.GP_KG_AI_CONTEXT;
  try {
    record('article',{events:[{id:'one',title:'Crude oil prices rebound',cat:'economy',ts:t-1000,published:t-1000,
      url:'https://example.test/article'}]},t-900);
    const event=db.prepare('SELECT key FROM events').get().key;
    db.prepare('INSERT INTO intel_groups VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      'one','Crude oil prices rebound','economy','','',t-DAY,t-1000,t,2,2,'','reported',JSON.stringify([{key:event}]),
      'first',1,1,event,null,null);
    record('fred-brent',{quotes:[{symbol:'Brent USD',ts:t-DAY,value:70}]},t-800);
    knowledge.live(20,t-10);
    const spec={scope:'one',start:t-DAY,end:t-1,evidence:[{source:'article',url:'https://example.test/article'}]};
    process.env.GP_KG_AI_CONTEXT='0';
    assert.equal(safeGraphContext(db,spec,t).length,1);
    process.env.GP_KG_AI_CONTEXT='1';
    assert.equal(safeGraphContext(db,spec,t-2000).length,1);
    const result=safeGraphContext(db,spec,t);
    assert.equal(result.length,2);
    assert.match(result[1].url,/fred\.stlouisfed\.org/);
    assert.match(result[1].detail,/70 USD\/bbl/);
  } finally {
    if(previous===undefined)delete process.env.GP_KG_AI_CONTEXT;else process.env.GP_KG_AI_CONTEXT=previous;
    close();
  }
});


test('electricity tariffs do not imply a trade relation',()=>{
  const solar={title:'Masdar secures $0.02485/kWh tariff for Dubai solar-plus-storage project',cat:'energy'};
  assert.equal(tradeTopic(solar.title),false);
  assert.ok(!mentions(solar).some(x=>x.id==='topic:trade'));
  assert.ok(tradeTopic('G20 discusses US tariffs and supply chains'));
  assert.ok(tradeTopic('China annual vehicle exports top 10 million for first time'));
  assert.equal(tradeTopic('Local transit agency revises parking tariff'),false);
});

test('trade correction expires the wrong edge without deleting its evidence',()=>{
  const {db,knowledge,close}=fixture();
  const t=sampleTime;
  const g=knowledge.graph;
  const topic=g.entity(themes.trade,t);
  const subject=g.entity(node('EVENT_GROUP','group:test','Power tariff for solar facility'),t);
  const ev=g.evidence({source:'fixture',title:'Power tariff for solar facility',url:'https://example.test/energy',
    excerpt:'Local electricity price',kind:'media',quality:52,indexed:t,precision:'published'});
  const edge=g.relation(topic,subject,'MENTIONED_IN',[ev],t);
  db.prepare('INSERT INTO kg_mentions VALUES(?,?,?,?)').run(topic,subject,ev,t);
  assert.equal(reviseTradeMentions(db,t+1),1);
  assert.equal(reviseTradeMentions(db,t+2),0);
  assert.equal(db.prepare('SELECT count(*) n FROM kg_mentions').get().n,0);
  const relation=graphQueries(db).relation(edge);
  assert.equal(relation.status,'nieaktualna');
  assert.equal(relation.evidence[0].id,ev);
  assert.deepEqual(relation.revisions.map(r=>r.status),['nieaktualna','ograniczona']);
  close();
});

test('upserts merge work already queued by the same event, group while preserving intermediate quote revisions',()=>{
  const {db,record,knowledge,close}=fixture(),t=sampleTime;
  const raw={symbol:'Brent USD',ts:t-DAY,value:70};
  record('fred-brent',{quotes:[raw]},t);
  record('fred-brent',{quotes:[{...raw,value:71}]},t+1);
  const statement=db.prepare(`INSERT INTO intel_groups VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,updated=excluded.updated`);
  for(const revision of ['a','b'])statement.run('one','Group','geo','PL','Europe',t,t,t,3,2,'','reported','[]',revision,1,1,'event-one',null,null);
  assert.equal(db.prepare('SELECT count(*) n FROM kg_inbox').get().n,3);
  assert.equal(knowledge.live(profiles.BALANCED.batch,t+5),3);
  assert.equal(db.prepare('SELECT value FROM kg_observations WHERE current=1').get().value,71);
  close();
});
test('archive expansion preserves the prior checkpoint and replays stored quotes exactly once',()=>{
  const {db,record,knowledge,close}=fixture(),t=sampleTime;
  const stamp={anchor:t,phase:3,processed:123,version:'kg-2',cursor:null};
  state(db).set('backfill',stamp);
  record('fred-brent',{quotes:[{symbol:'Brent USD',ts:t-650*DAY,value:70}]},t);
  knowledge.olderQuotes(1,t);
  const checkpoint=state(db).get('backfill-quotes-730-v1');
  assert.equal(checkpoint.processed,1);
  const restarted=knowledgeScheduler(db,':memory:',{now:()=>t});
  restarted.olderQuotes(10,t);
  restarted.live(10,t);
  assert.equal(db.prepare('SELECT count(*) n FROM kg_observations').get().n,1);
  assert.equal(state(db).get('backfill-quotes-730-v1').done,true);
  assert.deepEqual(state(db).get('backfill'),stamp);
  close();
});
test('admission counts allocated and sparse DB, WAL, SHM and operational cache with one limit',()=>{
  const directory=mkdtempSync(join(tmpdir(),'gp-kg-admission-')),file=join(directory,'main.sqlite');
  try{
    for(const name of [file,file+'-wal',file+'-shm',join(directory,'tmp.cache')])writeFileSync(name,'a');
    truncateSync(file,thresholds.sqlite);
    truncateSync(join(directory,'tmp.cache'),150*MiB);
    const allowed=storageAdmission(file,0);
    truncateSync(file+'-wal',9*MiB);
    assert.ok(allowed());
    truncateSync(file+'-wal',12*MiB);
    assert.equal(allowed(),false);
    assert.equal(thresholds.stop,thresholds.limit-thresholds.reserve);
  }finally{rmSync(directory,{recursive:true,force:true});}
});
test('six-hop graph traversal and stronger evidence for wider relation windows',()=>{
  const {db,knowledge,close}=fixture(),t=sampleTime,g=knowledge.graph;
  const fact=g.evidence({source:'fixture',title:'Published reading',url:'https://example.test/series',excerpt:'Verified',kind:'official',quality:90,indexed:t,precision:'event'});
  for(let i=0;i<7;i++)g.entity(node('TOPIC','topic:n'+i,'Topic '+i),t);
  for(let i=0;i<6;i++)g.relation('topic:n'+i,'topic:n'+(i+1),'PART_OF',[fact],t);
  const queries=graphQueries(db);
  assert.equal(queries.traverse('topic:n0','topic:n6',graphFilters({depth:'99'},t)).path.length,graphLimits.manualDepth);
  assert.equal(queries.traverse('topic:n0','topic:n6',graphFilters({depth:'99'},t,true)).path.length,0);
  const a={id:'a',seen:t,country:'PL',category:'geo',fingerprint:'one',title:'Baltic container terminal trade'},
    b={id:'b',seen:t-18*DAY,country:'DE',category:'transport',fingerprint:'two',title:'Trade in raw materials'};
  assert.equal(candidate(a,b,themes.trade,30,7),null);
  assert.equal(candidate(a,{...b,title:'Baltic container terminal trade volumes'},themes.trade,30,7)?.type,'SAME_TOPIC');
  close();
});

test('series returns at most 2000 ordered observations',()=>{
  const {db,knowledge,close}=fixture(),t=sampleTime,g=knowledge.graph;
  const target=g.entity(node('MARKET_INSTRUMENT','market:series','Series'),t);
  const evidence=g.evidence({source:'fixture',title:'Published reading',url:'https://example.test/series',
    excerpt:'Verified',kind:'measurement',quality:90,indexed:t,precision:'snapshot'});
  const put=db.prepare('INSERT INTO kg_observations VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  for(let i=0;i<2003;i++){
    const id=g.entity(node('OBSERVATION','sample:'+i,'Observation '+i),t);
    put.run(id,target,'fixture','value',i,'test',null,'snapshot',t-i*3600,t-i*3600,t,t,t,evidence,'source','test',1,null);
  }
  const result=graphQueries(db).series(target,{cutoff:t,limit:999999});
  assert.equal(result.length,graphLimits.series);
  assert.equal(result[0].value,0);
  assert.equal(result.at(-1).value,1999);
  close();
});
test('pending revisions survive worker restart, replay, PIT and delayed older input',()=>{
  const {db,record,close}=fixture(), t=sampleTime, row={symbol:'Brent USD',ts:t-DAY};
  for(const [i,value] of [70,70,71,72,70].entries())
    record('fred-brent',{quotes:[{...row,value}]},t+i);
  const kg=knowledgeScheduler(db,':memory:');
  kg.live(1,t+10);
  const next=knowledgeScheduler(db,':memory:');
  next.live(20,t+20);
  record('fred-brent',{quotes:[{...row,value:77}]},t-1);
  next.reconcile(10,t+21);
  const versions=db.prepare('SELECT value,current FROM kg_observations ORDER BY rowid').all();
  assert.deepEqual(versions.map(r=>r.value),[70,71,72,70]);
  assert.deepEqual(versions.map(r=>r.current),[0,0,0,1]);
  const pit=cutoff=>graphQueries(db).series('fred:DCOILBRENTEU',{cutoff}).map(r=>r.value);
  assert.deepEqual(pit(t+9),[]);
  assert.deepEqual(pit(t+10),[70]);
  assert.deepEqual(pit(t+20),[70]);
  close();
});

test('unchanged PortWatch fetches renew expiry without queuing snapshot work',()=>{
  const {db,record,knowledge,close}=fixture();
  const t=sampleTime;
  const port={layer:'port-activity',title:'Rotterdam',country:'NL',ts:t-DAY,lat:51.9,lon:4.5,
    value:0,detail:'Zawinięcia w ciągu doby · Kontenerowce 0',url:'https://portwatch.imf.org/pages/test',expires:3*DAY};
  const choke={...port,layer:'chokepoints',title:'Kanał',lat:null,lon:null};
  const row=layer=>db.prepare('SELECT rowid,ts,value,expires FROM snapshots WHERE layer=?').get(layer);
  const queue=()=>db.prepare("SELECT source_row,queued FROM kg_inbox WHERE kind='snapshot' ORDER BY source_row").all();
  try{
    assert.equal(record('port-activity',{snapshots:[port]},t),1);
    assert.equal(record('portwatch',{snapshots:[choke]},t),1);
    const first=row(port.layer),pending=queue();
    assert.equal(pending.length,2);
    assert.equal(record('port-activity',{snapshots:[port]},t+1000),1);
    assert.equal(record('portwatch',{snapshots:[choke]},t+1000),1);
    assert.deepEqual(queue(),pending);
    assert.deepEqual({...row(port.layer)},{...first,expires:t+3*DAY+1000});
    assert.equal(knowledge.live(10,t+1001),2);
    assert.equal(record('portwatch',{snapshots:[choke]},t+2000),1);
    assert.equal(record('port-activity',{snapshots:[port]},t+2000),1);
    assert.equal(queue().length,0);
    record('port-activity',{snapshots:[{...port,detail:'Zawinięcia w ciągu doby · Tankowce 0'}]},t+3000);
    assert.equal(queue().length,1);
    knowledge.live(10,t+3001);
    record('portwatch',{snapshots:[{...choke,ts:t,value:1}]},t+4000);
    assert.equal(row(choke.layer).ts,t);
    assert.equal(row(choke.layer).value,1);
    assert.equal(queue().length,1);
  }finally{close();}
});

test('SQLite storage accounting separates allocated table pages from indexes',async()=>{
 const {DatabaseSync}=await import('node:sqlite');
 const {storageBreakdown}=await import('./knowledge/scheduler.mjs');
 const db=new DatabaseSync(':memory:');
 try{
  db.exec('CREATE TABLE events(id TEXT PRIMARY KEY); CREATE TABLE si_state(id TEXT PRIMARY KEY);');
  const measured=storageBreakdown(db,123);
  assert.equal(measured.at,123);
  assert.ok(measured.categories.events>0);
  assert.ok(measured.categories.statistics>0);
  assert.ok(measured.categories.indexes>0);
  assert.equal(Object.values(measured.categories).reduce((a,b)=>a+b),measured.usage.reduce((a,b)=>a+b.bytes,0));
 }finally{db.close();}
});

test('NBP publication metadata keeps genuine capture clocks and resumes a bounded repair',()=>{
  const {db,record,knowledge,close}=fixture(), t=sampleTime;
  const ts=Date.UTC(2026,11,8), fetched=ts+DAY;
  try {
    assert.equal(quote({source:'nbp-usd',symbol:'USD/PLN',ts,value:4,fetched}).published,ts);
    assert.equal(quote({source:'nbp-usd',symbol:'USD/PLN',ts,value:4,fetched:ts-1}).published,undefined);
    assert.equal(quote({source:'ecb',symbol:'EUR/USD',ts,value:1.13,fetched}).published,undefined);
    record('nbp-usd',{quotes:[{symbol:'USD/PLN',ts,value:4}]},fetched);
    assert.equal(knowledge.live(10,t),1);
    // Simulate the evidence created by the previous version.
    db.exec("UPDATE kg_evidence SET published_at=NULL,precision='daily' WHERE source='nbp-usd'");
    const replay=()=>knowledgeScheduler(db,':memory:',{publicationDates:true});
    for(let i=0;i<5;i++)replay().repairPublicationDates(1,t+100);
    const journal=db.prepare(`SELECT o.current,o.indexed_at,o.fetched_at,o.available_at,o.supersedes,
      e.published_at,e.precision FROM kg_observations o JOIN kg_evidence e ON e.id=o.evidence
      WHERE o.source='nbp-usd' ORDER BY o.rowid`).all();
    assert.equal(journal.length,2);
    assert.equal(journal[0].current,0);
    assert.equal(journal[0].published_at,null);
    assert.equal(journal[1].current,1);
    assert.equal(journal[1].published_at,ts);
    assert.equal(journal[1].precision,'publication-date');
    assert.equal(journal[1].fetched_at,fetched);
    assert.equal(journal[1].available_at,fetched);
    assert.equal(journal[1].indexed_at,t+100);
    assert.ok(journal[1].supersedes);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  } finally { close(); }
});
