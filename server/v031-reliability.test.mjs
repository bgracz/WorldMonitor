import test from 'node:test';
import assert from 'node:assert/strict';
import {contract} from './intelligence/contracts.mjs';
import {validatePoints} from './intelligence/validation.mjs';
import {renderClaim} from './reasoning/claims.mjs';

const day=86_400_000, now=Date.UTC(2026,11,14,10);
const id='F00000000000000000001';
const id2='F00000000000000000002';
const measured={id,entity:'fred:SP500',predicate:'index',kind:'measurement',source:'FRED',origin:'fred',
  fingerprint:'sp500-v1',evidence:'obs-sp500',label:'S&P 500',value:6020,unit:'index-point',currency:null,
  indexed:now-day,observed:now-3*day,period:now-3*day,periodEnd:now-2*day,
  comparison:{baseline:6000,window:30,reference:'ref',change:20,pp:null,previous:{value:6000,evidence:'ref',period:now-4*day}}};
const official={...measured,id:id2,evidence:'direct-release',kind:'source-report',source:'FAA',origin:'FAA',
  fingerprint:'release-text',label:'DFW · Ground Stop Programs',detail:'STAFFING',entity:'airport:DFW',predicate:'source-report'};
const send=(interpretation,evidence)=>validatePoints({interpretation,hypotheses:[],uncertainties:[{text:'ograniczenie',refs:[evidence[0].id]}]},
  evidence,contract('analyst',{structured:true}),now,[]);

test('Facts preserve source, value, units, calendar and previous series in application-rendered output',()=>{
  const output=send([{text:'zmiana',refs:[id]}],[{id,fact:measured}]);
  assert.match(output.result.interpretation[0].text,/20 index-point.*6020 index-point/su);
  assert.match(output.result.interpretation[0].text,/2026-12-10.*2026-12-11/u);
  assert.deepEqual(output.result.interpretation[0].refs,[id]);
  assert.equal(renderClaim('pomiar',[{...measured,periodEnd:now+1}],now),null);
  assert.equal(renderClaim('pomiar',[{...measured,published:now+1}],now),null);
  assert.equal(renderClaim('zmiana',[{...measured,comparison:{change:900}}],now),null);
  assert.equal(renderClaim('wspólna-encja',[measured,official],now),null);
  assert.equal(renderClaim('rozbieżność',[measured,{...measured,id:id2,entity:'fed:DOW'}],now),null);
});

const point=(text,refs)=>({text,refs});
const legacy=(points,evidence,task='analyst')=>validatePoints({interpretation:points,hypotheses:[],
  uncertainties:[point('Dostępny materiał wymaga sprawdzenia.',[evidence[0].id])]},evidence,contract(task),now,[],false);

// The provider's raw rejected texts were not retained. These are reconstructions
// of the documented validation classes and must still fail closed.
const dates=[
  [121,'Wydarzenie nastąpiło 2026-12-14.',{title:'Zapowiedź decyzji',published:now,ts:now}],
  [129,'Raport opublikowano 2026-12-13.',{title:'Raport opublikowano',published:now,ts:now-day}],
  [137,'Dzisiejszy pomiar dotyczy ceny ropy.',{title:'Odczyt',measured:now-day,ts:now-day}],
  [145,'Ostrzeżenie obowiązuje w CST.',{title:'Ostrzeżenie w PST',ts:now}]
];
for(const [call,output,evidence] of dates)test('Rekonstrukcja odrzucenia daty #'+call,()=>{
  assert.throws(()=>legacy([point(output,['E1'])],[{id:'E1',...evidence}]),{code:'błędne-daty'});
});
for(const [call,text,title] of [
  [132,'Wzrost ceny ropy o 96 procent.','Wzrost ceny ropy o 4 procent.'],
  [138,'Ruch zmienił się o 4 punkty procentowe.','Ruch zmienił się o 4 procent.']
])test('Rekonstrukcja odrzucenia liczby lub jednostki #'+call,()=>{
  assert.throws(()=>legacy([point(text,['E1'])],[{id:'E1',title}]),{code:'błędne-liczby'});
});
test('Rekonstrukcja odrzucenia pustego podsumowania cotygodniowego #130',()=>{
  const spec=contract('weekly',{structured:true});
  assert.throws(()=>validatePoints({...spec.example,summary:[]},[{id,fact:measured}],spec,now,[]),
    {diagnostic:{issue:'schema.invalid_type',step:'schema',path:'$.summary',expected:'object',actual:'array'}});
});
test('Rekonstrukcja dwóch odrzuconych grup batch #124 i #131 oraz izolacja poprawnej grupy',()=>{
  const spec=contract('batch',{structured:true}),evidence=[{id,fact:measured}];
  const base={interpretation:[point('pomiar',[id])],hypotheses:[],uncertainties:[point('ograniczenie',[id])]};
  assert.throws(()=>validatePoints({...base,interpretation:[point('pomiar',[id2])]},evidence,spec,now,[],true,'$.analyses.wrong'),
    e=>e.diagnostic?.issue==='schema.invalid_evidence_id');
  assert.throws(()=>validatePoints({...base,interpretation:[]},evidence,spec,now,[],true,'$.analyses.empty'),
    e=>e.diagnostic?.issue==='schema.array_too_short');
  assert.match(validatePoints(base,evidence,spec,now,[],true,'$.analyses.correct').result.interpretation[0].text,/6020/);
});
for(const output of ['Termin wyborów został ustalony na maj 2029 r.','Kandydaci zrezygnowali z tradycyjnych wywiadów.',
  'Wszystkie lotniska zamknięto z powodu burz.','W cyberbezpieczeństwie cała energetyka zmierza ku większemu zagrożeniu.']){
  test('Regresja mylącego twierdzenia: '+output,()=>{
    assert.throws(()=>send([point(output,[id2])],[{id:id2,fact:official}]),{code:'brak-podstawy'});
  });
}

test('Structured statistical claims use only the independent validation result and its dates',()=>{
  const cutoff=Date.UTC(2026,11,15);
  const evidence={id:'F'+'a'.repeat(20),entity:'economic:a',source:'GlobalPulse Statistical Intelligence',
    indexed:cutoff,label:'Seria A ↔ Seria B',kind:'statistical-association',method:'pearson',coefficient:.57,
    sample:84,lag:-1,period:Date.UTC(2026,8,1),periodEnd:Date.UTC(2026,11,1),adjusted:.003};
  const rendered=renderClaim('zależność-statystyczna',[evidence],cutoff);
  const spec=contract('analyst',{structured:true,statistics:true});
  assert.equal(spec.version,'analyst-facts-v3');
  const response={interpretation:[{text:'zależność-statystyczna',refs:[evidence.id]}],hypotheses:[],
    uncertainties:[{text:'ograniczenie',refs:[evidence.id]}]};
  const validated=validatePoints(response,[{id:evidence.id,fact:evidence}],spec,cutoff,[]);
  assert.equal(validated.result.interpretation[0].text,rendered);
  assert.ok(!contract('analyst',{structured:true}).options.interpretation.includes('zależność-statystyczna'));
  assert.match(rendered,/0,57/);
  assert.match(rendered,/poza próbą/);
  assert.equal(renderClaim('zależność-statystyczna',[{...evidence,adjusted:.051}],cutoff),null);
  assert.equal(renderClaim('zależność-statystyczna',[{...evidence,periodEnd:cutoff+1}],cutoff),null);
  assert.equal(renderClaim('pomiar',[evidence],cutoff),null);
});
