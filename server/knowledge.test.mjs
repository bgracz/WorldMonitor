import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from './store.mjs';
import { initIntelligence } from './intelligence/storage.mjs';
import { migrate,registerInputs,DAY } from './knowledge/storage.mjs';
import { knowledgeScheduler } from './knowledge/scheduler.mjs';
import { identify,instrument,quote,snapshot,eventEvidence } from './knowledge/normalization.mjs';
import { assess,candidate } from './knowledge/graph.mjs';
import { graphQueries,graphFilters } from './knowledge/queries.mjs';
import { guardDecision,MiB,thresholds } from './knowledge/resources.mjs';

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
