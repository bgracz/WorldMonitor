import {Briefing,labels} from './briefing';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Activity, ArrowLeft, ArrowRight, Bell, Bookmark, Calendar, Check, ChevronRight, CirclePause, Clipboard, Crosshair, Filter, GitBranch, ListChecks, Play, Sparkles } from 'lucide-react';
import { api, categories, number, palette, stamp, type Category } from './model';
import { PremiumOperations, type Premium } from './premium';
import { base, resultHref, useRead } from './intelligence-data';
import { ResultsIndex, type FeedConnection } from './intelligence-feed';
import type { Selection } from './smart-schedule';
import { KnowledgeExplorer, KnowledgeOperations, knowledgeHref } from './knowledge';
import { StatisticsView, StatisticalQuality } from './statistics';
import './intelligence.css';

const routes={intelligence:'AI Intelligence',analyst:'AI Analyst',briefings:'Briefingi',alerts:'Alerty',knowledge:'Knowledge Graph',statistics:'Statistical Intelligence',operations:'AI Operations'};
export type IntelView=keyof typeof routes;
const priorities=['Informacyjny','Niski','Średni','Wysoki','Krytyczny'];
const models=(x:string)=>x==='rules'?'Tryb deterministyczny':x;
const regionLabels:Record<string,string>={Europe:'Europa',Africa:'Afryka',Americas:'Ameryki',Asia:'Azja',Oceania:'Oceania'};
const sourceKind:Record<string,string>={official:'Dane urzędowe',multiple:'Wielu wydawców',unconfirmed:'Doniesienie',media:'Doniesienie',reported:'Zdarzenie raportowane',signal:'Sygnał'};
const jobName:Record<string,string>={cluster:'Przetwarzanie źródeł',rank:'Selekcja wydarzeń',event:'Analiza wydarzenia',brief:'Briefing',
  country:'Analiza obszaru',connections:'Szukanie powiązań',pair:'Analiza powiązania',analyst:'Pytanie użytkownika',region:'Aktualizacja regionów'};
const jobState:Record<string,string>={done:'Zakończone',failed:'Błąd',running:'W toku',waiting:'W kolejce',skipped:'Pominięte'};
export type Evidence={id:string;key?:string;title:string;url:string;source:string;detail:string;ts:number;verification:string;fact?:{kind:string;knowledgeId?:string};lat?:number|null;lon?:number|null;origins?:{source:string;url:string}[]};
type Statement={text:string;refs:string[]};
export type Group={id:string;title:string;cat:Category;country:string;region:string;first:number;last:number;updated:number;score:number;level:number;
  rationale:string;verification:string;evidence:Evidence[];revision:string;articles:number;independent:number;event_key:string;lat:number|null;lon:number|null};
export type IntelDocument={id:string;title:string;kind:string;scope:string;country:string;created:number;period_start:number;period_end:number;model:string;elapsed:number;feedback?:string|null;
  body:{assessment?:string;call?:number;retryOf?:number;quality?:keyof typeof labels;contract?:string;omitted?:string[];developments?:Statement[];watchlist?:Statement[];summary:string;mode:'rules'|'llm';reason?:string|null;cached?:boolean;evidence:Evidence[];
    interpretation:Statement[];hypotheses:Statement[];uncertainties:Statement[];
    sections?:{version?:string;group?:{id:string;title:string;cat?:Category;country?:string;level?:number}[];quotes?:Evidence[];
      selection?:{reason:string;score:number;factors:Record<string,number>};counts?:{cat:Category;n:number}[];previous?:number;dayCount?:number;weekShown?:number;coverage?:string;
      connections?:{id:string;basis:string}[];previousReports?:string[]}}};
type Alert={id:string;group_id:string|null;cat:Category;country:string;created:number;updated:number;seen:number;archived:number;level:number;
  body:{action?:string;impact?:string;expires?:number;scope?:string;title:string;summary:string;rationale:string;certainty:string;evidence:Evidence[];eventKey?:string;location?:string}};
type Connection={id:string;a:string;b:string;titleA:string;titleB:string;countryA:string;countryB:string;created:number;basis:string;certainty:string;
  body:{summary:string;alternative:string;ordering:{id:string;ts:number}[];evidence:Evidence[]};analysis?:IntelDocument|null};
type Settings={active:boolean;profile:'ECO'|'BALANCED'|'INTENSIVE';watches:string[];regions:string[];muted:string[];alertLevel:number;interval:number};
type Daily={day:number;processed:number;merged:number;analyses:number;briefs:number;alerts:number;connections:number;failures:number;deferred:number;cache:number};
type QualityWindow={
  to:number;quality:{cat:string;kind:string;label:string;n:number}[];
  costs:{cat:string;n:number;nano:number|null;published:number;rejected:number;evidenceErrors:number;pending:number;publishedCost:number|null}[];
  functions?:{kind:string;n:number;nano:number|null;full:number;partial:number;rejected:number;rejectedCost:number;structured:number}[];
  failures?:{status:string;issue:string;n:number;nano:number|null}[];
  feedback?:{kind:string;value:string;n:number}[];
  windows?:{label:string;from:number;to:number;attempts:number;full:number;partial:number;rejected:number;cost:number|null;rejectedCost:number}[];
};
type Ops={screening?:{at:number;rows:[string,string,number][]};qualityWindow?:QualityWindow;settings:Settings;current:{kind:string;started:number}|null;jobs:{id:string;kind:string;state:string;created:number;finished:number|null;error:string|null;attempts:number}[];
  daily:Daily[];categories:{cat:Category;n:number}[];premium:Premium;scheduling:Selection;
  lastActivity:number|null;lastProcessing:number|null;available:boolean;
  metrics:{processed:number;merged:number;deferred:number;cache:number;failures:number;groups:number;analyses:number;connections:number;briefs:number;alerts:number;received:number;meanElapsed:number};
  retention:number};
type Thread={id:string;title:string;created:number};
type Conversation={thread:Thread;messages:{id:string;question:string;created:number;answer:IntelDocument|null;job?:{state:string;error:string}}[]};

function SafeLink({url,children}:{url:string;children:ReactNode}) {
  if(!/^https?:\/\//i.test(url))return <span>{children}</span>;
  return <a href={url} target="_blank" rel="noopener noreferrer">{children}</a>;
}
function Loading({error,children='Odczyt danych analitycznych…'}:{error?:string;children?:ReactNode}) {
  return <p className={error?'empty error':'empty'} role={error?'status':undefined}>{error||children}</p>;
}
function Priority({level}:{level:number}) {return <span className={'intel-priority priority-'+level}>{priorities[level]||priorities[0]}</span>;}
function ListSources({rows,showMap}:{rows:Evidence[];showMap?:(key:string)=>void}) {
  if(!rows.length)return <Loading>Brak dowodów dla tego zakresu.</Loading>;
  return <ul className="intel-sources">{rows.map((x,i)=><li key={x.id||x.key||i} id={x.id?'intel-source-'+x.id:undefined}>
    <span className="intel-evidence-id">{x.id||'E'+(i+1)}</span><div><SafeLink url={x.url}>{x.title} <ArrowRight size={12}/></SafeLink>
      <small>{sourceKind[x.verification]||x.verification} · {x.source} · {stamp.format(x.ts)}</small>
      {x.detail&&<p>{x.detail}</p>}
      {x.fact?.kind==='statistical-association'&&x.fact.knowledgeId&&
        <a href={knowledgeHref(x.fact.knowledgeId)}>Wynik statystyczny i dowody w grafie</a>}
      {!!x.origins?.length&&<div className="intel-origin-links">{x.origins.map((o,i)=><SafeLink key={i} url={o.url}>{o.source}</SafeLink>)}</div>}
    </div>{x.key&&x.lat!=null&&showMap&&<button className="outline" aria-label="Pokaż źródło na mapie" onClick={()=>showMap(x.key!)}><Crosshair size={13}/></button>}
  </li>)}</ul>;
}
function DocumentCard({doc,onGroup,showMap,compact=false}:{doc:IntelDocument;onGroup?:(id:string)=>void;showMap?:(key:string)=>void;compact?:boolean}) {
  const [feedback,setFeedback]=useState(doc.feedback||'');
  const [error,setError]=useState('');
  const {body}=doc;
  const evidence=body.evidence||[];
  const official=evidence.filter(e=>e.verification==='official');
  const other=evidence.filter(e=>e.verification!=='official');
  async function rate(value:string) {
    try{await api(base+'/feedback/'+encodeURIComponent(doc.id),undefined,{value});setFeedback(value);}
    catch(e){setError((e as Error).message);}
  }
  return <article className={'intel-document'+(compact?' compact-doc':'')}>
    <div className="intel-doc-top"><h3>{doc.model==='rules'&&doc.id.endsWith(':revision-ai')?doc.title.replace('Wersja AI','Odrzucona próba AI'):doc.title}</h3><span className={body.mode==='llm'?'intel-model llm':'intel-model'}>{models(doc.model)}</span></div>
    <div className="intel-meta"><span>{stamp.format(doc.period_start)} – {stamp.format(doc.period_end)}</span><span>Utworzono {stamp.format(doc.created)}</span>
      {doc.elapsed>0&&<span>{number.format(doc.elapsed/1000)} s LLM</span>}{body.cached&&<span>Pamięć podręczna</span>}</div>
    {body.sections?.version==='brief-1'?<Briefing doc={doc} sources={<ListSources rows={evidence} showMap={showMap}/>}/>:<>
    {body.assessment&&<small>{body.assessment} · ocena lokalna</small>}
    {body.quality&&body.mode==='llm'&&<small className={'br-status '+body.quality}>{labels[body.quality]}</small>}
    <p>{body.summary}</p>
    <div className="intel-chips">{(body.sections?.group||[]).slice(0,3).map(g=><a key={g.id} className="outline kg-mini-link"
      href={knowledgeHref('group:'+g.id)}><GitBranch size={13}/> {g.title}</a>)}
      {!body.sections?.group?.length&&doc.country&&<a className="outline kg-mini-link" href={knowledgeHref('country:'+doc.country)}>Graf · {doc.country}</a>}</div>{body.reason&&<p className="intel-note">Analiza modelu: {body.reason}.</p>}
    {body.sections?.selection&&<details className="premium-call"><summary>Uzasadnienie wyboru · {body.sections.selection.score} pkt</summary>
      <p className="intel-note">{body.sections.selection.reason} · {Object.entries(body.sections.selection.factors)
        .map(([key,value])=>key+' '+value).join(' · ')}</p></details>}
    {!!body.sections?.group?.length&&onGroup&&<div className="intel-chips">{body.sections.group.map(g=><button key={g.id} className="outline" onClick={()=>onGroup(g.id)}>
      {g.title}<ChevronRight size={12}/></button>)}</div>}
    {!!body.sections?.counts?.length&&<div className="intel-chips">{body.sections.counts.slice(0,8).map(c=><span key={c.cat}>{palette(c.cat)[0]} · {number.format(c.n)}</span>)}
      <span>Poprzedni okres · {number.format(body.sections.previous??0)} grup</span></div>}
    {body.sections?.dayCount!==undefined&&<p className="intel-note">Ostatnie 24 h · {body.sections.dayCount} · Przegląd 7 dni · {body.sections.weekShown}</p>}
    {!!body.sections?.connections?.length&&<p className="intel-note">Potencjalne powiązania · {body.sections.connections.map(v=>v.basis).join(' · ')}</p>}
    {!!body.sections?.previousReports?.length&&<p className="intel-note">Raporty odniesienia · {body.sections.previousReports.length} · dostępne w pamięci.</p>}
    {(['interpretation','hypotheses','uncertainties'] as const).map((field,i)=>(body[field]||[]).length>0&&<div className="intel-statement" key={field}>
      <h4>{['Interpretacja modelu','Hipotezy do weryfikacji','Braki i rozbieżności'][i]}</h4><ul>{body[field].map((x,i)=><li key={i}>{x.text} <small>{x.refs.join(', ')}</small></li>)}</ul></div>)}
    {evidence.length>0&&<details className="intel-evidence" open={!compact}><summary>Dowody i źródła · {evidence.length}</summary>
      {!!official.length&&<><h4>Dane urzędowe i pomiarowe</h4><ListSources rows={official} showMap={showMap}/></>}
      {!!other.length&&<><h4>Doniesienia i pozostałe obserwacje</h4><ListSources rows={other} showMap={showMap}/></>}</details>}
    </>}
    <div className="intel-feedback"><span>Ocena</span>{[['helpful','Przydatna'],['unhelpful','Nieprzydatna'],['incorrect','Niepoprawna']].map(([value,label])=><button key={value}
      className="outline" aria-pressed={feedback===value} onClick={()=>void rate(value)}>{label}</button>)}{error&&<span className="error">{error}</span>}</div>
  </article>;
}
function GroupRows({items,open}:{items:Group[];open:(id:string)=>void}) {
  if(!items.length)return <Loading>Brak grup w wybranym zakresie.</Loading>;
  return <div className="intel-group-list">{items.map(g=><button type="button" className="intel-group-row" key={g.id} onClick={()=>open(g.id)}>
    <div><small style={{color:palette(g.cat)[1]}}>{palette(g.cat)[0]} {g.country&&' · '+g.country}</small><strong>{g.title}</strong>
      <small>{g.articles} art. · {g.independent} szac. wydawców · {stamp.format(g.last)}</small></div><Priority level={g.level}/><ChevronRight size={14}/></button>)}</div>;
}
export function IntelligenceCountry({code,showMap}:{code:string;showMap?:(key:string)=>void}) {
  const {data,error,refresh}=useRead<{report:IntelDocument|null;groups:Group[];watched:boolean}>('/country/'+code,8000);
  const [message,setMessage]=useState('');
  const [open,setOpen]=useState(false);
  async function action(kind:'watch'|'run') {
    try{
      await api(base+'/'+kind,undefined,kind==='watch'?{code,value:!data?.watched}:{kind:'country',scope:code});
      setMessage(kind==='run'?'Analiza trafiła do kolejki.':'');refresh();
    }catch(e){setMessage((e as Error).message);}
  }
  return <section className="intel-country">
    <button className="outline" onClick={()=>setOpen(!open)} aria-expanded={open}><Sparkles size={14}/> Analiza kraju</button>
    {open&&<><div className="intel-actions"><button className="outline" onClick={()=>void action('run')}>Wygeneruj aktualną analizę</button>
      <button className="outline" onClick={()=>void action('watch')} aria-pressed={data?.watched??false}><Bookmark size={13}/>{data?.watched?'Usuń obserwację':'Obserwuj kraj'}</button></div>
      {(message||error)&&<p className="intel-note" role="status">{message||error}</p>}
      {data?.report?<DocumentCard key={data.report.id} doc={data.report} showMap={showMap} compact/>:<Loading>Raport pojawi się po wykonaniu zadania.</Loading>}</>}
  </section>;
}
function GroupDetail({id,open,showMap}:{id:string;open:(id:string)=>void;showMap:(key:string)=>void}) {
  const {data,error,refresh}=useRead<{group:Group;analysis:IntelDocument|null;history:{ts:number;revision:string;body:{title:string;level:number;articles:number;independent:number}}[];connections:Connection[]}>('/group/'+id,8000);
  const [message,setMessage]=useState('');
  if(!data||data.group.id!==id)return <Loading error={error}/>;
  const g=data.group;
  async function run() {
    try{await api(base+'/run',undefined,{kind:'event',scope:id});setMessage('Analiza trafiła do kolejki.');refresh();}
    catch(e){setMessage((e as Error).message);}
  }
  return <section className="panel intel-group-detail">
    <div className="panel-title"><h2><ListChecks size={16}/>Grupa wydarzeń</h2><Priority level={g.level}/></div>
    <div className="intel-pad"><h3>{g.title}</h3>
      <div className="intel-meta"><span>{palette(g.cat)[0]}</span><span>{g.country||g.region||'Bez zweryfikowanej lokalizacji'}</span>
        <span>{g.articles} art. · {g.independent} szac. wydawców</span><span>{sourceKind[g.verification]??g.verification}</span>
        <span>Pierwsze {stamp.format(g.first)} · ostatnie {stamp.format(g.last)}</span></div>
      <p>{g.rationale}</p>
      <div className="intel-actions"><button className="outline" onClick={()=>void run()}><Sparkles size={14}/> Analizuj</button>
        {g.lat!==null&&<button className="outline" onClick={()=>showMap(g.event_key)}><Crosshair size={14}/> Pokaż na mapie</button>}</div>
      {message&&<p className="intel-note" role="status">{message}</p>}
      {data.analysis&&<DocumentCard key={data.analysis.id} doc={data.analysis} onGroup={open} showMap={showMap}/>}
      <details className="intel-evidence" open={!data.analysis}><summary>Źródła grupy</summary><ListSources rows={g.evidence} showMap={showMap}/></details>
      <details className="intel-evidence"><summary>Historia zmian · {data.history.length}</summary>
        {data.history.map(x=><p key={x.revision} className="intel-history">{stamp.format(x.ts)} · {x.body.title} · {x.body.articles} art. <Priority level={x.body.level}/></p>)}</details>
      {!!data.connections.length&&<Connections items={data.connections} open={open}/>}
    </div>
  </section>;
}
function Connections({items,open}:{items:Connection[];open:(id:string)=>void}) {
  return <section className="intel-connections">
    <h3><GitBranch size={16}/> Potencjalne powiązania</h3>
    {!items.length&&<Loading>Brak powiązań w aktualnym materiale.</Loading>}
    {items.map(x=>{
      const first=x.body.ordering?.[0]?.id===x.b?[x.b,x.titleB]:[x.a,x.titleA];
      const second=first[0]===x.a?[x.b,x.titleB]:[x.a,x.titleA];
      return <details key={x.id} className="intel-edge"><summary>{x.basis}<small>{x.countryA} · pewność {x.certainty}</small></summary>
        <div className="intel-network"><button onClick={()=>open(first[0])}>{first[1]}<small>{stamp.format(x.body.ordering?.[0]?.ts||x.created)}</small></button>
          <ArrowRight size={17}/><button onClick={()=>open(second[0])}>{second[1]}<small>{stamp.format(x.body.ordering?.[1]?.ts||x.created)}</small></button></div>
        <p>{x.body.summary}</p><p className="intel-note">Alternatywa · {x.body.alternative}</p>
        <details><summary>Dowody</summary><ListSources rows={x.body.evidence}/></details>
        {x.analysis&&<DocumentCard doc={x.analysis} onGroup={open} compact/>}</details>;
    })}
  </section>;
}
function ExactDocument({id,open,showMap}:{id:string;open:(id:string)=>void;showMap:(key:string)=>void}) {
  const {data,error}=useRead<IntelDocument>('/document/'+encodeURIComponent(id));
  return <section className="panel" id="ai-result-detail">
    <div className="panel-title"><h2><ListChecks size={16}/>Pełny wynik analizy</h2></div>
    {data?.id===id?<DocumentCard key={id} doc={data} onGroup={open} showMap={showMap}/>:<Loading error={error}/>}
  </section>;
}
function ConnectionDetail({id,open,showMap}:{id:string;open:(id:string)=>void;showMap:(key:string)=>void}) {
  const {data,error}=useRead<FeedConnection&{body:Connection['body']}>('/connection/'+encodeURIComponent(id));
  return <section className="panel" id="ai-result-detail">
    <div className="panel-title"><h2><GitBranch size={16}/>Szczegóły powiązania</h2></div>
    {data?.id===id?<div className="intel-pad"><h3>{data.basis}</h3>
      <p className="intel-note">Hipoteza wykryta przez reguły · Pewność {data.certainty} · {stamp.format(data.created)}</p>
      <div className="intel-actions"><button className="outline" onClick={()=>open(data.a)}>{data.titleA} · {palette(data.catA)[0]}</button>
        <button className="outline" onClick={()=>open(data.b)}>{data.titleB} · {palette(data.catB)[0]}</button></div>
      <div className="intel-chips"><a className="outline kg-mini-link" href={knowledgeHref('group:'+data.a)}>Graf · {data.titleA}</a>
        <a className="outline kg-mini-link" href={knowledgeHref('group:'+data.b)}>Graf · {data.titleB}</a></div>
      <p>{data.summary}</p>{data.body.alternative&&<p className="intel-note">Alternatywne wyjaśnienie · {data.body.alternative}</p>}
      {data.analysis&&<a className="outline" href={resultHref('document',data.analysis.id)}>Interpretacja GPT-OSS <ArrowRight size={13}/></a>}
      <details className="intel-evidence" open><summary>Dowody i źródła</summary><ListSources rows={data.body.evidence||[]} showMap={showMap}/></details>
    </div>:<Loading error={error}/>}
  </section>;
}
function IntelligenceView({selection,open,showMap}:{selection:string;open:(id:string)=>void;showMap:(key:string)=>void}) {
  const [scope,setScope]=useState<'groups'|'results'>(selection&&!selection.includes(':')?'groups':'results');
  const [country,setCountry]=useState('');
  const [cat,setCat]=useState('');
  const params=new URLSearchParams({country,cat});
  const groups=useRead<Group[]>(scope==='groups'?'/groups?'+params:'',45_000);
  const connections=useRead<Connection[]>(scope==='groups'&&!selection?'/connections':'',45_000);
  const document=selection.startsWith('document:')?selection.slice(9):'';
  const connection=selection.startsWith('connection:')?selection.slice(11):'';
  const hasDetail=!!selection;
  useEffect(()=>{
    if(!hasDetail||!window.matchMedia('(max-width:740px)').matches)return;
    const frame=requestAnimationFrame(()=>window.document.getElementById('ai-result-detail')?.scrollIntoView());
    return ()=>cancelAnimationFrame(frame);
  },[selection,hasDetail]);
  return <div className={'intel-work-grid intel-results-view'+(hasDetail?' has-detail':'')}>
    <section className="panel"><div className="panel-title"><h2><ListChecks size={16}/>Wyniki analiz</h2>
      <div className="segments"><button className={scope==='results'?'active':''} onClick={()=>setScope('results')}>Najnowsze wyniki</button>
        <button className={scope==='groups'?'active':''} onClick={()=>setScope('groups')}>Grupy</button></div></div>
      {scope==='groups'?<>
        <div className="filter intel-filter">
          <select aria-label="Kategoria grupy" value={cat} onChange={e=>setCat(e.target.value)}><option value="">Kategorie</option>{Object.entries(categories).map(([v,[s]])=><option value={v} key={v}>{s}</option>)}</select>
          <input aria-label="Kod państwa" maxLength={2} placeholder="Kod kraju" value={country} onChange={e=>setCountry(e.target.value.toUpperCase())}/>
        </div>
        <div className="intel-scroll">{groups.data?<GroupRows items={groups.data} open={open}/>:<Loading error={groups.error}/>}</div>
      </>:<ResultsIndex/>}
    </section>
    {document?<ExactDocument key={document} id={document} open={open} showMap={showMap}/>:
      connection?<ConnectionDetail key={connection} id={connection} open={open} showMap={showMap}/>:
      selection?<div id="ai-result-detail"><GroupDetail key={selection} id={selection} open={open} showMap={showMap}/></div>:
      scope==='groups'?<section className="panel intel-pad"><Connections items={connections.data||[]} open={open}/></section>:null}
  </div>;
}
function Briefings({open,showMap}:{open:(id:string)=>void;showMap:(key:string)=>void}) {
  const [filter,setFilter]=useState('');
  const [cursor,setCursor]=useState(0);
  const [message,setMessage]=useState('');
  const {data,error,refresh}=useRead<IntelDocument[]>('/memory?kind=brief&limit=18&before='+cursor,8000);
  async function generate() {
    try{await api(base+'/run',undefined,{kind:'brief',scope:filter||'morning'});setMessage('Briefing trafił do kolejki.');setCursor(0);refresh();}
    catch(e){setMessage((e as Error).message);}
  }
  const rows=(data||[]).filter(d=>!filter||d.scope===filter);
  return <section className="panel intel-wide">
    <div className="panel-title"><h2><Calendar size={16}/>Archiwum briefingów</h2><button className="outline" onClick={()=>void generate()}>Wygeneruj teraz</button></div>
    <div className="intel-pad">
      <div className="intel-meta"><span>Europe/Warsaw</span><span>07:00 · poranny</span><span>21:00 · wieczorny</span><span>Niedziela 20:00 · tygodniowy</span></div>
      <select aria-label="Typ briefingu" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Wszystkie briefingi</option><option value="morning">Morning</option><option value="evening">Evening</option><option value="weekly">Weekly</option></select>
      {message&&<p className="intel-note" role="status">{message}</p>}{error&&<Loading error={error}/>}
    </div>
    {rows.map((d,i)=>i===0?<DocumentCard key={d.id} doc={d} onGroup={open} showMap={showMap}/>:<details className="premium-call" key={d.id}><summary>{d.title} · {stamp.format(d.period_end)}</summary><DocumentCard doc={d} onGroup={open} showMap={showMap}/></details>)}
    {!rows.length&&<Loading>Brak raportów dla tego filtra.</Loading>}
    <div className="pager"><button disabled={!cursor} onClick={()=>setCursor(0)}>Najnowsze</button><button disabled={(data?.length||0)<18} onClick={()=>setCursor(data!.at(-1)!.created)}>Starsze</button></div>
  </section>;
}
function Alerts({open,showMap}:{open:(id:string)=>void;showMap:(key:string)=>void}) {
  const [mode,setMode]=useState('active'),[cat,setCat]=useState(''),[cursor,setCursor]=useState<Alert|null>(null);
  const [error,setError]=useState('');
  const {data,refresh}=useRead<{unread:number;items:Alert[]}>('/alerts?'+new URLSearchParams({mode,cat,before:String(cursor?.updated??0),beforeId:cursor?.id??'',limit:'28'}),12_000);
  async function act(id:string,action:string) {
    try{await api(base+'/alerts/'+encodeURIComponent(id),undefined,{action});refresh();}
    catch(e){setError((e as Error).message);}
  }
  return <section className="panel intel-wide">
    <div className="panel-title"><h2><Bell size={16}/>Centrum alertów</h2><span className="intel-meta">{data?.unread??0} nieprzeczytanych</span></div>
    <div className="filter intel-filter">
      <select aria-label="Stan alertu" value={mode} onChange={e=>{setMode(e.target.value);setCursor(null);}}><option value="active">Aktywne</option><option value="new">Nieprzeczytane</option><option value="history">Historia i obserwacje</option><option value="archived">Archiwum</option></select>
      <select aria-label="Kategoria alertu" value={cat} onChange={e=>{setCat(e.target.value);setCursor(null);}}><option value="">Wszystkie kategorie</option>
        {Object.entries(categories).map(([v,[s]])=><option value={v} key={v}>{s}</option>)}</select></div>
    {error&&<Loading error={error}/>}
    {!data?.items.length&&<Loading>Brak alertów dla tego filtra.</Loading>}
    {data?.items.map(a=><article className={'intel-alert'+(!a.seen?' unread':'')} key={a.id}>
      <div className="intel-doc-top"><h3>{a.body.title}</h3><Priority level={a.level}/></div>
      <div className="intel-meta"><span>{palette(a.cat)[0]} {a.country&&' · '+a.country}</span><span>{stamp.format(a.updated)}</span><span>Poziom pewności · {a.body.certainty}</span></div>
      <p>{a.body.summary}</p><p>{a.body.impact}</p><strong>{a.body.action}</strong>
      <div className="intel-meta">{a.body.scope} · {a.body.expires?'Do ponownej oceny '+stamp.format(a.body.expires):'Wpis historyczny'} · Aktualizacja {stamp.format(a.updated)}</div><p className="intel-note">{a.body.rationale}</p>
      <div className="intel-actions">{!a.seen&&<button className="outline" onClick={()=>void act(a.id,'read')}><Check size={14}/> Przeczytany</button>}
        <button className="outline" onClick={()=>void act(a.id,a.archived?'restore':'archive')}>{a.archived?'Przywróć':'Archiwizuj'}</button>
        {a.group_id&&<button className="outline" onClick={()=>open(a.group_id!)}>Grupa zdarzenia</button>}
        {a.body.eventKey&&a.body.evidence.some(x=>x.lat!=null)&&<button className="outline" onClick={()=>showMap(a.body.eventKey!)}><Crosshair size={14}/> Mapa</button>}</div>
      <details className="intel-evidence"><summary>Źródła</summary><ListSources rows={a.body.evidence} showMap={showMap}/></details>
    </article>)}
    <div className="pager"><button disabled={!cursor} onClick={()=>setCursor(null)}>Najnowsze</button><button disabled={(data?.items.length||0)<28} onClick={()=>setCursor(data!.items.at(-1)!)}>Starsze</button></div>
  </section>;
}
const questions=['Co ważnego wydarzyło się przez ostatnie 12 godzin?','Co dzieje się na Bliskim Wschodzie?','Jak zmieniły się ceny ropy?','Najważniejsze wydarzenia dotyczące AI z ostatniego tygodnia'];
function Analyst({open,showMap}:{open:(id:string)=>void;showMap:(key:string)=>void}) {
  const [thread,setThread]=useState('');
  const [error,setError]=useState('');
  const [question,setQuestion]=useState('');
  const [pending,setPending]=useState(false);
  const [copied,setCopied]=useState('');
  const anchor=useRef<HTMLTextAreaElement>(null);
  const threads=useRead<Thread[]>('/threads');
  const conversation=useRead<Conversation>(thread?'/threads/'+thread:'',3500);
  const history=conversation.data?.thread.id===thread?conversation.data.messages:[];
  async function submit(e:FormEvent) {
    e.preventDefault();setError('');setPending(true);
    try {
      const result=await api<{thread:string}>(base+'/threads',undefined,{thread,question});
      setThread(result.thread);setQuestion('');threads.refresh();conversation.refresh();
    } catch (reason) {setError((reason as Error).message);}
    finally{setPending(false);}
  }
  async function copy(answer:IntelDocument) {
    const text=[answer.body.summary,...answer.body.interpretation.map(x=>x.text),
      ...answer.body.evidence.map(x=>x.title+' '+x.url)].join('\n');
    try{await navigator.clipboard.writeText(text);setCopied(answer.id);}
    catch{setError('Schowek jest niedostępny.');}
  }
  return <div className="intel-work-grid analyst-grid">
    <aside className="panel analyst-list"><div className="panel-title"><h2>Rozmowy</h2><button className="outline" onClick={()=>{setThread('');setQuestion('');anchor.current?.focus();}}>Nowa rozmowa</button></div>
      <div className="intel-scroll">{threads.data?.map(x=><button key={x.id} className={x.id===thread?'current':''} onClick={()=>setThread(x.id)}>{x.title}<small>{stamp.format(x.created)}</small></button>)}</div></aside>
    <section className="panel analyst-panel"><div className="panel-title"><h2><Sparkles size={16}/>AI Analyst</h2><span className="intel-badge">PREMIUM</span></div>
      {!history.length&&<div className="intel-pad"><p className="intel-note">Pytaj o dane i historię zebraną przez GlobalPulse.</p>
        <div className="intel-chips">{questions.map(q=><button key={q} className="outline" onClick={()=>{setQuestion(q);anchor.current?.focus();}}>{q}</button>)}</div></div>}
      <div className="intel-chat">{history.map(x=><div key={x.id} className="intel-message">
        <p className="intel-question">{x.question}<time>{stamp.format(x.created)}</time></p>
        {x.answer?<><DocumentCard doc={x.answer} onGroup={open} showMap={showMap}/><button className="outline copy-answer" onClick={()=>void copy(x.answer!)}><Clipboard size={13}/>{copied===x.answer.id?'Skopiowano':'Kopiuj odpowiedź'}</button></>:
          <p className="intel-note" role="status">{x.job?.state==='failed'?'Zadanie nie powiodło się.':x.job?.state==='running'?'Analiza w toku…':'Pytanie w kolejce…'}</p>}</div>)}</div>
      <form className="intel-compose" onSubmit={submit}><label htmlFor="intel-question">Pytanie</label><textarea ref={anchor} id="intel-question" maxLength={420} required value={question} onChange={e=>setQuestion(e.target.value)}
        placeholder="Zapytaj o wydarzenia, region lub wskaźnik…"/><div><small>{question.length}/420</small><button className="primary" disabled={pending||question.trim().length<5}>Wyślij <ArrowRight size={14}/></button></div>
        {error&&<p role="alert" className="error">{error}</p>}</form>
    </section>
  </div>;
}
function Bars({values,label,color}:{values:{label:string;value:number}[];label:string;color:string}) {
  const peak=Math.max(1,...values.map(x=>x.value));
  return <div className="intel-bars" aria-label={label}>{values.length?values.map((x,i)=><div key={i} style={{height:Math.max(3,100*x.value/peak)+'%',background:color}}
    title={x.label+' · '+number.format(x.value)}/>):<small>Brak zapisów</small>}</div>;
}
function Operations() {
  const {data,error,refresh}=useRead<Ops>('/operations',8000);
  const [message,setMessage]=useState('');
  const [code,setCode]=useState('');
  const [mute,setMute]=useState('');
  if(!data)return <Loading error={error}/>;
  const {settings,metrics}=data;
  async function save(change:Partial<Settings>) {
    try{await api(base+'/settings',undefined,change);refresh();}
    catch(e){setMessage((e as Error).message);}
  }
  async function run(kind:string) {
    try{await api(base+'/run',undefined,{kind});setMessage('Zadanie trafiło do kolejki.');refresh();}
    catch(e){setMessage((e as Error).message);}
  }
  const metricsRows=[['Dane źródłowe',metrics.received],['Przetworzone odczyty',metrics.processed],['Grupy',metrics.groups],
    ['Połączone odczyty',metrics.merged],['Zapisy analizy i raportów',metrics.analyses],['Raporty',metrics.briefs],
    ['Powiązania',metrics.connections],['Alerty',metrics.alerts],['Błędy zadań',metrics.failures],
    ['Odroczenia LLM',metrics.deferred],['Trafienia cache',metrics.cache],['Średni czas LLM · ms',metrics.meanElapsed]];
  const flow=[
    ['Źródła',metrics.received>0?'Zapisane odczyty':'Oczekiwanie'],['Filtracja',data.lastProcessing?stamp.format(data.lastProcessing):'Oczekiwanie'],
    ['Grupowanie',metrics.groups+' grup'],['Priorytety',metrics.groups>0?'Reguły aktywne':'Oczekiwanie'],
    ['AI Router',data.premium.status],
    ['Analiza',data.current?jobName[data.current.kind]:'Brak bieżącego zadania'],
    ['Pamięć',metrics.analyses+' zapisów'],['Raporty i alerty',metrics.briefs+' / '+metrics.alerts]];
  return <div className="intel-operations">
    <section className="panel intel-flow">
      <div className="panel-title"><h2><Activity size={16}/>Przepływ danych</h2><span className="intel-meta">{data.lastActivity?stamp.format(data.lastActivity):'Oczekiwanie'}</span></div>
      <div className="intel-flow-list">{flow.map(([name,value],i)=><div key={name}><span className={i===5&&data.current?'processing':''}/>
        <strong>{name}</strong><small>{value}</small></div>)}</div>
    </section>
    <details className="panel kg-box"><summary>Selekcja i jakość · ostatnia doba</summary>
      {data.qualityWindow&&<><small>Odczyt {stamp.format(data.qualityWindow.to)} · koszt całego wywołania, wspólne pakiety osobno</small>
      {data.qualityWindow.costs.map(r=><p key={r.cat}>{r.cat} · {r.n} prób · {r.published} publikacji · {r.rejected??0} odrzuceń (dowody i treść {r.evidenceErrors??0}) · {(r.nano??0)/1e9} USD rozliczone · publikacje {(r.publishedCost??0)/1e9} USD · oczekuje {r.pending}</p>)}
      <h4>Pakiety i koszty według funkcji</h4>{data.qualityWindow.functions?.map(r=><p key={r.kind}>{jobName[r.kind]||r.kind} · {r.n} prób · {r.full}/{r.partial}/{r.rejected} pełnych/częściowych/odrzuconych · {r.structured} pakietów F · {(r.nano??0)/1e9} USD, w tym odrzucone {r.rejectedCost/1e9} USD</p>)}
      <h4>Przyczyny odrzuceń</h4>{data.qualityWindow.failures?.map(r=><p key={r.status+r.issue}>{r.issue} · {r.n} · {(r.nano??0)/1e9} USD</p>)}
      <h4>Dokumenty · ocena regułowa</h4>{data.qualityWindow.quality.map((r,i)=><div key={i}>{r.kind} {r.cat} · {r.label} · {r.n}</div>)}
      <h4>Oceny użytkowników</h4>{data.qualityWindow.feedback?.length?data.qualityWindow.feedback.map(r=><p key={r.kind+r.value}>{r.kind} · {r.value} · {r.n}</p>):<p>Brak ocen użytkowników w tym przedziale.</p>}
      <h4>Porównywalne przedziały kosztów</h4>{data.qualityWindow.windows?.map(w=><p key={w.from}>{w.label} · {stamp.format(w.from)} – {stamp.format(w.to)} · {w.attempts} prób · {w.full??0}/{w.partial??0}/{w.rejected??0} pełnych/częściowych/odrzuconych · {(w.cost??0)/1e9} USD · odrzucone {w.rejectedCost/1e9} USD</p>)}</>}
      {data.screening&&<><h4>Ostatni wybór · {stamp.format(data.screening.at)}</h4>{data.screening.rows.map(([cat,reason,n],i)=><div key={i}>{cat} · {reason} · {n}</div>)}</>}
    </details>
    <KnowledgeOperations/>
    <PremiumOperations data={data.premium} selection={data.scheduling} active={settings.active} refresh={refresh} blocked={!data.available} jobName={jobName}/>
    <div className="intel-work-grid">
      <section className="panel"><div className="panel-title"><h2><Filter size={16}/>Sterowanie agentem</h2><button className="outline" onClick={()=>void save({active:!settings.active})}>
        {settings.active?<CirclePause size={14}/>:<Play size={14}/>} {settings.active?'Wstrzymaj':'Wznów'}</button></div>
        <div className="intel-pad intel-control">
          <label>Profil<select aria-label="Profil" value={settings.profile} onChange={e=>void save({profile:e.target.value as Settings['profile']})}>
            <option>ECO</option><option>BALANCED</option><option>INTENSIVE</option></select></label>
          <label>Interwał analiz<select value={settings.interval} onChange={e=>void save({interval:Number(e.target.value)})}><option value={0}>Z profilu</option>
            {[15,30,60,120].map(v=><option key={v} value={v}>{v} min</option>)}</select></label>
          <label>Próg alertów<select value={settings.alertLevel} onChange={e=>void save({alertLevel:Number(e.target.value)})}>{[2,3,4].map(v=><option key={v} value={v}>{priorities[v]}</option>)}</select></label>
          <label>Wycisz kategorię<select value={mute} onChange={e=>{setMute('');if(e.target.value&&!settings.muted.includes(e.target.value))void save({muted:[...settings.muted,e.target.value]});}}>
            <option value="">Wybierz kategorię</option>{Object.entries(categories).map(([v,[s]])=><option key={v} value={v}>{s}</option>)}</select></label>
          {!!settings.muted.length&&<div className="intel-chips">{settings.muted.map(x=><button className="outline" key={x} onClick={()=>void save({muted:settings.muted.filter(v=>v!==x)})}>{palette(x as Category)[0]} ×</button>)}</div>}
          <h4>Obserwowane regiony</h4><div className="intel-chips">{Object.entries(regionLabels).map(([v,label])=><button className="outline" key={v} aria-pressed={settings.regions.includes(v)}
            onClick={()=>void save({regions:settings.regions.includes(v)?settings.regions.filter(x=>x!==v):[...settings.regions,v]})}>{label}</button>)}</div>
          <form className="intel-actions" onSubmit={e=>{e.preventDefault();if(/^[A-Z]{2}$/.test(code)){void save({watches:[...settings.watches,code]});setCode('');}}}>
            <input maxLength={2} placeholder="np. PL" aria-label="Obserwowany kraj" value={code} onChange={e=>setCode(e.target.value.toUpperCase())}/><button className="outline">Obserwuj kraj</button>
            {settings.watches.map(x=><button type="button" className="outline" key={x} onClick={()=>void save({watches:settings.watches.filter(v=>v!==x)})}>{x} ×</button>)}</form>
          <div className="intel-actions"><button className="outline" onClick={()=>void run('rank')}>Wybierz ważne wydarzenia</button><button className="outline" onClick={()=>void run('brief')}>Wygeneruj briefing</button>
            <button className="outline" onClick={()=>void run('cluster')}>Przetwórz odczyty</button></div>
          {message&&<p className="intel-note" role="status">{message}</p>}{!data.available&&<p className="error">Zapisy wstrzymane przez limit wolnego miejsca.</p>}
        </div>
      </section>
    </div>
    <div className="intel-work-grid">
      <section className="panel"><div className="panel-title"><h2>Aktywność i grupowanie</h2></div>
        <div className="intel-pad"><div className="coverage-grid">{metricsRows.map(([label,val])=><div key={label}><span>{label}</span><b>{number.format(Number(val))}</b></div>)}</div>
          <div className="intel-chart-grid"><div><h4>Analizy / dzień</h4><Bars label="Analizy" color="#7abbbc" values={data.daily.map(x=>({label:stamp.format(x.day*86400000),value:x.analyses+x.briefs}))}/></div>
            <div><h4>Grupy według kategorii</h4><Bars label="Kategorie" color="var(--gp-chart)" values={data.categories.map(x=>({label:palette(x.cat)[0],value:x.n}))}/></div></div>
        </div></section>
      <section className="panel"><div className="panel-title"><h2>Kolejka i ostatnie zadania</h2></div>
        <div className="intel-scroll">{data.jobs.map(x=><div className={'intel-job '+x.state} key={x.id}>
          <div><strong>{jobName[x.kind]||x.kind}</strong><small>{stamp.format(x.finished||x.created)} · {x.attempts} prób{x.error?' · '+x.error:''}</small></div>
          <span>{jobState[x.state]||x.state}</span></div>)}</div>
      </section>
    </div>
  </div>;
}
export function IntelligenceScreen({view,selection,navigate,back,showMap}:{view:IntelView;selection:string;navigate:(view:IntelView,id?:string)=>void;back:()=>void;showMap:(key:string)=>void}) {
  const open=(id:string)=>navigate('intelligence',id);
  return <section className="intel-screen" aria-label="Środowisko analityczne">
    <div className="intel-top"><button className="outline" onClick={back}><ArrowLeft size={14}/> Dashboard</button>
      <nav aria-label="Widoki AI">{Object.entries(routes).map(([v,title])=><button key={v} aria-current={view===v?'page':undefined} onClick={()=>navigate(v as IntelView)}>{title}</button>)}</nav>
      <span className="intel-badge">PREMIUM</span></div>
    <h1>{routes[view]}</h1>
    {view==='intelligence'&&<IntelligenceView selection={selection} open={open} showMap={showMap}/>}
    {view==='analyst'&&<Analyst open={open} showMap={showMap}/>}
    {view==='briefings'&&<Briefings open={open} showMap={showMap}/>}
    {view==='alerts'&&<Alerts open={open} showMap={showMap}/>}
    {view==='operations'&&<Operations/>}
    {view==='knowledge'&&<><StatisticalQuality/><KnowledgeExplorer selection={selection}/></>}
    {view==='statistics'&&<StatisticsView/>}
  </section>;
}
export function IntelEventButton({eventKey,onOpen}:{eventKey:string;onOpen:(group:string)=>void}) {
  const {data}=useRead<{group:Group;analysis:IntelDocument|null}|null>('/event/'+encodeURIComponent(eventKey));
  if(!data?.group)return null;
  return <div className="intel-event-inline">
    <Priority level={data.group.level}/><p>{data.analysis?.body.summary||data.group.rationale}</p>
    {data.analysis&&<small>{models(data.analysis.model)}</small>}
    <button className="outline" onClick={()=>onOpen(data.group.id)}><Sparkles size={13}/> Analiza grupy</button>
    <a className="outline kg-mini-link" href={knowledgeHref('group:'+data.group.id)}><GitBranch size={13}/> Graf wiedzy</a>
  </div>;
}
