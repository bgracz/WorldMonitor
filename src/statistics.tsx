import {useState} from 'react';
import {Activity, ChartNoAxesCombined, GitBranch} from 'lucide-react';
import {useRead} from './intelligence-data';
import {number,stamp} from './model';
import {knowledgeHref} from './knowledge';

type Qualification='READY'|'LIMITED'|'INSUFFICIENT_HISTORY'|'DATA_QUALITY_ISSUE'|'UNSUPPORTED'|'PENDING';
type Series={id:string;target:string;name:string;source:string;unit:string;stamp:number;calendar:string;frequency?:string;country?:string|null;region?:string|null;
  profile:{status:Qualification;count:number;missing:number|null;completeness:number|null;issues:string[];revisions:number;publicationCount:number;possiblePeriods?:number|null;first?:number|null;last?:number|null;qualification?:{spanDays:number;proofs:number;distribution?:{min:number;max:number;mean:number|null;deviation:number|null}|null;methods:Record<string,{status:string;reason:string}>}};
  result:{value:number;period:number;change:{absolute:number;percentagePoints:number|null;elapsedDays:number}|null;
    baseline:{median:number;mean:number;count:number};trend:{direction:string;slopePerDay:number;rSquared:number|null}}|null};
type Signal={id:string;series:string;period:number;expires:number;status:string;url:string|null;method:string;
  detail:{direction:string;value:number;unit:string;baseline:number;scale:number;standardized:number}};
type Overview={enabled:boolean;flags:{reasoning:boolean;dynamicCatalog?:boolean;advanced?:boolean;eventStudy?:boolean;publication?:boolean;statisticalEvidence?:boolean};series:Series[];signals:Signal[];active:number;total:number;version:string;at:number};
type History={rows:{period:number;end:number;value:number;quality:string;url:string|null}[];baseline:{median:number;from:number;to:number;count:number}|null};
type Fact={id:string;label:string;entity:string;url:string;source:string;detail:string;value?:number;unit?:string;published?:number;scope:string};
type Context={enabled:boolean;cutoff:number;facts:Fact[];knownOrigins:string[];links:{entity:string;supports:string[]}[];
  issues:{kind:string;facts:string[]}[];gaps:string[];alternatives:string[];limit:string};
const states:Record<Qualification,string>={
  READY:'Gotowa',LIMITED:'Z ograniczeniami',INSUFFICIENT_HISTORY:'Za mało danych',
  DATA_QUALITY_ISSUE:'Problem jakości danych',UNSUPPORTED:'Poza kontraktem',PENDING:'Oczekuje na obliczenie'
};
const methodNames:Record<string,string>={'z-and-mad':'Odchylenie punktowe','sustained-z-and-mad':'Odchylenie utrzymujące się'};
const issues:Record<string,string>={'different-values':'Różne wartości','incompatible-units':'Niezgodne jednostki',
  'different-event-times':'Różne czasy zdarzenia','different-statuses':'Różne statusy',
  'different-locations':'Różne lokalizacje','different-reported-causes':'Różne podane przyczyny'};
const root='/api/statistics';
const day=new Intl.DateTimeFormat('pl-PL',{timeZone:'UTC',dateStyle:'short'});
const n=(x:number)=>number.format(x);
const safeLink=(url?:string|null)=>typeof url==='string'&&/^https:\/\//.test(url)?url:undefined;

function Chart({series,history}:{series:Series;history:History}) {
  const values=history.rows;
  if(values.length<2)return <p>Za mało pomiarów do wykresu.</p>;
  const baseline=history.baseline;
  const levels=values.map(p=>p.value);
  const low=Math.min(...levels,baseline?.median??Infinity),high=Math.max(...levels,baseline?.median??-Infinity);
  const from=values[0].period,to=values.at(-1)!.period;
  const x=(t:number)=>6+(t-from)/(to-from||1)*588;
  const y=(v:number)=>101-(v-low)/(high-low||1)*95;
  const path=values.map((p,i)=>(i?'L':'M')+x(p.period).toFixed(2)+' '+y(p.value).toFixed(2)).join(' ');
  return <figure className="stat-chart">
    <svg viewBox="0 0 600 108" role="img" aria-label={'Historia · '+series.name}>
      <path d={path} fill="none" stroke="var(--gp-chart)" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
      {baseline&&<line x1={x(baseline.from)} x2={x(to)} y1={y(baseline.median)} y2={y(baseline.median)}
        stroke="var(--gp-accent)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke"/>}
    </svg>
    <figcaption>{day.format(from)} – {day.format(to)} · zakres {n(low)} – {n(high)} {series.unit}
      {baseline&&<> · Mediana odniesienia {n(baseline.median)} {series.unit} ({baseline.count} odczytów)</>}</figcaption>
  </figure>;
}

function Reasoning({series}:{series:Series}) {
  const {data,error}=useRead<Context>('/context?id='+series.id,0,root);
  if(!data)return <p role="status">{error||'Odczyt pakietu…'}</p>;
  if(!data.enabled)return <p>Warstwa rozumowania jest wyłączona.</p>;
  const reference=(id:string)=>data.facts.find(f=>f.id===id)?.label||id;
  return <div className="stat-context">
    <p>Odcięcie · {stamp.format(data.cutoff)} · rozpoznane pochodzenia {data.knownOrigins.length}</p>
    {data.facts.map(f=><div key={f.id}>
      <a href={safeLink(f.url)} target="_blank" rel="noreferrer">{f.label}</a>
      <small>{f.source} · {f.value!=null?n(f.value)+' '+f.unit:f.scope}</small>
    </div>)}
    {data.links.map(link=><p key={link.supports.join(' ')}>Wspólna encja w materiałach {link.supports.map(reference).join(' oraz ')}.</p>)}
    {data.issues.map(issue=><p key={issue.facts.join(' ')}>{issues[issue.kind]||issue.kind} · {issue.facts.map(reference).join(' / ')}</p>)}
    {[...data.gaps,...data.alternatives,data.limit].map(text=><p key={text}>{text}</p>)}
  </div>;
}

function SeriesDetails({series,context,dynamic}:{series:Series;context:boolean;dynamic:boolean}){
  const [analytical,setAnalytical]=useState(false);
  const [showHistory,setShowHistory]=useState(false);
  const {distribution}=series.profile.qualification??{};
  const {data,error}=useRead<History>('/history?id='+series.id,0,root);
  return <section className="panel stat-details">
    <div className="panel-title"><h2><Activity size={16}/> {series.name}</h2><span>{states[series.profile.status]}</span></div>
    <div className="intel-pad">
      <p>{series.source} · {series.unit} · {series.profile.count} obserwacji · {series.profile.revisions} dodatkowych wersji</p>
      <p>Zapełnienie kalendarza {series.profile.completeness==null?'—':n(series.profile.completeness*100)+'%'} · luki {series.profile.missing??'—'}</p>
      <p>{[series.country,series.region,series.frequency,series.calendar].filter(Boolean).join(' · ')}</p>
      {series.profile.first!=null&&series.profile.last!=null&&<p>
        Okres {day.format(series.profile.first)} – {day.format(series.profile.last)} · oczekiwane okresy {series.profile.possiblePeriods??'—'}</p>}
      {distribution&&<p>Zakres {n(distribution.min)} – {n(distribution.max)} {series.unit}
        {distribution.mean!=null&&' · średnia '+n(distribution.mean)}
        {distribution.deviation!=null&&' · odchylenie standardowe '+n(distribution.deviation)}</p>}
      {series.profile.qualification&&<details>
        <summary>Kwalifikacja metod · {day.format(series.stamp)}</summary>
        <p>{n(series.profile.qualification.spanDays)} dni historii · {n(series.profile.qualification.proofs)} odczytów z dowodem</p>
        <dl>{Object.entries(series.profile.qualification.methods).map(([method,item])=>
          <div key={method}><dt>{method} · {item.status}</dt><dd>{item.reason}</dd></div>)}</dl>
      </details>}
      {dynamic&&<button className="outline" aria-expanded={showHistory} onClick={()=>setShowHistory(v=>!v)}>Historia kwalifikacji</button>}
      {showHistory&&<QualificationHistory id={series.id}/>}
      {series.profile.issues?.map(issue=><p key={issue} className="muted">{issue}</p>)}
      <a className="outline" href={knowledgeHref(series.target)}>Dowody i zdarzenia w grafie</a>
      {data?<><Chart series={series} history={data}/>
        {series.result&&<p>Nachylenie {n(series.result.trend.slopePerDay)} {series.unit}/dzień · R² {series.result.trend.rSquared!==null?n(series.result.trend.rSquared):'—'}</p>}
        <ol className="stat-records">{data.rows.slice(-6).reverse().map(p=>
          <li key={p.period}><time>{day.format(p.period)}</time> <b>{n(p.value)} {series.unit}</b>
            <a href={safeLink(p.url)} target="_blank" rel="noreferrer">Odczyt u dostawcy</a></li>)}</ol>
      </>:<p role="status">{error||'Odczyt historii…'}</p>}
      {context&&<button className="outline" aria-expanded={analytical} onClick={()=>setAnalytical(x=>!x)}><GitBranch size={16}/> Materiał dowodowy i powiązania</button>}
      {analytical&&<Reasoning series={series}/>}
    </div>
  </section>;
}

const qualificationLabels:Record<string,string>={...states,LOW_COVERAGE:'Niskie pokrycie',STALE:'Nieaktualne',
  INVALID_DATA:'Niespójne dane',INCOMPATIBLE:'Nieobsługiwana metoda'};
const methods:Record<string,string>={trend:'Trend',momentum:'Momentum',ewma:'EWMA',anomaly:'Anomalie',
  seasonality:'Sezonowość',correlation:'Korelacja',laggedCorrelation:'Korelacja opóźniona',eventStudy:'Badanie zdarzeń'};
type CatalogPage={series:Series[];more:boolean;total:number;assessed:number;sources:number;domains:number;queued:number;profiling:number;historyComplete:boolean;
  decisions:{method:string;status:string;n:number}[];growth:{day:number;n:number}[]};
function DynamicCatalog({select}:{select:(series:Series)=>void}){
  const [term,setTerm]=useState(''),[query,setQuery]=useState(''),[page,setPage]=useState(0);
  const [sort,setSort]=useState('recent'),[method,setMethod]=useState(''),[status,setStatus]=useState('');
  const params=new URLSearchParams({q:query,page:String(page),sort,method,status});
  const {data,error}=useRead<CatalogPage>('/catalog?'+params,60_000,root);
  const shown=method?data?.decisions.filter(x=>x.method===method):data?.decisions.filter(x=>x.method==='trend');
  return <section className="panel">
    <div className="panel-title"><h2>Dynamiczny katalog szeregów</h2></div>
    <div className="intel-pad">
      <form className="intel-chips" onSubmit={e=>{e.preventDefault();setPage(0);setQuery(term.trim())}}>
        <input aria-label="Nazwa, domena lub źródło szeregu" value={term} maxLength={80}
          onChange={e=>setTerm(e.target.value)}/>
        <button className="outline">Szukaj</button>
        <select aria-label="Sortowanie katalogu" value={sort} onChange={e=>{setPage(0);setSort(e.target.value)}}>
          <option value="recent">Najnowsze</option><option value="history">Najdłuższa historia</option>
          <option value="coverage">Najlepsze pokrycie</option><option value="name">Nazwa</option>
        </select>
        <select aria-label="Metoda statystyczna" value={method} onChange={e=>{setPage(0);setMethod(e.target.value);setStatus('')}}>
          <option value="">Wszystkie metody</option>
          {Object.entries(methods).map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select>
        <select aria-label="Status metody" disabled={!method} value={status} onChange={e=>{setPage(0);setStatus(e.target.value)}}>
          <option value="">Wszystkie statusy</option>
          {['READY','LIMITED','INSUFFICIENT_HISTORY','LOW_COVERAGE','STALE','INVALID_DATA','INCOMPATIBLE','PENDING']
            .map(id=><option key={id} value={id}>{qualificationLabels[id]}</option>)}
        </select>
      </form>
      {data?<><p>{data.assessed}/{data.total} ocenionych · {data.queued} nowych tożsamości · {data.profiling} do aktualizacji · {data.sources} źródeł · {data.domains} domen</p>
        {!data.historyComplete&&<p>Trwa odkrywanie historii.</p>}
        {!!shown?.length&&<p>{methods[method||'trend']} · {shown.map(x=>qualificationLabels[x.status]+' '+n(x.n)).join(' · ')}</p>}
        <details><summary>Przyrost odkrytych szeregów</summary><ul className="stat-records">
          {data.growth.map(x=><li key={x.day}><time>{day.format(x.day*86400000)}</time> <b>{n(x.n)}</b></li>)}
        </ul></details>
        <div className="stat-entries">{data.series.map(series=><button key={series.id} className="outline" onClick={()=>select(series)}>
          <span>{series.name}<small>{series.source} · {states[series.profile.status]}</small></span>
        </button>)}</div>
        {data.series.length===0&&<p>Brak szeregów spełniających filtry.</p>}
        <button className="outline" disabled={!page} onClick={()=>setPage(page-1)}>Wstecz</button>
        <button className="outline" disabled={!data.more} onClick={()=>setPage(page+1)}>Dalej</button>
      </>:<p role="status">{error||'Odczyt katalogu…'}</p>}
    </div>
  </section>;
}

function QualificationHistory({id}:{id:string}){
  const {data,error}=useRead<{history:{stamp:number;status:Qualification;periods:number;coverage:number|null}[]}>('/profile?id='+encodeURIComponent(id),0,root);
  if(!data)return <p role="status">{error||'Odczyt historii kwalifikacji…'}</p>;
  return <ul className="stat-records">{data.history.map(x=><li key={x.stamp}>
    <time>{day.format(x.stamp)}</time> {states[x.status]} · {n(x.periods)} okresów · {x.coverage===null?'pokrycie nieznane':n(x.coverage*100)+'%'}
  </li>)}</ul>;
}

type PairIdentity={id:string;a:string;b:string};
type ProspectivePair={enabled:true;prospective:true;version:string;status:string;freshness:string|null;ordinal:number;alpha:number;profile:string;archived:boolean;publication:{id:string;state:string;validUntil:number}|null;
  trainingStart:number;trainingEnd:number;split:number;validationStart:number;validationEnd:number;asOf:number;
  model:{model:{cycles:number[]};selected:{lag:number;r:number}};outcome:{reason:string;r?:number;p?:number;proofs:number}|null;
  series:{id:string;name:string;unit:string;rows:{period:number;value:number}[];residuals:{period:number;value:number}[]}[];
  history:{status:string;at:number}[];monitor?:{from:number;to:number;effect:number|null;n:number}|null;limitations:string[]};
type ProspectiveDiscovery={notices?:{id:string;study:string;name:string;created:number;r:number;validationEnd:number;profile:string}[];enabled:true;prospective:true;version:string;frequency:string;publication:boolean;eligible:number;
  states:{status:string;n:number}[];guard:string|null;at:number;plan:{next:number;examined:number;reason:string|null};
  limits:{pending:number};profile:string;profiles:Record<string,{training:number;validation:number;gap:number;trainingDelay:number;publicationGrace:number}>;recent:(PairIdentity&{status:string;profile:string;freshness:string|null;labelA:string;labelB:string;due:number})[];
  history:{day:number;status:string;n:number;ms:number}[]};
type PairResult={enabled:boolean;prospective?:false;series:({id:string;name:string;unit:string;source:string;rows:{period:number;value:number}[]}|null)[];
  split:number;validationStart?:number;asOf:number;status:string;version?:string;frequency?:string;reason?:string;transformation?:string;limitations?:string[];
  tests:{method:string;lag:number;status:string;discovery:Trial;validation:Trial|null;stability?:number;
    admission?:{ordinal:number;alpha:number;adjusted:number;reason:string};proofs:number;availableProofs:number;archivedEvidence?:boolean;
    witnesses:{id:string;title:string;url:string|null;source:string}[]}[];
  publications:{id:string;method:string;lag:number}[]};
type DiscoveryDay={day:number;families:number;pairs:number;tests:number;accepted:number;rejected:number;inconclusive:number;insufficient:number;resolution:number};
type Trial={n:number;r?:number;p?:number;q?:number;first?:number;last?:number;reason?:string};
const pValue=(value:number)=>value.toLocaleString('pl-PL',{maximumSignificantDigits:4});
const discoveryStatus:Record<string,string>={
  WAITING:'Oczekuje na przyszłe dane',HOLDOUT_SUPPORTED:'Współzmienność wsparta próbą poza treningiem',
  OBSERVED:'Obserwacja',INVALIDATED:'Unieważnione',VALIDATION_PENDING:'Oczekuje na zamknięcie okna',
  INSUFFICIENT_HISTORY:'Za krótka lub nieciągła historia',
  INCONCLUSIVE:'Nierozstrzygnięte',REJECTED:'Nie przeszło potwierdzenia',CURRENT:'Dowody aktualne',
  EVIDENCE_REVISED:'Późniejsze rewizje dowodów',EVIDENCE_UNAVAILABLE:'Dowody niedostępne',
  REVALIDATION_NEEDED:'Wymaga ponownej walidacji',DIRECTION_RETAINED:'Kierunek zachowany w monitoringu opisowym',
  DIRECTION_CHANGED:'Kierunek nie utrzymał się w monitoringu opisowym',ARCHIVED:'Materiał badania skompresowano','registry-capacity':'Osiągnięty limit rejestru',
  'no-eligible-series':'Brak kwalifikujących się szeregów','catalog-round-complete':'Runda katalogu zakończona',
  'no-available-peer':'Brak partnera','training-period-gap-or-late-data':'Luka lub spóźnione dane treningowe',
  'weak-exploratory-effect':'Słaby efekt w treningu',registered:'Zarejestrowano hipotezę',
  'local-spectral-structure':'Pozostała struktura widmowa', 'model-assumptions':'Niespełnione założenia modelu',
  'lifetime-correction':'Próg kontroli wielu testów','effect-not-replicated':'Efekt nie utrzymał się poza treningiem',
  'validation-period-gap-or-late-data':'Luka lub spóźnione dane walidacji',passed:'Potwierdzenie statystyczne'
};
const label=(status:string)=>discoveryStatus[status]??status;

function ProspectiveTrace({values,name,validationStart}:{values:{period:number;value:number}[];name:string;validationStart:number}){
  if(values.length<2)return <p>Za mało zachowanych pomiarów do wykresu.</p>;
  const first=values[0].period,last=values.at(-1)!.period, min=Math.min(...values.map(v=>v.value)),max=Math.max(...values.map(v=>v.value));
  const path=values.map((p,i)=>(i&&p.period-values[i-1].period<=86400000?'L':'M')+
    (6+588*(p.period-first)/(last-first||1)).toFixed(2)+' '+(101-95*(p.value-min)/(max-min||1)).toFixed(2)).join(' ');
  const boundary=6+588*(validationStart-first)/(last-first||1);
  return <figure className="stat-chart"><svg viewBox="0 0 600 108" role="img" aria-label={name}>
    <path d={path} fill="none" stroke="var(--gp-chart)" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
    {boundary>6&&boundary<594&&<line x1={boundary} x2={boundary} y1="4" y2="104" stroke="var(--gp-accent)" strokeDasharray="4 4"/>}
  </svg><figcaption>{name} · {day.format(first)} – {day.format(last)}</figcaption></figure>;
}

function ProspectiveDetails({data}:{data:ProspectivePair}){
  return <section className="stat-details" aria-label="Szczegóły pary">
    <h3>{data.series.map(s=>s.name).join(' ↔ ')}</h3>
    {data.publication?.state!=='ACTIVE'&&<p>Badanie obserwacyjne. Wartości p i α służą diagnostyce modelu.</p>}
    <p>{label(data.status)}{data.freshness&&' · '+label(data.freshness)}</p>
    <p>Trening {day.format(data.trainingStart)} – {day.format(data.trainingEnd)} · odcięcie {day.format(data.split)}</p>
    <p>Walidacja {day.format(data.validationStart)} – {day.format(data.validationEnd)} · decyzja od {day.format(data.asOf)}</p>
    <p>{data.profile} · indeks {n(data.ordinal)} · α {pValue(data.alpha)} · opóźnienie {data.model.selected.lag} dni · {data.version}</p>
    <p>Cykle treningowe {data.model.model.cycles.length?data.model.model.cycles.map(f=>pValue(1/f)+' d').join(', '):'bez rozpoznanych cykli'}</p>
    {data.outcome&&<p>{label(data.outcome.reason)} · {n(data.outcome.proofs)} odwołań do dowodów
      {data.outcome.r!=null&&' · r '+pValue(data.outcome.r)}{data.outcome.p!=null&&' · p diagnostyczne '+pValue(data.outcome.p)}</p>}
    {data.publication&&<p>{data.publication.state==='ACTIVE'?'Publikacja w grafie':'Publikacja historyczna'} ·
      {' '}<a href={knowledgeHref(data.publication.id)}>Zobacz ustalenie i dowody</a></p>}
    {data.monitor&&<p>Monitoring opisowy · {day.format(data.monitor.from)} – {day.format(data.monitor.to)} · {n(data.monitor.n)} pomiarów
      {data.monitor.effect!=null&&' · r '+pValue(data.monitor.effect)}</p>}
    {data.series.map(s=><details key={s.id}><summary>{s.name} · pomiary i reszty</summary>
      <ProspectiveTrace values={s.rows} name={s.name+' · odczyty oryginalne · '+s.unit} validationStart={data.validationStart}/>
      <ProspectiveTrace values={s.residuals} name={s.name+' · reszty po preprocessingu'} validationStart={data.validationStart}/>
    </details>)}
    <ul className="stat-records">{data.history.map(h=><li key={h.at+':'+h.status}>{stamp.format(h.at)} · {label(h.status)}</li>)}</ul>
    {data.limitations.map(l=><p className="muted" key={l}>{l}</p>)}
  </section>;
}

function PairDetails({pair}:{pair:PairIdentity}){
  const {data,error}=useRead<PairResult|ProspectivePair>('/pair?'+new URLSearchParams(pair),0,root);
  if(!data)return <p role="status">{error||'Odczyt rodziny testów…'}</p>;
  if(!data.enabled)return <p>Silnik jest wyłączony.</p>;
  if(data.prospective)return <ProspectiveDetails data={data}/>;
  const showTrial=(label:string,t:Trial)=> <p>{label} · {n(t.n)} obserwacji{t.r!=null&&' · r '+pValue(t.r)}
    {t.p!=null&&' · p '+pValue(t.p)}{t.q!=null&&' · q '+pValue(t.q)}
    {t.first!=null&&t.last!=null&&' · '+day.format(t.first)+' – '+day.format(t.last)}{t.reason&&' · '+t.reason}</p>;
  return <section className="stat-details" aria-label="Szczegóły pary">
    <h3>{data.series.map(s=>s?.name??'Szereg niedostępny').join(' ↔ ')}</h3>
    <p>{data.status} · odcięcie odkrywania {day.format(data.split)} · walidacja {data.validationStart&&day.format(data.validationStart)+' – '}{day.format(data.asOf)}</p>
    <p>{data.version} · {data.frequency} · {data.transformation} {data.reason}</p>
    {data.series.map(series=>{
      if(!series||series.rows.length<2)return null;
      const first=series.rows[0].period,last=series.rows.at(-1)!.period;
      const min=Math.min(...series.rows.map(p=>p.value)),max=Math.max(...series.rows.map(p=>p.value));
      const x=(t:number)=>6+588*(t-first)/(last-first||1);
      const line=series.rows.map((p,i)=>(i?'L':'M')+x(p.period).toFixed(2)+' '+(101-95*(p.value-min)/(max-min||1)).toFixed(2)).join(' ');
      return <figure className="stat-chart" key={series.id}>
        <svg viewBox="0 0 600 108" role="img" aria-label={'Historia · '+series.name}>
          <path d={line} fill="none" stroke="var(--gp-chart)" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
          {data.split>=first&&data.split<=last&&<line x1={x(data.split)} x2={x(data.split)} y1="4" y2="104" stroke="var(--gp-accent)" strokeDasharray="4 4"/>}
        </svg>
        <figcaption>{series.source} · odczyty oryginalne · {pValue(min)} – {pValue(max)} {series.unit} · {day.format(first)} – {day.format(last)}</figcaption>
      </figure>;
    })}
    {data.tests.map(t=><details key={t.method+':'+t.lag}>
      <summary>{t.method} · przesunięcie {t.lag} · {t.status}</summary>
      {showTrial('Próba odkrywania',t.discovery)}
      {t.validation&&showTrial('Próba poza próbą odkrywania',t.validation)}
      {t.stability!=null&&<p>Okna z zgodnym kierunkiem · {pValue(t.stability*100)}%</p>}
      {t.admission&&<p>Budżet rodziny {t.admission.ordinal} · α {pValue(t.admission.alpha)} · skorygowane p {pValue(t.admission.adjusted)}{t.admission.reason==='permutation-resolution'&&' · za mała rozdzielczość testu'}</p>}
      <p>{t.archivedEvidence?'Zachowana próbka dowodów':'Dowody dostępne'} {n(t.availableProofs)}/{n(t.proofs)}</p>
      <ul className="stat-records">{t.witnesses.map(e=><li key={e.id}>
        <a href={safeLink(e.url)} target="_blank" rel="noreferrer">{e.title} · {e.source}</a></li>)}</ul>
      {data.publications.filter(p=>p.method===t.method&&p.lag===t.lag).map(p=>
        <a className="outline" href={knowledgeHref(p.id)} key={p.id}>Ustalenie w grafie</a>)}
    </details>)}
    {data.limitations?.map(l=><p className="muted" key={l}>{l}</p>)}
  </section>;
}

function ProspectivePanel({data,selected,select}:{data:ProspectiveDiscovery;selected?:PairIdentity;select:(p:PairIdentity)=>void}){
  return <>
    <p>{data.publication?'Ciągłe doby UTC · publikacja po kontroli dowodów':'Tryb obserwacyjny · ciągłe doby UTC · publikacja wyłączona'}</p>
    <small>{data.version} · {stamp.format(data.at)}</small>
    <p>Profil {data.profile} · {data.profiles[data.profile].validation} dni walidacji · maksymalnie {n(data.limits.pending)} oczekujących</p>
    <p>{n(data.eligible)} szeregów wstępnie kwalifikowanych · {n(data.plan.examined)} sprawdzonych par
      · {n(data.states.reduce((sum,s)=>sum+s.n,0))} rezerwacji łącznie</p>
    {data.guard&&data.guard!=='normal'&&<p>Ograniczenie zasobowe · {data.guard}</p>}
    {data.plan.reason&&<p>Ostatni wynik planera · {label(data.plan.reason)}</p>}
    {data.plan.next>0&&<p>Następne planowanie od {stamp.format(data.plan.next)}</p>}
    {data.publication&&<details><summary>Alerty o zwalidowanych współzmiennościach</summary>
      {data.notices?.length?<ul className="stat-records">{data.notices.map(notice=><li key={notice.id}>
        <a href={knowledgeHref(notice.id)}>{notice.name}</a> · {day.format(notice.created)}
        {' · Pearson '+pValue(notice.r)+' · walidacja do '+day.format(notice.validationEnd)}
      </li>)}</ul>:<p>Brak nowych aktualnych publikacji z ostatnich siedmiu dni.</p>}
    </details>}
    <dl>{data.states.map(s=><div key={s.status}><dt>{label(s.status)}</dt><dd>{n(s.n)}</dd></div>)}</dl>
    {!!data.history.length&&<details><summary>Przebieg obliczeń z ostatnich 30 dni</summary>
      <ul className="stat-records">{data.history.map(h=><li key={h.day+':'+h.status}>
        {day.format(h.day*86400000)} UTC · {label(h.status)} · {n(h.n)} · {n(h.ms)} ms
      </li>)}</ul></details>}
    <div className="stat-entries">{data.recent.map(r=><button type="button" className="outline" key={r.id}
      onClick={()=>select(r)}>{r.labelA} ↔ {r.labelB} · {r.profile} · {label(r.status)}{r.status==='WAITING'?' · od '+day.format(r.due):''}</button>)}</div>
    {selected&&<PairDetails pair={selected}/>}
  </>;
}

function StatisticalDiscovery(){
  const [pair,select]=useState<PairIdentity>();
  const {data,error}=useRead<ProspectiveDiscovery|{enabled:boolean;prospective?:false;publication:boolean;at:number;
    states:{status:string;n:number}[];families:{status:string;n:number;finished:number|null}[];eligible:number;covered:number;published:number;
    events:{status:string;n:number}[]|null;history:DiscoveryDay[];queued:number;plan:{round:number;next:number};recent:(PairIdentity&{status:string;labelA:string|null;labelB:string|null;tests:number})[]}>('/discovery',60_000,root);
  return <section className="panel">
    <div className="panel-title"><h2>Statistical Discovery</h2></div>
    <div className="intel-pad">
      {data?.enabled?(data.prospective?<ProspectivePanel data={data} selected={pair} select={select}/>:<><p>Odczyt · {stamp.format(data.at)} · Publikacja {data.publication?'włączona':'wyłączona'}</p>
        <p>{n(data.eligible)} szeregów spełnia warunki wstępne · {n(data.covered)} z partnerem · {n(data.published)} publikacji historycznych · {n(data.queued)} w rodzinach oczekujących</p>
        {data.plan.next>0&&<p>Runda {data.plan.round+1} · następne planowanie od {stamp.format(data.plan.next)}</p>}
        {data.events&&<p>Badania zdarzeń · {data.events.length?data.events.map(s=>s.status+' '+n(s.n)).join(' · '):'brak zakwalifikowanych zdarzeń'}</p>}
        <dl>{data.states.map(({status,n:count})=><div key={status}><dt>{status}</dt><dd>{n(count)}</dd></div>)}</dl>
        {data.states.length===0&&<p>Kolejka nie zarejestrowała par. Sprawdź kwalifikację w katalogu.</p>}
        {data.families.filter(f=>f.finished).map(f=><p key={f.status}>Zakończone rodziny · {n(f.n)} · {stamp.format(f.finished!)}</p>)}
        {!!data.history.length&&<details><summary>Przebieg obliczeń z ostatnich 30 dni</summary>
          <ul className="stat-records">{data.history.map(d=><li key={d.day}>
            <time>{day.format(d.day*86400000)} UTC</time> <b>{n(d.pairs)} par</b> · {n(d.tests)} obliczonych testów
            <meter min={0} max={Math.max(1,...data.history.map(x=>x.pairs))} value={d.pairs}/>
            <small>{n(d.accepted)} zwalidowanych · {n(d.rejected)} odrzuconych · {n(d.inconclusive)} nierozstrzygniętych
              · {n(d.insufficient)} z niedostateczną próbą · {n(d.resolution)} testów z niewystarczającą rozdzielczością</small>
          </li>)}</ul>
        </details>}
        <div className="stat-entries">{data.recent.map(r=><button type="button" className="outline" key={r.id+r.a+r.b}
          onClick={()=>select({id:r.id,a:r.a,b:r.b})}>{r.labelA??r.a} ↔ {r.labelB??r.b} · {r.status} · Testy {r.tests}</button>)}</div>
        {pair&&<PairDetails pair={pair}/>}
      </>):<p role="status">{error||(data?'Silnik jest wyłączony.':'Odczyt kolejki…')}</p>}
    </div>
  </section>;
}

type Exploration={enabled:boolean;reason?:string|null;cutoff:number;frequency?:string;calendars?:string[];
  transformations?:string[];series:{id:string;name:string;unit:string}[];caveat:string;
  tests?:{lag:number;n:number;pearson:number|null;spearman:number|null}[]};

function HistoricalExploration({a,b}:{a:Series;b:Series}){
  const [first,second]=[a.id,b.id].sort();
  const {data,error}=useRead<Exploration>('/exploratory?'+new URLSearchParams({a:first,b:second}),0,root);
  return <section className="panel" aria-label="Współzmienność historyczna">
    <div className="panel-title"><h2>Współzmienność historyczna</h2></div>
    <div className="intel-pad">
      {data?.enabled?<>
        <p>{data.series.map(s=>s.name).join(' ↔ ')}</p>
        <p>{data.caveat}</p>
        {data.reason&&<p>{({'incompatible-series':'Serie mają niezgodne definicje',
          'incompatible-frequency':'Okresy nie mają wspólnej częstotliwości',
          'calendar-unverified':'Kalendarz sesji nie został zweryfikowany',
          'insufficient-common-periods':'Za mało rzeczywiście wspólnych zmian',
          'constant-series':'Brak zmienności w dopasowanych okresach'} as Record<string,string>)[data.reason]??data.reason}</p>}
        {data.transformations&&<p>{data.frequency} · {data.calendars?.join(' / ')} · {data.transformations.join(' / ')}</p>}
        <ul className="stat-records">{data.tests?.map(result=><li key={result.lag}>
          Przesunięcie {result.lag} · {n(result.n)} wspólnych zmian
          {result.pearson!=null&&' · Pearson '+pValue(result.pearson)}
          {result.spearman!=null&&' · Spearman '+pValue(result.spearman)}
        </li>)}</ul>
      </>:<p role="status">{error??'Odczyt eksploracji…'}</p>}
    </div>
  </section>;
}

type EventObservation={enabled:boolean;version:string;rows:{id:string;status:string;label:string;benchmark:string;event_at:number;
  available:number;due:number;proofs:number;limits:string[]|null;reason?:string|null;
  placebo?:{count:number;omitted:number;diagnosticRank:number}|null;
  windows:{horizon:number;status:string;effect?:number;placeboRank?:number;withinEventUpperBound?:number|null;proofs:number}[]}[]};

function EventStudies(){
  const {data,error}=useRead<EventObservation>('/events',60_000,root);
  return <section className="panel" aria-label="Badania zdarzeń"><div className="panel-title"><h2>Badania zdarzeń</h2></div>
    <div className="intel-pad">
      <p>Obserwacje reakcji względem benchmarku. Wynik wymaga niezależnego potwierdzenia.</p>
      {data?.enabled?<>
        <small>{data.version}</small>
        {!data.rows.length&&<p>Brak zdarzeń z odpowiednim benchmarkiem i czasem dostępności.</p>}
        {data.rows.map(row=><details key={row.id}><summary>{row.label} · {day.format(row.event_at)} · {label(row.status)}</summary>
          <p>Benchmark {row.benchmark} · informacja dostępna {stamp.format(row.available)} · {n(row.proofs)} dowodów</p>
          {row.status==='VALIDATION_PENDING'&&<p>Okno gotowe do analizy od {day.format(row.due)}</p>}
          {row.reason&&<p>{row.reason}</p>}
          {row.placebo&&<p>Łączna ranga diagnostyczna {pValue(row.placebo.diagnosticRank)} · {n(row.placebo.count)} bloków placebo{row.placebo.omitted>0&&' · pominięto '+n(row.placebo.omitted)}</p>}
          <ul className="stat-records">{row.windows.map(x=><li key={x.horizon}>
            {x.horizon} dni · {label(x.status)}{x.effect!=null&&' · różnica zwrotu log. '+pValue(x.effect)}
            {x.placeboRank!=null&&' · ranga placebo '+pValue(x.placeboRank)}
            {x.withinEventUpperBound!=null&&' · korekta w zdarzeniu '+pValue(x.withinEventUpperBound)}
          </li>)}</ul>
          {row.limits?.map(line=><p className="muted" key={line}>{line}</p>)}
        </details>)}
      </>:<p role="status">{error??'Odczyt badań zdarzeń…'}</p>}
    </div>
  </section>;
}

export function StatisticsView(){
  const {data,error}=useRead<Overview>('?view=overview',30_000,root);
  const [selection,setSelection]=useState('');
  const [selectedCatalog,setSelectedCatalog]=useState<Series>();
  const [left,setLeft]=useState<Series>();
  const [compare,setCompare]=useState<{a:Series;b:Series}>();
  if(!data)return <p role="status">{error||'Odczyt statystyk…'}</p>;
  if(!data.enabled)return <p>Obliczenia statystyczne są wyłączone w tej instancji.</p>;
  const qualified=data.series.filter(row=>row.profile.status==='READY');
  const chosen=data.series.find(row=>row.id===selection)??(selectedCatalog?.id===selection?selectedCatalog:undefined);
  return <div className="stat-view">
    <div className="stat-stack"><section className="panel">
      <div className="panel-title"><h2><ChartNoAxesCombined size={16}/>Kwalifikacja szeregów</h2><small>{stamp.format(data.at)}</small></div>
      <div className="intel-pad">
        <p>Katalog dynamiczny · {data.flags.dynamicCatalog?'aktywny, kwalifikacja przyrostowa':'wyłączony przez konfigurację'}</p>
        <p>Statistical Discovery · {data.flags.advanced?(data.flags.publication?'aktywny':'tryb obserwacyjny'):'wyłączony, wymaga kalibracji'}</p>
        <p>Badania zdarzeń · {data.flags.eventStudy?'pilotaż eksploracyjny':'wyłączone, wymagają walidacji'}</p>
        <p>Publikacja i dowody AI · {data.flags.publication?(data.flags.statisticalEvidence?'aktywne':'publikacja aktywna, dowody AI wyłączone'):'wyłączone, wymagają walidacji'}</p>
        <p>{data.series.length}/{data.total} sprawdzonych · {qualified.length} gotowych · {data.series.filter(x=>x.profile.status==='LIMITED').length} z ograniczeniami · {data.active} aktywnych sygnałów</p>
        <div className="stat-entries">{data.series.map(series=><button key={series.id} className="outline" aria-pressed={series.id===selection} onClick={()=>setSelection(series.id)}>
          <span>{series.name}<small>{series.source} · {states[series.profile.status]}</small></span>
          <b>{series.result?n(series.result.value)+' '+series.unit:'—'}</b>
        </button>)}</div>
      </div>
    </section>
    {data.flags.dynamicCatalog&&<DynamicCatalog select={s=>{setSelectedCatalog(s);setSelection(s.id)}}/>}
    {chosen&&<SeriesDetails key={chosen.id} series={chosen} context={data.flags.reasoning} dynamic={!!data.flags.dynamicCatalog}/>}
    {chosen&&data.flags.dynamicCatalog&&chosen.id.startsWith('series:')&&<div className="intel-pad">
      <button type="button" className="outline" onClick={()=>setLeft(chosen)}>Wybierz szereg do porównania</button>
      {left&&<p>Pierwszy szereg · {left.name}</p>}
      {left&&left.id!==chosen.id&&<button type="button" className="outline"
        onClick={()=>setCompare({a:left,b:chosen})}>Pokaż współzmienność z {chosen.name}</button>}
    </div>}
    {compare&&<HistoricalExploration a={compare.a} b={compare.b}/>}
    </div>
    <div className="stat-stack">
    {data.flags.advanced&&<StatisticalDiscovery/>}
    {data.flags.eventStudy&&<EventStudies/>}
    <section className="panel">
      <div className="panel-title"><h2>Historia sygnałów</h2><small>{data.version}</small></div>
      <div className="intel-pad stat-signals">
        {data.signals.length===0&&<p>Brak sygnałów spełniających kryteria.</p>}
        {data.signals.map(signal=>{
          const series=data.series.find(x=>x.id===signal.series);
          return <div key={signal.id}><button className="outline" onClick={()=>setSelection(signal.series)}>{series?.name||signal.series}</button>
            <p>{methodNames[signal.method]||signal.method} · {signal.status==='active'?'Aktywny':signal.status==='expired'?'Wygasły':'Zastąpiony'}
              · {day.format(signal.period)} · {n(signal.detail.value)} {signal.detail.unit} wobec {n(signal.detail.baseline)} {signal.detail.unit}</p>
            <a href={safeLink(signal.url)} target="_blank" rel="noreferrer">Dowód źródłowy</a></div>;
        })}
      </div>
    </section></div>
  </div>;
}

export function StatisticalQuality(){
  const {data}=useRead<Overview>('?view=quality',30_000,root);
  if(!data?.enabled)return null;
  const usable=data.series.filter(x=>x.result);
  const knownPeriods=data.series.reduce((sum,x)=>sum+x.profile.count,0);
  const publication=data.series.reduce((sum,x)=>sum+x.profile.publicationCount,0);
  return <section className="panel stat-quality" aria-label="Jakość wiedzy statystycznej">
    <div className="panel-title"><h2>Jakość danych statystycznych</h2></div>
    <div className="intel-pad">
      <p>{usable.length} szeregów z obliczeniami · {data.active} aktywnych sygnałów · {publication}/{knownPeriods} pomiarów z zapisaną datą publikacji</p>
      <small>Jakość powiązań i rozpoznane pochodzenia są dostępne w materiale dowodowym szeregu.</small>
    </div>
  </section>;
}
