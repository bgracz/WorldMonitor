import { KnowledgeInsights } from './knowledge';
import { useState } from 'react';
import { ArrowRight, Calendar, ChevronRight, Sparkles } from 'lucide-react';
import { api, categories, number, palette, stamp, type Category } from './model';
import { base, resultHref, useRead } from './intelligence-data';
import { PanelControls } from './workspace';

const countryName=new Intl.DisplayNames(['pl'],{type:'region'});
const localStamp=new Intl.DateTimeFormat('pl-PL',{timeZone:'Europe/Warsaw',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const priorities=['Informacyjny','Niski','Średni','Wysoki','Krytyczny'];
const scopes:Record<string,string>={Europe:'Europa',Africa:'Afryka',Americas:'Ameryki',Asia:'Azja',Oceania:'Oceania'};
const reportNames:Record<string,string>={morning:'Morning Briefing',evening:'Evening Briefing',weekly:'Weekly Intelligence Report'};
const kindNames:Record<string,string>={analysis:'Wydarzenie',country:'Państwo lub region',connection:'Powiązanie',brief:'Briefing'};
export type Result={periodEnd?:number;significance?:string;consequence?:string;id:string;title:string;kind:string;scope:string;cat:Category|'';country:string;region:string;level:number|null;
  created:number;model:string;assessment?:string;quality?:string;accepted:boolean;evidenceCount:number;excerpt:string;visitedCountry:string};
type Finding={text:string;documentId:string;title:string;index?:number;kind?:string;level?:number|null};
export type FeedConnection={id:string;a:string;b:string;titleA:string;titleB:string;catA:Category;catB:Category;
  countryA:string;countryB:string;created:number;basis:string;certainty:string;summary:string;analysis:Result|null};
type Feed={counts:{accepted:number;groups:number;connections:number;findings:number};lastAccepted:number|null;status:string;
  highlights:Finding[];latest:Result[];connections:FeedConnection[];regions:Result[];watchlist:Finding[];
  briefing:(Result&{interpretations:string[]})|null;nextBriefing:{slot:string;at:number}|null};
const tabs={highlights:'Ustalenia dnia',latest:'Najnowsze analizy',connections:'Powiązania',regions:'Regiony',briefing:'Briefing',watchlist:'Do obserwacji',knowledge:'Wiedza'};
const place=(row:Result)=>row.country?countryName.of(row.country):scopes[row.region]||row.region;
const display=(row:Result)=>row.quality==='partial'?'GPT-OSS · częściowa':row.accepted?'GPT-OSS 120B':row.model==='rules'?'Tryb deterministyczny':row.model;

export function ResultRow({row}:{row:Result}) {
  return <a className="intel-result-row" href={resultHref('document',row.id)}>
    <div><small>{row.cat?palette(row.cat)[0]:kindNames[row.kind]}{place(row)&&' · '+place(row)} · Analiza {stamp.format(row.created)}</small>
      <strong>{row.title}</strong>
      {row.excerpt&&<p>{row.excerpt}</p>}
      {row.periodEnd&&<small>Materiał do {stamp.format(row.periodEnd)}</small>}
      {row.significance&&<small>{row.significance}</small>}
      {row.consequence&&<small className="result-hypothesis">Hipoteza · {row.consequence}</small>}
      <small>{row.level!=null?priorities[row.level]:'Bez oznaczenia priorytetu'} · {row.assessment} · {row.evidenceCount} dowodów · {row.quality==='partial'?'Walidacja częściowa':row.accepted?'Walidacja zaliczona':display(row)}</small>
    </div><ChevronRight size={15}/></a>;
}
function FindingRows({items,empty}:{items:Finding[];empty:string}) {
  return items.length?<div className="intel-result-list">{items.map((item,i)=><a className="intel-result-row" key={item.documentId+':'+i}
    href={resultHref('document',item.documentId)}>
    <div><small>{item.kind?(item.kind==='hypotheses'?'Hipoteza do weryfikacji':'Brak lub rozbieżność')+' · ':''}{item.title}</small><strong>{item.text}</strong></div>
    <ChevronRight size={15}/></a>)}</div>:<p className="empty">{empty}</p>;
}
function ConnectionRows({items}:{items:FeedConnection[]}) {
  return items.length?<div className="intel-result-list">{items.map(item=><a className="intel-result-row" key={item.id}
    href={item.analysis?resultHref('document',item.analysis.id):resultHref('connection',item.id)}>
    <div><small>{palette(item.catA)[0]} · {palette(item.catB)[0]} · Pewność {item.certainty}</small>
      <strong>{item.titleA} <span aria-hidden="true">↔</span> {item.titleB}</strong>
      <p>{item.analysis?.excerpt||item.summary}</p><small>{item.analysis?'Reguły + interpretacja GPT-OSS':'Powiązanie wykryte przez reguły'} · Hipoteza</small>
    </div><ChevronRight size={15}/></a>)}</div>:<p className="empty">Brak zapisanych powiązań.</p>;
}

export function IntelligenceFeed({visible,onAnalyst,onResults,onCountry}:{
  visible:boolean;onAnalyst:()=>void;onResults:()=>void;onCountry:(code:string)=>void
}) {
  const {data,error}=useRead<Feed>(visible?'/feed':'',60_000);
  const [tab,setTab]=useState<keyof typeof tabs>('highlights');
  const [expanded,setExpanded]=useState(false);
  return <section className="panel intel-feed" aria-label="AI Intelligence Feed">
    <div className="panel-title"><h2><Sparkles size={16}/>AI Intelligence Feed</h2>
      <div className="panel-actions"><button className="outline" type="button" onClick={onAnalyst}>AI Analyst <ArrowRight size={13}/></button><PanelControls/></div>
    </div>
    {error&&<p className="empty error" role="status">{error}</p>}
    {!data&&!error&&<p className="empty">Odczyt wyników AI…</p>}
    {data&&<>
      <dl className="intel-feed-metrics">
        {([
          ['Zaakceptowane dziś',data.counts.accepted],['Grupy z wynikami dziś',data.counts.groups],['Powiązania dziś',data.counts.connections],
          ['Istotne ustalenia dziś',data.counts.findings],['Ostatnia analiza',data.lastAccepted?localStamp.format(data.lastAccepted):'—'],['Agent',data.status]
        ] as const).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{typeof value==='number'?number.format(value):value}</dd></div>)}
      </dl>
      <div className="intel-feed-nav"><div className="segments" aria-label="Sekcje wyników AI">
        {Object.entries(tabs).map(([key,title])=><button type="button" key={key} className={tab===key?'active':''} aria-pressed={tab===key}
          onClick={()=>setTab(key as keyof typeof tabs)}>{title}</button>)}</div>
        <button className="outline" onClick={onResults}>Wszystkie wyniki <ArrowRight size={12}/></button>
      </div>
      {tab==='highlights'&&<FindingRows items={data.highlights} empty="Brak zapisanych ustaleń GPT-OSS z dzisiejszego dnia."/>}
      {tab==='latest'&&<><div className="intel-result-list">{data.latest.slice(0,expanded?15:5).map(row=><ResultRow key={row.id} row={row}/>)}
        {!data.latest.length&&<p className="empty">Brak zaakceptowanych analiz GPT-OSS.</p>}</div>
        {data.latest.length>5&&<div className="intel-pad"><button className="outline" aria-expanded={expanded}
          onClick={()=>setExpanded(!expanded)}>{expanded?'Pokaż pięć najnowszych':'Rozwiń listę analiz'}</button></div>}</>}
      {tab==='connections'&&<ConnectionRows items={data.connections}/>}
      {tab==='regions'&&<div className="intel-result-list">{data.regions.map(row=><div className="intel-result-region" key={row.id}>
        <ResultRow row={row}/>
        {row.visitedCountry&&<button className="outline" type="button" onClick={()=>onCountry(row.visitedCountry)}>
          Country Explorer · {row.visitedCountry}</button>}</div>)}
        {!data.regions.length&&<p className="empty">Brak raportów państw i regionów.</p>}
      </div>}
      {tab==='briefing'&&(data.briefing?<div className="intel-feed-brief intel-pad">
        <small>{reportNames[data.briefing.scope]||data.briefing.scope} · {localStamp.format(data.briefing.created)} · {display(data.briefing)} · {data.briefing.evidenceCount} dowodów</small>
        <strong>{data.briefing.title}</strong>
        {data.briefing.interpretations.length>0&&<ul>{data.briefing.interpretations.map((text,i)=><li key={i}>{text}</li>)}</ul>}
        <a className="outline" href={resultHref('document',data.briefing.id)}>Otwórz pełny raport <ArrowRight size={13}/></a>
      </div>:<p className="empty">Brak zapisanych briefingów.</p>)}
      {tab==='knowledge'&&<KnowledgeInsights active={visible}/>}
      {tab==='watchlist'&&<FindingRows items={data.watchlist} empty="Brak zapisanych hipotez lub braków do obserwacji."/>}
      {data.nextBriefing&&<div className="intel-feed-foot"><Calendar size={13}/> Następny briefing · {reportNames[data.nextBriefing.slot]}
        {' · '+localStamp.format(data.nextBriefing.at)+' (Warszawa)'}</div>}
    </>}
  </section>;
}

type Page={items:Result[];after:string|null};
function ResultsPage({params}:{params:string}) {
  const {data,error}=useRead<Page>('/results?'+params);
  const [page,setPage]=useState<Page>();
  const [loading,setLoading]=useState(false);
  const [problem,setProblem]=useState('');
  const current=page??data;
  async function advance() {
    if(!current?.after||loading)return;
    setLoading(true);setProblem('');
    try {
      const next=await api<Page>(base+'/results?'+params+'&after='+encodeURIComponent(current.after));
      setPage({items:[...current.items,...next.items],after:next.after});
    } catch(e){setProblem((e as Error).message);}
    finally{setLoading(false);}
  }
  return <>
    {error||problem?<p className="empty error" role="status">{error||problem}</p>:null}
    <div className="intel-result-list intel-scroll">{current?.items.map(row=><ResultRow key={row.id} row={row}/>)}
      {current&&!current.items.length&&<p className="empty">Brak wyników dla wybranych filtrów.</p>}
      {!current&&!error&&<p className="empty">Odczyt wyników…</p>}</div>
    {current?.after&&<div className="intel-pad"><button className="outline" disabled={loading}
      onClick={()=>void advance()}>Pokaż starsze wyniki</button></div>}
  </>;
}

export function ResultsIndex() {
  const [filters,setFilters]=useState({kind:'',model:'llm',cat:'',country:'',from:'',to:'',level:'',q:''});
  const field=(key:keyof typeof filters,value:string)=>setFilters(old=>({...old,[key]:value}));
  return <>
    <div className="intel-results-filters">
      <label>Typ<select aria-label="Typ wyniku" value={filters.kind} onChange={e=>field('kind',e.target.value)}><option value="">Wszystkie analizy</option>
        <option value="analysis">Wydarzenia</option><option value="country">Państwa i regiony</option><option value="connection">Powiązania</option><option value="brief">Briefingi</option></select></label>
      <label>Model<select aria-label="Model wyników" value={filters.model} onChange={e=>field('model',e.target.value)}><option value="llm">GPT-OSS 120B</option>
        <option value="rules">Analiza deterministyczna</option><option value="all">Wszystkie modele</option></select></label>
      <label>Kategoria<select aria-label="Kategoria wyników" value={filters.cat} onChange={e=>field('cat',e.target.value)}><option value="">Wszystkie kategorie</option>
        {Object.entries(categories).map(([key,[name]])=><option key={key} value={key}>{name}</option>)}</select></label>
      <label>Państwo<input aria-label="Państwo wyników" maxLength={2} placeholder="np. PL" value={filters.country}
        onChange={e=>field('country',e.target.value.toUpperCase())}/></label>
      <label>Od<input type="date" value={filters.from} onChange={e=>field('from',e.target.value)}/></label>
      <label>Do<input type="date" value={filters.to} onChange={e=>field('to',e.target.value)}/></label>
      <label>Priorytet<select aria-label="Priorytet wyników" value={filters.level} onChange={e=>field('level',e.target.value)}><option value="">Dowolny</option>
        {priorities.map((title,i)=><option value={i} key={title}>{title}</option>)}</select></label>
      <label>Szukaj<input type="search" value={filters.q} maxLength={120} onChange={e=>field('q',e.target.value)}/></label>
    </div>
    <ResultsPage key={JSON.stringify(filters)} params={new URLSearchParams({...filters,country:/^[A-Z]{2}$/.test(filters.country)?filters.country:''}).toString()}/>
  </>;
}
