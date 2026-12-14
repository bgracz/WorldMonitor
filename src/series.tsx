import {createContext,useState,useEffect,useContext,type ReactNode} from 'react';
import {Fresh} from './readings';
import {api,type Freshness} from './model';
import {PanelControls} from './workspace';
import {ChartNoAxesCombined,Scale} from 'lucide-react';
import './series.css';

type Series={id:string;domain:string;source:string;label:string;geo:string;frequency:string;periods:number;n:number;unit:string;value:number;delta:number|null;first:number;last:number;quality:string;stale:boolean;freshness?:Freshness;gaps:number|null};
type State={oldest:number;cap:number;chunk:number;source:string;configured:boolean;featureFlag?:string|null;series:number;n:number;attempt:number;success:number;error:string;note:string|null;errors:number;duplicates:number;first:number;last:number;done:number;jobs:number;paused:number;hold:number;baseline:number;hours:number;requests:number;url:string};
type Report={status:State[];data:Series[];changes:{id:number;job:string;at:number;kind:string;data:string[];prior:string}[]};
const Context=createContext<{report?:Report;error:string;toggle:(s:State,k:'paused'|'hold')=>void}>({error:'',toggle:()=>{}});
const date=(t:number)=>t?new Date(t).toISOString().slice(0,10):'—';
const hour=(t:number)=>t?new Date(t).toLocaleString('pl-PL'):'—';
const fmt=new Intl.NumberFormat('pl-PL',{maximumFractionDigits:6});
export function SeriesProvider({children}:{children:ReactNode}){
 const [report,set]=useState<Report>(),[error,warn]=useState(''),[version,bump]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();let busy=false;
  async function load(){
   if(document.hidden||busy)return;
   busy=true;
   try{set(await api<Report>('/api/data',controller.signal));warn('');}
   catch{if(!controller.signal.aborted)warn('Odczyt serii chwilowo niedostępny');}
   finally{busy=false;}
  }
  load();const timer=setInterval(load,60000);
  document.addEventListener('visibilitychange',load);
  window.addEventListener('globalpulse:refresh',load);
  return ()=>{clearInterval(timer);controller.abort();document.removeEventListener('visibilitychange',load);window.removeEventListener('globalpulse:refresh',load);};
 },[version]);
 async function toggle(s:State,field:'paused'|'hold'){
  try{await api('/api/data/control',undefined,{source:s.source,field,value:!s[field]});bump(x=>x+1);}
  catch{warn('Nie zapisano ustawienia');}
 }
 return <Context.Provider value={{report,error,toggle}}>{children}</Context.Provider>;
}
function Trace({s}:{s:Series}){
 const [rows,set]=useState<{ts:number;value:number}[]>([]);
 useEffect(()=>{const c=new AbortController();api<typeof rows>('/api/data/history?id='+s.id,c.signal).then(set).catch(()=>{});return ()=>c.abort();},[s.id,s.n]);
 const a=rows.map(x=>x.value),lo=Math.min(...a),hi=Math.max(...a);
 return <div className="dx-trace">
 {rows.length>1&&<svg viewBox="0 0 300 58" role="img" aria-label="Historia pomiarów">{rows.map(x=><circle key={x.ts} cx={3+(x.ts-s.first)*294/Math.max(1,s.last-s.first)} cy={54-(x.value-lo)*50/(hi-lo||1)} r={rows.length>100?1:2} fill="currentColor"><title>{date(x.ts)} · {x.value}</title></circle>)}</svg>}
 <small>{date(s.first)} – {date(s.last)} · {s.frequency} · {s.periods} okresów · luki wewnętrzne {s.gaps??'—'} · rewizje {s.n-s.periods} · {s.quality}</small>
 <a href={'#knowledge/'+encodeURIComponent(s.id)}>Dowody i historia w grafie →</a></div>;
}
export function SeriesList({domain}:{domain:string}){
 const {report,error}=useContext(Context);
 const [q,set]=useState(''),[selected,pick]=useState('');
 const rows=(report?.data||[]).filter(s=>domain==='trade'?['trade','shipping'].includes(s.domain):domain===s.domain)
 .sort((a,b)=>Number(b.label==='GSCPI')-Number(a.label==='GSCPI')||Number(b.geo==='PL')-Number(a.geo==='PL')||a.label.localeCompare(b.label));
 return <div className="dx">{error}
 {!rows.length?<small>{report?domain==='energy'?'Dane EIA, GIE i ENTSO-E · sprawdź dostęp w Centrum źródeł':'Brak zaindeksowanych odczytów':'Ładowanie serii…'}</small>:<>
 <input type="search" aria-label={'Filtr serii '+domain} placeholder={'Filtruj '+rows.length+' serii · nazwa, obszar, źródło'} value={q} onChange={e=>set(e.target.value)}/>
 <div className="dx-list">{rows.filter(s=>[s.label,s.geo,s.source].join(' ').toLowerCase().includes(q.toLowerCase())).map(s=><div key={s.id}>
 <button onClick={()=>pick(selected===s.id?'':s.id)} aria-expanded={selected===s.id}>
 <span>{s.label} · {s.geo}<small>{s.source} · {date(s.last)} <Fresh value={s.freshness} period/></small></span>
 <b>{fmt.format(s.value)} {s.unit}<small>Δ {s.delta===null?'—':fmt.format(s.delta)+(s.unit==='%'?' pp':'')}</small></b></button>
 {selected===s.id&&<Trace s={s}/>}</div>)}</div>
 <small>Δ względem poprzedniego okresu · wolumeny IMF są szacunkowe. Daty oznaczają początek okresu UTC.</small></>}
 </div>;
}
export function DataSources(){
 const {report,error,toggle}=useContext(Context);
 return <details className="dx"><summary>Szeregi i sankcje · Source Operations</summary>{error}
 <div className="dx-list">{report?.status.map(s=><article key={s.source}>
 <a href={s.url} target="_blank" rel="noreferrer">{s.source}</a> · {s.paused?'pauza':!s.configured?s.featureFlag?'wyłączone flagą':'oczekuje na klucz':s.error||(!s.success?'oczekiwanie':s.baseline?'stan listy':s.n?'pobrano':'brak odczytów')}
 {s.note&&<small>{s.note}</small>}
 <small>Próba {hour(s.attempt)} · sukces {hour(s.success)} · co {s.hours} h</small>
 <small>{s.baseline?s.baseline+' organizacji':s.series+' serii · '+s.n+' zapisów · '+date(s.first)+' – '+date(s.last)+' · okna historii zamknięte '+(s.done||0)+'/'+s.jobs}</small>
 <small>Żądania dziś UTC {s.requests||0}/{s.cap} · błędy {s.errors} · duplikaty {s.duplicates}</small>
 <button className="outline" onClick={()=>toggle(s,'paused')}>{s.paused?'Wznów':'Wstrzymaj'} źródło</button>
 {s.chunk&&<small>Kursor najstarszego zadania {date(s.oldest)}</small>}{s.chunk&&<button className="outline" onClick={()=>toggle(s,'hold')}>{s.hold?'Wznów':'Wstrzymaj'} historię</button>}
 </article>)}</div></details>;
}
export function Trade(){return <section className="panel"><div className="panel-title"><h2><ChartNoAxesCombined size={15}/>Handel i łańcuchy dostaw</h2><PanelControls/></div><SeriesList domain="trade"/></section>;}
export function Sanctions(){
 const {report,error}=useContext(Context);
 return <section className="panel"><div className="panel-title"><h2><Scale size={15}/>Monitor sankcji</h2><PanelControls/></div><div className="dx">{error}
 {report?.status.filter(s=>['OFAC','EU FSF'].includes(s.source)).map(s=><article key={s.source}><a href={s.url} target="_blank" rel="noreferrer">{s.source}</a> · {s.baseline||'—'} organizacji <small>{s.error||hour(s.success)}</small></article>)}
 {!report?.changes.length&&<small>Brak zarejestrowanych zmian. Pierwszy import jest stanem odniesienia.</small>}
 <div className="dx-list">{report?.changes.map(c=><article key={c.id}>{c.job.toUpperCase()} · {c.kind} · {c.data[1]}<small>Wykryto {hour(c.at)} · {c.prior&&c.prior!==c.data[2]?c.prior+' → ':''}{c.data[2]} {c.data[4]} {c.data[5]}</small>{/^https?:\/\/eur-lex\.europa\.eu\//.test(c.data[6])&&<a href={c.data[6]} rel="noreferrer" target="_blank">EUR-Lex</a>}</article>)}</div>
 <small>SDN i sankcje finansowe UE · zmiany w rejestrach organizacji. Data wykrycia może różnić się od daty wejścia aktu w życie.</small></div></section>;
}

export function EnergyOverview(){
 const {report,error}=useContext(Context);
 const slots=[
  ['Magazyny gazu','GIE AGSI',/^AGSI full$/,'EU'],
  ['LNG · przepływ','GIE ALSI',/^ALSI dtmi.lng$/,'EU'],
  ['Zapasy ropy · USA','EIA',/^Ropa komercyjna$/,'US'],
  ['Elektroenergetyka','ENTSO-E',/^Day-ahead/,'PL']
 ] as const;
 return <div className="energy-board" aria-label="Kluczowe dane energetyczne">{slots.map(([title,source,pattern,geo])=>{
   const series=report?.data.find(row=>row.source===source&&pattern.test(row.label)&&row.geo===geo);
   const status=report?.status.find(row=>row.source===source);
   const body=<><span>{title}</span><b>{series?fmt.format(series.value)+' '+series.unit:'—'}</b>
     {series?.unit==='%'&&series.value>=0&&series.value<=100&&<meter min={0} max={100} value={series.value} aria-label="Zapełnienie magazynów"/>}
     <small>{source} {series?'· '+date(series.last):status&&!status.configured?'· brak dostępu':error?'· błąd odczytu':'· brak serii'}</small>
     <Fresh value={series?.freshness} period/></>;
   return series?<a key={title} href={'#knowledge/'+encodeURIComponent(series.id)}>{body}</a>:<div key={title}>{body}</div>;
 })}</div>;
}
