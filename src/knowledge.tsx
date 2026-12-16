import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { Activity, ArrowRight, Database, GitBranch, Move, Plus, Minus, Search } from 'lucide-react';
import { api, number, stamp } from './model';
import { resultHref } from './intelligence-data';
import './knowledge.css';

const root='/api/knowledge';
import {useGraph as read} from './kg-read';
import {Monitor,Catalog,Refresh} from './monitor';
const formatDate=(n?:number|null)=>n==null?'Brak daty':stamp.format(n);
const mib=(n?:number)=>n==null?'—':(n/1048576).toLocaleString('pl-PL',{maximumFractionDigits:1})+' MiB';
export const knowledgeHref=(id='')=>'#knowledge'+(id?'/'+encodeURIComponent(id):'');
export function knowledgeFromHash(hash:string) {
  const match=/^#knowledge(?:\/(.+))?$/.exec(hash);
  if(!match)return null;
  try {const id=decodeURIComponent(match[1]||'');return /^[\w:/.-]{0,140}$/.test(id)?id:null;}
  catch{return null;}
}
const relationNames:Record<string,string>={LOCATED_IN:'Lokalizacja',PART_OF:'Część',MENTIONED_IN:'Wzmianka',OBSERVED_FOR:'Dotyczy pomiaru',
  RELATED_TO:'Powiązanie tematyczne',PRECEDES:'Następstwo w czasie',SAME_TOPIC:'Wspólny temat',EXPOSED_TO:'Ekspozycja',DEPENDS_ON:'Zależność definicyjna',
  SUPPORTS:'Wsparcie dowodowe',CONTRADICTS:'Rozbieżność dowodów',REVISES:'Rewizja pomiaru'};
const entityNames:Record<string,string>={COUNTRY:'Państwo',REGION:'Region',CITY:'Miasto',LOCATION:'Lokalizacja',ORGANIZATION:'Organizacja',
  COMPANY:'Spółka',SECTOR:'Sektor',COMMODITY:'Surowiec',MARKET_INSTRUMENT:'Instrument',ECONOMIC_INDICATOR:'Wskaźnik',PORT:'Port',
  TRANSPORT_ROUTE:'Trasa',INFRASTRUCTURE:'Infrastruktura',EVENT_GROUP:'Grupa zdarzeń',EVENT:'Zdarzenie',TOPIC:'Temat',OBSERVATION:'Odczyt',CLAIM:'Twierdzenie'};
type Node={id:string; name:string; type:string; country?:string; region?:string; namespace?:string; external_id?:string; first_seen:number; last_seen:number; confidence:number; merged_into?:string};
type Fact={id:string; title:string; source:string; url:string; excerpt:string; kind:string; polarity?:string; quality:number;
  event_at?:number; published_at?:number; measured_at?:number; available_at?:number; fetched_at?:number; indexed_at:number; precision:string; origin:string};
type Edge={id:string; a:string; b:string; type:string; quality:number; reason:string; status:string; first_seen:number; updated:number;
  valid_from:number|null; valid_to:number|null; symmetric:number; origin:string; version:string; proof?:Fact[]};
type Observation={id:string; period_start:number; period_end:number; available_at:number|null; value:number; unit:string;
  metric:string; source:string; frequency:string; current:number; url:string};
type Entity=Node&{aliases:{label:string;source:string}[]; evidence:Fact[]; observations:Observation[]; relations:Edge[]};
type Relation=Edge&{nodes:Node[]; evidence:Fact[]; revisions:{status:string;quality:number;updated:number}[]; components:Record<string,number|boolean|null>; relatedDocs:{id:string;title:string}[]};
type TimelineRow={kind:string;at:number;entity:string;title:string;subject?:string;observation?:string;relation?:string;evidence?:Fact&Partial<Observation>};
type Subgraph={start:string;target?:string;nodes:Node[];edges:Edge[];path:string[];truncated:boolean};
type Insight=Pick<Edge,'id'|'a'|'b'|'type'|'reason'|'status'|'quality'|'updated'>&{aName:string;bName:string};
type Sample={disk:{sqlite:number;wal:number;shm:number;other:number;total:number;free:number};available:number;ramTotal:number;rss:number;
  memoryMax?:number;memoryHigh?:number;memoryCurrent?:number;memoryPeak?:number;
  psi?:Partial<Record<'service'|'container'|'host',Partial<Record<'cpu'|'memory'|'io',{some:number;full:number|null;some300:number|null}>>|null>>;
  memoryStat?:Record<string,number|null>;memoryEvents?:Record<string,number|null>;memoryPsi?:{some:number;full:number};
  hostMemoryPsi?:{some:number;full:number};cpu?:number;cpuPercent?:number;cores:number;load:number;threadHeap:number;loopDelay:number;queue:number;lag:number};
type Summary={at:number;sample:Sample;counts:{type:string;n:number}[];usage:{area:string;bytes:number}[]|null;entities:number;observations:number;
  valuable:number;contested:number;unresolved:number;sources:number;indexBytes:number|null;diskBreakdown?:{at:number;categories:Record<string,number>}|null;freePages:number};
type Operations={summary:Summary|null;ready:boolean;error?:string;task?:{started:number};settings:{profile:string;paused:boolean};context:boolean;version:string;revision:string;release:string;
  thresholds:{target?:number;limit:number;warning:number;optimization:number;sqlite:number;reserve:number;stop:number;minFree:number;shorten:number};
  profiles:Record<string,{batch:number}>;resourceLimits:{memoryRatio:number;minRam:number;slowCpu:number;mainCache:number;workerCache:number;worker:{maxOldGenerationSizeMb:number;maxYoungGenerationSizeMb:number}};
  retention:{events:number;observations:number;analyses:number;briefings:number;eventLimit:number};
  latest?:{sample:Sample;summary?:Summary;task:string;progress?:{anchor:number;phase:number;index:number;processed:number;cursor:[number,number]};count:number;olderQuotes?:{processed:number;done:boolean};batchMs?:number;
    guard:{storage:string;resource:string;pause:boolean;memory?:{stage:number;reason:string;working?:number;pausedAt?:number;pauseMs?:number;lastResume?:number;recovering?:boolean;deltas?:Record<string,number>}};maintenance?:{at:number;recovered:number}};
  disk:{day:number;disk:number;cpu?:number;rss:number;valuable:number}[];
  daily:{day:number;processed:number;added:number;updated:number;rejected:number;contested:number;elapsed_ms:number;batches:number}[]};

function External({url,children}:{url:string;children:React.ReactNode}) {
  return /^https?:\/\//i.test(url)?<a href={url} target="_blank" rel="noopener noreferrer">{children}</a>:<span>{children}</span>;
}
function EvidenceList({items}:{items:Fact[]}) {
  return items.length?<ul className="kg-facts">{items.map(f=><li key={f.id}>
    <strong><External url={f.url}>{f.title}</External></strong>
    <p>{f.excerpt}</p><small>{f.source} · {f.kind} · {f.polarity==='oppose'?'Dowód sprzeczny':'Dowód źródłowy'} · {f.quality}/100</small>
    <small>{f.measured_at!=null?'Pomiar '+formatDate(f.measured_at):f.event_at!=null?'Zdarzenie '+formatDate(f.event_at):'Publikacja '+formatDate(f.published_at)}
      {' · Dostępność: '+formatDate(f.available_at)}</small>
  </li>)}</ul>:<p className="empty">Brak dowodów do wyświetlenia.</p>;
}
function RelationDetails({id,select}:{id:string;select:(value:string)=>void}) {
  const {data,error}=read<Relation>('/relation/'+encodeURIComponent(id));
  if(error)return <p className="error">{error}</p>;
  if(!data||data.id!==id)return <p>Odczyt dowodów…</p>;
  return <div className="kg-inspector"><h3>{relationNames[data.type]||data.type}</h3>
    <div className="intel-chips">{data.nodes.map(n=><button key={n.id} className="outline" onClick={()=>select(n.id)}>{n.name}</button>)}</div>
    <p>{data.nodes[0]?.name} {data.symmetric?'↔':'→'} {data.nodes[1]?.name}</p>
    {['SAME_TOPIC','RELATED_TO'].includes(data.type)&&<p>Powiązanie tematyczne. Wspólna etykieta nie potwierdza zależności. Starsza kategoria środowiska obejmuje też sejsmologię.</p>}
    <p>{data.reason}</p><small>{data.status} · Jakość {data.quality}/100 · {data.origin} · {data.version}</small>
    <p>Utworzono {formatDate(data.first_seen)} · Aktualizacja {formatDate(data.updated)}</p>
    {data.valid_from!=null&&<p>Okres {formatDate(data.valid_from)} – {formatDate(data.valid_to)}</p>}
    <ul className="kg-components">{Object.entries(data.components).filter(([,v])=>v!=null).map(([k,v])=><li key={k}>{k} · {typeof v==='boolean'?(v?'tak':'nie'):k==='available'?formatDate(v):v}</li>)}</ul>
    <h4>Dowody</h4><EvidenceList items={data.evidence}/>
    <h4>Rewizje</h4>{data.revisions.map(x=><p key={x.updated}>{formatDate(x.updated)} · {x.status} · {x.quality}/100</p>)}
    {!!data.relatedDocs.length&&<><h4>Analizy AI</h4><ul>{data.relatedDocs.map(x=><li key={x.id}><a href={resultHref('document',x.id)}>{x.title}</a></li>)}</ul></>}
  </div>;
}
function EntityDetails({id,edge,add}:{id:string;edge:(value:string)=>void;add:(value:string)=>void}) {
  const {data,error}=read<Entity>('/entity/'+encodeURIComponent(id));
  if(error)return <p className="error">{error}</p>;
  if(!data||data.id!==id)return <p>Odczyt encji…</p>;
  return <div className="kg-inspector"><h3>{data.name}</h3>{data.type==='LOCATION'&&<small>Identyfikator lokalizacji · {data.id}</small>}
    <small>{entityNames[data.type]}{data.country&&' · '+data.country} · Dopasowanie {data.confidence}/100</small>
    <p>{data.namespace&&data.namespace+' · '}{data.external_id||data.id}</p>
    <p>Pierwszy zapis {formatDate(data.first_seen)} · Aktualizacja {formatDate(data.last_seen)}</p>
    {!!data.aliases.length&&<p>Aliasy · {data.aliases.map(a=>a.label).join(', ')}</p>}
    {data.merged_into&&<p><a href={knowledgeHref(data.merged_into)}>Przejdź do encji kanonicznej</a></p>}
    <button className="outline" onClick={()=>add(id)}>Dodaj do porównania chronologii</button>
    <h4>Obserwacje</h4>
    {data.observations.slice(0,8).map(x=><p key={x.id}><time>{formatDate(x.period_start)}</time> · {x.metric} · {x.value} {x.unit}
      {' · '+x.frequency}{x.current?'':' · Zrewidowany'} · <External url={x.url}>{x.source}</External></p>)}
    {!data.observations.length&&<p>Brak pomiarów przypisanych do encji.</p>}
    <h4>Relacje</h4><div className="kg-edge-list">{data.relations.map(x=><button className="outline" key={x.id} onClick={()=>edge(x.id)}>
      {relationNames[x.type]} · {x.quality}/100</button>)}</div>
    <h4>Materiały źródłowe</h4><EvidenceList items={data.evidence}/>
  </div>;
}
function Canvas({data,select,edge}:{data:Subgraph;select:(value:string)=>void;edge:(value:string)=>void}) {
  const [offset,setOffset]=useState({x:0,y:0,zoom:1});
  const anchored=useRef<{x:number;y:number;ox:number;oy:number}|null>(null);
  useEffect(()=>setOffset({x:0,y:0,zoom:window.innerWidth<600&&data.nodes.length<16?1.65:1}),[data.start]);
  const slots=useRef({root:"",ids:[] as string[]});
  const positions=useMemo(()=>{
    const ids=data.nodes.map(x=>x.id).filter(id=>id!==data.start);
    if(slots.current.root!==data.start)slots.current={root:data.start,ids:[]};
    const list=slots.current.ids;
    list.forEach((v,i)=>{if(!ids.includes(v))list[i]=''});
    for(const id of ids)if(!list.includes(id)){const slot=list.indexOf('');if(slot<0)list.push(id);else list[slot]=id}
    const layout=new Map([[data.start,[450,255]]]);
    list.forEach((id,i)=>{if(!id)return;
      const ring=Math.floor(i/15)+1,size=15;
      const angle=((i%15)*7%15)/size*Math.PI*2-Math.PI/2+.24*ring;
      const r=56+ring*61;
      layout.set(id,[450+Math.cos(angle)*r*1.35,255+Math.sin(angle)*r*.78]);
    });
    return layout;
  },[data]);
  function pan(e:PointerEvent<SVGSVGElement>) {
    const anchor=anchored.current;
    if(!anchor)return;
    const scaling=900/e.currentTarget.getBoundingClientRect().width;
    setOffset(old=>({...old,x:anchor.ox+(e.clientX-anchor.x)*scaling,
      y:anchor.oy+(e.clientY-anchor.y)*scaling}));
  }
  const zoom=(direction:number)=>setOffset(x=>({...x,zoom:Math.min(3,Math.max(.5,x.zoom+direction*.2))}));
  return <div className="kg-canvas">
    <div className="kg-canvas-tools"><button className="outline" aria-label="Przybliż graf" onClick={()=>zoom(1)}><Plus size={16}/></button>
      <button className="outline" aria-label="Oddal graf" onClick={()=>zoom(-1)}><Minus size={16}/></button>
      <button className="outline" aria-label="Wyśrodkuj graf" onClick={()=>setOffset({x:0,y:0,zoom:1})}><Move size={16}/></button></div>
    <svg role="group" aria-label="Graf encji i relacji" viewBox="0 0 900 510" onPointerDown={e=>{
      if(e.target!==e.currentTarget)return;
      anchored.current={x:e.clientX,y:e.clientY,ox:offset.x,oy:offset.y};e.currentTarget.setPointerCapture(e.pointerId);
    }} onPointerMove={pan} onPointerUp={()=>{anchored.current=null;}} onPointerCancel={()=>{anchored.current=null;}}>
      <defs><marker id="kg-arrow" viewBox="0 0 10 10" refX="19" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path fill="#79baba" d="M0 0L10 5L0 10Z"/></marker></defs>
      <g transform={`translate(${450+offset.x} ${255+offset.y}) scale(${offset.zoom}) translate(-450 -255)`}>
        {data.edges.map(r=>{const a=positions.get(r.a),b=positions.get(r.b);return a&&b&&<line markerEnd={r.symmetric?undefined:"url(#kg-arrow)"} strokeDasharray={r.symmetric?"5 3":undefined} className={data.path.includes(r.id)?'path':''}
          key={r.id} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} onClick={()=>edge(r.id)}><title>{relationNames[r.type]} · {r.quality}/100</title></line>;})}
        {data.nodes.map(n=>{const p=positions.get(n.id)!;return <g className={'kg-node '+(n.id===data.start?'current':n.id===data.target?'target':'')}
          key={n.id} role="button" tabIndex={0} aria-label={n.name} transform={`translate(${p[0]} ${p[1]})`}
          onClick={()=>select(n.id)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select(n.id);}}}>
          <title>{n.name} · {entityNames[n.type]}</title><circle r={n.id===data.start?13:8}/>
          {(data.nodes.length<26||n.id===data.start||n.id===data.target)&&<text y="-15" textAnchor="middle">{n.name.length>26?n.name.slice(0,24)+'…':n.name}</text>}
        </g>;})}
      </g>
    </svg>
  </div>;
}
function Timeline({rows,select,edge}:{rows:TimelineRow[];select:(id:string)=>void;edge:(id:string)=>void}) {
  return rows.length?<ol className="kg-timeline">{rows.map((r,i)=><li key={r.kind+r.entity+i}><time>{formatDate(r.at)}</time>
    <span className="kg-pill">{r.kind}</span><strong>{r.title}</strong>
    {r.evidence?.value!==undefined&&<span>{r.evidence.value} {r.evidence.unit} · {r.evidence.source}</span>}
    {r.evidence?.url&&<External url={r.evidence.url}>Źródło ↗</External>}
    {r.relation&&<button className="outline" onClick={()=>edge(r.relation!)}>Relacja</button>}
    {(r.subject||r.observation)&&<button className="outline" onClick={()=>select(r.subject||r.observation!)}>Węzeł</button>}
  </li>)}</ol>:<p className="empty">Brak zapisów dla tego zakresu.</p>;
}
const caseNames={energy:'Energetyka i transport',trade:'Handel i infrastruktura',policy:'Geopolityka i gospodarka'};
export function KnowledgeExplorer({selection}:{selection:string}) {
  const [rootId,setRootId]=useState(''),[target,setTarget]=useState(''),[inspect,setInspect]=useState(''),[edgeId,setEdgeId]=useState('');
  const [discovery,filter]=useState('');
  const [trail,remember]=useState<string[]>([]);
  const [lookup,setLookup]=useState(''),[entity,setEntity]=useState(''),[type,setType]=useState(''),[depth,setDepth]=useState('2');
  const [quality,setQuality]=useState('0'),[from,setFrom]=useState(''),[to,setTo]=useState(''),[historical,setHistorical]=useState(false);
  const [compare,setCompare]=useState<string[]>([]),[tab,setTab]=useState<'graph'|'timeline'|'cases'|'ops'>('graph'),[example,setExample]=useState('energy');
  const limits=read<{manualDepth:number}>(tab==='graph'?'/limits':'');
  const searches=read<Node[]>((tab==='graph'||tab==='timeline')&&lookup.trim()?'/search?'+new URLSearchParams({q:lookup,entity}):'');
  function select(id:string){if(rootId&&id!==rootId)remember(x=>[...x.slice(-15),rootId]);setRootId(id);setInspect(id);setEdgeId('');setLookup('');setTab('graph');}
  function edge(id:string){setEdgeId(id);setTab('graph');}
  useEffect(()=>{
    if(tab!=='graph'||!(edgeId||rootId))return;
    const frame=requestAnimationFrame(()=>document.querySelector(edgeId?'.kg-layout>section:last-child':'.kg-layout')?.scrollIntoView({block:'start'}));
    return ()=>cancelAnimationFrame(frame);
  },[edgeId,rootId,tab]);
  useEffect(()=>{if(selection.startsWith('relation:')){setEdgeId(selection);setTab('graph');}
    else if(selection){setRootId(selection);setInspect(selection);setEdgeId('');setTab('graph');}},[selection]);
  const filters=new URLSearchParams({depth,quality,entity,type,history:historical?'1':'0'});
  if(from)filters.set('from',String(Date.parse(from)));
  if(to)filters.set('to',String(Date.parse(to)+86_399_999));
  const graph=read<Subgraph>(tab==='graph'&&rootId?'/graph?'+new URLSearchParams({...Object.fromEntries(filters),id:rootId,target}):'');
  const timeline=read<TimelineRow[]>(tab==='timeline'&&(rootId||compare.length)?'/timeline?'+new URLSearchParams({
    ...Object.fromEntries(filters),ids:[rootId,...compare].filter(Boolean).join(',')}):'');
  const resource=read<{title:string;note:string;nodes:Node[];timeline:TimelineRow[]}>(tab==='cases'?'/cases/'+example:'');
  const nodes=graph.data?.start===rootId?graph.data:null;
  return <div className="kg-screen">
    <Refresh/><div className="segments kg-nav">{([['graph','Graf'],['timeline','Chronologia'],['cases','Ścieżki analityczne'],['ops','Zasoby']] as const).map(([id,label])=>
      <button key={id} className={tab===id?'active':''} onClick={()=>setTab(id)}>{label}</button>)}</div>
    {tab==='ops'?<KnowledgeOperations/>:tab==='cases'?<section className="panel kg-box">
      <div className="segments">{Object.entries(caseNames).map(([id,label])=><button key={id} className={id===example?'active':''} onClick={()=>setExample(id)}>{label}</button>)}</div>
      {resource.data&&<><h2>{resource.data.title}</h2><p>{resource.data.note}</p>
        <div className="intel-chips">{resource.data.nodes.map(n=><button key={n.id} className="outline" onClick={()=>select(n.id)}>{n.name}</button>)}</div>
        <Timeline rows={resource.data.timeline} select={select} edge={edge}/></>}
      {resource.error&&<p className="error">{resource.error}</p>}
    </section>:<>
      {tab==='graph'&&<Monitor filter={t=>{filter(t);const el=document.querySelector<HTMLDetailsElement>('#kb-changes');if(el){el.open=true;el.scrollIntoView()}}}/>}
      <section className="panel kg-box kg-controls"><div className="kg-fields">
        <label><Search size={14}/> Szukaj encji<input type="search" value={lookup} onChange={e=>setLookup(e.target.value)} placeholder="np. Brent, Polska, OPEC" maxLength={100}/></label>
        <label>Typ encji<select value={entity} onChange={e=>setEntity(e.target.value)}><option value="">Wszystkie typy</option>
          {Object.entries(entityNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label>Typ relacji<select value={type} onChange={e=>setType(e.target.value)}><option value="">Wszystkie typy</option>
          {Object.entries(relationNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label>Głębokość<select value={depth} onChange={e=>setDepth(e.target.value)}>{Array.from({length:limits.data?.manualDepth??4},(_,i)=>i+1).map(n=><option key={n}>{n}</option>)}</select></label>
        <label>Jakość od<select value={quality} onChange={e=>setQuality(e.target.value)}>{[0,50,65,75,90].map(n=><option key={n}>{n}</option>)}</select></label>
        <label>Od<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
        <label>Do<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
        <label className="kg-check"><input type="checkbox" checked={historical} onChange={e=>setHistorical(e.target.checked)}/> Relacje historyczne</label>
      </div>
      {lookup&&<div className="kg-search-results">{searches.error&&<p className="error">{searches.error}</p>}
        {searches.data?.map(x=><div key={x.id}><button className="outline" onClick={()=>select(x.id)}>{x.name} · {entityNames[x.type]}</button>
          {rootId&&rootId!==x.id&&<button className="outline" onClick={()=>{setTarget(x.id);setLookup('');setTab('graph');}}>Cel ścieżki</button>}</div>)}
        {searches.data?.length===0&&<p>Brak dopasowań.</p>}
      </div>}</section>
      {tab==='graph'&&<Catalog select={select} edge={edge} names={entityNames} filter={discovery} reset={()=>filter('')}/>}
      {tab==='timeline'?<section className="panel kg-box"><h2>Chronologia encji</h2>
        <div className="intel-chips">{compare.map(id=><button key={id} className="outline" onClick={()=>setCompare(compare.filter(x=>x!==id))}>{id} ×</button>)}</div>
        <Timeline rows={timeline.data||[]} select={select} edge={edge}/>{timeline.error&&<p className="error">{timeline.error}</p>}</section>:
      <div className="kg-layout"><section className="panel kg-box"><div className="kg-heading"><h2><GitBranch size={16}/> Podgraf</h2>
        {trail.length>0&&<button className="outline" onClick={()=>{select(trail.at(-1)!);remember(trail.slice(0,-1))}}>← Poprzedni graf</button>}
        <button className="outline" onClick={()=>document.getElementById('kb-list')?.scrollIntoView()}>Lista encji</button>
        {target&&<button className="outline" onClick={()=>setTarget('')}>Usuń cel ścieżki</button>}</div>
        {!rootId&&!edgeId&&<div className="intel-chips"><button className="outline" onClick={()=>select('fred:DCOILBRENTEU')}>Brent</button>
          <button className="outline" onClick={()=>select('sector:shipping')}>Transport morski</button>
          <button className="outline" onClick={()=>select('topic:trade')}>Handel</button></div>}
        {graph.error&&rootId&&<p className="error" role="status">{graph.error}</p>}
        {nodes&&<><Canvas data={nodes} select={select} edge={edge}/>
          <p className="intel-note">{nodes.nodes.length} encji · {nodes.edges.length} relacji{nodes.truncated?' · Osiągnięto limit czasu lub rozmiaru. Wynik nie obejmuje całej bazy':''}</p>
          <p className="intel-note">→ kierunkowa · ↔ symetryczna · {Array.from(new Set(nodes.nodes.map(n=>entityNames[n.type]))).join(' · ')}. Brak ścieżki w tym widoku nie wyklucza połączenia w bazie.</p>
          {target&&<div><h3>Ścieżka w badanym podgrafie</h3>{nodes.path.length?nodes.path.map((id,i)=><button className="outline" key={id}
            onClick={()=>edge(id)}>{i+1}. {relationNames[nodes.edges.find(x=>x.id===id)?.type||'']}</button>):<p>Brak ścieżki w zadanym limicie.</p>}</div>}
          <details><summary>Relacje i dowody</summary><div className="kg-edge-list">{nodes.edges.map(x=><button className="outline" key={x.id}
            onClick={()=>edge(x.id)}>{nodes.nodes.find(n=>n.id===x.a)?.name} {x.symmetric?'↔':'→'} {nodes.nodes.find(n=>n.id===x.b)?.name} · {relationNames[x.type]} · {x.quality}/100</button>)}</div></details>
        </>}
        </section><section className="panel kg-box"><h2>Inspektor</h2>
          {edgeId?<RelationDetails id={edgeId} select={select}/>:inspect?<EntityDetails id={inspect} edge={edge} add={id=>{setCompare(x=>[...new Set([...x,id])].slice(0,3));setTab('timeline');}}/>:
            <p className="empty">Wybierz encję albo relację.</p>}</section></div>}
    </>}
  </div>;
}

export function KnowledgeInsights({active}:{active:boolean}) {
  const view=read<{items:Insight[]}>(active?'/insights':'',30_000);
  return <div className="intel-pad kg-insights"><a className="outline" href={knowledgeHref()}><GitBranch size={13}/> Otwórz Knowledge Graph <ArrowRight size={13}/></a>
    {view.error?<p className="error">{view.error}</p>:view.data?.items.length?<ul>{view.data.items.slice(0,5).map(r=><li key={r.id}>
      <a href={knowledgeHref(r.id)}>{r.aName} ↔ {r.bName}</a>
      <small>{relationNames[r.type]} · {r.status} · {r.quality}/100</small><p>{r.reason}</p>
    </li>)}</ul>:<p className="empty">{view.data?'Oczekiwanie na zapisane relacje.':'Odczyt relacji…'}</p>}
  </div>;
}
function Trend({label,rows}:{
  label:string;rows:{time:number;value:number}[]
}) {
  const peak=Math.max(1,...rows.map(x=>x.value));
  return <div className="kg-trend"><h4>{label}</h4>
    {rows.length?<div aria-label={label}>{rows.slice(-14).map(r=><span key={r.time} title={formatDate(r.time)+' · '+number.format(r.value)}>
      <i style={{height:Math.max(3,100*r.value/peak)+'%'}}/><small>{number.format(r.value)}</small>
    </span>)}</div>:<p className="empty">Brak pomiarów.</p>}
  </div>;
}
export function KnowledgeOperations() {
  const stats=read<Operations>('/operations',20_000);
  const x=stats.data;
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  async function change(action:string,profile?:string) {
    setBusy(true);setMessage('');
    try {
      await api(root+'/control',undefined,{action,profile});
      setMessage('Zapisano dyspozycję.');
      stats.refresh();
    }catch(error){setMessage((error as Error).message);}
    finally{setBusy(false);}
  }
  if(!x)return <section className="panel kg-box"><h2><Activity size={16}/> Knowledge Engine</h2>
    <p className={stats.error?'error':''}>{stats.error||'Odczyt stanu workera…'}</p></section>;
  const latest=x.latest,sample=latest?.sample||x.summary?.sample,summary=latest?.summary||x.summary,progress=latest?.progress;
  const dayData=x.disk;
  const mem=latest?.guard.memory;
  const stat=sample?.memoryStat;
  const psiLevels=[['service','Usługa GlobalPulse'],['container','Kontener · korzeń cgroup'],['host','Host · /proc/pressure']] as const;
  const psiMetrics=[['memory','RAM'],['cpu','CPU'],['io','I/O']] as const;
  const events=sample?.memoryEvents;
  const delta=(distance:number)=>{
    const end=dayData.at(-1),start=end&&dayData.find(r=>r.day===end.day-distance);
    return end&&start?end.disk-start.disk:null;
  };
  const last=x.daily.at(-1);
  const week=delta(7),day=delta(1);
  const forecast=dayData.length>=8&&week!=null&&week>0&&sample?Math.max(0,Math.ceil((x.thresholds.limit-sample.disk.total)/week*7))+' dni':'Za mało pomiarów';
  const values=[
    ['Dane operacyjne',sample?mib(sample.disk.total)+' / '+mib(x.thresholds.limit):'—'],
    ['Limit efektywny / cel',mib(x.thresholds.limit)+' / '+mib(x.thresholds.target??x.thresholds.limit)],
    ['SQLite / WAL / SHM',sample?[sample.disk.sqlite,sample.disk.wal,sample.disk.shm].map(mib).join(' / '):'—'],
    ['Pozostałe pliki / indeksy',sample?mib(sample.disk.other)+' / '+mib(summary?.indexBytes??undefined):'—'],
    ['Wolne miejsce VPS',mib(sample?.disk.free)],['Zmiana od wczoraj / tygodnia',day==null&&week==null?'Za mało pomiarów':mib(day??undefined)+' / '+mib(week??undefined)],
    ['Prognoza według trendu tygodnia',forecast],
    ['Pamięć całej usługi · pomiar',mib(sample?.memoryCurrent)],
    ['MemoryHigh / MemoryMax · limity',mib(sample?.memoryHigh)+' / '+mib(sample?.memoryMax)],
    ['Szczyt cgroup',mib(sample?.memoryPeak)],
    ['RSS procesu / pamięć anonimowa cgroup',mib(sample?.rss)+' / '+mib(stat?.anon??undefined)],
    ['Szacowana pamięć robocza cgroup',mib(mem?.working)],
    ['Cache plików · aktywny / nieaktywny',mib(stat?.active_file??undefined)+' / '+mib(stat?.inactive_file??undefined)],
    ['Pamięć plikowa / pamięć jądra',mib(stat?.file??undefined)+' / '+mib(stat?.kernel??undefined)],
    ...psiLevels.flatMap(([scope,name])=>psiMetrics.map(([metric,label])=>{
      const reading=sample?.psi?.[scope]?.[metric];
      return ['PSI '+name+' · '+label+' · some 10 s / 300 s',reading?
        [reading.some,reading.some300].map(value=>value==null?'—':number.format(value)+'%').join(' / '):'—'];
    })),
    ['Zdarzenia cgroup · high / max / OOM / kill',events?['high','max','oom','oom_kill'].map(k=>events[k]??'—').join(' / '):'—'],
    ['Próg spowolnienia CPU',x.resourceLimits.slowCpu+'%'],
    ['Worker V8 · old / young',x.resourceLimits.worker.maxOldGenerationSizeMb+' / '+x.resourceLimits.worker.maxYoungGenerationSizeMb+' MiB'],
    ['Cache SQLite · aplikacja / worker',x.resourceLimits.mainCache+' / '+x.resourceLimits.workerCache+' MiB'],
    ['SQLite max / rezerwa',mib(x.thresholds.sqlite)+' / '+mib(x.thresholds.reserve)],
    ['Dysk · ostrzeżenie / optymalizacja / stop',[x.thresholds.warning,x.thresholds.optimization,x.thresholds.stop].map(mib).join(' / ')],
    ['Wolne VPS · minimum / skrócenie',[x.thresholds.minFree,x.thresholds.shorten].map(mib).join(' / ')],
    ['Retencja · wydarzenia / odczyty',x.retention.events+' / '+x.retention.observations+' dni'],
    ['Retencja · analizy / briefingi',x.retention.analyses+' / '+x.retention.briefings+' dni'],
    ['Limit wydarzeń',number.format(x.retention.eventLimit)],
    ['Zachowane notowania historyczne',latest?.olderQuotes?number.format(latest.olderQuotes.processed)+(latest.olderQuotes.done?' · zakończono':' · w toku'):'Oczekują'],
    ['Ostatnia partia',latest?.batchMs==null?'—':Math.round(latest.batchMs)+' ms'],
    ['Pamięć workera / RAM dostępny',mib(sample?.threadHeap)+' / '+mib(sample?.available)],['CPU / limit cgroup',sample?.cpuPercent==null?'—':sample.cpuPercent.toFixed(1)+'% / '+(sample.cpu==null?'—':(sample.cpu*100)+'%')],
    ['Load / opóźnienie event loop',sample?sample.load.toFixed(2)+' / '+sample.loopDelay.toFixed(0)+' ms':'—'],
    ['Storage Guard',latest?.guard.storage||'Pomiar w toku'],['Resource Guard',latest?.guard.resource||'Pomiar w toku'],
    ['Przyczyna · pamięć',mem?mem.reason+(mem.recovering?' · stabilizacja':''):'—'],
    ['Bieżąca pauza pamięci',mem?.pauseMs!=null?Math.floor(mem.pauseMs/1000)+' s':'—'],
    ['Ostatnie automatyczne wznowienie po pauzie RAM',formatDate(mem?.lastResume)],
    ['Kolejka / opóźnienie',sample?number.format(sample.queue)+' / '+Math.round(sample.lag/1000)+' s':'—'],
    ['Worker',x.error|| (x.settings.paused?'Wstrzymany':x.task?'Przetwarza partię':latest?.task||'Uruchamianie')],
    ['Rekonstrukcja',progress?(progress.phase>=3?'Zakończono':([7,30,90][progress.phase]+' dni w toku'))+' · '+number.format(progress.processed):'Oczekuje'],
    ['Konserwacja / odzyskano',latest?.maintenance?formatDate(latest.maintenance.at)+' / '+mib(latest.maintenance.recovered):'—'],
    ['Aktywne encje / odczyty',summary?number.format(summary.entities)+' / '+number.format(summary.observations):'—'],
    ['Udokumentowane / sporne',summary?number.format(summary.valuable)+' / '+number.format(summary.contested):'—'],
    ['Źródła o ustalonym pochodzeniu',summary?number.format(summary.sources):'—'],
    ['Nierozstrzygnięte dopasowania',summary?number.format(summary.unresolved):'—'],
    ['Próby przetworzenia dziś / odrzuceni kandydaci',last?number.format(last.processed)+' / '+number.format(last.rejected):'—'],
    ['Przepustowość / średni czas partii',last?number.format(Math.round(last.processed*1000/Math.max(1,last.elapsed_ms)))+'/s · '+Math.round(last.elapsed_ms/last.batches)+' ms':'—']
  ];
  return <section className="panel kg-box kg-ops"><div className="kg-heading"><h2><Database size={16}/> Knowledge Engine</h2><a href={knowledgeHref()}>Otwórz graf →</a></div>
    <p className="intel-note">{x.revision} · {x.release.slice(0,12)} · Algorytm {x.version} · Kontekst GPT-OSS {x.context?'włączony':'wyłączony'} · Podsumowanie {formatDate(summary?.at)}</p>
    <div className="intel-actions"><button disabled={busy} className="outline" onClick={()=>void change(x.settings.paused?'resume':'pause')}>{x.settings.paused?'Wznów':'Wstrzymaj'} analitykę</button>
      <label>Profil <select value={x.settings.profile} disabled={busy} onChange={e=>void change('profile',e.target.value)}>
        {Object.entries(x.profiles).map(([p,c])=><option key={p} value={p}>{p} · do {c.batch}</option>)}</select></label>
      <button disabled={busy} className="outline" onClick={()=>void change('maintenance')}>Konserwacja</button>
      <button disabled={busy} className="outline" onClick={()=>void change('report')}>Odśwież raport zasobów</button></div>
    {message&&<p role="status">{message}</p>}
    <dl className="kg-metrics">{values.map(([title,value])=><div key={title}><dt>{title}</dt><dd>{value}</dd></div>)}</dl>
    {summary?.diskBreakdown&&<details className="panel">
      <summary>Struktura SQLite · {stamp.format(summary.diskBreakdown.at)}</summary>
      <dl className="intel-chips">{Object.entries({
        events:'Zdarzenia',observations:'Obserwacje',entities:'Encje',relations:'Relacje',evidence:'Dowody',
        indexes:'Indeksy',statistics:'Statystyka',analyses:'Analizy AI',queues:'Kolejki',other:'Pozostałe'
      }).map(([id,label])=><div key={id}><dt>{label}</dt><dd>{mib(summary.diskBreakdown?.categories[id])}</dd></div>)}</dl>
    </details>}
    {summary?.usage&&<div className="intel-chips">{summary.usage.map(a=><span key={a.area}>SQLite · {a.area} {mib(a.bytes)}</span>)}
      <span>{summary.freePages} wolnych stron SQLite</span></div>}
    <div className="intel-chips">{summary?.counts.map(r=><span key={r.type}>{relationNames[r.type]||r.type} · {number.format(r.n)}</span>)}</div>
    <div className="kg-trends">
      <Trend label="Udokumentowane relacje" rows={dayData.map(d=>({time:d.day*86400000,value:d.valuable}))}/>
      <Trend label="Nowe relacje" rows={x.daily.map(d=>({time:d.day*86400000,value:d.added}))}/>
      <Trend label="Zaktualizowane relacje" rows={x.daily.map(d=>({time:d.day*86400000,value:d.updated}))}/>
      <Trend label="Podważone relacje" rows={x.daily.map(d=>({time:d.day*86400000,value:d.contested}))}/>
      <Trend label="Próby przetwarzania / s" rows={x.daily.map(d=>({time:d.day*86400000,value:Math.round(d.processed*1000/Math.max(1,d.elapsed_ms))}))}/>
      <Trend label="CPU procesu (%)" rows={dayData.filter(d=>d.cpu!=null).map(d=>({time:d.day*86400000,value:Math.max(0,Math.round(d.cpu!))}))}/>
      <Trend label="RSS procesu (MiB)" rows={dayData.map(d=>({time:d.day*86400000,value:Math.round(d.rss/1048576)}))}/>
      <Trend label="Dane operacyjne (MiB)" rows={dayData.map(d=>({time:d.day*86400000,value:Math.round(d.disk/1048576)}))}/>
    </div>
  </section>;
}
