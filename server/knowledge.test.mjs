import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync } from 'node:fs';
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
import { guardDecision,MiB,thresholds,enforcePageBudget } from './knowledge/resources.mjs';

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
  assert.equal(db.prepare("SELECT count(*) n FROM kg_relations WHERE type='CONTRADICTS'").get().n,1);
  assert.equal(db.prepare("SELECT count(*) n FROM kg_relations WHERE status='sporna'").get().n,1);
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
    runner.live(10,t);
    assert.equal(db.prepare('SELECT count(*) n FROM kg_observations').get().n,2);
    runner.cycle({maintenance:true});
    const rows=db.prepare('SELECT value FROM kg_observations').all();
    assert.deepEqual(rows.map(x=>x.value),[71]);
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
