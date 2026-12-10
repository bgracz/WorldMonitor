import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from './store.mjs';
import { initIntelligence } from './intelligence/storage.mjs';
import { CAPS,makeBudget } from './intelligence/budget.mjs';
import { createAgent } from './intelligence/agent.mjs';
import { MODEL } from './intelligence/router.mjs';
import { makeFeed } from './intelligence/feed.mjs';

const NOW=Date.UTC(2026,11,10,12),DAY=86_400_000;
const evidence=[{id:'E1',title:'Odczyt rzeki',source:'fixture',country:'PL',verification:'official',url:'https://example.test/river',ts:NOW}];
const statement=text=>[{text,refs:['E1']}];
function document(memory,{id,scope=id,title=id,kind='analysis',created=NOW-1000,model=MODEL,level=3,cat='flood',country='PL',cached=false,text=title}) {
  memory.putDocument({id,scope,title,kind,created,model,cat,country,start:created-1000,end:created,
    body:{summary:'Zapis źródłowy',mode:model===MODEL?'llm':'rules',cached,
      interpretation:model===MODEL?statement(text):[],hypotheses:model===MODEL?statement('Hipoteza · '+title):[],
      uncertainties:model===MODEL?statement('Brak odczytu · '+title):[],evidence,
      sections:{priority:level,group:kind==='analysis'?[{id:scope,title,level}]:[]}}});
}
function seedGroup(db,id,cat='flood'){
  db.prepare('INSERT INTO intel_groups VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,'Grupa '+id,cat,'PL','Europe',NOW-3000,NOW-1000,NOW-1000,
    90,4,'Urzędowy odczyt','official',JSON.stringify(evidence),id,1,1,'event-'+id,52,21);
}

test('Feed selects real saved interpretations, excludes cached answers and reads repeatedly without ledger or provider activity',()=>{
  const store=openStore(':memory:');
  let paid=0,t=NOW;
  try {
    const agent=createAgent(store,{auto:false,env:{},now:()=>t,fetcher:async()=>{paid++;throw Error('Network forbidden');}});
    const {db}=store,{memory}=agent;
    seedGroup(db,'north');seedGroup(db,'south','weather');
    agent.configure({watches:['PL']});
    document(memory,{id:'verified',scope:'north',title:'Odczyt krytyczny',level:4,text:'Udokumentowany wzrost poziomu wody.'});
    document(memory,{id:'yesterday',scope:'south',created:Date.UTC(2026,11,9,22,59)});
    document(memory,{id:'after-midnight',scope:'north',created:Date.UTC(2026,11,9,23,1)});
    document(memory,{id:'copied',cached:true});
    document(memory,{id:'deterministic',model:'rules'});
    document(memory,{id:'chat',kind:'answer'});
    document(memory,{id:'pl-report',scope:'PL',kind:'country',created:NOW-2000});
    document(memory,{id:'de-report',scope:'DE',kind:'country',country:'DE',created:NOW-500});
    document(memory,{id:'morning',scope:'morning',kind:'brief'});
    db.prepare('INSERT INTO intel_connections VALUES(?,?,?,?,?,?,?)').run('pair','north','south',NOW-1000,'Temat wspólny',
      JSON.stringify({summary:'Zbieżność czasowa.',alternative:'Zdarzenia niezależne.',evidence}),'niski');
    const api=makeFeed(agent,()=>t);
    const first=api.feed();
    assert.deepEqual(first.counts,{accepted:5,groups:1,connections:1,findings:5});
    assert.equal(first.highlights[0].documentId,'verified');
    assert.equal(first.highlights[0].text,'Udokumentowany wzrost poziomu wody.');
    assert.equal(first.regions[0].id,'pl-report');
    assert.equal(first.connections[0].analysis,null);
    assert.equal(first.connections[0].catB,'weather');
    assert.equal(api.connection('pair').body.alternative,'Zdarzenia niezależne.');
    assert.equal(first.briefing.id,'morning');
    assert.equal(first.nextBriefing.slot,'evening');
    assert.ok(first.watchlist.every(x=>['uncertainties','hypotheses'].includes(x.kind)));
    assert.ok(!first.latest.some(x=>['copied','deterministic','chat'].includes(x.id)));
    assert.equal(api.feed(),first);
    t+=60_000;
    document(memory,{id:'pair-result',scope:'pair',kind:'connection',created:t-1000});
    const second=api.feed();
    assert.equal(second.connections[0].analysis.id,'pair-result');
    assert.equal(paid,0);
    assert.equal(db.prepare('SELECT count(*) n FROM intel_premium_calls').get().n,0);
    assert.equal(db.prepare('SELECT count(*) n FROM intel_jobs').get().n,0);
  } finally {store.close();}
});

test('Result filters, empty feeds and a stable cursor handle tied timestamps',()=>{
  const store=openStore(':memory:');
  try {
    const agent=createAgent(store,{auto:false,env:{},now:()=>NOW});
    const query=makeFeed(agent,()=>NOW);
    assert.deepEqual(query.feed().counts,{accepted:0,groups:0,connections:0,findings:0});
    assert.equal(query.feed().briefing,null);
    const {memory}=agent;
    for(let i=0;i<20;i++)document(memory,{id:'recent:'+i,created:NOW-1000,title:'Zapis fali '+i});
    document(memory,{id:'old',created:NOW-3*DAY});
    document(memory,{id:'news-rules',kind:'country',country:'DE',cat:'economy',model:'rules',level:1});
    document(memory,{id:'ignored-chat',kind:'answer'});
    const page=query.list({model:'llm',kind:'analysis',country:'PL',cat:'flood',from:'2026-12-10',to:'2026-12-10',level:'3',q:'fali'});
    assert.equal(page.items.length,18);
    const next=query.list({model:'llm',kind:'analysis',q:'fali',after:page.after});
    assert.equal(next.items.length,2);
    assert.equal(new Set([...page.items,...next.items].map(x=>x.id)).size,20);
    assert.deepEqual(query.list({model:'rules',kind:'country',country:'DE',cat:'economy',level:'1'}).items.map(x=>x.id),['news-rules']);
    assert.equal(query.list({model:'all'}).items.some(x=>x.id==='ignored-chat'),false);
    assert.equal(query.list({from:'2026-02-31'}),null);
    assert.equal(query.list({after:'bad cursor'}),null);
    assert.equal(query.list({level:'-1'}),null);
  } finally {store.close();}
});

test('Reconstructed historical links prove exact IDs and survive document retention; unknown links remain unknown',()=>{
  const store=openStore(':memory:');
  try {
    const memory=initIntelligence(store.db),db=store.db;
    makeBudget(db,CAPS);
    const insert=db.prepare('INSERT INTO intel_premium_calls(ts,kind,job,reserved,cost,status,published,groups_n,group_keys,diagnostic) VALUES(?,?,?,?,?,?,?,?,?,?)');
    insert.run(NOW-5000,'event','rank:legacy',1,1,'częściowa',1,3,'["north","south","missing"]',JSON.stringify({groups:[{group:'south',code:'błędne-liczby'}]}));
    insert.run(NOW-5000,'brief','brief:lost',1,1,'ok',1,null,null,null);
    insert.run(NOW-5000,'analyst','analyst:old',1,1,'ok',1,null,null,null);
    document(memory,{id:'rank:legacy:north',scope:'north',title:'Oryginalny wynik'});
    document(memory,{id:'unrelated-newer',scope:'north',title:'Inny wynik',created:NOW+1000});
    document(memory,{id:'rank:legacy:south',scope:'south',model:'rules'});
    document(memory,{id:'analyst:old',kind:'answer',cached:true});
    createAgent(store,{auto:false,env:{},now:()=>NOW});
    let history=makeBudget(db,CAPS).overview(NOW).history;
    const batch=history.find(call=>call.id===1);
    assert.deepEqual(batch.results.map(r=>[r.scope,r.status,r.documentId]),[
      ['north','accepted','rank:legacy:north'],['south','rejected',null],['missing','unavailable',null]]);
    assert.ok(history.slice(0,2).every(call=>call.results[0].publication==='unknown'));
    db.prepare('DELETE FROM intel_document WHERE id=?').run('rank:legacy:north');
    createAgent(store,{auto:false,env:{},now:()=>NOW});
    history=makeBudget(db,CAPS).overview(NOW).history;
    assert.equal(history.find(call=>call.id===1).results[0].publication,'expired');
    assert.equal(history.find(call=>call.id===1).results[0].documentId,'rank:legacy:north');
    assert.equal(db.prepare('SELECT count(*) n, sum(cost) cost FROM intel_premium_calls').get().cost,3);
  } finally {store.close();}
});

test('New targets retain titles through failures and distinguish accepted outputs that were never published',()=>{
  const store=openStore(':memory:');
  try {
    const memory=initIntelligence(store.db),budget=makeBudget(store.db,CAPS);
    const call=budget.reserve(NOW,'analyst',1000,'analyst:one',{targets:[{scope:'thread',title:'Pytanie użytkownika'}]});
    budget.settle(call.id,{cost:1000,elapsed:1,stage:4,status:'ok'},NOW);
    assert.equal(budget.overview(NOW).history[0].results[0].publication,'none');
    memory.transaction(()=>{
      document(memory,{id:'analyst:one',kind:'answer',scope:'thread',created:NOW});
      budget.publish(call.id,'thread','analyst:one','Pytanie użytkownika');
    });
    const output=budget.overview(NOW).history[0].results[0];
    assert.equal(output.publication,'available');
    assert.equal(output.documentId,'analyst:one');
    const rejected=budget.reserve(NOW+60_000,'analyst',1000,'analyst:two',{targets:[{scope:'thread',title:'Kolejne pytanie'}]});
    budget.settle(rejected.id,{cost:1000,elapsed:1,stage:3,status:'błędne-liczby'},NOW+60_000);
    const result=budget.overview(NOW+60_000).history[0].results[0];
    assert.equal(result.title,'Kolejne pytanie');
    assert.equal(result.status,'rejected');
    assert.equal(result.documentId,null);
  } finally {store.close();}
});
