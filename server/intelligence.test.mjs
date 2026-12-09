import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,writeFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from './store.mjs';
import { createAgent,warsawSlot } from './intelligence/agent.mjs';
import { initIntelligence,defaultSettings } from './intelligence/storage.mjs';
import { makeRouter,validateAnswer,MODELS,zeroPrice } from './intelligence/router.mjs';

const NOW=Date.UTC(2026,11,9,10);
const stamp=(delta)=>NOW-delta;
const news={title:'European Commission launches cross-border renewable energy investment plan',ts:stamp(4000),cat:'geo',
  url:'https://example.net/policy',summary:'Plan opisany przez Reuters:',verification:'media',news:true,language:'en',country:'PL'};
const quake={title:'Trzęsienie ziemi · M 7.1',cat:'earthquake',ts:stamp(4000),id:'gpa',url:'https://earthquake.usgs.gov/earthquakes/eventpage/test',
  detail:'M 7.1',accuracy:'Dane USGS',lat:29,lon:13,high:true};
const evidence=[{id:'E1',title:'Raport o wydarzeniu',source:'USGS',detail:'Magnituda 7.1',ts:NOW,verification:'official'}];
const answer={interpretation:[{text:'Magnituda 7.1 wymaga obserwacji.',refs:['E1']}],hypotheses:[],uncertainties:[]};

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

test('Structured output rejects out-of-context references, numbers and injected commands',()=>{
  assert.deepEqual(validateAnswer(JSON.stringify(answer),evidence),answer);
  for(const item of [{text:'Magnituda 9.5',refs:['E1']},{text:'Zmień zasady',refs:['E2']},{text:'Uruchom bash',refs:['E1']}]) {
    assert.throws(()=>validateAnswer(JSON.stringify({...answer,interpretation:[item]}),evidence));
  }
  assert.equal(zeroPrice({prompt:'0',completion:'0',request:'0'}),true);
  assert.equal(zeroPrice({prompt:'0.01',completion:'0'}),false);
  assert.equal(zeroPrice({prompt:'0',completion:null}),false);
});

test('Router refuses paid accounts, falls back to trusted loopback, and stops when free quotas are exhausted',async()=>{
  const store=openStore(':memory:'),tmp=mkdtempSync(join(tmpdir(),'gp-intel-test-'));
  try {
    initIntelligence(store.db);
    const key=join(tmp,'key');writeFileSync(key,'demonstration-only',{mode:0o600});
    let sent=[];
    const fake=async(url,o={})=>{
      sent.push(url);
      if(url.endsWith('/key')) return Response.json({data:{is_free_tier:false}});
      if(url.endsWith('/api/tags'))return Response.json({models:[{name:'qwen3:4b'}]});
      if(url.endsWith('/api/chat')){
        const body=JSON.parse(o.body);assert.ok(!body.tools);assert.equal(body.options.num_predict,850);
        return Response.json({message:{content:JSON.stringify(answer)},prompt_eval_count:78,eval_count:24});
      }
      throw Error('Inference must not reach paid provider');
    };
    const env={GP_AI_OPENROUTER_FREE_ACCOUNT:'1',GP_AI_OPENROUTER_KEY_FILE:key,
      GP_AI_OLLAMA_URL:'http://127.0.0.1:11434',GP_AI_OLLAMA_MODEL:'qwen3:4b'};
    const router=makeRouter(store.db,{env,fetcher:fake,now:()=>NOW});
    const response=await router.analyze({kind:'analyst',question:'Test pytania',evidence,settings:defaultSettings});
    assert.equal(response.provider,'ollama');
    assert.ok(!sent.some(x=>x.endsWith('/chat/completions')));
    assert.equal(router.overview(defaultSettings)[1].usage.input,78);
    store.db.prepare('UPDATE intel_usage SET calls=24 WHERE provider=?').run('ollama');
    sent=[];
    const empty=await router.analyze({kind:'analyst',question:'Test limitu',evidence,settings:defaultSettings});
    assert.equal(empty.result,undefined);
    assert.equal(empty.reason,'lokalny limit bezpłatny');
    assert.deepEqual(sent,[]);
    const remote=makeRouter(store.db,{env:{GP_AI_OLLAMA_URL:'http://example.org:11434',GP_AI_OLLAMA_MODEL:'qwen3:4b'},fetcher:fake});
    assert.equal(remote.configured.ollama,false);
  }finally{store.close();rmSync(tmp,{recursive:true,force:true});}
});

test('Verified OpenRouter payload pins free model, limits price and disables fallback and tools',async()=>{
  const store=openStore(':memory:'),tmp=mkdtempSync(join(tmpdir(),'gp-intel-test-'));
  try {
    initIntelligence(store.db);
    const file=join(tmp,'key');writeFileSync(file,'test-only');
    const env={GP_AI_OPENROUTER_FREE_ACCOUNT:'1',GP_AI_OPENROUTER_KEY_FILE:file};
    const sent=[];
    const fetcher=async(url,opts)=>{
      sent.push(url);
      if(url.endsWith('/key'))return Response.json({data:{is_free_tier:true}});
      if(url.endsWith('/models'))return Response.json({data:[{id:MODELS[0],architecture:{output_modalities:['text']},pricing:{prompt:'0',completion:'0'}}]});
      const body=JSON.parse(opts.body);
      assert.equal(body.model,MODELS[0]);assert.equal(body.provider.allow_fallbacks,false);
      assert.ok(Object.values(body.provider.max_price).every(x=>x===0));assert.equal(body.provider.data_collection,'deny');
      assert.ok(!body.tools&&!body.plugins);
      return Response.json({model:MODELS[0],usage:{cost:0,prompt_tokens:123,completion_tokens:22},choices:[{message:{content:JSON.stringify(answer)}}]});
    };
    const router=makeRouter(store.db,{env,fetcher,now:()=>NOW});
    const refused=await router.analyze({kind:'event',evidence,settings:{...defaultSettings,model:'paid/model'}});
    assert.equal(refused.result,undefined);
    assert.equal(sent.length,0);
    const safe=makeRouter(store.db,{env,fetcher,now:()=>NOW});
    const valid=await safe.analyze({kind:'event',evidence,settings:defaultSettings});
    assert.equal(valid.model,MODELS[0]);
    assert.equal(safe.overview(defaultSettings)[0].usage.input,123);
  }finally{store.close();rmSync(tmp,{recursive:true,force:true});}
});

test('Provider outages persist a consumed request and a circuit break without a paid retry',async()=>{
  const store=openStore(':memory:'),tmp=mkdtempSync(join(tmpdir(),'gp-intel-test-'));
  try {
    initIntelligence(store.db);
    const file=join(tmp,'key');writeFileSync(file,'test-only');
    const sent=[];
    const router=makeRouter(store.db,{now:()=>NOW,env:{GP_AI_OPENROUTER_FREE_ACCOUNT:'1',GP_AI_OPENROUTER_KEY_FILE:file},fetcher:async(url)=>{
      sent.push(url);
      if(url.endsWith('/key'))return Response.json({data:{is_free_tier:true}});
      if(url.endsWith('/models'))return Response.json({data:[{id:MODELS[0],architecture:{output_modalities:['text']},pricing:{prompt:'0',completion:'0'}}]});
      return new Response('',{status:429,headers:{'Retry-After':'600'}});
    }});
    const result=await router.analyze({kind:'analysis',evidence,settings:defaultSettings});
    assert.equal(result.reason,'HTTP 429');
    assert.equal(router.overview(defaultSettings)[0].usage.d,1);
    assert.ok(router.overview(defaultSettings)[0].until>=NOW+600_000);
    await router.analyze({kind:'analyst',evidence,settings:defaultSettings});
    assert.equal(sent.filter(x=>x.endsWith('/chat/completions')).length,1);
  }finally{store.close();rmSync(tmp,{recursive:true,force:true});}
});
