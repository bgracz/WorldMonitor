import {useState,useEffect} from 'react';
import {Activity,Database,GitBranch,Orbit,RefreshCw,Layers,Boxes,Globe2,Anchor,Landmark,ChartLine,Coins,MapPin,Newspaper} from 'lucide-react';
import {automatic,togglePolling,reloadGraph,useGraph} from './kg-read';
import './monitor.css';

const labels:Record<string,string>={entities:'Encje',relations:'Relacje',observations:'Obserwacje',evidence:'Dowody',queue:'Kolejka'};
const keys=['entities','relations','observations','evidence'];
const colors=['#62dec2','#77acff','#f1b561','#cd92ff','#fa8286','#91c1c6'];
const fmt=(n?:number)=>n==null?'—':n.toLocaleString('pl-PL',{maximumFractionDigits:2});
const date=(t?:number)=>t?new Date(t).toLocaleString('pl-PL',{timeZone:'Europe/Warsaw',day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit',timeZoneName:'short'}):'—';
const local=(t:number)=>new Date(t).toLocaleDateString('sv-SE',{timeZone:'Europe/Warsaw'});
type Values=Record<string,number>;
type Snapshot={at:number;values:Values;status?:Values;created?:Values;removed?:Values;start?:number;queue:number;peak?:number;sum:number;n:number;pauses:number;lag:number;live:number;history:number;ms:number;slow:number;legacy?:boolean};
type Overview=Snapshot&{oldest?:number;size:number;sizeAt:number;utc?:Values;worker:{t?:number;error?:string;settings?:{paused:boolean};progress?:{phase:number;processed:number};olderQuotes?:{done:boolean};guard?:{pause:boolean;resource:string};task?:string;work?:Values};
 quality?:{at:number;status:Values;types:{type:string;n:number}[];sources:number;origins:number;unresolved:number;distribution:{proofs:number;against:number;n:number}[]}};
type Serie={name:string;values:(number|undefined)[];color:string};
function Plot({series,times,bars=false,mini=false,unit=''}:{series:Serie[];times:number[];bars?:boolean;mini?:boolean;unit?:string}){
 const [index,focus]=useState(-1);
 const nums=series.flatMap(x=>x.values).filter((v):v is number=>v!=null&&isFinite(v));
 if(!nums.length)return mini?null:<p>Brak pomiarów w tym okresie.</p>;
 const min=Math.min(...nums,bars?0:Infinity),max=Math.max(...nums,bars?0:-Infinity);
 const y=(v:number)=>max===min?46:88-(v-min)/(max-min)*80;
 const x=(i:number)=>times.length===1?200:10+380*(times[i]-times[0])/(times.at(-1)!-times[0]||1);
 const k=index<0?times.length-1:Math.min(index,times.length-1);
 const width=Math.min(18,290/times.length)/series.length;
 return <div className={mini?'km-spark':'km-plot'}>
  {!mini&&<small>Zakres {fmt(min)} – {fmt(max)} {unit} · {date(times[0])} → {date(times.at(-1))}</small>}
  <svg viewBox="0 0 400 96" preserveAspectRatio="none" onPointerMove={e=>{
    if(mini)return;
    const rect=e.currentTarget.getBoundingClientRect(),at=(e.clientX-rect.left)*400/rect.width;
    focus(times.reduce((a,_,i)=>Math.abs(x(i)-at)<Math.abs(x(a)-at)?i:a,0));
  }}>
    {!mini&&[8,48,88].map(v=><path key={v} d={'M0 '+v+'H400'} stroke="#24363f"/>)}
    {bars&&<path d={'M0 '+y(0)+'H400'} stroke="#8098a1"/>}
    {series.map((s,j)=><g key={s.name} fill={s.color}>{s.values.map((v,i)=>{
      if(v==null)return null;
      const prev=s.values[i-1];
      if(bars)return <rect key={i} x={x(i)+(j-series.length/2)*width} y={Math.min(y(v),y(0))} width={width} height={Math.abs(y(v)-y(0))}/>;
      return <g key={i}>{prev!=null&&times[i]-times[i-1]<(times.at(-1)!-times[0]>7*86400000?38:2)*3600000&&<line x1={x(i-1)} x2={x(i)} y1={y(prev)} y2={y(v)} stroke={s.color} strokeWidth={mini?4:1.6}/>}<circle cx={x(i)} cy={y(v)} r={mini?3:i===k?3:1.7}/></g>
    })}</g>)}
    {!mini&&<path d={'M'+x(k)+' 0v96'} stroke="#a1b7c8" strokeDasharray="3 3"/>}
  </svg>
  {!mini&&<><input aria-label="Wybierz pomiar" type="range" min={0} max={times.length-1} value={k} onChange={e=>focus(+e.target.value)}/>
    <div>{date(times[k])} {series.map(s=><span key={s.name} style={{color:s.color}}> {s.name} {fmt(s.values[k])}{unit} </span>)}</div></>}
 </div>
}
function delta(n:number,base?:number){
 if(base==null)return 'Brak stanu o północy';
 return (n>=base?'+':'')+fmt(n-base)+(base?' · '+fmt(100*(n-base)/base)+'%':'');
}
const statuses=['udokumentowana','ograniczona','niepotwierdzona','sporna','nieaktualna'];
export function Monitor({filter}:{filter:(type:string)=>void}){
 const [days,range]=useState(7),[chosen,pick]=useState(keys),[mode,change]=useState('net'),[percent,toggle]=useState(false),[queueMode,queueSelect]=useState('queue');
 const current=useGraph<Overview>('/overview'),history=useGraph<{rows:Snapshot[];daily:Snapshot[];utc:Snapshot[]}>('/growth?days='+days);
 const o=current.data,w=o?.worker,q=o?.quality,rows=history.data?.rows||[],daily=history.data?.daily||[];
 const prior=daily.slice().reverse().find(r=>o&&local(r.at)!==local(o.at));
 const base=o&&prior&&o.at-prior.at<86400000*1.1&&local(prior.at+90000)===local(o.at)?prior:undefined;
 const times=rows.map(r=>r.at);
 const lines=keys.map((k,i)=>({name:labels[k],color:colors[i],values:rows.map(r=>r.values[k])}));
 const recent=rows.filter(r=>r.n).slice(-3);
 const latest=recent.at(-1),first=recent[0];
 const state=w?.error?'Błąd workera':!w?.t||Date.now()-w.t>90000?'Brak bieżącej próbki':w.settings?.paused?'Pauza użytkownika':w.guard?.pause?'Pauza zasobowa':w.guard?.resource!=='normal'?'Spowolnienie':w.task==='oczekiwanie'&&!o?.queue?'Kolejka pusta':w.task;
 const dist=q?.distribution||[],sum=(fn:(d:typeof dist[number])=>boolean)=>dist.filter(fn).reduce((a,d)=>a+d.n,0);
 const total=sum(()=>true);
 const [open,expand]=useState(false);
 const utc=history.data?.utc||[];
 const dailyRows=daily.filter(x=>o&&x.at>=o.at-days*86400000);
 return <>
 <div className="km-tools"><b>Knowledge Growth</b><small>Przyrost techniczny · obejmuje pomiary, rewizje i import historii. Nie mierzy liczby wniosków.</small>{[1,7,30,90,365,730].map(n=><button key={n} className={days===n?'on':''} onClick={()=>range(n)}>{n===1?'24 h':n+' d'}</button>)} <small>Warszawa · pomiar {date(o?.at)} · {current.error?'błąd':current.at?'odczyt '+date(current.at):'pobieranie…'}</small></div>
 {(current.error||history.error)&&<p className="error">Ostatni odczyt nieudany · {current.error||history.error}</p>}
 {o&&<><div className="km-counters">{[Database,GitBranch,ChartLine,Layers].map((Icon,i)=>{
  const k=[...keys.slice(0,3),'queue'][i],v=i===3?o.queue:o.values[k];
  return <div key={k} className="km-count" style={{borderTopColor:colors[i]}}><Icon size={15} color={colors[i]}/> {labels[k]}
   <strong>{fmt(v)}</strong><Plot mini times={times} series={[i===3?{name:'Kolejka',values:rows.map(r=>r.queue),color:colors[i]}:lines[i]]}/>
   <small>{i===3?state:delta(v,base?.values[k])}</small></div>
 })}</div>
 <div className="km-tools"><small>Najstarsze zadanie {o.oldest?fmt(Math.floor((o.at-o.oldest)/1000))+' s':'—'} · {w?.work?.milliseconds?fmt(w.work.records*1000/w.work.milliseconds)+' rek./s w partiach':'brak tempa'} · Archiwum {w?.progress?.phase===3?'przetworzone':fmt(w?.progress?.processed)+' rek.'} · historia cen {w?.olderQuotes?.done?'gotowa':'brak potwierdzenia'}</small></div>
 <details className="km"><summary>Historia i kolejka · {rows.length} punktów · {date(times[0])} – {date(times.at(-1))}</summary>
 <div className="km-tools">{lines.map((s,i)=><button key={s.name} style={{color:chosen.includes(keys[i])?s.color:undefined}} onClick={()=>pick(chosen.includes(keys[i])?chosen.filter(x=>x!==keys[i]):[...chosen,keys[i]])}>{s.name} {fmt(s.values[0])} → {fmt(s.values.at(-1))}</button>)}<button onClick={()=>pick(keys)}>Wszystkie</button></div>
 <div className="km-split"><section><b>Stan grafu · rekordy</b><Plot series={lines.filter((_,i)=>chosen.includes(keys[i]))} times={times}/></section>
 <section><select value={mode} onChange={e=>change(e.target.value)}><option value="net">Dobowa zmiana netto</option><option value="created">Utworzone</option><option value="removed">Usunięte</option></select>
 <Plot bars series={keys.map((k,i)=>({name:labels[k],color:colors[i],values:dailyRows.map(r=>{
  const p=daily[daily.indexOf(r)-1];
  if(!p||local(p.at+90000)!==local(r.at))return undefined;
  const key=mode==='net'?'values':mode==='created'?'created':'removed';
  return r[key]![k]-p[key]![k]
 })})).filter((_,i)=>chosen.includes(keys[i]))} times={dailyRows.map(r=>r.at)}/></section></div>
 {utc.length>1&&<details><summary>Archiwum UTC · zmiana netto między zapisami</summary><Plot bars times={utc.map(r=>r.at)} series={lines.slice(0,3).map((s,i)=>({...s,values:utc.map((r,j)=>j&&r.at-utc[j-1].at<36*3600000?r.values[keys[i]]-utc[j-1].values[keys[i]]:undefined)}))}/></details>}
 <small>Stan końcowy z ostatniej próbki. Bieżąca doba jest niepełna. Starsze migawki UTC obejmują tylko zachowane wartości.</small>
 <h3>Napływ i kolejka</h3>
 <select value={queueMode} onChange={e=>queueSelect(e.target.value)}><option value="queue">Liczba zadań</option><option value="delay">Najstarsze · sekundy</option><option value="records">Przetworzone rekordy</option><option value="speed">Rekordy/s pracy</option><option value="pause">Próbki pauzy</option></select>
 <Plot times={times} series={(queueMode==='queue'?['Stan','Średnia','Szczyt próbki']:queueMode==='records'?['Nowe dane','Historia']:queueMode==='pause'?['Pauza','Spowolnienie']:[queueMode==='speed'?'Tempo':'Maks. wiek']).map((name,i)=>({name,color:colors[i],values:rows.map(r=>queueMode==='queue'?[r.queue,r.n?r.sum/r.n:undefined,r.peak][i]:queueMode==='delay'?r.lag/1000:queueMode==='pause'?[r.pauses,r.slow][i]:queueMode==='records'?[r.live,r.history][i]:r.ms?(r.live+r.history)*1000/r.ms:undefined)}))}/>
 <p>{latest&&first!==latest?(latest.queue>first.queue?'Kolejka rośnie':latest.queue<first.queue?'Kolejka maleje':'Stan bez zmiany'):'Za mało okresów do porównania'} · ostatni okres od {date(latest?.start)} · {fmt(latest?.n)} próbek · przetworzono {fmt(latest?.live)} bieżących i {fmt(latest?.history)} historycznych. Stan kolejki nie mierzy kompletności źródeł.</p>
 <p>Dowody {fmt(o.values.evidence)} · źródła {fmt(q?.sources)} · rozpoznane pochodzenia {fmt(q?.origins)} · nierozstrzygnięte dopasowania {fmt(q?.unresolved)} · tabele z indeksami {o.size==null?'—':fmt(o.size/1048576)} MiB ({date(o.sizeAt)})</p>
 <p>Doba UTC · rekordy {fmt(o.utc?.processed)} · dodane relacje {fmt(o.utc?.added)} · aktualizacje {fmt(o.utc?.updated)} · odrzuceni kandydaci {fmt(o.utc?.rejected)} · usunięte relacje od instalacji pomiaru {fmt(o.removed?.relations)}.</p>
 <small>Encje obejmują też pomiary i wydarzenia. Relacje zawierają połączenia techniczne. Pochodzenie grupuje materiały o znanym wspólnym źródle, bez gwarancji niezależności.</small>
 </details>
 <details className="km" onToggle={e=>expand(e.currentTarget.open)}><summary>Knowledge Quality · {fmt(q?.status.udokumentowana)} udokumentowanych · {fmt(q?q.status.sporna||0:undefined)} spornych {q&&sum(x=>!x.proofs)>0?'⚠ Brak wsparcia':''}</summary>
 {q&&open?<><small>Pomiar {date(q.at)} · Jakość 0–100 ocenia wsparcie dowodowe. Nie ustala przyczynowości ani prawdziwości twierdzenia.</small>
 <div className="km-tools">{statuses.map((s,i)=><span key={s} style={{color:colors[i]}}>{s} {fmt(q.status[s]||0)} · {total?fmt(100*(q.status[s]||0)/total)+'%':'—'}</span>)}<button onClick={()=>toggle(!percent)}>{percent?'Liczby':'Udziały %'}</button></div>
 <Plot times={rows.map(r=>r.status?.at||r.at)} unit={percent?'%':''} series={statuses.map((name,i)=>({name,color:colors[i],values:rows.map(r=>{
 if(!r.status||r.legacy&&r.status[name]==null)return;
 const total=r.legacy?r.values.relations:statuses.reduce((a,k)=>a+(r.status?.[k]||0),0);
 return percent?(total?100*(r.status[name]||0)/total:undefined):r.status[name]||0
 })}))}/>
 <p>Struktura · LOCATED_IN, PART_OF. Pomiary · OBSERVED_FOR. Tematy · RELATED_TO, SAME_TOPIC. Kliknij typ, aby zobaczyć jego ostatnie zmiany.</p>
 <div className="km-grid">{q.types.map(t=><button key={t.type} onClick={()=>filter(t.type)} style={{background:'linear-gradient(90deg,#19454b '+100*t.n/total+'%,#101e27 0)'}}>{t.type} · {fmt(t.n)}</button>)}</div>
 <p>Wsparcie {fmt(sum(x=>x.proofs>0))} · podważone dowodem {fmt(sum(x=>!!x.against))} · bez wsparcia {fmt(sum(x=>!x.proofs))} (sprawdź integralność)</p>
 <small>Dowody wspierające na relację · {Array.from(new Set(dist.map(x=>x.proofs))).map(n=>n+' szt. → '+fmt(sum(x=>x.proofs===n))).join(' · ')}</small>
 </>:<p>Oczekiwanie na pomiar.</p>}</details></>}
 </>
}
type Entry={id:string;name:string;type:string;links:number;proofs:number;samples:number;first_seen:number;last_seen:number;country:string;region:string};
type Discovery={id:string;aName:string;bName:string;a:string;type:string;quality:number;status:string;reason:string;change:string;updated:number;first_seen:number;proofs:number;symmetric:number};
type Page<T>={at:number;rows:T[];more?:boolean};
const icons=[Activity,ChartLine,Anchor,Boxes,Coins,Globe2,Landmark,MapPin,Orbit,Newspaper];
export function Refresh(){
 const [on,set]=useState(automatic);
 return <div className="km-tools"><button onClick={reloadGraph}><RefreshCw size={14}/> Odśwież</button>
 <button className={on?'on':''} onClick={()=>{togglePolling(!on);set(!on)}}>Auto {on?'wł.':'wył.'} · 30 s / zasoby 20 s</button></div>
}
export function Catalog({select,edge,filter,reset,names}:{select:(id:string)=>void;edge:(id:string)=>void;filter:string;reset:()=>void;names:Record<string,string>}){
 const [browse,show]=useState(false),[page,move]=useState(0),[fields,update]=useState<Record<string,string>>({}),[period,days]=useState(1);
 const [all,more]=useState(false),[index,step]=useState(0);
 useEffect(()=>step(0),[filter]);
 const dom=useGraph<Page<{name:string;n:number;last:number;links:number;examples:Entry[]}>>('/domains');
 const set=(k:string,v:string)=>{move(0);update({...fields,[k]:v})};
 const entities=useGraph<Page<Entry>>(browse?'/entities?'+new URLSearchParams({...Object.fromEntries(Object.entries(fields).filter(([,v])=>v)),page:String(page)}):'');
 const changes=useGraph<Page<Discovery>>('/discoveries?'+(filter?'type='+filter+'&':'')+'page='+index+(all?'&all=1':''));
 const activity=useGraph<Page<Entry&{n:number;fresh:number}>>('/activity?days='+period);
 const jump=(id:string)=>{select(id);document.querySelector('.kg-layout')?.scrollIntoView()};
 const pages=(i:number,set:(n:number)=>void,next?:boolean)=><div className="km-tools"><button disabled={!i} onClick={()=>set(i-1)}>←</button>Strona {i+1}<button disabled={!next} onClick={()=>set(i+1)}>→</button></div>;
 return <>
 {[dom,changes,activity,entities].find(x=>x.error)&&<p className="error">Błąd odczytu katalogu lub listy. Użyj odświeżania.</p>}
 <details className="km" open><summary>Obszary wiedzy · {fmt(dom.data?.rows.length)}</summary>
 {!dom.data?.rows.length&&<p>{dom.data?'Brak przypisanych encji.':'Odczyt…'}</p>}
 <div className="km-grid">{dom.data?.rows.map((d,i)=>{
   const Icon=icons[i%icons.length];
   return <div className="km-card" key={d.name}><button onClick={()=>{update({domain:d.name});move(0);show(true);document.getElementById('kb-list')?.scrollIntoView()}}><Icon size={15}/> {d.name}<strong>{fmt(d.n)}</strong></button>
   <small>{fmt(d.links)} relacji · {date(d.last)}</small><div>{d.examples.map(e=><button key={e.id} onClick={()=>jump(e.id)}>{e.name.slice(0,26)}</button>)}</div></div>
 })}</div>
 <small>Encje mogą należeć do kilku obszarów · {date(dom.data?.at)}</small>
 </details>
 <details className="km" id="kb-list" open={browse} onToggle={e=>show(e.currentTarget.open)}><summary>Przeglądarka encji · {fields.domain||'wszystkie obszary'}</summary>
 <div className="kg-fields">
 {Object.entries({q:'Nazwa lub alias · początek',country:'Kraj ISO',region:'Region',first:'Od pierwszej obserwacji UTC',since:'Aktywność od UTC',links:'Min. relacji',samples:'Min. pomiarów',proofs:'Min. dowodów'}).map(([k,label])=><label key={k}>{label}<input type={['first','since'].includes(k)?'date':['samples','links','proofs'].includes(k)?'number':'text'} maxLength={k==='country'?2:90} min={0} value={fields[k]||''} onChange={e=>set(k,k==='country'?e.target.value.toUpperCase():e.target.value)}/></label>)}
 {Object.entries({domain:Object.fromEntries((dom.data?.rows||[]).map(d=>[d.name,d.name])),type:names,sort:{recent:'Aktywność',name:'Alfabetycznie',first:'Najnowsze',links:'Relacje',samples:'Pomiary',proofs:'Dowody'}}).map(([k,opts])=><label key={k}>{{domain:'Domena',type:'Typ',sort:'Sortowanie'}[k]}<select value={fields[k]||''} onChange={e=>set(k,e.target.value)}>{k!=='sort'&&<option value="">Wszystkie</option>}{Object.entries(opts).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>)}
 <button onClick={()=>{update({});move(0)}}>Wyczyść</button></div>
 {pages(page,move,entities.data?.more)}
 <div className="km-scroll">{entities.data?.rows.map(r=><button className="km-row" key={r.id} onClick={()=>jump(r.id)}>{r.name} · {names[r.type]} {r.country} {r.region}
 <small>Od {date(r.first_seen)} → {date(r.last_seen)} · {r.links} relacji · {r.samples} pomiarów · {r.proofs} dowodów wspierających</small></button>)}
 {!entities.data?.rows.length&&(entities.error||(!entities.data?'Odczyt…':'Brak dopasowań.'))}</div></details>
 <div className="km-split">
 <details className="km" open id="kb-changes"><summary>Odkrycia i aktualizacje · {filter|| (all?'wszystkie':'wybrane typy')}</summary>
 <div className="km-tools"><button onClick={()=>{reset();more(filter?true:!all);step(0)}}>{all&&!filter?'Tematyczne':'Wszystkie typy'}</button>
 {(all||filter)&&pages(index,step,changes.data?.more)}</div>
 <div className="km-scroll">{changes.data?.rows.map(r=><button className="km-row" key={r.id} onClick={()=>{edge(r.id);document.querySelector('.kg-layout')?.lastElementChild?.scrollIntoView()}}>
 <strong>{r.aName} {r.symmetric?'↔':'→'} {r.bName}</strong>
 <small>{r.change} · {r.type} · {r.status} · {r.quality}/100 · {r.proofs} dow.</small>{r.reason}
 <small>{date(r.first_seen)} → {date(r.updated)}</small></button>)}{changes.data&&!changes.data.rows.length&&'Brak zmian.'}</div></details>
 <details className="km" open><summary>Aktywne encje</summary><div className="km-tools">{[1,7,30].map(d=><button key={d} className={d===period?'on':''} onClick={()=>days(d)}>{d===1?'24 h':d+' dni'}</button>)}</div>
 <small>Relacje zapisane w okresie, każda raz według ostatniej aktualizacji. Obejmuje rekonstrukcję. Stan {date(activity.data?.at)}</small>
 <div className="km-scroll">{activity.data?.rows.map(e=><button key={e.id} className="km-row" onClick={()=>jump(e.id)}>{e.name} · {fmt(e.n)} <small>{e.fresh} nowych · {e.n-e.fresh} zaktualizowanych</small></button>)}{activity.data&&!activity.data.rows.length&&'Brak zmian.'}</div></details>
 </div>
 </>
}
