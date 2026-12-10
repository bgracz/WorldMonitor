import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from './store.mjs';
import { createAgent,warsawSlot } from './intelligence/agent.mjs';
import { initIntelligence } from './intelligence/storage.mjs';

const NOW=Date.UTC(2026,11,9,10);
const stamp=(delta)=>NOW-delta;
const news={title:'European Commission launches cross-border renewable energy investment plan',ts:stamp(4000),cat:'geo',
  url:'https://example.net/policy',summary:'Plan opisany przez Reuters:',verification:'media',news:true,language:'en',country:'PL'};
const quake={title:'Trzęsienie ziemi · M 7.1',cat:'earthquake',ts:stamp(4000),id:'gpa',url:'https://earthquake.usgs.gov/earthquakes/eventpage/test',
  detail:'M 7.1',accuracy:'Dane USGS',lat:29,lon:13,high:true};

test('Warsaw wall clock is correct across DST and weekly boundaries',()=>{
  assert.equal(warsawSlot(Date.UTC(2026,2,28,12),'morning').at,Date.UTC(2026,2,28,6));
  assert.equal(warsawSlot(Date.UTC(2026,2,29,12),'morning').at,Date.UTC(2026,2,29,5));
  assert.equal(warsawSlot(Date.UTC(2026,2,29,21),'weekly').at,Date.UTC(2026,2,29,18));
  assert.equal(warsawSlot(Date.UTC(2026,9,25,22),'evening').at,Date.UTC(2026,9,25,20));
});

test('Processing groups syndicated articles and persists critical alerts, briefing, country and memory without LLM',async()=>{
  const store=openStore(':memory:');
  try {
    store.record('feed-a',{events:[news]},NOW);
    store.record('feed-b',{events:[{...news,title:'European Commission launches major cross-border renewable energy investment plan',url:'https://mirror.org/policy'}]},NOW);
    store.record('usgs',{events:[quake]},NOW);
    const agent=createAgent(store,{now:()=>NOW,auto:false,env:{}});
    agent.job({id:'run:a',kind:'cluster'});
    await agent.tick({scheduler:false});
    const groups=agent.memory.groups({since:NOW-60_000,until:NOW});
    const merged=groups.find(g=>g.cat==='geo');
    assert.equal(groups.length,2);
    assert.equal(merged.articles,2);
    assert.equal(merged.independent,1);
    assert.equal(groups.find(x=>x.cat==='earthquake').level,4);
    assert.equal(agent.operations().metrics.alerts,1);
    agent.job({id:'brief:a',kind:'brief',payload:{mode:'morning',at:NOW}});
    agent.job({id:'country:PL:a',kind:'country',scope:'PL'});
    agent.job({id:'event:a',kind:'event',scope:groups[0].id});
    await agent.tick({scheduler:false});
    const first=agent.memory.documents({kind:'brief',before:NOW+1})[0];
    assert.equal(first.model,'rules');
    assert.ok(first.body.evidence.length>1);
    assert.equal(agent.memory.documents({country:'PL',kind:'country',before:NOW+1}).length,1);
    assert.equal(agent.memory.documents({query:'renewable',before:NOW+1}).length,2);
    assert.equal(agent.operations().metrics.deferred,3);
  } finally {store.close();}
});

test('Queue restores unfinished work and completed tasks remain idempotent',async()=>{
  const store=openStore(':memory:');
  try {
    const m=initIntelligence(store.db);
    m.enqueue({id:'pending',kind:'cluster',now:NOW,due:NOW});
    m.enqueue({id:'completed',kind:'cluster',now:NOW,due:NOW});
    m.claim(NOW,true);
    m.complete('completed',null,NOW);
    const agent=createAgent(store,{now:()=>NOW,env:{},auto:true});
    await agent.tick({scheduler:false});
    assert.equal(store.db.prepare('select state from intel_jobs where id=?').get('pending').state,'done');
    assert.equal(agent.job({id:'completed',kind:'cluster'}),false);
    agent.stop();
  } finally{store.close();}
});
