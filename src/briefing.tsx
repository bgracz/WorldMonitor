import {useRef, type ReactNode} from 'react';
import {stamp,number} from './model';
import {resultHref} from './intelligence-data';
import {knowledgeHref} from './knowledge';
import type {IntelDocument} from './intelligence';

type Point={text:string;refs:string[]};
type Topic={id:string;title:string;ref:string;more:string[];country:string;region:string;change:string;reasons:string[];relevance:number};
type Report={
  group:Topic[]; domains:{name:string;refs:string[]}[];watch:{ref:string;reason:string}[];
  quotes:{title:string;source:string;ts:number;available:number|null;indexed:number;unit:string;value:number;prior?:number;priorAt?:number;calc?:{value:number;unit:string};stale:boolean;ref:string}[];
  connections:{name:string;type:string;status:string;x:string;y:string}[];
  comparison?:{end:number;id:string;title:string};updates:string[];changes:string[];retrospective:boolean;
  reasoning?:{statistical:{ref:string;label:string;unit:string;value:number;period:number;change:number|null;
    previous?:{period:number};baseline:number;anomaly:string|null;qualification:string}[];
    associations?:{id:string;label:string;knowledgeId:string;coefficient:number;method:string;sample:number;lag:number}[]|null;
    links:{supports:string[]}[];issues:{kind:string;facts:string[]}[];gaps:string[]}
};
export const labels={rules:'Raport deterministyczny',partial:'Częściowa analiza AI',full:'Pełna analiza AI',normalized:'Analiza AI po normalizacji'};
const date=(t:number)=>new Date(t).toISOString().slice(0,10);
const fmt=new Intl.NumberFormat('pl-PL',{maximumFractionDigits:8});
export function Briefing({doc,sources}:{doc:IntelDocument;sources:ReactNode}){
  const root=useRef<HTMLDivElement>(null);
  const b=doc.body,s=b.sections as unknown as Report;
  const evidence=(ref:string)=>b.evidence.find(x=>x.id===ref);
  const topic=(ref:string)=>s.group.find(g=>g.ref===ref)!;
  const go=(i:number)=>{
    const el=root.current?.querySelectorAll<HTMLDetailsElement>(':scope > details')[i];
    if(el){el.open=true;el.scrollIntoView({block:'start'});}
  };
  const cite=(ref:string)=>{
    const url=evidence(ref)?.url;
    return url&&/^https?:\/\//i.test(url)?<a key={ref} target="_blank" rel="noreferrer" href={url} title={ref}>[{ref.length>12?ref.slice(0,7)+'…':ref}]</a>:null;
  };
  const ai=(points?:Point[])=>points?.map((p,i)=><p key={i} className="br-ai"><small>GPT-OSS</small> {p.text} {p.refs.map(cite)}</p>);
  const restricted=b.evidence.filter(e=>e.source==='faastatus'&&/\b(?:PPR|TRANSIENT|NON SKED|GENERAL AVIATION|DLY|DAILY)\b|\b(?:CLSD|CLOSED) TO (?!ALL\b)/i.test(e.detail));
  const parts:[string,ReactNode][]=[
    ['Executive Summary',<>
      {restricted.length>0&&<p><strong>Uwaga na zakres komunikatów FAA.</strong> Ograniczenia dotyczą określonych lotów lub godzin. Same w sobie nie potwierdzają zamknięcia całych lotnisk ani skali zakłóceń. {restricted.map(e=>cite(e.id))}</p>}
      {b.interpretation.length?ai(b.interpretation):<p>{b.summary}</p>}
      <small>Wybór redakcyjny według reguł GlobalPulse · {s.group.length} tematów · {s.quotes.length} wskaźników</small>
    </>],
    ['Najważniejsze wydarzenia',<>{ai(b.developments)}
      {s.group.slice(0,3).map(g=><p key={g.id}><strong>{g.title}</strong> {cite(g.ref)}<br/><small>Powód wyboru · {g.reasons.join(', ')||'świeżość i priorytet źródłowy'}</small></p>)}</>],
    ...s.domains.map(({name,refs}):[string,ReactNode]=>[name,refs.length?refs.map(ref=>{
      const g=topic(ref),e=evidence(ref)!;
      return <div key={ref} className="br-item">
        <small>{g.change&&<em>{g.change} · </em>}{g.country||g.region} {e.source} · {stamp.format(e.ts)}</small>
        <p><strong>{g.title}</strong> {cite(ref)} {g.more.map(cite)}</p>
        {e.detail&&e.detail!==g.title&&<p>{e.detail}</p>}
        <a href={knowledgeHref('group:'+g.id)}>Kontekst w grafie ↗</a>
      </div>;
    }):<p>Brak materiału spełniającego kryteria wyboru w tym okresie.</p>]),
    ['Wskaźniki',s.quotes.length?<><p>Odczyty według daty pomiaru. Zmiana bezwzględna względem wcześniejszej porównywalnej obserwacji. Brak pary oznaczono kreską.</p>
      <div className="br-table"><table><thead><tr>{['Wskaźnik','Wartość','Poprzednia','Zmiana','Dostępność'].map(x=><th key={x}>{x}</th>)}</tr></thead>
      <tbody>{s.quotes.map(q=><tr key={q.ref}><td>{q.title} {cite(q.ref)}<small>{q.source}</small></td>
        <td>{fmt.format(q.value)} {q.unit}<small>{date(q.ts)} {q.stale&&<em> · starszy odczyt</em>}</small></td>
        <td>{q.prior!=null?fmt.format(q.prior):'—'}<small>{q.priorAt&&date(q.priorAt)}</small></td>
        <td>{q.calc?(q.calc.value>0?'+':'')+fmt.format(q.calc.value)+' '+q.calc.unit:'—'}</td>
        <td>{q.available?stamp.format(q.available):'brak daty'}<small>Indeks {stamp.format(q.indexed)}</small></td></tr>)}</tbody></table></div></>:<p>Brak dostępnych pomiarów.</p>],
    ...(s.reasoning?[['Kontekst statystyczny',<>{s.reasoning.statistical.map(x=><p key={x.ref}>
      <strong>{x.label}</strong> {cite(x.ref)} · {fmt.format(x.value)} {x.unit} · pomiar {date(x.period)}<br/>
      <small>Mediana {fmt.format(x.baseline)} {x.unit} · {x.qualification}
        {x.change!=null&&x.previous&&<> · Zmiana {fmt.format(x.change)} {/^(%|percent)$/.test(x.unit)?'p.p.':x.unit} względem {date(x.previous.period)}</>}
        {x.anomaly&&' · Odchylenie statystyczne'}</small>
    </p>)}{s.reasoning.associations?.length?s.reasoning.associations.map(x=><p key={x.id}>
      <a href={knowledgeHref(x.knowledgeId)}>{x.label}</a> · {x.method} · r {fmt.format(x.coefficient)} · {x.sample} par · przesunięcie {x.lag} okresów
    </p>):s.reasoning.associations&&<p>Brak dostępnych zwalidowanych powiązań statystycznych w materiale raportu.</p>}{s.reasoning.links.map(x=><p key={x.supports.join(' ')}>Wspólna encja w materiałach {x.supports.map(cite)}. Wpływ nieustalony.</p>)}
      {s.reasoning.issues.map(x=><p key={x.facts.join(' ')}>Rozbieżność do sprawdzenia {x.facts.map(cite)}</p>)}
      {s.reasoning.gaps.map(gap=><p key={gap}>{gap}</p>)}</>] as [string,ReactNode]]:[]),
    ['Powiązania między domenami',s.connections.length?s.connections.map(c=><p key={c.name}><strong>{c.name}</strong> · {c.type} · jakość dowodów {c.status}<br/>
      {[c.x,c.y].map(id=>s.group.find(g=>g.id===id)).map(g=>g&&<span key={g.id}>{g.title} {cite(g.ref)}<br/></span>)}
      <small>Wspólny podmiot materiałów. Brak potwierdzenia wpływu.</small></p>):<p>Brak wystarczających dowodów na powiązanie poprzez konkretny podmiot.</p>],
    ['Zmiany od poprzedniego raportu',s.comparison?<><a href={resultHref('document',s.comparison.id)}>{s.comparison.title} · {stamp.format(s.comparison.end)}</a>
      <p>Materiały z późniejszą datą w bieżącym wyborze</p>{s.updates.length?s.updates.map(ref=><div key={ref}>{topic(ref).title} {cite(ref)}</div>):'Brak nowych pozycji w wyborze.'}
      <p>Nowsze odczyty wspólnych serii · {s.changes.length?s.changes.map(cite):'brak porównywalnych aktualizacji'}</p></>:<p>Brak wcześniejszego raportu właściwego typu.</p>],
    ['Ryzyka, scenariusze i Watchlist',<>{ai(b.watchlist)}{s.watch.map(w=><p key={w.ref}>{topic(w.ref).title} {cite(w.ref)}<br/><small>Reguły wyboru · {w.reason}</small></p>)}
      {!b.watchlist?.length&&!s.watch.length&&'Brak wyróżnionych tematów.'}</>],
    ['Niepewności i ograniczenia',<>{ai(b.uncertainties)}<p>Daty publikacji mogą różnić się od czasu zdarzenia. Wybór zależy od pokrycia źródeł. Brak wpisu nie przesądza o braku zdarzenia.</p>
      {s.retrospective&&<p>Odtworzenie na podstawie zachowanych rekordów dostępnych do końca okresu. Późniejsze rewizje i utracone wersje mogą ograniczać pokrycie.</p>}
      {b.omitted?.length?<p>Odrzucone ustalenia · {b.omitted.join(', ')}</p>:null}</>],
    ['Źródła · '+b.evidence.length,sources],
    ['Metadane techniczne',<p>{doc.model} · {b.contract||'bez odpowiedzi modelu'} · {number.format(doc.elapsed/1000)} s · {doc.id} {b.call&&' · wywołanie #'+b.call} {b.retryOf&&' · ponowienie #'+b.retryOf} {b.reason}</p>]
  ];
  return <div className={'brief-paper'+(doc.scope==='weekly'?' weekly-paper':'')} ref={root}>
    <strong className={'br-status '+b.quality}>{labels[b.quality||'rules']}</strong>
    <details className="br-nav"><summary>Spis sekcji</summary>{parts.map(([name],i)=><button key={name} onClick={()=>go(i+1)}>{name}</button>)}</details>
    {parts.map(([name,content],i)=><details key={name} open={i<parts.length-2}><summary>{name}</summary>{content}</details>)}
  </div>;
}
