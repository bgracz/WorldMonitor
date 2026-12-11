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
    const a=makeBudget(db,limits),b=makeBudget(other,limits);
    const late=Date.UTC(2026,11,31,23,59);
    const x=a.reserve(late,'event',700,'one');
    assert.ok(x.id);
    assert.equal(b.reserve(late,'event',400,'two').reason,'trwa-wywołanie');
    assert.equal(b.reserve(late+300_000,'event',1e9-400,'two').reason,'budżet-miesięczny');
    assert.equal(b.reserve(late+300_000,'event',100,'one').reason,'próba-już-zapisana');
    a.reconcile(x.id,20,late+300_000);
    assert.equal(b.totals(late+300_000).remaining,1e9);
    assert.ok(b.reserve(late+300_000,'analyst',1000,'two').id);
  } finally {db.close();other.close();rmSync(folder,{recursive:true,force:true});}
});

test('Rate cap counts all pools and blocks additional attempts after restart',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    const budget=makeBudget(db,limits);
    for(const kind of ['analyst','event','brief']) {
      const row=budget.reserve(NOW,kind,1);
      assert.ok(row.id);
      budget.settle(row.id,{status:'ok',cost:1,stage:4,elapsed:1},NOW);
    }
    assert.equal(makeBudget(db,limits).reserve(NOW,'analyst',1).reason,'limit-minutowy');
  } finally {db.close();}
});

test('Batch uses one reservation, validates groups independently and never publishes another group’s facts',async t=>{
  const {router,store}=setup(t,{predict:body=>{
    const payload=JSON.parse(body.messages[1].content);
    if(!payload.groups)return validResponse();
    const [a,b,c]=payload.groups, shape=body.response_format.json_schema.schema;
    assert.deepEqual(shape.properties.analyses.required,[a.id,b.id,c.id]);
    assert.deepEqual(shape.properties.analyses.properties[b.id].properties.interpretation.items.properties.refs.items.enum,[b.evidence[0].id]);
    const valid=(e,text)=>Object.fromEntries(Object.keys(answer).map(field=>[field,[{text,refs:[e]}]]));
    const reply={analyses:{
      [a.id]:valid(a.evidence[0].id,'Wstrząs o magnitudzie 7,1.'),
      [b.id]:valid(a.evidence[0].id,'Bez zmian.'),
      [c.id]:valid(c.evidence[0].id,'Kurs wynosi 90 PLN.')
    }};
    return validResponse({...priorTests.at(-1),content:JSON.stringify(reply)});
  }});
  await router.test();
  const result=await router.analyze({kind:'event',job:'batch:test',groups:[
    {id:'quake',title:'Wstrząs',evidence:[{title:'Magnituda 7.1'}]},
    {id:'damage',title:'Straty',evidence:[{title:'Straty pozostają nieznane'}]},
    {id:'price',title:'Rynek',evidence:[{title:'Kurs wynosi 80 PLN.'}]}
  ]});
  assert.equal(result.results.length,1);
  assert.deepEqual(result.rejected.map(x=>[x.group,x.code]),[['damage','błędne-odwołania'],['price','błędne-liczby']]);
  assert.equal(result.rejected[1].number,'90');
  assert.equal(result.rejected[1].unit,'PLN');
  const bill=store.db.prepare("select * from intel_premium_calls where job='batch:test'").all();
  assert.equal(bill.length,1);
  assert.equal(bill[0].cost,255420);
  assert.equal(bill[0].groups_n,3);
  assert.equal(bill[0].accepted_n,1);
  assert.deepEqual([router.overview().batching.groups,router.overview().batching.accepted,router.overview().batching.rejected],[3,1,2]);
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

test('Agent publishes only valid batch groups with remapped source URLs and does not retry unchanged rejections',async t=>{
  const fixture=setup(t,{predict:body=>{
    const payload=JSON.parse(body.messages[1].content);
    if(!payload.groups)return validResponse();
    const [a,b]=payload.groups;
    const item=ref=>Object.fromEntries(Object.keys(answer).map(field=>[field,[{text:'Dalsze obserwacje mogą wpłynąć na ocenę.',refs:[ref]}]]));
    const reply={analyses:{[a.id]:item(a.evidence[0].id),[b.id]:item(a.evidence[0].id)}};
    return validResponse({...priorTests.at(-1),content:JSON.stringify(reply)});
  }});
  const {store,router,config,fetcher}=fixture;
  assert.ok((await router.test()).result);
  const agent=createAgent(store,{auto:false,now:()=>NOW,fetcher,env:config});
  for(const [id,title] of [['one','Poziom wody na Odrze · odcinek północny'],['two','Poziom wody na Odrze · odcinek południowy']]) {
    const evidence=[{title,detail:'Zarejestrowano wysoki poziom wody.',url:'https://example.test/'+id,ts:NOW,source:'office',verification:'official'}];
    store.db.prepare(`INSERT INTO intel_groups VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id,title,'flood','PL','Europe',NOW,NOW,NOW,
      40,3,'Źródło urzędowe','official',JSON.stringify(evidence),'revision',1,1,id,null,null);
  }
  agent.job({id:'rank:batch',kind:'rank'});
  await agent.tick({scheduler:false});
  const documents=agent.memory.documents({kind:'analysis',before:NOW+1});
  assert.equal(documents.length,1);
  assert.equal(documents[0].body.evidence[0].url,'https://example.test/one');
  assert.equal(agent.operations().premium.stats.published,1);
  const exact=agent.operations().premium.history.find(call=>call.groups_n===2).results;
  assert.deepEqual(exact.map(row=>[row.title,row.status,row.documentId]),[
    ['Poziom wody na Odrze · odcinek północny','accepted','rank:batch:one'],
    ['Poziom wody na Odrze · odcinek południowy','rejected',null]
  ]);
  assert.equal(agent.operations().premium.batching.rejected,1);
  agent.job({id:'rank:duplicate',kind:'rank'});
  await agent.tick({scheduler:false});
  assert.equal(agent.operations().premium.balance.day,2);
  assert.equal(store.db.prepare("select state from intel_jobs where id='rank:duplicate'").get().state,'skipped');
});

test('A dated source supports an explicit year, but not a different year or a price with that number',()=>{
  const text='W 2026 r. odczyt Brent wynosił 101,36 USD za baryłkę.';
  const proof=[{id:'E3',title:'Brent USD',detail:'101,36 USD za baryłkę',date:'2026-12-08T00:00:00Z'}];
  const response=value=>JSON.stringify(Object.fromEntries(['interpretation','hypotheses','uncertainties']
    .map(field=>[field,[{text:value,refs:['E3']}]])));
  assert.ok(validateAnswer(response(text),proof));
  assert.throws(()=>validateAnswer(response(text.replace('2026','2025')),proof),{code:'błędne-daty'});
  assert.throws(()=>validateAnswer(response('Cena ropy Brent wynosiła 2026 USD.'),proof),{code:'błędne-liczby'});
});

test('Fresh critical data wakes a paced rank job and uses one future event credit',async t=>{
  const time=Date.UTC(2026,11,10,0,30);
  const fixture=setup(t,{time,predict:body=>{
    const payload=JSON.parse(body.messages[1].content);
    if(payload.task==='test')return validResponse();
    const ref=payload.evidence[0].id;
    const analyzed=Object.fromEntries(Object.keys(answer).map(field=>[field,[{text:'Dodatkowe odczyty są potrzebne.',refs:[ref]}]]));
    return validResponse({...priorTests.at(-1),content:JSON.stringify(analyzed)});
  }});
  const {store,router,config,fetcher}=fixture;
  assert.ok((await router.test()).result);
  store.record('usgs',{events:[{id:'critical-after-delay',cat:'earthquake',title:'Wstrząs sejsmiczny o magnitudzie 7.1',
    detail:'M 7.1',ts:time-1000,url:'https://example.invalid/quake-critical',lat:21,lon:40,accuracy:'USGS',high:true}]},time);
  const agent=createAgent(store,{auto:false,now:()=>time,fetcher,env:config});
  agent.job({id:'rank:delay',kind:'rank',due:time+30*60_000});
  agent.job({id:'cluster:urgent',kind:'cluster'});
  await agent.tick({scheduler:false});
  const call=store.db.prepare("select * from intel_premium_calls where job='rank:delay'").get();
  assert.ok(call?.slot>time);
  assert.equal(call.status,'ok');
  assert.equal(agent.operations().premium.balance.day,2);
});

test('Complex funded requests use up to 24 proofs and reserve for the serialized request',async t=>{
  const {router,store}=setup(t,{predict:body=>{
    if(JSON.parse(body.messages[1].content).task==='test')return validResponse();
    assert.equal(body.max_tokens,4096);
    assert.equal(JSON.parse(body.messages[1].content).evidence.length,24);
    assert.ok(Buffer.byteLength(body.messages.map(m=>m.content).join(''))<=20_000);
    const reserved=store.db.prepare("SELECT reserved FROM intel_premium_calls WHERE kind='analyst'").get().reserved;
    assert.equal(reserved,(Buffer.byteLength(JSON.stringify(body))+2048)*100+4096*400);
    return validResponse();
  }});
  await router.test();
  const evidence=[...testEvidence,...Array.from({length:21},(_,i)=>({id:'E'+(i+4),title:'Source report on several observations '+i,
    detail:'Opublikowane wyniki porównawcze w kilku sektorach. '.repeat(5),source:'Reference '+i,graphFact:i>=15}))];
  const result=await router.analyze({kind:'analyst',evidence,question:'Co wynika z materiałów?',job:'complex'});
  assert.equal(result.evidenceCount,24);
  const diagnostic=router.overview().history[0].diagnostic;
  assert.equal(diagnostic.evidenceCount,24);
  assert.equal(diagnostic.graphFacts,6);
});

test('Near the protected budget floor a large Analyst request falls back to a compact package',async t=>{
  const {router,store}=setup(t,{predict:body=>{
    if(JSON.parse(body.messages[1].content).task!=='test'){
      assert.ok(Buffer.byteLength(JSON.stringify(body))<=10_000);
      assert.equal(body.max_tokens,2048);
    }
    return validResponse();
  }});
  await router.test();
  const b=router.overview();
  const used=b.balance.remaining-b.scheduler.protectedCost;
  store.db.prepare("INSERT INTO intel_premium_calls(ts,kind,reserved,cost,status) VALUES(?,'event',?,?,'ok')")
    .run(NOW-120_000,used,used);
  const evidence=[...testEvidence,...Array.from({length:21},(_,i)=>({id:'E'+(i+4),title:'Zapis porównawczy '+i,detail:'Dowód źródłowy, oryginalny kontekst i pomiar. '.repeat(7)}))];
  const result=await router.analyze({kind:'analyst',evidence,question:'Co wynika z materiałów?',job:'protected'});
  assert.ok(result.result,result.reason);
  assert.ok(result.evidenceCount<=12);
  assert.ok(router.overview().balance.spent<=1e9);
});
