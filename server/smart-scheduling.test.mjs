import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { CAPS,makeBudget,protectedPrice } from './intelligence/budget.mjs';
import { DAY,HOUR,reportTime,reportNames,debitHistory,scheduleView } from './intelligence/scheduling.mjs';
import { material,snapshot,related } from './intelligence/selection.mjs';
import { openStore } from './store.mjs';
import { createAgent } from './intelligence/agent.mjs';
import { unsupportedQuantity } from './intelligence/numbers.mjs';

const BASE=Date.UTC(2026,9,24), MIN=60_000;
function simulate(days,{start=BASE,useful=()=>true,cost=370_000}={}) {
  const db=new DatabaseSync(':memory:');
  let budget=makeBudget(db,CAPS), sent=0, protectedSent=0, spent=0;
  const logs=[];
  const mock=(t,kind,report=null)=>{
    const claim=budget.reserve(t,kind,Math.max(cost,protectedPrice),'mock:'+t+':'+kind+':'+report,{report});
    if(!claim.id)return claim;
    const valid=sent%13!==7;
    budget.settle(claim.id,{status:valid?'ok':'błędne-liczby',stage:valid?4:3,cost,elapsed:11},t);
    sent++;
    protectedSent+=Number(kind==='brief'||kind==='analyst');
    spent+=cost;
    logs.push({t,kind,report,valid});
    return claim;
  };
  try {
    for(let d=0;d<days;d++) {
      const day=start+DAY*d;
      for(let h=0;h<24;h++) {
        const t=day+h*HOUR;
        if(h===8)budget=makeBudget(db,CAPS); // process restart rebuilds accounting from SQLite
        for(let burst=0;burst<11;burst++) {
          const time=t+burst*61_000;
          if(useful(time,'event'))mock(time,'event');
        }
        if(useful(t,'country'))mock(t+15*MIN,'country');
        if(useful(t,'pair'))mock(t+16*MIN,'pair');
        if(h>=0&&h<9)mock(t+17*MIN,'analyst');
        const available=reportNames(day);
        for(const named of available) {
          if(reportTime(day,named)===t) {
            assert.ok(mock(t+18*MIN,'brief',named).id,'scheduled report should have a dedicated call');
            assert.equal(mock(t+19*MIN,'brief',named).reason,'briefing-już-rozliczony');
          }
        }
        if(h===12) {
          const extra=mock(t+18*MIN,'brief');
          if(available.length===3)assert.equal(extra.reason,'rezerwa-briefingów');
          else assert.ok(extra.id);
        }
        const totals=budget.totals(t+20*MIN);
        assert.ok(totals.day<=CAPS.day&&totals.attemptsMonth<=CAPS.month&&totals.spent<=CAPS.budget);
        if(h===11){
          const today=logs.filter(row=>row.t>=day&&row.kind==='event');
          assert.ok(today.length<=12,'busy morning cannot consume afternoon capacity');
        }
      }
    }
    const recorded=db.prepare('SELECT coalesce(sum(cost),0) cost,count(*) n FROM intel_premium_calls').get();
    assert.equal(recorded.cost,spent);
    assert.equal(recorded.n,sent);
    return {sent,protectedSent,spent,logs};
  } finally {db.close();}
}

test('48 hours, saturated morning, restarts, DST and protected evening/Sunday briefings',()=>{
  const r=simulate(2);
  assert.equal(r.sent,96);
  assert.equal(r.protectedSent,24);
  assert.equal(r.logs.filter(x=>x.report==='weekly').length,1);
  assert.equal(r.logs.find(x=>x.report==='morning').t,BASE+5*HOUR+18*MIN);
  assert.equal(r.logs.filter(x=>x.report==='morning').at(-1).t,BASE+DAY+6*HOUR+18*MIN);
});

test('A complete calendar month, mock API and all five pools under load',()=>{
  const r=simulate(31,{start:Date.UTC(2026,11,1)});
  assert.equal(r.sent,1488);
  assert.equal(r.protectedSent,372);
  assert.equal(r.spent,550_560_000);
  assert.ok(r.logs.some(x=>!x.valid),'billed API rejections must be included');
});
test('No significant items for two days leaves all automatic credits unused',()=>{
  assert.equal(simulate(2,{useful:()=>false}).sent,24);
});

test('Early escalation borrows at most twice and debits the released pool after restart',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    const budget=makeBudget(db,CAPS),time=BASE+30*MIN;
    for(let i=0;i<3;i++) {
      const t=time+i*61_000;
      const call=budget.reserve(t,'event',1000,null,{critical:true});
      assert.ok(call.id);
      budget.settle(call.id,{status:'ok',cost:1000,stage:4,elapsed:1},t);
    }
    const future=db.prepare('SELECT slot,ts FROM intel_premium_calls WHERE slot>ts').all();
    assert.equal(future.length,2);
    assert.equal(makeBudget(db,CAPS).reserve(time+4*61_000,'event',1000,null,{critical:true}).reason,'okno-harmonogramu');
    assert.equal(budget.reserve(BASE+HOUR+MIN,'event',1000).reason,'okno-harmonogramu');
  } finally {db.close();}
});
test('Carryover one window only, event/test share slots and region/pair openings alternate',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    const budget=makeBudget(db,CAPS),t=BASE+12*HOUR;
    assert.equal(budget.check(t,'pair',1000),null); // the immediately preceding pair credit can carry
    assert.equal(budget.check(BASE+HOUR,'pair',1000).until,BASE+2*HOUR);
    for(const kind of ['event','test']) {
      const call=budget.reserve(t,kind,1000);assert.ok(call.id);
      budget.settle(call.id,{status:'ok',cost:1000,stage:4,elapsed:1},t);
    }
    assert.equal(budget.check(t,'event',1000).reason,'okno-harmonogramu');
    const slots=db.prepare('SELECT slot FROM intel_premium_calls ORDER BY id').all();
    assert.deepEqual(slots.map(x=>x.slot),[t,t-HOUR]);
    const tomorrow=budget.overview(BASE+DAY+1000);
    assert.equal(tomorrow.balance.day,0);
    assert.equal(tomorrow.scheduler.hours[1].actual,null);
  } finally {db.close();}
});
test('Financial reserve, external remaining credit and monthly hard cap fail closed',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    const time=Date.UTC(2026,11,31,20), budget=makeBudget(db,CAPS);
    const reserved=12*protectedPrice;
    assert.equal(budget.check(time,'event',1e9-reserved+1).reason,'rezerwa-finansowa-briefingów-i-analyst');
    assert.equal(budget.reserve(time,'event',300_000,null,{accountRemaining:1_000_000}).reason,'rezerwa-finansowa-briefingów-i-analyst');
    const first=budget.reserve(time,'event',1e9-reserved);
    budget.settle(first.id,{status:'błędne-liczby',stage:3,cost:1e9-reserved,elapsed:1},time);
    assert.ok(budget.reserve(time+MIN,'brief',protectedPrice,null,{report:'evening'}).id);
    assert.equal(budget.totals(time+MIN).held,protectedPrice);
    assert.equal(budget.check(time+MIN+500,'analyst',1e9).reason,'trwa-wywołanie');
    assert.equal(budget.check(time+3*MIN,'analyst',1e9).reason,'budżet-miesięczny');
    db.exec(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<1498)
      INSERT INTO intel_premium_calls(ts,kind,reserved,cost,status) SELECT ${time-DAY},'event',0,0,'ok' FROM seq`);
    assert.equal(budget.check(time+5*MIN,'analyst',1000).reason,'limit-miesięczny');
    const next=time+4*HOUR;
    assert.equal(budget.totals(next).attemptsMonth,0);
    assert.equal(budget.totals(next).held,protectedPrice);
  } finally {db.close();}
});
test('Historical briefing calls preserve global totals and debit excess unknown calls to event pacing',()=>{
  const rows=Array.from({length:4},()=>({ts:BASE+4*HOUR,kind:'brief',job:'manual:old',status:'ok'}));
  const view=scheduleView(BASE+6*HOUR,debitHistory(rows,BASE));
  assert.equal(view.pools.find(x=>x.pool==='event').used,3);
  assert.equal(view.pools.find(x=>x.pool==='brief').used,1);
  assert.equal(view.hours[4].actual,4);
  assert.equal(view.briefSlots.find(x=>x.slot==='morning').used,false);
});

const item={country:'PL',region:'Europe',cat:'flood',first:BASE,last:BASE,level:3,verification:'multiple',
  title:'Wzrost poziomu wody na Odrze',evidence:[{title:'Poziom wody na Odrze wynosi 220 cm',source:'dep',verification:'official'}]};
test('Duplicate articles are skipped, material escalations and documented numerical updates are selected',()=>{
  const before=snapshot(item), republished=snapshot({...item,evidence:[...item.evidence,{...item.evidence[0],source:'mirror'}]});
  assert.equal(material(before,republished).change,0);
  assert.equal(material(before,snapshot({...item,level:4})).reason,'eskalacja');
  assert.equal(material(before,snapshot({...item,evidence:[{...item.evidence[0],title:'Poziom wody na Odrze wynosi 240 cm'}]})).reason,'zmiana-udokumentowanej-wartości');
  assert.equal(material(before,snapshot({...item,verification:'official'})).reason,'potwierdzenie-urzędowe');
  assert.equal(material(before,snapshot(item,['region-pair'])).reason,'istotne-powiązanie');
  assert.equal(related(item,{...item,title:'Poziom wody na Odrze alarmowy'}),true);
  assert.equal(related(item,{...item,region:'Asia',country:'JP'}),false);
});
test('Queue preserves a deferred candidate across restart without stopping local jobs',async()=>{
  const store=openStore(':memory:');
  try {
    const t=BASE+26*MIN;
    const agent=createAgent(store,{now:()=>t,env:{},auto:false});
    store.db.prepare(`INSERT INTO intel_groups VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run('testgroup',item.title,item.cat,'PL','Europe',BASE,BASE,BASE,
      30,3,'Źródło urzędowe','official',JSON.stringify(item.evidence.map(e=>({...e,url:'https://example.test/odr',ts:BASE}))),
      'revision',1,1,'ev',null,null);
    store.db.prepare("INSERT INTO intel_premium_calls(ts,kind,reserved,cost,status,slot) VALUES(?, 'event', 1, 1, 'ok', ?)").run(BASE,BASE);
    agent.job({id:'rank:smoke',kind:'rank'});
    agent.job({id:'cluster:smoke',kind:'cluster'});
    await agent.tick({scheduler:false});
    const rows=store.db.prepare("SELECT id,state,due,error FROM intel_jobs ORDER BY id").all();
    assert.equal(rows[0].state,'done');
    assert.equal(rows[1].state,'waiting');
    assert.equal(rows[1].due,BASE+HOUR);
    assert.equal(rows[1].error,'okno-harmonogramu');
    const restarted=createAgent(store,{now:()=>t+MIN,env:{},auto:false});
    await restarted.tick({scheduler:false});
    assert.equal(restarted.operations().scheduling.waiting.length,1);
    assert.equal(restarted.operations().premium.balance.day,1);
  } finally {store.close();}
});

for(const [claim,evidence,cause] of [
  ['Wartość wynosi 1,5 mln USD.','Wartość wynosi USD 1,500,000.00.'],
  ['Wartość wynosi 1 500 000 PLN.','Wartość wynosi 1.500.000,00 zł.'],
  ['Temperatura spadła do −10 °C.','Temperatura spadła do 14 °F.'],
  ['Wiatr 36 km/h.','Wiatr 10 m/s.'],
  ['Zmiana wynosi 0,25 p.p.','Zmiana wynosi 25 bps.'],
  ['Wartość wynosi 1,5 mln PLN.','Wartość wynosi 1,5 mln USD.','niezgodna-jednostka'],
  ['Inflacja wzrosła o 3 p.p.','Inflacja wzrosła o 3%.','niezgodna-jednostka'],
  ['Zginęło 12 osób.','Ewakuowano 12 osób.','niezgodny-kontekst'],
  ['Ruch statków wzrósł o 4%.','Ropa wzrosła o 4%.','niezgodny-kontekst'],
  ['Prędkość to 35 km/h.','Prędkość to 10 m/s.','brak-wartości-w-dowodach'],
  ['Wysokość 1,250 m.','Wysokość 1250 m.','niejednoznaczny-format']
])test('Liczby i jednostki · '+claim+' / '+evidence,()=>{
  const issue=unsupportedQuantity(claim,[evidence]);
  assert.equal(issue?.cause,cause);
});

test('Production regression · Brent subject from cited heading applies to the reported price',()=>{
  const brent={title:'Brent USD',detail:'101,36 USD za baryłkę · zmiana +6,48%'};
  const copper={title:'Cena miedzi USD',detail:'101,36 USD · zmiana +6,48%'};
  assert.equal(unsupportedQuantity('Cena ropy Brent wynosiła 101,36 USD.',[brent]),null);
  assert.equal(unsupportedQuantity('Cena ropy Brent wynosiła 101,36 USD.',[copper])?.cause,'niezgodny-kontekst');
  assert.equal(unsupportedQuantity('Cena ropy Brent wynosiła 101,36 EUR.',[brent])?.cause,'niezgodna-jednostka');
  assert.equal(unsupportedQuantity('Cena ropy Brent wynosiła 101,35 USD.',[brent])?.cause,'brak-wartości-w-dowodach');
  assert.equal(unsupportedQuantity('Ropa Brent kosztowała 101,36 USD za tonę.',[brent])?.cause,'niezgodna-jednostka');
  assert.equal(unsupportedQuantity('Ropa Brent kosztowała 101,36 USD za baryłkę.',[brent]),null);
});

test('Resource Expansion can sustain the full protected schedule and daily pools at a higher mock cost',()=>{
  const start=Date.UTC(2026,11,1);
  const result=simulate(31,{start,cost:550_000});
  assert.equal(result.sent,1488);
  assert.equal(result.protectedSent,372);
  assert.equal(result.spent,818_400_000);
  assert.ok(result.spent<CAPS.budget);
});
