import {DataSources,SeriesList} from './series';
import { knowledgeHref } from './knowledge';
import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Database, Globe2, Search, X, Tv, Bookmark } from 'lucide-react';
import { api, categories, number, palette, stamp, type EventItem, type Source } from './model';
import { saved, type Catalog, type Country } from './layers';
import { PanelControls } from './workspace';
import { IntelligenceCountry } from './intelligence';

type EventList={items:EventItem[];more:boolean};
const useFetch=<T,>(url:string,revision=0)=>{
  const [data,setData]=useState<T>();
  const [error,setError]=useState('');
  useEffect(()=>{
    if (!url) return;
    const controller=new AbortController();
    const timer=setTimeout(()=>api<T>(url,controller.signal).then(result=>{setData(result);setError('');})
      .catch(e=>{if(e.name!=='AbortError')setError(e.message);}),160);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[url,revision]);
  return {data,error};
};
const eventOrigin:Record<string,string>={media:'Doniesienie medialne',signal:'Sygnał pomiarowy',official:'Źródło referencyjne',reported:'Zdarzenie raportowane'};
export function CompactEvents({items,pick,names}:{items:EventItem[];pick:(e:EventItem)=>void;names:Record<string,string>}) {
  if (!items.length) return <p className="empty">Brak zapisanych zdarzeń dla tych filtrów.</p>;
  return <ul className="events explorer-events">{items.map(e=><li key={e.key}>
    <details><summary><span className="event-meta"><span style={{color:palette(e.cat)[1]}}>{palette(e.cat)[0]}</span>{e.country&&<span>{e.country}</span>}<time>{stamp.format(e.ts)}</time></span>
      <strong>{e.title}</strong><span className="event-footer">{names[e.source]||e.source} · {e.language||'język nieoznaczony'} · {e.sourceCount||1} źr. · {eventOrigin[e.verification]||e.verification}</span></summary>
      {e.summary&&<p>{e.summary}</p>}<p>{[e.location,e.accuracy,e.detail].filter(Boolean).join(' · ')}</p>
      <a href={e.url} target="_blank" rel="noopener noreferrer">Oryginalne źródło <ArrowUpRight size={13}/></a>
      {e.lat!==null&&<button className="outline" onClick={()=>pick(e)}>Pokaż na mapie</button>}
    </details></li>)}</ul>;
}
const empty={country:'',publisher:'',region:'',cat:'',source:'',q:'',from:'',to:'',sort:'new'};
export function DataExplorer({catalog,sources,pick,startCountry,onOpenCountry}:{catalog:Catalog|null;sources:Source[];pick:(e:EventItem)=>void;startCountry:string;onOpenCountry:(code:string)=>void}) {
  const [filter,setFilter]=useState({...empty,country:startCountry});
  const [page,setPage]=useState(0);
  const [watch,setWatch]=useState<{field:'country'|'region'|'cat';value:string;name:string}[]>(()=>saved('gp-watch',[]));
  const names=Object.fromEntries(sources.map(s=>[s.id,s.name]));
  const query=new URLSearchParams({...filter,hours:'2160',offset:String(page*50)});
  const {data,error}=useFetch<EventList>('/api/events?'+query);
  const countries=catalog?.countries||[];
  const regions=[...new Set(countries.map(c=>c.region).filter(Boolean))].sort();
  const update=(field:keyof typeof empty,value:string)=>{setFilter(old=>({...old,[field]:value}));setPage(0);};
  const match=([['country',filter.country],['region',filter.region],['cat',filter.cat]] as const).find(([,v])=>v);
  function toggleWatch() {
    if (!match) return;
    const [field,value]=match;
    const name=field==='cat'?palette(value as keyof typeof categories)[0]:field==='country'?countries.find(x=>x.code===value)?.name||value:value;
    setWatch(old=>{
      const next=old.some(x=>x.field===field&&x.value===value)?old.filter(x=>x.field!==field||x.value!==value):[...old,{field,value,name}].slice(-30);
      localStorage.setItem('gp-watch',JSON.stringify(next));return next;
    });
  }
  return <section className="panel data-explorer" id="dane"><div className="panel-title"><h2><Database size={16}/>Eksplorator danych</h2>
    <div className="action-links"><a href={'/api/export?format=csv&'+query}>CSV</a><a href={'/api/export?format=json&'+query}>JSON</a></div></div>
    <div className="explorer-filters">
      <label>Szukaj metadanych<input value={filter.q} onChange={e=>update('q',e.target.value)} placeholder="Nagłówek, opis, miejsce…"/></label>
      <label>Kategoria<select value={filter.cat} onChange={e=>update('cat',e.target.value)}><option value="">Wszystkie</option>{Object.entries(categories).map(([id,[label]])=><option key={id} value={id}>{label}</option>)}</select></label>
      <label>Źródło<select value={filter.source} onChange={e=>update('source',e.target.value)}><option value="">Wszystkie</option>{sources.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>Kraj zdarzenia<select value={filter.country} onChange={e=>update('country',e.target.value)}><option value="">Wszystkie</option>{countries.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
      <label>Kraj wydawcy<select value={filter.publisher} onChange={e=>update('publisher',e.target.value)}><option value="">Wszystkie</option>{countries.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
      <label>Region zdarzenia<select value={filter.region} onChange={e=>update('region',e.target.value)}><option value="">Wszystkie</option>{regions.map(r=><option key={r}>{r}</option>)}</select></label>
      <label>Od<input type="date" value={filter.from} onChange={e=>update('from',e.target.value)}/></label>
      <label>Do<input type="date" value={filter.to} onChange={e=>update('to',e.target.value)}/></label>
      <label>Kolejność<select value={filter.sort} onChange={e=>update('sort',e.target.value)}><option value="new">Najnowsze</option><option value="old">Najstarsze</option><option value="priority">Priorytet</option></select></label>
    </div>
    <div className="watch"><button className="outline" disabled={!match} onClick={toggleWatch}><Bookmark size={13}/>{watch.some(x=>x.field===match?.[0]&&x.value===match?.[1])?'Usuń obserwację':'Obserwuj filtr'}</button>
      {filter.country&&<button className="outline" onClick={()=>onOpenCountry(filter.country)}>Profil kraju</button>}
      {watch.map(w=><button key={w.field+w.value} className="outline" onClick={()=>{setFilter({...empty,[w.field]:w.value});setPage(0);}}>{w.name}</button>)}
      <small>Eksport obejmuje maks. 1000 pasujących metadanych, bez opisów i treści artykułów.</small>
    </div>
    {error?<p className="empty error">{error}</p>:data?<CompactEvents items={data.items} pick={pick} names={names}/>:<p className="empty">Odczyt historii…</p>}
    <div className="pager"><button disabled={page===0} onClick={()=>setPage(x=>x-1)}>Wstecz</button><span>Strona {page+1}</span><button disabled={!data?.more} onClick={()=>setPage(x=>x+1)}>Dalej</button></div>
  </section>;
}
type CountryData={
  country:Country&{capital:string[];currencies:string[];area:number;subregion:string};
  counts:{day:number;week:number;month:number}; population?:{value:number;year:string};
  categories:{cat:keyof typeof categories;n:number}[];sources:{source:string;n:number}[];daily:{day:number;n:number}[];
  conflict?:{year:number;n:number;label?:string}[]; conflictSource?:string; conflictCitation?:string;
  displacement?:{value:number;detail:string;url:string};
  infrastructure:{name:string;count:number;examples:string[]}[];events:EventItem[];
};
export function CountryExplorer({code,close,names,pick,explore}:{code:string;close:()=>void;names:Record<string,string>;pick:(e:EventItem)=>void;explore:(code:string)=>void}) {
  const {data,error}=useFetch<CountryData>('/api/countries/'+code);
  const {data:economy}=useFetch<{name:string;year:string;value:number;url:string}[]>('/api/countries/'+code+'/economy');
  const flag=String.fromCodePoint(...[...code].map(c=>127397+c.charCodeAt(0)));
  const zone=useMemo(()=>{
    try {
      const match=new Map(Object.entries({PL:'Europe/Warsaw',US:'America/New_York',CA:'America/Toronto',BR:'America/Sao_Paulo',AU:'Australia/Sydney',RU:'Europe/Moscow',NZ:'Pacific/Auckland',JP:'Asia/Tokyo',CN:'Asia/Shanghai',IN:'Asia/Kolkata',GB:'Europe/London',DE:'Europe/Berlin',FR:'Europe/Paris',MX:'America/Mexico_City',ZA:'Africa/Johannesburg',AR:'America/Argentina/Buenos_Aires'}));
      const timeZone=match.get(code);
      return timeZone?new Intl.DateTimeFormat('pl-PL',{hour:'2-digit',minute:'2-digit',timeZone,timeZoneName:'short'}).format(Date.now()):'';
    } catch {return '';}
  },[code]);
  return <section className="panel country" aria-label="Profil państwa"><div className="panel-title"><h2><Globe2 size={16}/>{flag} {data?.country.name||code}</h2><button aria-label="Zamknij profil" onClick={close}><X size={17}/></button></div>
    {error?<p className="empty error">{error}</p>:!data?<p className="empty">Pobieranie profilu kraju…</p>:<>
      <div className="country-facts"><span>{data.country.capital.join(', ')||'—'}</span><span>{data.country.subregion||data.country.region}</span><span>{data.country.area?number.format(data.country.area)+' km²':'—'}</span>
        {data.population&&<span>{number.format(data.population.value)} mieszk. · {data.population.year}</span>}
        {data.country.currencies.length>0&&<span>{data.country.currencies.join(', ')}</span>}{zone&&<span>Wybrana strefa · {zone}</span>}</div>
      <a className="outline kg-mini-link" href={knowledgeHref('country:'+code)}>Graf wiedzy · {code}</a>
      {(data.conflict?.length||data.displacement)&&<div className="country-context-data">
        {data.conflict?.length&&<div><h3>Udokumentowana przemoc · UCDP GED</h3>
          <div className="country-facts">{data.conflict.map(x=><span key={x.year} title={x.label}>{x.year} · {number.format(x.n)} zdarzeń</span>)}</div>
          {data.conflict.at(-1)?.label&&<p>{data.conflict.at(-1)?.label}</p>}
          <small>Agregat wg państwa. Przebieg konfliktu wewnątrz kraju jest nieokreślony.</small>
          {data.conflictSource&&<a href={data.conflictSource} target="_blank" rel="noopener noreferrer" title={data.conflictCitation}>UCDP GED 26.1 <ArrowUpRight size={12}/></a>}
        </div>}
        {data.displacement&&<div><h3>Przesiedlenia wg kraju pochodzenia</h3><p>{data.displacement.detail}</p><a href={data.displacement.url} target="_blank" rel="noopener noreferrer">UNHCR <ArrowUpRight size={12}/></a></div>}
      </div>}
      <div className="country-grid"><div><h3>Wydarzenia w kraju</h3><div className="country-facts"><span>{data.counts.day} · 24 h</span><span>{data.counts.week} · 7 dni</span><span>{data.counts.month} · 30 dni</span></div>
        {data.categories.slice(0,7).map(x=><p key={x.cat}>{palette(x.cat)[0]} <b>{x.n}</b></p>)}
        {data.sources.length>0&&<small>Źródła: {data.sources.slice(0,4).map(x=>names[x.source]||x.source).join(', ')}</small>}
        {data.daily.length>1&&<div className="bars" aria-label="Historia aktywności kraju">{data.daily.map(x=><div key={x.day} title={new Date(x.day*86400000).toISOString().slice(0,10)+' · '+x.n} style={{height:Math.max(3,x.n/Math.max(...data.daily.map(x=>x.n))*100)+'%'}}/>)}</div>}
      </div><div><h3>Bank Światowy</h3>
        {economy?.length?economy.map(x=><p key={x.name}><a href={x.url} target="_blank" rel="noopener noreferrer">{x.name} · {x.year}</a> <b>{number.format(x.value)}</b></p>):<small>{economy?'Brak dostępnych wskaźników.':'Pobieranie wskaźników…'}</small>}
      </div><div><h3>Infrastruktura referencyjna</h3>{data.infrastructure.length?data.infrastructure.map(x=><p key={x.name} title={x.examples.join(', ')}>{x.name} <b>{x.count}</b><small>{x.examples.slice(0,2).join(' · ')}</small></p>):<small>Brak obiektów w dostępnych zbiorach.</small>}</div></div>
      <button className="outline country-button" onClick={()=>explore(code)}>Cała historia kraju</button>
      <IntelligenceCountry code={code} showMap={key=>void api<EventItem|null>('/api/intelligence/map-event/'+encodeURIComponent(key)).then(row=>{if(row)pick(row);}).catch(()=>{})}/>
      <div className="country-scroll"><CompactEvents items={data.events} names={names} pick={pick}/></div>
    </>}
  </section>;
}
type Coverage={total:number;located:number;countries:number;staticCount:number;receivedHour:number;receivedDay:number;ingested:{duplicates:number};series:{hour:number;received:number;added:number}[];storedBySource:Record<string,{stored:number;bytes:number}>};
const statusLabels={ok:'Aktualne',pending:'Oczekiwanie',error:'Błąd',stale:'Nieaktualne',disabled:'Wyłączone'};
const kinds:Record<string,string>={periodic:'Okresowe',rss:'RSS / Atom',delayed:'Opóźnione',model:'Model',static:'Referencyjne'};
export function SourcesCenter({sources,catalog,revision,onChange}:{sources:Source[];catalog:Catalog|null;revision:number;onChange:()=>void}) {
  const {data}=useFetch<Coverage>('/api/coverage',revision);
  const [filter,setFilter]=useState('');
  const [state,setState]=useState('');
  const [message,setMessage]=useState('');
  const active=sources.filter(x=>x.state==='ok').length;
  const max=Math.max(1,...(data?.series||[]).map(x=>x.received));
  async function toggle(s:Source) {
    try {await api('/api/sources/'+s.id,undefined,{disabled:s.state!=='disabled'});onChange();}
    catch(e){setMessage((e as Error).message);}
  }
  const metrics=[['Skonfigurowane',sources.length],['Aktywne',active],['Błąd lub nieaktualne',sources.filter(x=>['error','stale'].includes(x.state)).length],
    ['Pobrane · godz. UTC',data?.receivedHour],['Pobrane · 24 h',data?.receivedDay],['Zapisane wydarzenia',data?.total],
    ['Duplikaty w rejestrze',data?.ingested.duplicates],['Geolokalizowane',data?.located],['Kraje zdarzeń',data?.countries],['Obiekty referencyjne',data?.staticCount]];
  return <section className="panel source-center" id="zrodla"><div className="panel-title"><h2><Database size={16}/>Centrum źródeł</h2><span className="small muted">{active}/{sources.length} aktywnych</span><PanelControls/></div>
    <DataSources/><details className="dx"><summary>Open-Meteo · reanaliza ERA5</summary><SeriesList domain="climate"/></details>
    <div className="coverage-grid">{metrics.map(([label,value])=><div key={label}><span>{label}</span><b>{value===undefined?'—':number.format(Number(value))}</b></div>)}</div>
    <div className="bars source-bars" aria-label="Liczba rekordów pobranych w czasie">{data?.series.map(x=><div key={x.hour} title={stamp.format(x.hour*3600000)+' · '+x.received+' pobranych / '+x.added+' nowych zdarzeń'} style={{height:Math.max(2,x.received/max*100)+'%'}}/>)}</div>
    <div className="filter"><label className="search"><Search size={14}/><input aria-label="Szukaj źródła" placeholder="Nazwa, kraj lub region…" value={filter} onChange={e=>setFilter(e.target.value)}/></label>
      <select aria-label="Stan źródła" value={state} onChange={e=>setState(e.target.value)}><option value="">Wszystkie</option>{Object.entries(statusLabels).map(([id,label])=><option value={id} key={id}>{label}</option>)}</select></div>
    {message&&<p className="empty error">{message}</p>}
    <div className="source-list">{sources.filter(x=>(!state||state===x.state)&&[x.name,x.country,x.region,x.kind].join(' ').toLowerCase().includes(filter.toLowerCase())).map(x=><div className="source-row" key={x.id}>
      <i className={x.state}/><div><strong>{x.name}</strong><small>{x.error||statusLabels[x.state]} {x.attempts&&<>· {x.successes}/{x.attempts} · {x.elapsed} ms</>} · {kinds[x.kind||'periodic']} · co {Math.round(x.interval/60000)} min{x.country?' · '+x.country:''}</small></div>
      <div className="source-values"><time>{x.last?stamp.format(x.last):'—'}</time><small>{x.count} ostatnio · {data?.storedBySource[x.id]?.stored??0} zapisanych · {Math.round((data?.storedBySource[x.id]?.bytes||0)/1024)} KiB metadanych</small></div>
      <button className="outline" onClick={()=>toggle(x)}>{x.state==='disabled'?'Włącz':'Wyłącz'}</button></div>)}</div>
    {catalog&&<div className="catalog-attribution">{Object.entries(catalog.providers).map(([id,[name,url,license]])=><a key={id} target="_blank" rel="noopener noreferrer" href={url}>{name} · {license} <ArrowUpRight size={11}/></a>)}</div>}
  </section>;
}
const broadcasts=[['Sky News','','https://www.youtube.com/@SkyNews/live'],['Al Jazeera English','gCNeDWCI0vo','https://www.youtube.com/@aljazeeraenglish/live'],['France 24','Ap-UM1O9RBU','https://www.youtube.com/@FRANCE24English/live']] as const;
export function LiveNews() {
  const [index,setIndex]=useState(0),[open,setOpen]=useState(false),[playing,setPlaying]=useState(false);
  const [name,id,source]=broadcasts[index];
  return <section className="panel livenews"><div className="panel-title"><h2><Tv size={16}/>Transmisje informacyjne</h2><button className="outline" aria-expanded={open} onClick={()=>{setOpen(!open);setPlaying(false);}}>{open?'Zamknij':'Otwórz'}</button><PanelControls/></div>
    {open&&<div className="live-body"><select aria-label="Stacja na żywo" value={index} onChange={e=>{setIndex(Number(e.target.value));setPlaying(false);}}>{broadcasts.map(([n],i)=><option value={i} key={n}>{n}</option>)}</select>
      {id&&<button className="outline" onClick={()=>setPlaying(!playing)}>{playing?'Zatrzymaj':'Załaduj odtwarzacz'}</button>}<a href={source} target="_blank" rel="noopener noreferrer">Oficjalny kanał <ArrowUpRight size={13}/></a>
      {playing&&<iframe title={name} src={'https://www.youtube-nocookie.com/embed/'+id+'?autoplay=0'} referrerPolicy="strict-origin-when-cross-origin" allowFullScreen/>}</div>}
  </section>;
}
