import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,writeFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from './store.mjs';
import { makeBudget,CAPS,money } from './intelligence/budget.mjs';
import { makeRouter,MODEL,PROVIDER,testEvidence,validateAnswer } from './intelligence/router.mjs';
import { initIntelligence } from './intelligence/storage.mjs';
import { createAgent } from './intelligence/agent.mjs';

const NOW=Date.UTC(2026,11,10,9);
const limits={...CAPS};
const answer={
  hypotheses:[
    {refs:['E1','E2'],text:'Wzrost ceny ropy może być powiązany ze spadkiem ruchu statków, choć brak bezpośrednich dowodów na przyczynowość.'},
    {refs:['E1','E2','E3'],text:'Inne czynniki ekonomiczne lub logistyczne mogą wpływać jednocześnie na cenę ropy i poziom ruchu statków.'}
  ],
  interpretation:[
    {refs:['E1'],text:'Cena ropy wzrosła o 4 procent.'},
    {refs:['E2'],text:'Ruch statków spadł o 20 procent.'}
  ],
  uncertainties:[
    {refs:['E3'],text:'Przyczyna spadku ruchu statków jest nieznana.'},
    {refs:['E1','E2','E3'],text:'Nie ma potwierdzenia, że zmiana ceny ropy jest przyczyną spadku ruchu statków.'}
  ]
};
const priorTests=[
  {name:'CoreWeave: tylko reasoning',provider:'CoreWeave',content:'',reasoning:'Incomplete analysis',usage:{prompt_tokens:117,completion_tokens:16,cost:.00000623}},
  {name:'CoreWeave: trzy puste tablice',provider:'CoreWeave',content:JSON.stringify({interpretation:[],hypotheses:[],uncertainties:[]}),
    usage:{prompt_tokens:214,completion_tokens:19,cost:.00000965}},
  {name:'Google: przetłumaczone klucze',provider:'Google',content:JSON.stringify({interpretacja:answer.interpretation,hipotezy:answer.hypotheses,niepewności:answer.uncertainties}),
    usage:{prompt_tokens:197,completion_tokens:826,completion_tokens_details:{reasoning_tokens:91},cost:.00031509}},
  {name:'Google Vertex: poprawna struktura',provider:'Google',content:JSON.stringify(answer),
    usage:{prompt_tokens:314,completion_tokens:631,completion_tokens_details:{reasoning_tokens:295},cost:.00025542}}
];
const validResponse=(options=priorTests.at(-1),more={})=>Response.json({
  model:MODEL,provider:options.provider,id:'gen-123',usage:options.usage,
  choices:[{finish_reason:'stop',message:{content:options.content,reasoning:options.reasoning},...more}]
});
const key={limit:1,limit_remaining:.997,usage_monthly:.003,limit_reset:'monthly',is_free_tier:false};
const credit={total_credits:5,total_usage:.003};
const endpoint={tag:'google-vertex/global',supported_parameters:['structured_outputs','response_format','reasoning','max_tokens'],
  pricing:{prompt:'0.00000009',completion:'0.00000036'}};

function setup(t,{time=NOW,account=key,credits=credit,route=endpoint,predict=()=>validResponse(),file=':memory:',env={}}={}) {
  const temp=mkdtempSync(join(tmpdir(),'gp-premium-'));
  t.after(()=>rmSync(temp,{recursive:true,force:true}));
  const envFile=join(temp,'key');
  writeFileSync(envFile,'example-key',{mode:0o600});
  const config={GP_AI_PREMIUM_ENABLED:'1',GP_AI_OPENROUTER_KEY_FILE:envFile,...env};
  const store=openStore(file);
  t.after(()=>store.close());
  const sent=[];
  const fetcher=async(url,options)=>{
    sent.push(url);
    assert.ok(url.startsWith('https://openrouter.ai/api/v1/'));
    if(url.endsWith('/key'))return Response.json({data:account});
    if(url.endsWith('/credits'))return Response.json({data:credits});
    if(url.endsWith('/endpoints'))return Response.json({data:{id:MODEL,endpoints:[route]}});
    if(url.includes('/generation?'))return Response.json({data:{total_cost:'0.00025542'}});
    assert.ok(url.endsWith('/chat/completions'));
    return predict(JSON.parse(options.body),options);
  };
  const make=()=>makeRouter(store.db,{env:config,now:()=>time,fetcher,jitter:()=>0,canWrite:store.canWrite});
  return {router:make(),store,sent,make,config,fetcher,advance:ms=>time+=ms};
}
const candidate=(text,refs=['E1'])=>({...answer,interpretation:[{text,refs}]});
for(const [i,fixture] of priorTests.entries())test('Regresja '+fixture.name,async t=>{
  const fixtureReply=()=>validResponse(fixture);
  const {router,store}=setup(t,{predict:fixtureReply});
  if(i<3)assert.throws(()=>validateAnswer(fixture.content,testEvidence));
  const result=await router.test();
  assert.equal(!!result.result,i===3);
  assert.equal(result.cost,money(fixture.usage.cost));
  assert.equal(router.overview().balance.spent,result.cost);
  assert.equal(router.ready(),i===3);
  assert.equal(store.db.prepare('select cost from intel_premium_calls').get().cost,result.cost);
  if(i===3)assert.deepEqual(result.result,answer);
});

test('Router pins Vertex, strict dynamic schema and prompt. One test runs under concurrent clicks',async t=>{
  const {router,make,sent}=setup(t,{predict:(body,options)=>{
    assert.equal(body.model,MODEL);
    assert.equal(body.max_tokens,2048);
    assert.equal(body.stream,false);
    assert.deepEqual(body.reasoning,{effort:'medium'});
    assert.deepEqual(body.provider,{only:[PROVIDER],allow_fallbacks:false,require_parameters:true,data_collection:'deny',
      max_price:{prompt:.1,completion:.4,request:0}});
    for(const k of ['temperature','tools','plugins','transforms','models'])assert.ok(!(k in body));
    assert.equal(options.redirect,'error');
    assert.equal(body.response_format.type,'json_schema');
    assert.equal(body.response_format.json_schema.strict,true);
    const schema=body.response_format.json_schema.schema;
    assert.equal(schema.additionalProperties,false);
    for(const section of Object.values(schema.properties)) {
      assert.deepEqual(section.items.properties.refs.items.enum,['E1','E2','E3']);
      assert.equal(section.items.additionalProperties,false);
    }
    assert.match(body.messages[0].content,/Nie tłumacz nazw kluczy JSON/);
    const request=JSON.parse(body.messages[1].content);
    assert.ok(!request.evidence.some(x=>'url' in x));
    assert.ok(Buffer.byteLength(body.messages.map(x=>x.content).join(''))<=10_000);
    return validResponse();
  }});
  assert.equal((await router.analyze({kind:'event',evidence:testEvidence})).reason,'wymagany-test-połączenia');
  assert.equal(sent.length,0);
  const attempts=await Promise.all([router.test(),make().test(),router.test()]);
  assert.equal(attempts.filter(x=>x.result).length,1);
  assert.equal(sent.filter(x=>x.endsWith('/chat/completions')).length,1);
  assert.equal(make().ready(),true);
  assert.equal(router.overview().stats.reasoning,295);
  assert.equal(router.overview().stats.output,631);
  assert.equal(router.overview().stats.published,0);
});

for (const [name,args,reason] of [
  ['brak PREMIUM',{env:{GP_AI_PREMIUM_ENABLED:'0'}},'premium-wyłączony'],
  ['zmiana modelu',{env:{GP_AI_OPENROUTER_MODEL:'unknown'}},'błędna-konfiguracja'],
  ['budżet powyżej 1 USD',{env:{GP_AI_MONTHLY_BUDGET_USD:'1.01'}},'błędna-konfiguracja'],
  ['nielimitowany klucz',{account:{...key,limit:null}},'limit-klucza-niezweryfikowany'],
  ['klucz bez resetu miesięcznego',{account:{...key,limit_reset:null}},'limit-klucza-niezweryfikowany'],
  ['wyczerpany limit klucza',{account:{...key,limit_remaining:.00001}},'limit-klucza'],
  ['brak środków',{credits:{total_credits:5,total_usage:5}},'brak-środków'],
  ['wysoka cena',{route:{...endpoint,pricing:{...endpoint.pricing,completion:'0.000000401'}}},'cennik-lub-trasa-niezweryfikowana'],
  ['inny dostawca',{route:{...endpoint,tag:'other'}},'cennik-lub-trasa-niezweryfikowana'],
  ['brak schema u dostawcy',{route:{...endpoint,supported_parameters:['response_format']}},'cennik-lub-trasa-niezweryfikowana']
])test('Blokada przed płatnym żądaniem: '+name,async t=>{
  const {router,sent}=setup(t,args);
  assert.equal((await router.test()).reason,reason);
  assert.ok(sent.every(x=>!x.endsWith('/chat/completions')));
  assert.equal(router.overview().balance.attemptsMonth,0);
});

test('Brak kosztu i timeout zachowują rezerwacje, znana generacja daje się uzgodnić',async t=>{
  const known=setup(t,{predict:()=>validResponse({...priorTests.at(-1),usage:{prompt_tokens:5}})});
  const call=await known.router.test();
  assert.equal(call.reason,'koszt-nierozliczony');
  assert.equal(call.cost,null);
  assert.equal(known.router.overview().balance.unresolved,1);
  assert.ok(known.router.overview().balance.held>0);
  known.advance(121_000);
  await known.make().reconcile();
  assert.equal(known.router.overview().balance.held,0);
  assert.equal(known.router.overview().balance.spent,255420);
  assert.equal(known.router.ready(),false);

  const lost=setup(t,{predict:()=>{throw new DOMException('secret payload','TimeoutError');}});
  assert.equal((await lost.router.test()).reason,'timeout');
  assert.equal(lost.make().overview().balance.unresolved,1);
  lost.advance(15_000);
  assert.equal((await lost.make().test()).reason,'przerwa-dostawcy');
  assert.equal(lost.sent.filter(x=>x.endsWith('/chat/completions')).length,1);
});

test('429 persists safe diagnostics and honors Retry-After after restart',async t=>{
  const {router,make,sent}=setup(t,{predict:()=>Response.json({error:{code:'limit',message:'Bearer example-key https://vendor.invalid/path',
    metadata:{limit_source:'provider',provider_name:'Google',provider_error_code:'VertexQuota'}}},{status:429,headers:{'Retry-After':'600'}})});
  const result=await router.test();
  assert.equal(result.reason,'limit-dostawcy');
  const overview=make().overview(),diag=overview.history[0].diagnostic;
  assert.equal(diag.http,429);
  assert.equal(diag.retryAfter,600_000);
  assert.equal(diag.limitSource,'provider');
  assert.equal(diag.providerCode,'VertexQuota');
  assert.ok(!JSON.stringify(overview).includes('example-key'));
  assert.ok(!JSON.stringify(overview).includes('vendor.invalid'));
  assert.equal(overview.until,NOW+600_000);
  await make().test();
  assert.equal(sent.filter(x=>x.endsWith('/chat/completions')).length,1);
});
test('Truncation never publishes and billed failures keep usage',async t=>{
  const {router}=setup(t,{predict:()=>validResponse(priorTests.at(-1),{finish_reason:'length'})});
  assert.equal((await router.test()).reason,'odpowiedź-ucięta');
  assert.equal(router.overview().stats.technical,0);
  assert.equal(router.overview().balance.spent,255420);
});
test('Oversize cost trips a persistent guard',async t=>{
  const {router,make}=setup(t,{predict:()=>validResponse({...priorTests.at(-1),usage:{cost:.01}})});
  assert.equal((await router.test()).reason,'koszt-lub-tokeny-poza-rezerwacją');
  assert.equal(make().overview().guardBlocked,true);
  assert.equal(make().overview().balance.spent,10_000_000);
});

test('SQLite accounting uses integers and rechecks usage across handles and UTC months',t=>{
  for(const [v,x] of [['1.00',1e9],['1e-10',1],['0.00025542',255420],['0.00000036',360],[null,null],['1e99',null]])
    assert.equal(money(v),x);
  assert.equal(money('0.0000000009',Math.floor),0);
  const folder=mkdtempSync(join(tmpdir(),'gp-budget-'));
  const path=join(folder,'data.sqlite');
  const db=new DatabaseSync(path),other=new DatabaseSync(path);
  try {
    const a=makeBudget(db,{...limits,budget:1000}),b=makeBudget(other,{...limits,budget:1000});
    const late=Date.UTC(2026,11,31,23,59);
    const x=a.reserve(late,'event',700,'one');
    assert.ok(x.id);
    assert.equal(b.reserve(late,'event',400,'two').reason,'trwa-wywołanie');
    assert.equal(b.reserve(late+300_000,'event',400,'two').reason,'budżet-miesięczny');
    assert.equal(b.reserve(late+300_000,'event',100,'one').reason,'próba-już-zapisana');
    a.reconcile(x.id,20,late+300_000);
    assert.equal(b.totals(late+300_000).remaining,1000);
    assert.ok(b.reserve(late+300_000,'analyst',1000,'two').id);
  } finally {db.close();other.close();rmSync(folder,{recursive:true,force:true});}
});

test('Global caps reserve analyst/brief calls and block daily, monthly and rolling-minute overshoot',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    const budget=makeBudget(db,limits);
    for(let i=0;i<24;i++) {
      const t=NOW+i*60_000,kind=i<18?'event':'brief';
      if(i===18)assert.equal(budget.reserve(t,'test',1).reason,'limit-dzienny');
      const x=budget.reserve(t,kind,1);
      assert.ok(x.id);
      budget.settle(x.id,{status:'ok',cost:1,stage:4,elapsed:1},t);
    }
    assert.equal(budget.reserve(NOW+1_500_000,'analyst',1).reason,'limit-dzienny');
    const t=NOW+86_400_000;
    for(let i=0;i<3;i++) {
      const x=budget.reserve(t,'event',1);
      budget.settle(x.id,{status:'ok',cost:1,stage:4,elapsed:1},t);
    }
    assert.equal(budget.reserve(t,'brief',1).reason,'limit-minutowy');
    assert.equal(makeBudget(db,{...limits,month:27}).reserve(t+86_400_000,'brief',1).reason,'limit-miesięczny');
  } finally {db.close();}
});

test('Additive migration preserves legacy data and paid briefing/analyst publish through the same ledger',async t=>{
  const fixture=setup(t,{predict:body=>{
    const evidence=JSON.parse(body.messages[1].content).evidence;
    const complete=evidence[0].source==='Scenariusz kontrolny'?answer:Object.fromEntries(Object.keys(answer).map(field=>[field,
      [{text:'Zakres odczytu wymaga dalszej obserwacji.',refs:[evidence[0].id]}]]));
    const fixture={...priorTests.at(-1),content:JSON.stringify(complete)};
    return validResponse(fixture);
  }});
  const {store,router,config,fetcher}=fixture;
  const before=initIntelligence(store.db);
  before.putDocument({id:'preserved',kind:'brief',scope:'morning',title:'Archiwalny briefing',start:NOW-20_000,end:NOW-10_000,
    created:NOW-5000,model:'google/gemma:free',body:{summary:'Zapis z poprzedniej wersji'}});
  store.db.exec("INSERT INTO intel_usage VALUES('openrouter','previous','2026-12-10',1,231,96,0)");
  store.record('usgs',{events:[{id:'quake',cat:'earthquake',title:'Wstrząs sejsmiczny o magnitudzie 7.1',ts:NOW-1000,
    detail:'Magnituda 7.1',url:'https://example.invalid/quake',lat:21,lon:40,high:true}]},NOW);
  assert.ok((await router.test()).result);
  const agent=createAgent(store,{auto:false,now:()=>NOW,fetcher,env:config});
  agent.job({id:'cluster:test',kind:'cluster'});
  await agent.tick({scheduler:false});
  agent.job({id:'brief:test',kind:'brief',scope:'morning',payload:{mode:'morning',at:NOW}});
  store.db.prepare('INSERT INTO intel_threads VALUES(?,?,?)').run('thread',NOW,'Pytanie');
  store.db.prepare('INSERT INTO intel_messages VALUES(?,?,?,?,NULL)').run('message','thread',NOW,'Co wydarzyło się przez ostatnią dobę?');
  agent.job({id:'analyst:test',kind:'analyst',scope:'message'});
  await agent.tick({scheduler:false});
  const ops=agent.operations();
  assert.equal(ops.premium.stats.published,2);
  assert.equal(ops.premium.stats.attempts,3);
  assert.equal(store.db.prepare('SELECT model FROM intel_document WHERE id=?').get('preserved').model,'google/gemma:free');
  assert.equal(store.db.prepare('SELECT calls FROM intel_usage').get().calls,1);
  assert.equal(agent.memory.documents({kind:'answer',before:NOW+1})[0].model,MODEL);
  assert.ok(agent.memory.documents({kind:'brief',before:NOW+1}).some(x=>x.model===MODEL));
});
