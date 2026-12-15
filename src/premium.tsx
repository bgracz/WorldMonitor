import { useState } from 'react';
import { Activity, ShieldCheck } from 'lucide-react';
import { api, number, stamp } from './model';
import { resultHref } from './intelligence-data';
import { SmartSchedule,type Scheduler,type Selection,type BatchStats } from './smart-schedule';

type NumericSource={value:string;unit:string;scale:number;context:string};
type Reliability={days:number;full:number;normalized:number;partial:number;rejected:number;firstFull:number;first:number;retry:number;recovered:number;
  valid:number;sections:number;briefOk:number;briefs:number;usefulCost:number;lostCost:number;unknownCost:number;input:number;output:number;reasoning:number;elapsed:number;timed:number;
  timeline:{at:number;total:number;full:number;normalized:number;partial:number}[];errors:Record<string,number>;
  withStatisticalEvidence:number;withAssociation:number;evidencedFindings:number;hypotheses:number;measuredCalls:number;
  skips:{reason:string|null;n:number}[]};
type Diagnostic={contract?:string;step?:string;issue?:string;path?:string;expected?:string;actual?:number|string;pack?:string;normalizations?:string[];issues?:Diagnostic[];phase?:string;http?:number;code?:string;limitSource?:string;providerName?:string;
  providerCode?:string;description?:string;retryAfter?:number;finish?:string;section?:string;refs?:string;group?:string;number?:string;unit?:string;scale?:number;context?:string;validator?:string;cause?:string;
  contextBytes?:number;wireBytes?:number;maxTokens?:number;evidenceCount?:number;graphFacts?:number;
  sourceNumbers?:NumericSource[];groups?:(Diagnostic&{code:string;group:string})[]};
type LinkedResult={title:string;scope:string;status:string;reason:string|null;documentId:string|null;publication:'available'|'expired'|'unknown'|'none'};
type Call={quality?:string;retry_of?:number;id:number;ts:number;kind:string;cost:number|null;reserved:number;elapsed:number|null;status:string;stage:number;
  results:LinkedResult[];published:number;groups_n:number|null;accepted_n:number|null;input:number|null;output:number|null;reasoning:number|null;cached:number|null;generation:string|null;diagnostic:Diagnostic|null};
export type Premium={reliability:Reliability[];configuration:{context:number;wire:number;evidence:number;graphFacts:number;groups:number;timeout:number;output:number;compact:{wire:number;output:number}};model:string;provider:string;configured:boolean;tested:boolean;status:string;reason:string|null;until:number|null;
  guardBlocked:boolean;automatic:boolean;testGate:{reason:string;until?:number}|null;gate:{reason:string;until?:number}|null;error:{reason:string;at:number;diagnostic:Diagnostic}|null;
  account:{limit:number;remaining:number;monthly:number;balance:number;at:number}|null;
  rates:{input:number;output:number;at:number}|null;limits:{budget:number;day:number;month:number;rpm:number;reserve:number};
  balance:{today:number;spent:number;remaining:number;held:number;unresolved:number;attemptsMonth:number;day:number;minute:number;reset:number};
  stats:{attempts:number;http:number;technical:number;schema:number;evidence:number;accepted:number;published:number;apiErrors:number;rejected:number;partial:number;
    input:number;output:number;reasoning:number;cached:number;mean:number;median:number;p95:number;averageSuccess:number|null};
  daily:{day:string;count:number;accepted:number;cost:number;tokens:number;elapsed:number;timed:number}[];
  tasks:Record<string,{count:number;cost:number;accepted:number}>;scheduler:Scheduler;batching:BatchStats;errors:Record<string,number>;last:number|null;history:Call[];projected:number};
type Test={accepted:boolean;reason?:string;until?:number;elapsed?:number|null;cost?:number|null;stage?:number};

const stages=['Brak odpowiedzi API','Odpowiedź HTTP','Poprawna technicznie','Poprawny schemat','Zgodne odwołania, liczby i daty'];
const fx=4.0;
const usdValue=new Intl.NumberFormat('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:9});
const exchange=new Intl.NumberFormat('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:8});
const usd=(nano:number|null|undefined)=>nano==null?'—':usdValue.format(nano/1e9)+' USD';
const amount=(nano:number|null|undefined)=>nano==null?'—':usd(nano)+' / ≈ '+exchange.format(nano*fx/1e9)+' PLN';
const when=(t:number|null|undefined)=>t?stamp.format(t):'—';
const ms=(n:number|null|undefined)=>n==null?'—':number.format(n)+' ms';
const percent=(part:number,whole:number)=>whole?number.format(100*part/whole)+'%':'—';
const outcomes:Record<string,string>={ok:'Zaakceptowana',pending:'Oczekuje na rozliczenie',częściowa:'Częściowa'};
const resultStates:Record<string,string>={accepted:'Zaakceptowana',rejected:'Odrzucona',pending:'W toku',unknown:'Status niedostępny',unavailable:'Zapis historyczny'};
const publications:Record<LinkedResult['publication'],string>={available:'Opublikowana',expired:'Dokument po retencji',unknown:'Brak zachowanego odnośnika',none:'Bez publikacji'};
const diagLabels:Partial<Record<keyof Diagnostic,string>>={contract:'Kontrakt',step:'Walidacja',issue:'Naruszenie',path:'Pole JSON',expected:'Oczekiwano',actual:'Typ lub długość',pack:'Pakiet',normalizations:'Normalizacja',phase:'Etap',http:'HTTP',code:'Kod',limitSource:'Źródło limitu',providerName:'Dostawca',
  providerCode:'Kod dostawcy',description:'Komunikat',retryAfter:'Retry-After',finish:'Zakończenie',section:'Sekcja odpowiedzi',refs:'Odwołania',group:'Grupa',number:'Zakwestionowana liczba',unit:'Jednostka',scale:'Mnożnik',
  context:'Kontekst',validator:'Wersja walidatora',cause:'Przyczyna',sourceNumbers:'Wartości w dowodach'};

function Metrics({rows}:{rows:[string,string|number][]}) {
  return <div className="coverage-grid premium-metrics">{rows.map(([label,value])=><div key={label}><span>{label}</span>
    <b>{typeof value==='number'?number.format(value):value}</b></div>)}</div>;
}

function Chart({title,points,show}:{title:string;points:{label:string;value:number}[];show?:(value:number)=>string}) {
  const peak=Math.max(1,...points.map(x=>x.value));
  return <div><h4>{title}</h4><div className="intel-bars premium-bars" aria-label={title}>
    {points.length?points.map(x=><div key={x.label} style={{height:(x.value>0?Math.max(3,100*x.value/peak):0)+'%'}}
      title={x.label+' · '+(show||number.format)(x.value)}/>):<small>Brak pomiarów</small>}
  </div></div>;
}

function DiagnosticRows({diagnostic}:{diagnostic:Diagnostic|null|undefined}) {
  if(!diagnostic)return null;
  const rows=(Object.keys(diagLabels) as (keyof Diagnostic)[]).filter(key=>diagnostic[key]!=null);
  return <><dl className="premium-diagnostic">{rows.map(key=><div key={key}><dt>{diagLabels[key]}</dt>
    <dd>{key==='retryAfter'?ms(Number(diagnostic[key])):key==='sourceNumbers'?
      diagnostic.sourceNumbers?.map(x=>[x.value,x.scale===1?'':'× '+x.scale,x.unit,x.context].filter(Boolean).join(' ')).join(' · ')||'—':
      String(diagnostic[key])}</dd></div>)}</dl>
    {diagnostic.issues?.map((issue,i)=><DiagnosticRows key={i} diagnostic={issue}/>)}{diagnostic.groups?.map(group=><DiagnosticRows key={group.group} diagnostic={group}/>)} </>;
}
export function PremiumOperations({data,selection,active,refresh,blocked,jobName}:{
  data:Premium;selection:Selection;active:boolean;refresh:()=>void;blocked:boolean;jobName:Record<string,string>}) {
  const [testing,setTesting]=useState(false);
  const [test,setTest]=useState<Test>();
  const [error,setError]=useState('');
  async function connect() {
    setTesting(true);setError('');setTest(undefined);
    try {setTest(await api<Test>('/api/intelligence/test-connection',undefined,{}));}
    catch(e){setError((e as Error).message);}
    finally{setTesting(false);refresh();}
  }
  const {stats,balance,account,limits}=data;
  const until=Math.max(data.until||0,test?.until||0,data.testGate?.until||0);
  let cumulative=0;
  const series=(value:(day:Premium['daily'][number])=>number)=>data.daily.map(day=>({label:day.day,value:value(day)}));
  const names:Record<string,string>={...jobName,test:'Test Connection'};
  return <>
    {data.reliability&&<ReliabilityPanel items={data.reliability}/>}
    <SmartSchedule schedule={data.scheduler} selection={selection} batching={data.batching} remaining={balance.remaining}
      attempts={stats.attempts} active={active&&data.automatic} errors={data.errors}/>
    <section className="panel premium-main">
      <div className="panel-title"><h2><ShieldCheck size={16}/>Model i dostawca</h2><span className="intel-badge">PREMIUM</span></div>
      <div className="intel-pad">
        <div className="intel-doc-top"><h3>GPT-OSS 120B</h3><span className="intel-model">{data.status}</span></div>
        <p className="intel-meta">OpenRouter · Google Vertex · Reasoning Medium</p>
        <Metrics rows={[['Ostatnia zweryfikowana odpowiedź',when(data.last)],['Ostatni błąd',data.reason||'—'],
          ['Najwcześniejsza kolejna próba',until>Date.now()?when(until):'Bez przerwy dostawcy'],['Budżet',data.gate?.reason||'Limit aktywny'],
          ['Kontekst / limit odpowiedzi',number.format(data.configuration.context)+' B / '+number.format(data.configuration.output)+' tok.'],
          ['Dowody / fakty grafu',data.configuration.evidence+' / '+data.configuration.graphFacts],
          ['Pakiet chroniony · żądanie / odpowiedź',number.format(data.configuration.compact.wire)+' B / '+number.format(data.configuration.compact.output)+' tok.'],
          ['Analizy automatyczne',data.automatic?'Włączone':'Wstrzymane'],
          ['Odczyt limitu i salda',when(account?.at)],['Weryfikacja cennika',when(data.rates?.at)]]}/>
        {data.error&&<details className="premium-call"><summary>{when(data.error.at)} · {data.error.reason}</summary>
          <DiagnosticRows diagnostic={data.error.diagnostic}/></details>}
        <div className="intel-actions"><button type="button" className="outline" disabled={testing||blocked||!data.configured||data.guardBlocked||until>Date.now()}
          onClick={()=>void connect()}>{testing?'Test w toku…':'Test Connection'}</button>
          <small>Jedna próba z puli wydarzeń i wspólnego budżetu.</small></div>
        {test&&<p className="intel-note" role="status">{test.accepted?'Walidacja zaliczona':test.reason||'Walidacja odrzucona'}
          {test.stage!=null?' · '+stages[test.stage]:''} · {ms(test.elapsed)} · {amount(test.cost)}</p>}
        {error&&<p className="error" role="alert">{error}</p>}
      </div>
    </section>
    <div className="intel-work-grid premium-main">
      <section className="panel">
        <div className="panel-title"><h2>Koszty API</h2><span className="intel-meta">UTC</span></div>
        <div className="intel-pad">
          <Metrics rows={[['Dzisiaj',amount(balance.today)],['Bieżący miesiąc',amount(balance.spent)],['Budżet miesięczny',amount(limits.budget)],
            ['Pozostały budżet aplikacji',amount(balance.remaining)],['Nierozliczone rezerwacje · '+balance.unresolved,amount(balance.held)],
            ['Wykorzystanie + rezerwacje',percent(balance.spent+balance.held,limits.budget)],['Prognoza liniowa',amount(data.projected)],
            ['Średni koszt zaakceptowanej analizy',amount(stats.averageSuccess)],['Limit klucza OpenRouter',amount(account?.limit)],
            ['Pozostały limit klucza',amount(account?.remaining)],['Saldo konta OpenRouter',amount(account?.balance)],['Odnowienie budżetu',when(balance.reset)]]}/>
          <p className="intel-meta">Kurs kalkulacyjny 1 USD = 4 PLN. Koszt zadania znajduje się w historii wywołań.</p>
        </div>
      </section>
      <section className="panel">
        <div className="panel-title"><h2><Activity size={16}/>Wydajność i walidacja</h2></div>
        <div className="intel-pad">
          <Metrics rows={[['Próby dzisiaj',balance.day+' / '+limits.day],['Próby w miesiącu',balance.attemptsMonth+' / '+limits.month],
            ['Próby w ostatniej minucie',balance.minute+' / '+limits.rpm],['Rezerwa pytań i briefingów/dobę',limits.reserve],
            ['Odpowiedzi HTTP',stats.http],['Poprawne technicznie',stats.technical],['Zgodne ze schematem',stats.schema],
            ['Zgodne odwołania i dane',stats.evidence],['Zaakceptowane',stats.accepted],['Opublikowane',stats.published],
            ['Częściowo zaakceptowane pakiety',stats.partial],['Odrzucone odpowiedzi',stats.rejected],['Błędy API i transportu',stats.apiErrors],
            ['Skuteczność techniczna',percent(stats.technical,stats.attempts)],['Skuteczność walidacji',percent(stats.evidence,stats.technical)],
            ['Średni czas / mediana / p95',stats.attempts?[stats.mean,stats.median,stats.p95].map(ms).join(' / '):'—'],
            ['Tokeny wejścia / wyjścia',number.format(stats.input)+' / '+number.format(stats.output)],
            ['Reasoning / cache wejścia',number.format(stats.reasoning)+' / '+number.format(stats.cached)]]}/>
          <p className="intel-meta">Walidacja sprawdza kontrakt i zgodność odwołań z dowodami. Ocena merytoryczna wymaga przeglądu źródeł.</p>
        </div>
      </section>
    </div>
    <section className="panel premium-main">
      <div className="panel-title"><h2>Trendy bieżącego miesiąca</h2></div>
      <div className="intel-pad intel-chart-grid premium-charts">
        <Chart title="Koszt API / dzień" points={series(d=>d.cost)} show={usd}/>
        <Chart title="Koszt skumulowany" points={series(d=>{cumulative+=d.cost;return cumulative;})} show={usd}/>
        <Chart title="Odpowiedzi zaakceptowane (%)" points={series(d=>100*d.accepted/d.count)}/>
        <Chart title="Średni czas odpowiedzi" points={series(d=>d.timed?Math.round(d.elapsed/d.timed):0)} show={ms}/>
        <Chart title="Tokeny / dzień" points={series(d=>d.tokens)}/>
        <Chart title="Próby według zadania" points={Object.entries(data.tasks).map(([k,v])=>({label:names[k]||k,value:v.count}))}/>
      </div>
    </section>
    <section className="panel premium-main">
      <div className="panel-title"><h2>Historia wywołań</h2><span className="intel-meta">Ostatnie 32 próby w miesiącu</span></div>
      <div className="premium-history" aria-label="Historia wywołań AI">
        <div className="premium-call-head" aria-hidden="true">
          {['Data','Zadanie','Model','Dostawca','Status','Czas','Input','Output','Reasoning','Koszt'].map(label=><span key={label}>{label}</span>)}
        </div>
        {!data.history.length&&<p className="intel-pad intel-meta">Brak prób w tym miesiącu.</p>}
        {data.history.map(row=><details className="premium-call" key={row.id}><summary>
          <span>{when(row.ts)}</span><strong>{names[row.kind]||row.kind}{row.groups_n&&row.groups_n>1?' · '+row.groups_n+' grup':''}</strong><span>GPT-OSS 120B</span><span>Google Vertex</span>
          <span>{row.quality==='normalized'?'Po normalizacji':outcomes[row.status]||row.status}</span><span>{ms(row.elapsed)}</span>
          <span>{row.input??'—'}</span><span>{row.output??'—'}</span><span>{row.reasoning??'—'}</span><span>{usd(row.cost)}</span>
        </summary>
          <div className="intel-pad"><small>Próba #{row.id} {row.retry_of?'· ponowienie #'+row.retry_of:'· pierwsza próba'} · {stages[row.stage]} · {row.published?'Opublikowana':'Bez publikacji'} · {row.cost==null?'Rezerwacja '+amount(row.reserved):amount(row.cost)}
            {row.groups_n&&row.groups_n>1?' · Zaakceptowane grupy: '+(row.accepted_n??0)+' / '+row.groups_n:''}
            {row.cached!=null?' · Cache: '+row.cached+' tokenów':''}{row.generation?' · '+row.generation:''}</small>
            {row.diagnostic?.contextBytes!==undefined&&<p className="intel-meta">Kontekst {number.format(row.diagnostic.contextBytes)} B ·
              Żądanie {number.format(row.diagnostic.wireBytes??0)} B · {row.diagnostic.evidenceCount} dowodów ·
              {row.diagnostic.graphFacts} z grafu · limit {row.diagnostic.maxTokens} tokenów</p>}
            <DiagnosticRows diagnostic={row.diagnostic}/>
            {row.results.length?<ul className="premium-linked-results">{row.results.map((result,i)=><li key={i}>
              <strong>{result.title||result.scope||'Tytuł niedostępny'}</strong>
              <small>{resultStates[result.status]||result.status} · {publications[result.publication]}{result.reason?' · '+result.reason:''}</small>
              {result.documentId&&<code>{result.documentId}</code>}
              {result.documentId&&result.publication==='available'&&<a className="outline"
                href={resultHref('document',result.documentId)} aria-label={'Zobacz wyniki analizy · '+result.title}>Zobacz wyniki analizy</a>}
            </li>)}</ul>:<small> · Brak przypisanych dokumentów</small>}</div>
        </details>)}
      </div>
    </section>
  </>;
}

function ReliabilityPanel({items}:{items:Reliability[]}){
  const [range,setRange]=useState(0);
  const x=items[range];
  return <section className="panel premium-main">
    <div className="panel-title"><h2><Activity size={16}/>AI Reliability</h2>
      <select aria-label="Okres skuteczności" value={range} onChange={e=>setRange(+e.target.value)}>
        <option value="0">24 godz.</option><option value="1">7 dni</option><option value="2">30 dni</option></select></div>
    <div className="intel-pad">
      <Metrics rows={[['Pełne',x.full],['Po normalizacji',x.normalized],['Częściowe',x.partial],['Odrzucone',x.rejected],
        ['Pierwsza próba · pełne',percent(x.firstFull,x.first)],['Ponowienia · użyteczne',x.recovered+' / '+x.retry],
        ['Całe poprawne sekcje',percent(x.valid,x.sections)],['Briefingi · użyteczne',x.briefOk+' / '+x.briefs],
        ['Koszt użytecznych',usd(x.usefulCost)],['Koszt odrzuconych',usd(x.lostCost)],['Śr. czas',x.timed?ms(Math.round(x.elapsed/x.timed)):'—'],
        ['Tokeny wej. / wyj. / w tym reasoning',[x.input,x.output,x.reasoning].map(v=>number.format(v)).join(' / ')]]}/>
      <h4>Dowody w zaakceptowanych sekcjach</h4>
      <Metrics rows={[['Wywołania z telemetrią',x.measuredCalls],['Odczyt lub wynik statystyczny',x.withStatisticalEvidence],
        ['Zwalidowane powiązanie',x.withAssociation],['Ustalenia z odwołaniem',x.evidencedFindings],['Hipotezy',x.hypotheses]]}/>
      <h4>Zachowane przyczyny pominięcia zadań</h4>
      {x.skips.length?<ul>{x.skips.map(s=><li key={s.reason}>{s.reason??'Nieokreślona'} · {s.n}</li>)}</ul>:<p>Brak zachowanych pominięć.</p>}
      <p className="intel-note">Historia pominięć obejmuje okres retencji zadań. Odwołania mierzą wykorzystanie dowodów w odpowiedzi.</p>
      <h4>Użyteczne odpowiedzi w czasie · pełne i częściowe</h4>
      <div className="br-trend">{x.timeline.map(d=><div key={d.at} title={when(d.at)}>
        <span>{when(d.at)}</span><meter min={0} max={d.total||1} value={d.full+d.normalized+d.partial}/><b>{d.total? (d.full+d.normalized+d.partial)+' / '+d.total:'—'}</b>
      </div>)}</div>
      <h4>Przyczyny odrzuceń</h4>
      {Object.entries(x.errors).sort((a,b)=>b[1]-a[1]).map(([code,n])=><div key={code} className="br-err"><span>{code}</span><meter min={0} max={x.rejected} value={n}/><b>{n}</b></div>)}
      {!x.rejected&&<small>Brak odrzuceń w tym okresie.</small>}
      <p className="intel-note">Wynik walidacji technicznej. Pełne po normalizacji liczą się do skuteczności pierwszej próby. Sekcje mierzone od rewizji Briefing Intelligence. Koszty nieuwzględnione z powodu braku rozliczenia · {x.unknownCost}.</p>
    </div>
  </section>;
}
