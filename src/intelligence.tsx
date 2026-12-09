import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Activity, ArrowLeft, ArrowRight, Bell, Bookmark, Calendar, Check, ChevronRight, CirclePause, Clipboard, Crosshair, Filter, GitBranch, ListChecks, Play, Search, ShieldCheck, Sparkles } from 'lucide-react';
import { api, categories, number, palette, stamp, type Category } from './model';
import './intelligence.css';

const base='/api/intelligence';
const routes={intelligence:'AI Intelligence',analyst:'AI Analyst',briefings:'Briefingi',alerts:'Alerty',operations:'AI Operations'};
export type IntelView=keyof typeof routes;
const priorities=['Informacyjny','Niski','Średni','Wysoki','Krytyczny'];
const models=(x:string)=>x==='rules'?'Tryb deterministyczny':x;
const regionLabels:Record<string,string>={Europe:'Europa',Africa:'Afryka',Americas:'Ameryki',Asia:'Azja',Oceania:'Oceania'};
const sourceKind:Record<string,string>={official:'Dane urzędowe',multiple:'Wielu wydawców',unconfirmed:'Doniesienie',media:'Doniesienie',reported:'Zdarzenie raportowane',signal:'Sygnał'};
const jobName:Record<string,string>={cluster:'Przetwarzanie źródeł',rank:'Selekcja wydarzeń',event:'Analiza wydarzenia',brief:'Briefing',
  country:'Analiza obszaru',connections:'Szukanie powiązań',pair:'Analiza powiązania',analyst:'Pytanie użytkownika',region:'Aktualizacja regionów'};
const jobState:Record<string,string>={done:'Zakończone',failed:'Błąd',running:'W toku',waiting:'W kolejce'};
export type Evidence={id:string;key?:string;title:string;url:string;source:string;detail:string;ts:number;verification:string;lat?:number|null;lon?:number|null;origins?:{source:string;url:string}[]};
type Statement={text:string;refs:string[]};
export type Group={id:string;title:string;cat:Category;country:string;region:string;first:number;last:number;updated:number;score:number;level:number;
  rationale:string;verification:string;evidence:Evidence[];revision:string;articles:number;independent:number;event_key:string;lat:number|null;lon:number|null};
export type IntelDocument={id:string;title:string;kind:string;scope:string;country:string;created:number;period_start:number;period_end:number;model:string;elapsed:number;feedback?:string|null;
  body:{summary:string;mode:'rules'|'llm';reason?:string|null;cached?:boolean;evidence:Evidence[];
    interpretation:Statement[];hypotheses:Statement[];uncertainties:Statement[];
    sections?:{group?:{id:string;title:string;cat?:Category;country?:string;level?:number}[];quotes?:Evidence[];
      counts?:{cat:Category;n:number}[];previous?:number;dayCount?:number;weekShown?:number;coverage?:string;
      connections?:{id:string;basis:string}[];previousReports?:string[]}}};
type Alert={id:string;group_id:string|null;cat:Category;country:string;created:number;updated:number;seen:number;archived:number;level:number;
  body:{title:string;summary:string;rationale:string;certainty:string;evidence:Evidence[];eventKey?:string;location?:string}};
type Connection={id:string;a:string;b:string;titleA:string;titleB:string;countryA:string;countryB:string;created:number;basis:string;certainty:string;
  body:{summary:string;alternative:string;ordering:{id:string;ts:number}[];evidence:Evidence[]};analysis?:IntelDocument|null};
type Summary={groups:Group[];latest:IntelDocument|null;alerts:Alert[];unread:number;connections:Connection[];
  status:{active:boolean;last:number|null;queue:number;providers:{id:string;status:string}[]}};
type Settings={active:boolean;profile:'ECO'|'BALANCED'|'INTENSIVE';provider:string;model:string;disabled:string[];watches:string[];regions:string[];muted:string[];alertLevel:number;interval:number};
type Usage={provider:string;model:string;day:string;calls:number;input:number;output:number;errors:number};
type Daily={day:number;processed:number;merged:number;analyses:number;briefs:number;alerts:number;connections:number;failures:number;deferred:number;cache:number};
type Ops={settings:Settings;current:{kind:string;started:number}|null;jobs:{id:string;kind:string;state:string;created:number;finished:number|null;error:string|null;attempts:number}[];
  daily:Daily[];usage:Usage[];categories:{cat:Category;n:number}[];models:string[];
  router:{id:string;model:string|null;status:string;plan:string;configured:boolean;verification:number|null;reason:string|null;until:number|null;
    usage:{d:number;m:number;minute:number;input:number;output:number;reset:number};limits:{rpm:number;day:number;month:number;reserve:number;inputDay:number;outputDay:number}}[];
  lastActivity:number|null;lastProcessing:number|null;available:boolean;
  metrics:{processed:number;merged:number;deferred:number;cache:number;failures:number;groups:number;analyses:number;connections:number;briefs:number;alerts:number;received:number;meanElapsed:number};
  retention:number};
type Thread={id:string;title:string;created:number};
type Conversation={thread:Thread;messages:{id:string;question:string;created:number;answer:IntelDocument|null;job?:{state:string;error:string}}[]};

function useRead<T>(path:string,interval=0) {
  const [data,setData]=useState<T>();
  const [error,setError]=useState('');
  const [restart,setRestart]=useState(0);
  useEffect(()=>{
    if(!path)return;
    const controller=new AbortController();
    const run=()=>api<T>(base+path,controller.signal).then(result=>{setData(result);setError('');})
      .catch(e=>{if(e.name!=='AbortError')setError(e.message);});
    const start=setTimeout(run,90);
    const tick=interval?setInterval(()=>{if(!document.hidden)void run();},interval):null;
    return ()=>{clearTimeout(start);if(tick)clearInterval(tick);controller.abort();};
  },[path,interval,restart]);
  return {data,error,refresh:()=>setRestart(n=>n+1)};
}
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
    <div className="intel-doc-top"><h3>{doc.title}</h3><span className={body.mode==='llm'?'intel-model llm':'intel-model'}>{models(doc.model)}</span></div>
    <div className="intel-meta"><span>{stamp.format(doc.period_start)} – {stamp.format(doc.period_end)}</span><span>Utworzono {stamp.format(doc.created)}</span>
      {doc.elapsed>0&&<span>{number.format(doc.elapsed/1000)} s LLM</span>}{body.cached&&<span>Pamięć podręczna</span>}</div>
    <p>{body.summary}</p>{body.reason&&<p className="intel-note">Analiza modelu: {body.reason}.</p>}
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
export function IntelligencePulse({navigate}:{navigate:(view:IntelView,id?:string)=>void}) {
  const {data}=useRead<Summary>('/summary',45_000);
  return <section className="panel intel-pulse" aria-label="Przegląd AI Intelligence">
    <div className="panel-title"><h2><Sparkles size={16}/>AI Intelligence</h2><span className="intel-badge">FREE ONLY</span>
      <button className="outline" onClick={()=>navigate('analyst')}>AI Analyst <ArrowRight size={13}/></button></div>
    <div className="intel-pulse-grid">
      <button onClick={()=>navigate('briefings')}><Calendar size={15}/><span>Ostatni briefing<strong>{data?.latest?.title||'Oczekuje na raport'}</strong>
        <small>{data?.latest?stamp.format(data.latest.created)+' · '+models(data.latest.model):'Archiwum raportów'}</small></span></button>
      <button onClick={()=>navigate('intelligence',data?.groups[0]?.id)}><ListChecks size={15}/><span>Najwyższy priorytet<strong>{data?.groups[0]?.title||'Brak grup'}</strong></span></button>
      <button onClick={()=>navigate('alerts')}><Bell size={15}/><span>Alerty<strong>{data?.unread??0} nieprzeczytanych</strong><small>{data?.alerts[0]?.body.title}</small></span></button>
      <button onClick={()=>navigate('intelligence')}><GitBranch size={15}/><span>Powiązania<strong>{data?.connections[0]?.basis||'Brak powiązań'}</strong></span></button>
      <button onClick={()=>navigate('operations')}><Activity size={15}/><span>Agent<strong>{data?(data.status.active?'Autonomiczny':'Wstrzymany'):'Oczekiwanie'}</strong>
        <small>{data?.status.providers.some(x=>x.status==='zweryfikowany')?'Model zweryfikowany':'Tryb deterministyczny'}</small></span></button>
    </div>
  </section>;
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
function IntelligenceView({selection,open,showMap}:{selection:string;open:(id:string)=>void;showMap:(key:string)=>void}) {
  const [scope,setScope]=useState('groups');
  const [query,setQuery]=useState('');
  const [country,setCountry]=useState('');
  const [cat,setCat]=useState('');
  const [filterKind,setFilterKind]=useState('');
  const params=new URLSearchParams({country,cat,kind:filterKind,q:query});
  const groups=useRead<Group[]>(scope==='groups'?'/groups?'+params:'',45_000);
  const connections=useRead<Connection[]>(scope!=='archive'?'/connections':'',45_000);
  const archive=useRead<IntelDocument[]>(scope==='archive'?'/memory?'+params:'');
  return <div className="intel-work-grid">
    <section className="panel"><div className="panel-title"><h2><ListChecks size={16}/>Zdarzenia i pamięć</h2>
      <div className="segments"><button className={scope==='groups'?'active':''} onClick={()=>setScope('groups')}>Grupy</button>
        <button className={scope==='archive'?'active':''} onClick={()=>setScope('archive')}>Pamięć</button></div></div>
      <div className="filter intel-filter">
        <select aria-label="Kategoria analizy" value={cat} onChange={e=>setCat(e.target.value)}><option value="">Kategorie</option>{Object.entries(categories).map(([v,[s]])=><option value={v} key={v}>{s}</option>)}</select>
        <input aria-label="Kod państwa" maxLength={2} placeholder="Kod kraju" value={country} onChange={e=>setCountry(e.target.value.toUpperCase())}/>
        {scope==='archive'&&<select aria-label="Typ zapisu" value={filterKind} onChange={e=>setFilterKind(e.target.value)}><option value="">Typy zapisów</option>
          <option value="analysis">Wydarzenie</option><option value="brief">Briefing</option><option value="country">Kraj / region</option><option value="connection">Powiązanie</option></select>}
      </div>
      {scope==='archive'&&<div className="filter"><label className="search"><Search size={14}/><input aria-label="Szukaj w pamięci" placeholder="Szukaj w pamięci analitycznej…" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>}
      <div className="intel-scroll">{scope==='groups'?(groups.data?<GroupRows items={groups.data} open={open}/>:<Loading error={groups.error}/>):
        (archive.data?<>{archive.data.map(doc=><DocumentCard key={doc.id} doc={doc} onGroup={open} showMap={showMap} compact/>)}{!archive.data.length&&<Loading>Brak zapisów dla filtrów.</Loading>}</>:<Loading error={archive.error}/>)}</div>
    </section>
    <div>{selection?<GroupDetail key={selection} id={selection} open={open} showMap={showMap}/>:
      <section className="panel intel-pad"><Connections items={connections.data||[]} open={open}/></section>}</div>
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
    {rows.map(d=><DocumentCard key={d.id} doc={d} onGroup={open} showMap={showMap}/>)}
    {!rows.length&&<Loading>Brak raportów dla tego filtra.</Loading>}
    <div className="pager"><button disabled={!cursor} onClick={()=>setCursor(0)}>Najnowsze</button><button disabled={(data?.length||0)<18} onClick={()=>setCursor(data!.at(-1)!.created)}>Starsze</button></div>
  </section>;
}
function Alerts({open,showMap}:{open:(id:string)=>void;showMap:(key:string)=>void}) {
  const [mode,setMode]=useState('active'),[cat,setCat]=useState(''),[cursor,setCursor]=useState(0);
  const [error,setError]=useState('');
  const {data,refresh}=useRead<{unread:number;items:Alert[]}>('/alerts?'+new URLSearchParams({mode,cat,before:String(cursor),limit:'28'}),12_000);
  async function act(id:string,action:string) {
    try{await api(base+'/alerts/'+encodeURIComponent(id),undefined,{action});refresh();}
    catch(e){setError((e as Error).message);}
  }
  return <section className="panel intel-wide">
    <div className="panel-title"><h2><Bell size={16}/>Centrum alertów</h2><span className="intel-meta">{data?.unread??0} nieprzeczytanych</span></div>
    <div className="filter intel-filter">
      <select aria-label="Stan alertu" value={mode} onChange={e=>{setMode(e.target.value);setCursor(0);}}><option value="active">Aktywne</option><option value="new">Nieprzeczytane</option><option value="archived">Archiwum</option></select>
      <select aria-label="Kategoria alertu" value={cat} onChange={e=>{setCat(e.target.value);setCursor(0);}}><option value="">Wszystkie kategorie</option>
        {Object.entries(categories).map(([v,[s]])=><option value={v} key={v}>{s}</option>)}</select></div>
    {error&&<Loading error={error}/>}
    {!data?.items.length&&<Loading>Brak alertów dla tego filtra.</Loading>}
    {data?.items.map(a=><article className={'intel-alert'+(!a.seen?' unread':'')} key={a.id}>
      <div className="intel-doc-top"><h3>{a.body.title}</h3><Priority level={a.level}/></div>
      <div className="intel-meta"><span>{palette(a.cat)[0]} {a.country&&' · '+a.country}</span><span>{stamp.format(a.updated)}</span><span>Poziom pewności · {a.body.certainty}</span></div>
      <p>{a.body.summary}</p><p className="intel-note">{a.body.rationale}</p>
      <div className="intel-actions">{!a.seen&&<button className="outline" onClick={()=>void act(a.id,'read')}><Check size={14}/> Przeczytany</button>}
        <button className="outline" onClick={()=>void act(a.id,a.archived?'restore':'archive')}>{a.archived?'Przywróć':'Archiwizuj'}</button>
        {a.group_id&&<button className="outline" onClick={()=>open(a.group_id!)}>Grupa zdarzenia</button>}
        {a.body.eventKey&&a.body.evidence.some(x=>x.lat!=null)&&<button className="outline" onClick={()=>showMap(a.body.eventKey!)}><Crosshair size={14}/> Mapa</button>}</div>
      <details className="intel-evidence"><summary>Źródła</summary><ListSources rows={a.body.evidence} showMap={showMap}/></details>
    </article>)}
    <div className="pager"><button disabled={!cursor} onClick={()=>setCursor(0)}>Najnowsze</button><button disabled={(data?.items.length||0)<28} onClick={()=>setCursor(data!.items.at(-1)!.updated)}>Starsze</button></div>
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
    <section className="panel analyst-panel"><div className="panel-title"><h2><Sparkles size={16}/>AI Analyst</h2><span className="intel-badge">FREE ONLY</span></div>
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
  const buckets=new Map<string,Usage[]>();
  for(const item of data.usage) buckets.set(item.day,[...(buckets.get(item.day)||[]),item]);
  const usageByDay=[...buckets.values()].map(rows=>({label:rows[0].day,
    calls:rows.reduce((n,x)=>n+x.calls,0),input:rows.reduce((n,x)=>n+x.input,0),output:rows.reduce((n,x)=>n+x.output,0)}));
  const flow=[
    ['Źródła',metrics.received>0?'Zapisane odczyty':'Oczekiwanie'],['Filtracja',data.lastProcessing?stamp.format(data.lastProcessing):'Oczekiwanie'],
    ['Grupowanie',metrics.groups+' grup'],['Priorytety',metrics.groups>0?'Reguły aktywne':'Oczekiwanie'],
    ['AI Router',data.router.some(x=>x.status==='zweryfikowany')?'Model zweryfikowany':'Tryb deterministyczny'],
    ['Analiza',data.current?jobName[data.current.kind]:'Brak bieżącego zadania'],
    ['Pamięć',metrics.analyses+' zapisów'],['Raporty i alerty',metrics.briefs+' / '+metrics.alerts]];
  const usageTotals=(provider:string)=>data.usage.filter(x=>x.provider===provider).reduce((a,x)=>({input:a.input+x.input,output:a.output+x.output,errors:a.errors+x.errors}),{input:0,output:0,errors:0});
  return <div className="intel-operations">
    <section className="panel intel-flow">
      <div className="panel-title"><h2><Activity size={16}/>Przepływ danych</h2><span className="intel-meta">{data.lastActivity?stamp.format(data.lastActivity):'Oczekiwanie'}</span></div>
      <div className="intel-flow-list">{flow.map(([name,value],i)=><div key={name}><span className={i===5&&data.current?'processing':''}/>
        <strong>{name}</strong><small>{value}</small></div>)}</div>
    </section>
    <div className="intel-work-grid">
      <section className="panel"><div className="panel-title"><h2><ShieldCheck size={16}/>Użycie i koszt AI</h2><span className="intel-badge">FREE ONLY</span></div>
        <div className="intel-pad"><p className="intel-note">Docelowy koszt API 0 zł. Lokalne limity i liczniki, odnowienie o północy UTC. Stan rozliczeń udostępnia dostawca.</p>
          {data.router.map(x=>{const totals=usageTotals(x.id);return <article className="intel-provider" key={x.id}>
            <div className="intel-doc-top"><h3>{x.id==='openrouter'?'OpenRouter':'Ollama'}</h3><span className="intel-model">{x.status}</span></div>
            <p>{x.plan} · {x.model||'Brak lokalnego modelu'}</p>
            <div className="intel-chips"><span>Zapytania · {x.usage.d}/{x.limits.day} dziennie</span><span>{x.usage.m}/{x.limits.month} miesięcznie</span>
              <span>{x.usage.minute}/{x.limits.rpm} na minutę</span><span>Odnowienie · {stamp.format(x.usage.reset)}</span>
              <span>Tokeny dzisiaj · {number.format(x.usage.input)} wej. / {number.format(x.usage.output)} wyj.</span>
              <span>Suma tokenów · {number.format(totals.input)} / {number.format(totals.output)}</span><span>Błędy API · {totals.errors}</span>
              <span>Rezerwa briefingów i pytań · {x.limits.reserve} zapytań/dobę</span></div>
            <small>{x.verification?'Ostatnia weryfikacja dostawcy · '+stamp.format(x.verification):x.configured?'Oczekiwanie na weryfikację':'Brak konfiguracji produkcyjnej'}
              {x.until&&' · wstrzymanie do '+stamp.format(x.until)}{x.reason&&' · '+x.reason}</small>
            <button type="button" className="outline" aria-pressed={!settings.disabled.includes(x.id)} onClick={()=>void save({
              disabled:settings.disabled.includes(x.id)?settings.disabled.filter(v=>v!==x.id):[...settings.disabled,x.id]})}>
              {settings.disabled.includes(x.id)?'Włącz':'Wyłącz'}</button>
          </article>})}
          <div className="intel-chart-grid"><div><h4>Zapytania AI / dzień</h4><Bars label="Zapytania" color="#62bfc3" values={usageByDay.map(x=>({label:x.label,value:x.calls}))}/></div>
            <div><h4>Tokeny wejścia i wyjścia</h4><Bars label="Tokeny" color="#98a1e2" values={usageByDay.map(x=>({label:x.label+' · '+x.input+' wej. / '+x.output+' wyj.',value:x.input+x.output}))}/></div></div>
        </div></section>
      <section className="panel"><div className="panel-title"><h2><Filter size={16}/>Sterowanie agentem</h2><button className="outline" onClick={()=>void save({active:!settings.active})}>
        {settings.active?<CirclePause size={14}/>:<Play size={14}/>} {settings.active?'Wstrzymaj':'Wznów'}</button></div>
        <div className="intel-pad intel-control">
          <label>Profil<select aria-label="Profil" value={settings.profile} onChange={e=>void save({profile:e.target.value as Settings['profile']})}>
            <option>ECO</option><option>BALANCED</option><option>INTENSIVE</option></select></label>
          <label>Interwał analiz<select value={settings.interval} onChange={e=>void save({interval:Number(e.target.value)})}><option value={0}>Z profilu</option>
            {[15,30,60,120].map(v=><option key={v} value={v}>{v} min</option>)}</select></label>
          <label>Preferowany dostawca<select value={settings.provider} onChange={e=>void save({provider:e.target.value})}><option value="openrouter">OpenRouter</option><option value="ollama">Ollama</option></select></label>
          <label>Dozwolony model OpenRouter<select value={settings.model} onChange={e=>void save({model:e.target.value})}>{data.models.map(x=><option key={x}>{x}</option>)}</select></label>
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
            <div><h4>Grupy według kategorii</h4><Bars label="Kategorie" color="#aaa1e3" values={data.categories.map(x=>({label:palette(x.cat)[0],value:x.n}))}/></div></div>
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
      <span className="intel-badge">FREE ONLY</span></div>
    <h1>{routes[view]}</h1>
    {view==='intelligence'&&<IntelligenceView selection={selection} open={open} showMap={showMap}/>}
    {view==='analyst'&&<Analyst open={open} showMap={showMap}/>}
    {view==='briefings'&&<Briefings open={open} showMap={showMap}/>}
    {view==='alerts'&&<Alerts open={open} showMap={showMap}/>}
    {view==='operations'&&<Operations/>}
  </section>;
}
export function IntelEventButton({eventKey,onOpen}:{eventKey:string;onOpen:(group:string)=>void}) {
  const {data}=useRead<{group:Group;analysis:IntelDocument|null}|null>('/event/'+encodeURIComponent(eventKey));
  if(!data?.group)return null;
  return <div className="intel-event-inline">
    <Priority level={data.group.level}/><p>{data.analysis?.body.summary||data.group.rationale}</p>
    {data.analysis&&<small>{models(data.analysis.model)}</small>}
    <button className="outline" onClick={()=>onOpen(data.group.id)}><Sparkles size={13}/> Analiza grupy</button>
  </div>;
}
