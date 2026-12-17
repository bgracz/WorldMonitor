import {Fresh,TraceChart} from './readings';
import {SeriesList,EnergyOverview,SeriesProvider,Trade,Sanctions} from './series';
import {Masonry} from './masonry';
import { useEffect, useRef, useState, type FormEvent, type ReactNode, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, ArrowDown, ArrowUpRight, CircleAlert, Crosshair, Globe2, Layers3, LockKeyhole, LogOut, Radio, RefreshCw, Search, Signal, X, Maximize, Minimize, Settings2, Star, Anchor } from 'lucide-react';
import { api, categories, clock, day, number, palette, periods, sections, stamp, type Category, type Dashboard, type EventItem, type Market, type LiveMarket, type Freshness } from './model';
import { WorldMap } from './map';
import { CountryExplorer, DataExplorer, LiveNews, SourcesCenter } from './explorers';
import { dynamicLayers, presets, referenceGroup, saved, type Catalog, type Layer, type LayerCount, type View, type LayerData } from './layers';
import { LayerManager } from './layer-manager';
import { defaultPrefs, defaultMarkets, PanelControls, PanelHost, PreferencesMenu, readPreferences, regions, type PanelId, type Region } from './workspace';
import './style.css';
import { IntelligenceFeed } from './intelligence-feed';
import { knowledgeFromHash } from './knowledge';
import { resultFromHash } from './intelligence-data';
import { IntelligenceScreen, IntelEventButton, type IntelView } from './intelligence';
import './terminal.css';
import './live-visual.css';

const tabs={news:'Wiadomości',geo:'Geopolityka',natural:'Zjawiska',tech:'Technologia',cyber:'Cyber',energy:'Energia'};
type Feed=keyof typeof tabs;

function Brand() {
  return <div className="brand"><div className="brand-icon"><Activity size={21}/></div><div><strong>Global<span>Pulse</span></strong><small>GLOBAL INTELLIGENCE CENTER</small></div></div>;
}
function Login({onLogin}:{onLogin:()=>void}) {
  const [password,setPassword]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function submit(event:FormEvent) {
    event.preventDefault();
    setBusy(true);setError('');
    try {await api('/api/login',undefined,{password});onLogin();}
    catch(reason){setError((reason as Error).message);}
    finally{setBusy(false);}
  }
  return <main className="login-page"><form className="login panel" onSubmit={submit}>
    <Brand/><h1>Zaloguj się</h1>
    <label htmlFor="password">Hasło</label>
    <input id="password" type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" maxLength={256} required/>
    {error&&<p role="alert" className="error">{error}</p>}
    <button className="primary" disabled={busy}><LockKeyhole size={15}/>{busy?'Logowanie…':'Otwórz dashboard'}</button>
  </form></main>;
}
function useEvents(hours:number,cats:readonly string[],query:string,mode:'list'|'map',offset:number,revision:number,bbox='',publisher='',zoom=2,enabled=true,sort='new',section='') {
  const [result,setResult]=useState<{items:EventItem[];more:boolean}>({items:[],more:false});
  const [status,setStatus]=useState('loading');
  const filter=cats.join(',');
  useEffect(()=>{
    const controller=new AbortController();
    const params=new URLSearchParams({hours:String(hours),cat:filter,q:query,mode,offset:String(offset),bbox,publisher,zoom:String(zoom),sort,section});
    if (!enabled||(mode==='map'&&!filter)) {setResult({items:[],more:false});setStatus('');return;}
    const task=setTimeout(()=>{
      api<typeof result>('/api/events?'+params,controller.signal).then(data=>{
        setResult(data);setStatus('');
      }).catch(e=>{if(e.name!=='AbortError')setStatus(e.message);});
    },query?250:0);
    return ()=>{clearTimeout(task);controller.abort();};
  },[hours,filter,query,mode,offset,revision,bbox,publisher,zoom,enabled,sort,section]);
  return {...result,status};
}
function PanelTitle({icon,title,children}:{icon:ReactNode;title:string;children?:ReactNode}) {
  return <div className="panel-title"><h2>{icon}{title}</h2><div className="panel-actions">{children}<PanelControls/></div></div>;
}
function EventRows({items,status,onPick,names,compact=false}:{items:EventItem[];status:string;onPick:(e:EventItem)=>void;names:Record<string,string>;compact?:boolean}) {
  if (status==='loading') return <p className="empty">Pobieranie wydarzeń…</p>;
  if (status) return <p className="empty error">{status}</p>;
  if (!items.length) return <p className="empty">Brak wydarzeń dla wybranych filtrów.</p>;
  return <ul className={'events'+(compact?' compact':'')}>{items.map(e=>{
    const [label,color]=palette(e.cat);
    return <li key={e.key}><button className="event-main" onClick={()=>onPick(e)}>
      <span className="event-meta"><span style={{color}}><i style={{background:color}}/>{label}</span>{e.high===1&&<b className="high-label">Wysoki</b>}<time>{stamp.format(e.ts)}</time></span>
      <strong>{e.title}</strong>
      <span className="event-footer">{names[e.source]||e.source}{e.sourceCount>1?' · '+e.sourceCount+' źr.':''}{e.location?' · '+e.location:''}{e.detail?' · '+e.detail:''}{e.lat!==null&&<Crosshair size={12}/>}</span>
    </button><a className="event-link" href={e.url} target="_blank" rel="noopener noreferrer" aria-label="Otwórz oryginalne źródło"><ArrowUpRight size={14}/></a></li>;
  })}</ul>;
}
function Spark({history,change}:{history:Market['history'];change:number|null}) {
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const canvas=ref.current,ctx=canvas?.getContext('2d');
    if (!canvas||!ctx||history.length<2) return;
    const values=history.map(p=>p.value);
    const low=Math.min(...values),range=Math.max(...values)-low||1;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.strokeStyle=(change??0)>=0?'#62dcb9':'#ff8295';ctx.lineWidth=2;
    ctx.beginPath();
    values.forEach((v,i)=>{const x=2+i*(canvas.width-4)/(values.length-1),y=canvas.height-4-(v-low)/range*(canvas.height-8);if (i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});
    ctx.stroke();
  },[history,change]);
  return history.length>1 ? <canvas ref={ref} width={148} height={48} aria-label="Historia odczytów"/> : <small>Brak historii</small>;
}
const marketType=(symbol:string)=>{
  if (/^(BTC|ETH|SOL|XRP|ADA)\//.test(symbol)) return 'Kryptowaluty';
  if (/^[A-Z]{3}\/[A-Z]{3}$/.test(symbol)) return 'Waluty';
  if (/Brent|WTI|Henry Hub|złoto|srebro|miedź|pszenica/i.test(symbol)) return 'Surowce';
  if (/Obligacje/.test(symbol)) return 'Obligacje';
  if (/CPI|Bezrobocie|Produkcja|Fed Funds/.test(symbol)) return 'Makroekonomia';
  return 'Indeksy giełdowe';
};
function marketUnit(symbol:string){
  if(/Brent|WTI/.test(symbol))return 'USD/bbl · spot';
  if(/Henry Hub/.test(symbol))return 'USD/MMBtu · spot';
  if(/Miedź|Pszenica/.test(symbol))return 'USD/t · benchmark miesięczny';
  if(symbol.includes('/'))return symbol.split('/').at(-1)||'';
  if(/Obligacje|Fed Funds|Bezrobocie/.test(symbol))return '%';
  return 'pkt';
}
const energyBins=[[/Brent|WTI/,'Ropa naftowa'],[/Henry Hub/,'Gaz ziemny'],[/energii/,'Elektroenergetyka'],[/Miedź/,'Metale'],[/Pszenica/,'Surowce rolne']] as const;
function Markets({data,live=[],names,revision,energy=false,pins=defaultMarkets,onPins}:{data:Market[];live?:LiveMarket[];names:Record<string,string>;revision:number;energy?:boolean;pins?:string[];onPins?:(symbols:string[])=>void}) {
  const [selected,setSelected]=useState('');
  const [window,setWindow]=useState(90);
  const [series,setSeries]=useState<Market['history']>([]);
  const [all,setAll]=useState(false);
  const [query,setQuery]=useState('');
  useEffect(()=>{
    if (!selected) return;
    const controller=new AbortController();
    api<Market['history']>('/api/market?symbol='+encodeURIComponent(selected),controller.signal).then(setSeries).catch(()=>{});
    return ()=>controller.abort();
  },[selected,revision]);
  const rows=energy?data.filter(m=>/Brent|WTI|Henry Hub|energii|Miedź|Pszenica/.test(m.symbol)):data.filter(m=>m.symbol!=='Indeks Kp');
  const bySymbol=new Map(rows.map(x=>[x.symbol,x]));
  const chosen=[...new Set([...pins,...rows.map(x=>x.symbol)])].filter(x=>bySymbol.has(x)).slice(0,7);
  const primary=energy?rows:chosen.map(x=>bySymbol.get(x)!);
  const filtered=rows.filter(x=>x.symbol.toLowerCase().includes(query.toLowerCase()));
  const groups=[...new Set(filtered.map(x=>marketType(x.symbol)))];
  const chart=series.filter(x=>x.ts>=Date.now()-window*86400000);
  const periodChange=chart.length>1&&chart[0].value?(chart.at(-1)!.value/chart[0].value-1)*100:null;
  function changePin(symbol:string) {
    if (!onPins) return;
    if (pins.includes(symbol)) {
      const remaining=chosen.filter(x=>x!==symbol);
      const replacement=rows.find(x=>x.symbol!==symbol&&!remaining.includes(x.symbol));
      onPins(replacement?[...remaining,replacement.symbol]:remaining);
    } else onPins([symbol,...chosen.filter(x=>x!==symbol)].slice(0,7));
  }
  function row(m:Market,pin=false) {
    const quote=live.find(x=>x.symbol===m.symbol),tick=quote?.value!=null?quote:undefined;
    const state=tick?.freshness??m.freshness;
    return <div className="quote-row" key={m.symbol}><button type="button" className="quote-main" onClick={()=>{setSeries(m.history);setSelected(m.symbol);}}>
      <span className="quote-symbol"><strong>{m.symbol}</strong><small>{tick?.source??(names[m.source]||m.source)}</small>
      {state?.fetched&&<small>Pobrano {stamp.format(state.fetched)}</small>}</span>
      <span className="quote-num"><b key={tick?.ts??m.ts} className="reading-value">{number.format(tick?.value??m.value)}</b><small>{marketUnit(m.symbol)}</small></span>
      <span className="quote-spark"><Spark history={m.history} change={m.change}/><small className={(m.change??0)<0?'error':'positive'}>{m.change===null?'—':(m.change>=0?'+':'')+number.format(m.change)+'%'} · okresy</small></span>
      <span className="quote-date"><time dateTime={new Date(tick?.ts??m.ts).toISOString()}>{tick?.ts?stamp.format(tick.ts):new Date(m.ts).toISOString().slice(0,10)}</time><Fresh value={state} period={!tick}/></span>
    </button>{pin&&onPins&&<button aria-label={(pins.includes(m.symbol)?'Odepnij ':'Przypnij ')+m.symbol}
      aria-pressed={pins.includes(m.symbol)} className="quote-pin" onClick={()=>changePin(m.symbol)}><Star size={14}/></button>}</div>;
  }
  return <section className="panel markets" id={energy?'energia':'rynki'}>
    <PanelTitle icon={<Signal size={16}/>} title={energy?'Energia i surowce':'Monitor gospodarczy'}><span className="muted small">{energy?"Spot i benchmarki":"Ostatnia transakcja / zamknięcie"}</span></PanelTitle>
    {energy&&<EnergyOverview/>}
    <details className="dx"><summary>{energy?"Energy Intelligence":"Eurostat · gospodarka"}</summary><SeriesList domain={energy?"energy":"economy"}/></details>
    {!rows.length&&<p className="empty">Brak dostępnych odczytów.</p>}
    {selected&&<div className="market-chart"><strong>{selected}</strong><div className="segments">
      {[30,90,365,730].map(x=><button key={x} className={x===window?'active':''} onClick={()=>setWindow(x)}>{x} dni</button>)}
      <button onClick={()=>setSelected('')} aria-label="Zamknij wykres"><X size={14}/></button></div>
      <TraceChart rows={chart} unit={marketUnit(selected)} label={selected}/><small>{chart.length} odczytów{periodChange===null?'':' · Zmiana w okresie '+number.format(periodChange)+'%'}</small></div>}
    <div className="quote-list" aria-label={energy?'Ceny energii i surowców':'Siedem instrumentów'}>{energy?energyBins.map(([rule,title])=>{const list=rows.filter(m=>rule.test(m.symbol));return list.length>0&&<section key={title} className="energy-band"><h3>{title}</h3>{list.map(m=>row(m))}</section>}):primary.map(m=>row(m))}</div>
    {!energy&&rows.length>0&&<div className="quote-expanded">
      <button className="outline" aria-expanded={all} onClick={()=>setAll(!all)}>{all?'Zwiń listę':'Pokaż wszystkie instrumenty ('+rows.length+')'}</button>
      {all&&<><label className="search"><Search size={14}/><input aria-label="Szukaj instrumentu" placeholder="Szukaj instrumentu…" value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <div className="quote-scroll">{groups.map(group=><section key={group}><h3>{group}</h3>{filtered.filter(x=>marketType(x.symbol)===group).map(m=>row(m,true))}</section>)}
        {!groups.length&&<p className="empty">Brak pasujących instrumentów.</p>}</div></>}
    </div>}
  </section>;
}
type NgaCoverage={asOf:number|null;stale:boolean;known:boolean;credit:string;transport:string|null;undated:number;error:string|null;
  radiusKm:number;routes:Record<string,{title:string;ts:number;url:string}[]|null>};
type BottleneckReport={latest:string|null;previous:string|null;source:string;url:string;received:number|null;error:string|null;stale:boolean;
  nga?:NgaCoverage;ais?:Array<{label:string;status:string;at:number|null;mode:string|null}>;freight?:Array<{id:string;at:number|null;freshness:Freshness;error:string|null}>;
  items:Array<{id:string;title:string;lat:number;lon:number;value:number|null;average:number|null;previousAverage:number|null;change:number|null;transport:string|null}>};
type Maritime={rows?:Array<Omit<NonNullable<LayerData['snapshots']>[number],'lat'|'lon'>&{lat:number|null;lon:number|null}>;
  at:number|null;total?:number;aggregate?:number|null;signal?:string|null;freshness:Freshness;history?:Market['history'];
  nga?:NgaCoverage;providers?:Array<{id:string;label:string;at:number|null;fetched:number|null;status:string;url:string;credit:string;license:string;mode:string|null;coverage:{name:string;count:number}[];samples:{title:string;ts:number;value:number;stale:boolean}[]}>;
  indices?:Array<{id:string;symbol:string;unit:string;credit:string;adjustment:string;at:number|null;value:number|null;change:number|null;signal?:string|null;history:Market['history'];freshness:Freshness;error:string|null}>};
const freightNumber=new Intl.NumberFormat('pl-PL',{maximumFractionDigits:3});
const supplyViews=[
  ['bottlenecks','Wąskie gardła','IMF PortWatch'],['bottleneck-status','Status źródeł','IMF PortWatch'],
  ['port-activity','Porty','IMF PortWatch'],['chokepoints','Cieśniny i kanały','IMF PortWatch'],
  ['disruptions','Zakłócenia','IMF PortWatch'],['navigation-warnings','Ostrzeżenia','NGA'],
  ['freight','Fracht','FRED'],['ais','Ruch AIS','Próbkowanie AIS']
];
function MaritimePanel({revision,show}:{revision:number;show:(point:[number,number],name:string,layer:string)=>void}) {
  const [layer,setLayer]=useState('bottlenecks');
  const [data,setData]=useState<Maritime>();
  const [bottlenecks,setBottlenecks]=useState<BottleneckReport>();
  const [query,setQuery]=useState('');
  const [selected,select]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    const params=new URLSearchParams({q:query,key:selected});
    const isBottleneck=layer==='bottlenecks'||layer==='bottleneck-status';
    const url='/api/maritime/'+layer+'?'+params;
    const timer=setTimeout(()=>{
      const reading=isBottleneck?api<BottleneckReport>(url,controller.signal).then(setBottlenecks)
        :api<Maritime>(url,controller.signal).then(setData);
      reading.then(()=>setError('')).catch(e=>{if(e.name!=='AbortError')setError(e.message);});
    },query?230:0);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[layer,revision,query,selected]);
  const list=(data?.rows||[]).filter(x=>layer!=='ais'||x.title.toLowerCase().includes(query.toLowerCase()));
  const traffic=['port-activity','chokepoints'].includes(layer);
  const unit=layer==='port-activity'?'zawinięć':'przejść';
  const max=list.reduce((n,x)=>Math.max(n,x.value),1);
  const picked=list.find(x=>x.key===selected);
  const points=data?.history||[];
  const dayChange=(days:number)=>{const prior=points.find(p=>p.ts===(data?.at??0)-days*86400000);
    return picked&&prior?number.format(picked.value-prior.value):'—';};
  const isBottleneck=layer==='bottlenecks'||layer==='bottleneck-status';
  const display=(value:number|null)=>value===null?'brak danych':number.format(value);
  const nga=isBottleneck?bottlenecks?.nga:data?.nga;
  const ngaStatus=nga?.asOf?'Stan na '+stamp.format(nga.asOf)+(nga.stale?' · nieaktualne':''):'brak danych';
  const warningLink='https://msi.nga.mil/NavWarnings';

  return <section className="panel maritime-panel"><PanelTitle icon={<Anchor size={15}/>} title="Łańcuch dostaw"><span className="small muted">{supplyViews.find(x=>x[0]===layer)?.[2]}</span></PanelTitle>
    <div className="supply-tabs" aria-label="Zakres łańcucha dostaw">{supplyViews.map(([id,label])=><button key={id}
      className={layer===id?'active':''} aria-pressed={layer===id} onClick={()=>{if(layer===id)return;setData(undefined);setError('');select('');setQuery('');setLayer(id);}}>{label}</button>)}</div>
    {isBottleneck&&<div className="supply-freight" aria-label="Dane PortWatch">
      <div className="maritime-meta">
        <a href={bottlenecks?.url||'https://portwatch.imf.org/'} target="_blank" rel="noopener noreferrer">{bottlenecks?.source||'IMF PortWatch'}</a>
        <span>{bottlenecks?.stale?'Nieaktualne':bottlenecks?.latest?'Dane do '+bottlenecks.latest:'brak danych'}</span>
      </div>
      {bottlenecks?.error&&<p role="status">{bottlenecks.error} · ostatni zapis {bottlenecks.latest||'brak danych'}</p>}
      <p className="small muted"><a href={warningLink} target="_blank" rel="noopener noreferrer">NGA</a> · {ngaStatus}
        {nga?.transport?' · '+nga.transport:''}{nga?.error?' · '+nga.error:''}
        {nga?.known&&layer==='bottlenecks'?' · punkty w promieniu '+nga.radiusKm+' km od punktu PortWatch':''}</p>
      {layer==='bottleneck-status'&&!!nga?.undated&&<p className="small muted">{nga.undated} ostrzeżeń bez daty wydania w biuletynach. Pominięto je.</p>}

      {layer==='bottleneck-status'?<><p>PortWatch REST · {bottlenecks?.received?'ostatni odczyt '+stamp.format(bottlenecks.received):'brak danych'}.
        Eksport dobowy ArcGIS Hub · dostępność niepotwierdzona.</p>
        {bottlenecks?.ais?.map(x=><p key={x.label}>AIS {x.label}{x.mode?' '+x.mode:''} · {x.status}
          {x.at?' · '+stamp.format(x.at):''}</p>)}
        {bottlenecks?.freight?.map(x=><p key={x.id}>FRED {x.id} · {x.freshness.state}
          {x.at?' · okres '+new Date(x.at).toISOString().slice(0,7):' · brak danych'}
          {x.freshness.fetched?' · pobrano '+stamp.format(x.freshness.fetched):''}{x.error?' · '+x.error:''}</p>)}</>:bottlenecks?.items.map(row=><div key={row.id} className="port-row supply-bottleneck-row">
        <div className="supply-row-body">
          <strong>{row.title}</strong>
          <div>{display(row.value)} {row.value!==null?'tranzytów':''} · {bottlenecks.latest||'brak daty'}</div>
          <div>Śr. 7 dni {display(row.average)} · rok do roku {row.change===null?'brak danych':display(row.change)+'%'}</div>
          <div className="muted">Okres odniesienia do {bottlenecks.previous||'brak daty'} · {row.transport||'IMF PortWatch'}</div>
          <div className="supply-nga">
            {nga?.routes[row.id]?.length?nga.routes[row.id]?.map(warning=><a key={warning.title} href={warning.url} target="_blank" rel="noopener noreferrer">
              {warning.title} · {stamp.format(warning.ts)}{nga.stale?' · nieaktualne':''}
            </a>):<span className="muted">{nga?.known?'NGA · brak przypisanych punktów':'NGA · brak danych'}</span>}
          </div>
        </div>
        <button className="outline supply-map-button" aria-label={'Pokaż na mapie · '+row.title}
          onClick={()=>show([row.lat,row.lon],row.title,'chokepoints')}>Mapa</button>
      </div>)}
      {!bottlenecks&&!error&&<p className="empty">Pobieranie odczytów…</p>}
    </div>}
    {!isBottleneck&&layer!=='freight'&&<><div className="filter"><label className="search"><Search size={14}/><input aria-label="Filtr danych morskich" placeholder="Filtruj bieżącą listę…" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
      <div className="maritime-meta"><span>{layer==='ais'?'Próbka siatki 0,1°':traffic?'Doba raportowa UTC':'Aktualizacja'} {data?.at?
        (traffic?new Date(data.at).toISOString().slice(0,10):stamp.format(data.at)):'—'}</span><Fresh value={data?.freshness} period={traffic}/></div></>}
    {layer==='navigation-warnings'&&<p className="small muted supply-warning-credit"><a href={warningLink} target="_blank" rel="noopener noreferrer">
      {nga?.credit||'National Geospatial-Intelligence Agency'}</a> · {ngaStatus}{nga?.error?' · '+nga.error:''}</p>}
    {error&&<p className="empty error" role="status">{error}</p>}
    {layer==='ais'&&data?.providers&&<details className="supply-freight" open><summary>Źródła i pokrycie próbki</summary>
      {data.providers.map(p=><div className="maritime-meta" key={p.id}><div>
        <a href={p.url} target="_blank" rel="noopener noreferrer">{p.label}{p.mode?' '+p.mode:''}</a>
        <div>{p.coverage.map(area=>area.name+(area.count?' · '+area.count:'')).join(', ')}</div>
        <small><a href={p.license} target="_blank" rel="noopener noreferrer">{p.credit}</a> · agregacja GlobalPulse</small>
        {p.samples.length>0&&<div className="supply-ais-history">{p.samples.map(sample=><div key={sample.title}>
          {sample.title} · {number.format(sample.value)} · {stamp.format(sample.ts)}{sample.stale?' · nieaktualne':''}
        </div>)}</div>}
      </div><span>{p.status}{p.at?' · '+stamp.format(p.at):p.fetched?' · pobrano '+stamp.format(p.fetched):''}</span></div>)}
    </details>}
    {traffic&&data?.aggregate!=null&&<div className="supply-total"><b>{number.format(data.aggregate)}</b> {unit} · {data.total} {layer==='port-activity'?'portów w zbiorze':'punktów tranzytu'}</div>}
    {picked&&traffic&&<div className="maritime-detail"><strong>{picked.title}</strong><TraceChart rows={points} unit={unit} label={picked.title}/>
      <small>Δ 1 dzień {dayChange(1)} · Δ 7 dni {dayChange(7)}{data?.signal&&' · Aktywna anomalia statystyczna'}</small></div>}
    {!isBottleneck&&(layer==='freight'?<div className="supply-freight"><p className="small muted">Miesięczne indeksy USA. Stawki kontenerowe dla konkretnych tras nie są tu raportowane.</p>
      {data?.indices?.map(x=><details key={x.id} open><summary><strong>{x.symbol}</strong> <b>{x.value===null?'brak danych':freightNumber.format(x.value)}</b></summary>
        <div className="maritime-meta"><span>{x.at?new Date(x.at).toISOString().slice(0,7):'brak danych'} · {x.unit} · {x.adjustment}</span><Fresh value={x.freshness} period/></div>
        {x.error&&<p role="status">{x.error}{x.at?' · ostatni zapis':''}</p>}
        {x.history.length>0&&<TraceChart rows={x.history} unit="pkt" label={x.symbol}/>}
        <small>Δ miesiąc {x.change==null?'brak danych':freightNumber.format(x.change)+' pkt'}{x.signal&&' · Aktywna anomalia statystyczna'} · <a href={'https://fred.stlouisfed.org/series/'+x.id} target="_blank" rel="noopener noreferrer">{x.credit}</a></small>
      </details>)}
      {!data&&!error&&<p className="empty">Pobieranie odczytów…</p>}
    </div>:<div className="maritime-scroll">{list.map(x=><div className="port-row" key={x.key||x.title}>
      <div className="supply-row-body"><strong>{x.title}</strong><small title={x.detail}>{x.detail}</small>
      {traffic&&<meter min={0} max={max} value={x.value} aria-label="Ruch względem lidera listy"/>}</div>
      {(traffic||layer==='ais')&&<b>{number.format(x.value)}</b>}
      {x.lat!=null&&x.lon!=null&&<button className="outline supply-map-button" aria-label={'Pokaż na mapie · '+x.title}
        onClick={()=>{select(x.key||'');show([x.lat!,x.lon!],x.title,layer==='disruptions'?'maritime':layer);}}>Mapa</button>}
      <a aria-label="Źródło odczytu" href={x.url} target="_blank" rel="noopener noreferrer"><ArrowUpRight size={13}/></a>
    </div>)}{!list.length&&<p className="empty">{error?'Odczyt chwilowo niedostępny.':
      data?.freshness.state==='błąd źródła'?'Błąd źródła. Brak zachowanego odczytu.':
      data?'Brak odczytów dla tego filtra.':'Pobieranie odczytów…'}</p>}</div>)}
  </section>;
}
function ActivityPanel({data}:{data:Dashboard|null}) {
  const [window,setWindow]=useState<'24'|'7'|'30'>('24');
  const now=new Date();
  const floor=Math.floor(now.getTime()/3_600_000);
  const history=window==='24'?Array.from({length:24},(_,i)=>{
    const hour=floor-23+i;
    return {n:data?.hourly.find(row=>row.hour===hour)?.n??0,label:clock.format(hour*3_600_000)};
  }):(data?.daily||[]).slice(-Number(window)).map(x=>({n:x.n,label:new Date(x.day*86_400_000).toISOString().slice(0,10)}));
  const max=Math.max(1,...history.map(x=>x.n));
  const diff=data?data.counts.n-data.previous:0;
  return <section className="panel activity" id="aktywnosc">
    <PanelTitle icon={<Activity size={17}/>} title="Aktywność globalna"><div className="segments">{(['24','7','30'] as const).map(x=><button key={x} className={x===window?'active':''} onClick={()=>setWindow(x)}>{x}{x==='24'?' h':' dni'}</button>)}</div></PanelTitle>
    <div className="analytics">
      <div><div className="analytics-total"><strong>{data?number.format(data.counts.n):'—'}</strong><span>ostatnie 24 h</span><em className={diff>=0?'positive':'error'}>{diff>=0?'+':''}{number.format(diff)} vs poprzednie 24 h</em></div>
      {window!=='24'&&history.length<Number(window)?<p className="empty">Historia obejmuje {history.length} dni z zapisanymi zdarzeniami.</p>:null}
      <div className="bars" aria-label="Liczba zdarzeń według czasu">{history.map((bin,i)=><div key={i} title={bin.label+' · '+bin.n} style={{height:Math.max(bin.n?5:1,bin.n/max*100)+'%'}}/>)}</div>
      <div className="axis"><span>{history[0]?.label||'—'}</span><span>{history.at(-1)?.label||'—'}</span></div></div>
      <div className="breakdown"><h3>Kategorie · 24 h</h3>{data?.categories.slice(0,5).map(x=><div key={x.cat}><i style={{background:palette(x.cat)[1]}}/><span>{palette(x.cat)[0]}</span><b>{x.n}</b></div>)}
      <h3>Najwięcej zdarzeń wg lokalizacji</h3>{data?.regions.length?data.regions.slice(0,3).map(x=><div key={x.location}><span>{x.location}</span><b>{x.n}</b></div>):<small>Brak danych regionalnych.</small>}</div>
    </div>
  </section>;
}
function DashboardView({onLogout}:{onLogout:()=>void}) {
  const [intelView,setIntelView]=useState<IntelView|null>(null);
  const [intelSelection,setIntelSelection]=useState('');
  function clearResultHash() {
    if(resultFromHash(window.location.hash)||knowledgeFromHash(window.location.hash)!==null)history.replaceState(null,'',window.location.pathname+window.location.search);
  }
  function navigateIntel(view:IntelView,id='') {
    clearResultHash();
    setSettings(false);setFull(false);setLayerOpen(false);setIntelSelection(id);setIntelView(view);
    window.scrollTo({top:0});
  }
  useEffect(()=>{
    const sync=()=>{
      const knowledge=knowledgeFromHash(window.location.hash);
      const selection=resultFromHash(window.location.hash);
      if(knowledge!==null){
        setSettings(false);setFull(false);setLayerOpen(false);setIntelSelection(knowledge);setIntelView('knowledge');
        window.scrollTo({top:0});
      } else if(selection){
        setSettings(false);setFull(false);setLayerOpen(false);setIntelSelection(selection);setIntelView('intelligence');
        window.scrollTo({top:0});
      } else {
        setIntelSelection(old=>/^(document|connection):/.test(old)?'':old);
      }
    };
    sync();
    window.addEventListener('hashchange',sync);
    return ()=>window.removeEventListener('hashchange',sync);
  },[]);
  async function intelMap(key:string) {
    try {
      const row=await api<EventItem|null>('/api/intelligence/map-event/'+encodeURIComponent(key));
      if(!row||row.lat===null) {setNotice('Źródłowy punkt nie jest dostępny na mapie.');return;}
      clearResultHash();setIntelView(null);pick(row,true);
      setTimeout(()=>document.getElementById('mapa')?.scrollIntoView(),40);
    }catch(e){setNotice((e as Error).message);}
  }
  const [now,setNow]=useState(Date.now);
  const [data,setData]=useState<Dashboard|null>(null);
  const [notice,setNotice]=useState('');
  const [revision,setRevision]=useState(0);
  const [hours,setHours]=useState(24);
  const [prefs,setPrefs]=useState(readPreferences);
  const [settings,setSettings]=useState(false);
  const [custom,setCustom]=useState<string[]>(()=>saved('gp-custom-preset',[]));
  const [activePreset,setActivePreset]=useState(()=>readPreferences().preset);
  const [enabled,setEnabled]=useState<string[]>(()=>{
    const preset=readPreferences().preset;
    const previous=saved<string[]>('gp-layers',[]);
    const priorDefaults=['earthquake','fire','flood','advisory','ports'];
    const inherited=previous.length&&previous.join(',')!==priorDefaults.join(',')?previous:undefined;
    return saved('gp-layers-v16',inherited||(preset==='Custom'?saved('gp-custom-preset',[]):presets[preset]||presets['Global Overview']));
  });
  const [favorites,setFavorites]=useState<string[]>(()=>saved('gp-layer-favorites',[]));
  const [opacity,setOpacity]=useState<Record<string,number>>(()=>saved('gp-layer-opacity',{}));
  const [mapRegion,setMapRegion]=useState<Region>(()=>readPreferences().region);
  const [streamSort,setStreamSort]=useState('new');
  const [catalog,setCatalog]=useState<Catalog|null>(null);
  const [layerCounts,setLayerCounts]=useState<LayerCount[]>([]);
  const [layerOpen,setLayerOpen]=useState(false);
  const [full,setFull]=useState(false);
  const [view,setView]=useState<View|null>(null);
  const [country,setCountry]=useState('');
  const [explorer,setExplorer]=useState(false);
  const [startCountry,setStartCountry]=useState('');
  const [publisher,setPublisher]=useState('');
  const [placeQuery,setPlaceQuery]=useState('');
  const [places,setPlaces]=useState<{name:string;country:string;point:[number,number]}[]>([]);
  const [target,setTarget]=useState<{point:[number,number];label:string;zoom?:number}|null>(()=>({...regions[mapRegion],label:mapRegion}));
  const [feedPage,setFeedPage]=useState(0);
  const [feed,setFeed]=useState<Feed>('news');
  const [feedCat,setFeedCat]=useState('');
  const [feedQuery,setFeedQuery]=useState('');
  const [timelineCat,setTimelineCat]=useState('');
  const [timelineQuery,setTimelineQuery]=useState('');
  const [page,setPage]=useState(0);
  const [selected,setSelected]=useState<EventItem|null>(null);
  const [focus,setFocus]=useState(0);
  const [pending,setPending]=useState(false);
  const layerList=useMemo<Layer[]>(()=>[...dynamicLayers,...(catalog?.layers||[]).map(l=>({...l,group:referenceGroup(l),kind:'static' as const}))],[catalog]);
  const activeLayers=layerList.filter(x=>enabled.includes(x.id)&&(x.count??layerCounts.find(y=>y.id===x.id)?.n??0)>0);
  const visible=(id:PanelId)=>!prefs.hidden.includes(id)&&!prefs.closed.includes(id);

  const overlayLayers=useMemo(()=>layerList.filter(x=>enabled.includes(x.id)&&x.kind!=='event'),[enabled,layerList]);
  const spatial=enabled.filter(id=>dynamicLayers.some(x=>x.id===id&&x.kind==='event'));
  const map=useEvents(hours,spatial,'','map',0,revision,view?.bbox,'',view?.zoom);
  const stream=useEvents(hours,feedCat?[feedCat]:sections[feed],feedQuery,'list',feedPage*50,revision,'',publisher,2,visible('monitor'),streamSort,feed);
  const timeline=useEvents(hours,timelineCat?[timelineCat]:[] ,timelineQuery,'list',page*50,revision,'','',2,visible('timeline'));
  const names=Object.fromEntries((data?.status||[]).map(s=>[s.id,s.name]));
  const good=data?.status.filter(s=>s.state==='ok').length;
  const last=Math.max(0,...(data?.status||[]).map(s=>s.last||0));
  const chips=[['Wydarzenia · 24 h',data?.counts.n],['Wysoki priorytet',data?.counts.high],['Aktywne źródła',good]];
  useEffect(()=>{
    const controller=new AbortController();
    const load=()=>api<Dashboard>('/api/dashboard',controller.signal).then(setData).catch(e=>{if(e.name!=='AbortError')setNotice(e.message);});
    void load();
    const timer=setInterval(()=>{if(!document.hidden){void load();setRevision(x=>x+1);}},30_000);
    const time=setInterval(()=>setNow(Date.now()),10_000);
    return ()=>{controller.abort();clearInterval(timer);clearInterval(time);};
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    api<Catalog>('/api/catalog',controller.signal).then(setCatalog).catch(()=>{});
    return ()=>controller.abort();
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    api<LayerCount[]>('/api/layer-counts?hours='+hours,controller.signal).then(setLayerCounts).catch(()=>{});
    return ()=>controller.abort();
  },[hours,revision]);
  useEffect(()=>{localStorage.setItem('gp-layers-v16',JSON.stringify(enabled));},[enabled]);
  useEffect(()=>{localStorage.setItem('gp-workspace',JSON.stringify(prefs));},[prefs]);
  useEffect(()=>{localStorage.setItem('gp-custom-preset',JSON.stringify(custom));},[custom]);
  useEffect(()=>{localStorage.setItem('gp-layer-favorites',JSON.stringify(favorites));},[favorites]);
  useEffect(()=>{localStorage.setItem('gp-layer-opacity',JSON.stringify(opacity));},[opacity]);
  useEffect(()=>{
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      if(placeQuery.trim().length<2) {setPlaces([]);return;}
      api<typeof places>('/api/places?q='+encodeURIComponent(placeQuery),controller.signal).then(setPlaces).catch(()=>{});
    },220);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[placeQuery]);
  useEffect(()=>{
    if (!full&&!layerOpen&&!settings) return;
    const close=(e:KeyboardEvent)=>{
      if(e.key!=='Escape') return;
      if(settings)setSettings(false);
      else if(layerOpen)setLayerOpen(false);
      else setFull(false);
    };
    document.addEventListener('keydown',close);
    return ()=>document.removeEventListener('keydown',close);
  },[full,layerOpen,settings]);
  const refreshStatus=()=>api<Dashboard>('/api/dashboard').then(setData).catch(e=>setNotice(e.message));
  function explore(code:string) {
    clearResultHash();setIntelView(null);setStartCountry(code);setExplorer(true);setFull(false);
    setTimeout(()=>document.getElementById('dane')?.scrollIntoView({behavior:'smooth'}),30);
  }
  function setRegion(region:Region) {
    setMapRegion(region);setTarget({...regions[region],label:region});
  }
  function preset(name:string) {
    setActivePreset(name);setEnabled(name==='Custom'?custom:presets[name]||[]);
  }
  function manualLayers(ids:string[]) {
    setActivePreset('');setEnabled(ids);
  }
  function savePreset() {setCustom([...enabled]);setActivePreset('Custom');}
  function movePanel(from:PanelId,to:PanelId) {
    setPrefs(old=>{
      const order=[...old.order],start=order.indexOf(from),end=order.indexOf(to);
      order.splice(start,1);order.splice(end,0,from);
      return {...old,order};
    });
  }
  function showPoint(point:[number,number],name:string,zoom=5) {
    setTarget({point,label:name,zoom});document.getElementById('mapa')?.scrollIntoView({behavior:'smooth'});
  }
  function pick(item:EventItem,scroll=false) {
    setCountry('');setSelected(item);
    if (scroll) {
      if (item.lat!==null) {
        setEnabled(old=>old.includes(item.cat)?old:[...old,item.cat]);
        setFocus(x=>x+1);
      }
      document.getElementById('mapa')?.scrollIntoView({behavior:'smooth'});
    }
  }
  function period(value:number){setHours(value);setPage(0);setFeedPage(0);setSelected(null);}
  async function refresh() {
    setPending(true);
    try {
      await api('/api/refresh',undefined,{});
      setData(d=>d?{...d,lastManual:Date.now(),busy:true}:d);
      setRevision(x=>x+1);
      window.dispatchEvent(new Event('globalpulse:refresh'));
      setNotice('Zlecono synchronizację źródeł.');
    } catch (e) {setNotice((e as Error).message);}
    finally {setPending(false);}
  }
  async function logout() {
    try {await api('/api/logout',undefined,{});onLogout();}
    catch(e){setNotice((e as Error).message);}
  }
  const allPanels:Record<PanelId,ReactNode>={
    trade:<Trade/>,sanctions:<Sanctions/>,
    monitor:(<section className="panel monitor" id="monitor">
          <PanelTitle icon={<Radio size={17}/>} title="Strumień wydarzeń"><span className="small muted">{periods.find(([n])=>n===hours)?.[1]}</span></PanelTitle>
          <div className="tabs" aria-label="Rodzaj informacji">{Object.entries(tabs).map(([id,label])=><button key={id} className={id===feed?'active':''} onClick={()=>{setFeed(id as Feed);setFeedCat('');setFeedPage(0);}}>{label}</button>)}</div>
          <div className="filter"><label className="search"><Search size={15}/><input aria-label="Szukaj w strumieniu" placeholder="Szukaj wiadomości…" value={feedQuery} onChange={e=>{setFeedQuery(e.target.value);setFeedPage(0);}}/></label>
            <select value={feedCat} onChange={e=>{setFeedCat(e.target.value);setFeedPage(0);}} aria-label="Kategoria strumienia"><option value="">Wszystkie</option>{sections[feed].map(x=><option key={x} value={x}>{palette(x as Category)[0]}</option>)}</select></div>
          <div className="feed-country"><select aria-label="Kraj wydawcy" value={publisher} onChange={e=>{setPublisher(e.target.value);setFeedPage(0);}}><option value="">Wszystkie kraje wydawców</option>{catalog?.countries.map(x=><option key={x.code} value={x.code}>{x.name}</option>)}</select><select aria-label="Sortuj strumień" value={streamSort} onChange={e=>{setStreamSort(e.target.value);setFeedPage(0);}}><option value="new">Najnowsze</option><option value="priority">Priorytet</option><option value="old">Najstarsze</option></select></div>
          <div className="monitor-scroll"><EventRows {...stream} onPick={e=>pick(e,true)} names={names} compact/></div>
          <div className="pager"><button disabled={!feedPage} onClick={()=>setFeedPage(x=>x-1)}>Wstecz</button><span>Strona {feedPage+1}</span><button disabled={!stream.more} onClick={()=>setFeedPage(x=>x+1)}>Dalej</button></div>
        </section>),
    timeline:(<section className="panel timeline" id="os">
          <PanelTitle icon={<ArrowDown size={17}/>} title="Oś czasu"><div className="segments" aria-label="Okres osi czasu">{periods.map(([n,label])=><button key={n} className={hours===n?'active':''} onClick={()=>period(n)}>{label}</button>)}</div></PanelTitle>
          <div className="filter"><label className="search"><Search size={15}/><input aria-label="Szukaj na osi czasu" placeholder="Szukaj na osi czasu…" value={timelineQuery} onChange={e=>{setTimelineQuery(e.target.value);setPage(0);}}/></label>
          <select aria-label="Kategoria osi czasu" value={timelineCat} onChange={e=>{setTimelineCat(e.target.value);setPage(0);}}><option value="">Wszystkie kategorie</option>{Object.entries(categories).map(([x,[label]])=><option key={x} value={x}>{label}</option>)}</select></div>
          <div className="timeline-scroll"><EventRows {...timeline} names={names} onPick={e=>pick(e,true)}/></div>
          {(page>0||timeline.more)&&<div className="pager"><button disabled={page===0} onClick={()=>setPage(x=>x-1)}>Wstecz</button><span>Strona {page+1}</span><button disabled={!timeline.more} onClick={()=>setPage(x=>x+1)}>Dalej</button></div>}
        </section>),
    markets:<Markets revision={revision} data={data?.markets||[]} live={data?.liveMarkets} names={names} pins={prefs.markets} onPins={markets=>setPrefs(old=>({...old,markets}))}/>,
    maritime:<MaritimePanel revision={revision} show={(point,name,layer)=>{setEnabled(old=>old.includes(layer)?old:[...old,layer]);showPoint(point,name);}}/>,
    activity:<ActivityPanel data={data}/>,
    energy:<Markets revision={revision} data={data?.markets||[]} names={names} energy/>,
    live:<LiveNews/>,
    intelligence:<IntelligenceFeed visible={!intelView} onAnalyst={()=>navigateIntel('analyst')}
      onResults={()=>navigateIntel('intelligence')} onCountry={code=>{
        clearResultHash();setIntelView(null);setSelected(null);setCountry(code);
        setTimeout(()=>document.getElementById('mapa')?.scrollIntoView({behavior:'smooth'}),30);
      }}/>,

    sources:<SourcesCenter sources={data?.status||[]} catalog={catalog} revision={revision} onChange={refreshStatus}/>
  };
  const shownPanels=prefs.order.filter(id=>!prefs.hidden.includes(id));
  const leadingFeed=shownPanels[0]==='intelligence';
  const pagePanels=leadingFeed?shownPanels.slice(1):shownPanels;
  const panel=(id:PanelId)=><PanelHost key={id} id={id} closed={prefs.closed.includes(id)} onDrop={movePanel}
    toggle={()=>setPrefs(old=>({...old,closed:old.closed.includes(id)?old.closed.filter(x=>x!==id):[...old.closed,id]}))}>{allPanels[id]}</PanelHost>;
  return <div className={'terminal density-'+prefs.density.toLowerCase()}>
    <header className="top"><div className="top-inner"><Brand/><nav aria-label="Sekcje dashboardu"><a href="#mapa" onClick={()=>setIntelView(null)}>Mapa</a><a href="#rynki" onClick={()=>setIntelView(null)}>Rynki</a><a href="#os" onClick={()=>setIntelView(null)}>Oś czasu</a><button onClick={()=>explore('')}>Dane</button><a href="#zrodla">Źródła</a><button onClick={()=>navigateIntel('intelligence')}>AI</button></nav>
      <div className="header-controls"><time>{clock.format(now)} <b>{new Date(now).toISOString().slice(11,16)} UTC</b></time><button aria-label="Ustawienia dashboardu" title="Ustawienia" aria-expanded={settings} onClick={()=>setSettings(!settings)}><Settings2 size={16}/></button><button aria-label="Wyloguj" title="Wyloguj" onClick={logout}><LogOut size={16}/></button></div>
    </div><div className="command-strip">
      <span title={data?.version}>v0.3.1.1 {data?.version?.slice(0,7)}</span>
      <span className={data?.diskLow?'command-warn':'command-ok'}>{data?.diskLow?'Ograniczone zapisy':data?.busy?'Synchronizacja':data?'System aktywny':'Odczyt stanu'}</span>
      <button onClick={()=>{setIntelView(null);setTimeout(()=>document.getElementById('zrodla')?.scrollIntoView(),50)}}>{good??'—'} aktywnych · {data?.status.filter(s=>s.state==='error').length??'—'} błędów</button>
      <button onClick={()=>navigateIntel('alerts')}>Alerty {data?.command?.alerts??'—'}</button>
      <button onClick={()=>navigateIntel('operations')}>AI · {data?.command?.ai??'—'}</button>
      <button onClick={()=>navigateIntel('knowledge')}>Graf · {data?.command?.knowledge??'—'}</button>
      <span>Synchronizacja {last?stamp.format(last):'—'}</span>
      <button className="command-refresh" aria-label="Odśwież źródła" disabled={pending||!!data?.busy||now-(data?.lastManual||0)<120_000} onClick={refresh}><RefreshCw size={14}/> Odśwież</button>
    </div></header>
    {settings&&<><button className="settings-backdrop" aria-label="Zamknij menu ustawień" onClick={()=>setSettings(false)}/><PreferencesMenu prefs={prefs} set={value=>{
      if(value.region!==prefs.region)setRegion(value.region);
      if(value.preset!==prefs.preset)preset(value.preset);
      setPrefs(value);
    }} close={()=>setSettings(false)} reset={()=>{setPrefs(defaultPrefs);setRegion(defaultPrefs.region);preset(defaultPrefs.preset);setOpacity({});}}
      presetNames={[...Object.keys(presets),'Custom']} marketSymbols={(data?.markets||[]).filter(x=>x.symbol!=='Indeks Kp').map(x=>x.symbol)}
      showLayers={()=>{setLayerOpen(true);document.getElementById('mapa')?.scrollIntoView({behavior:'smooth'});}}/></>}
    <main className="dashboard">
      {intelView&&<IntelligenceScreen view={intelView} selection={intelSelection} navigate={navigateIntel}
        back={()=>{clearResultHash();setIntelView(null);}} showMap={key=>void intelMap(key)}/>}
      <div hidden={intelView!==null}>
      <div className="overview"><div className="overview-name"><h1>Monitoring globalny</h1><time className="small muted">{day.format(now)}</time></div>
        <div className="stats">{chips.slice(0,2).map(([label,value],i)=><div key={label} className={'stat stat-'+i}><span>{label}</span><strong>{value==null?'—':number.format(Number(value))}</strong></div>)}</div>
      </div>
      {notice&&<div className="notice" role="status">{notice}<button onClick={()=>setNotice('')} aria-label="Zamknij komunikat"><X size={15}/></button></div>}
      <SeriesProvider>
      {leadingFeed&&panel('intelligence')}
      <div className={'situation-grid'+(pagePanels.length?'':' solo')}>
        <section className={'panel map-panel'+(full?' map-full':'')} id="mapa">
          <PanelTitle icon={<Globe2 size={16}/>} title="Mapa sytuacyjna"><div className="segments" aria-label="Okres mapy">{periods.map(([n,label])=><button key={n} className={hours===n?'active':''} onClick={()=>period(n)}>{label}</button>)}</div></PanelTitle>
          <div className="map-tools map-controls">
            <button onClick={()=>setLayerOpen(!layerOpen)} aria-expanded={layerOpen}><Layers3 size={15}/>Warstwy · {activeLayers.length}</button>
            <select aria-label="Zestaw warstw" value={activePreset} onChange={e=>preset(e.target.value)}>
              {!activePreset&&<option value="">Zmodyfikowany zestaw</option>}{[...Object.keys(presets),'Custom'].map(n=><option key={n}>{n}</option>)}</select>
            <select aria-label="Istotność znaczników" value={prefs.markers} onChange={e=>setPrefs(p=>({...p,markers:e.target.value as typeof p.markers}))}><option value="cluster">Klastry</option><option value="priority">Wysoki priorytet</option><option value="points">Wszystkie punkty</option></select>
            <select aria-label="Region mapy" value={mapRegion} onChange={e=>setRegion(e.target.value as Region)}>{Object.keys(regions).map(x=><option key={x}>{x}</option>)}</select>
            <label className="search"><Search size={14}/><input aria-label="Szukaj miejsca" placeholder="Państwo lub miasto…" value={placeQuery} onChange={e=>setPlaceQuery(e.target.value)}/></label>
            <button onClick={()=>{setLayerOpen(false);setFull(!full);}} aria-label={full?'Zamknij pełny ekran':'Pełny ekran mapy'}>{full?<Minimize size={15}/>:<Maximize size={15}/>}</button>
          </div>
          {placeQuery.length>=2&&<div className="place-results">
            <div>{catalog?.countries.filter(x=>x.name.toLocaleLowerCase().includes(placeQuery.toLocaleLowerCase())||x.code.toLowerCase()===placeQuery.toLowerCase()).slice(0,5).map(x=><button key={x.code} className="outline" onClick={()=>{setCountry(x.code);setPlaceQuery('');if(x.center.length===2)setTarget({point:[x.center[0],x.center[1]],label:x.name});}}>{x.name} · {x.code}</button>)}
            {places.slice(0,6).map((x,i)=><button key={x.name+i} className="outline" onClick={()=>{setTarget({point:[x.point[1],x.point[0]],label:x.name});setPlaceQuery('');}}>{x.name} {x.country}</button>)}</div>
            <button className="outline" onClick={()=>{setFeedQuery(placeQuery);setFeedPage(0);setPlaceQuery('');document.getElementById('monitor')?.scrollIntoView({behavior:'smooth'});}}>Szukaj w wydarzeniach</button>
          </div>}
          <div className="map-body">
            <WorldMap items={map.items} selected={selected} focus={focus} onPick={e=>{setFocus(0);pick(e);}} onCountry={code=>{setSelected(null);setCountry(code);}} onView={setView} view={view} overlays={overlayLayers} revision={revision} target={target} opacity={opacity} markers={prefs.markers} hours={hours} onIntel={id=>navigateIntel('intelligence',id)}/>
            <div className="map-count"><Crosshair size={13}/> {number.format(map.items.length)} zdarzeń w widoku{map.more?' · przybliż mapę':''}{map.status&&map.status!=='loading'?' · błąd pobierania':''}</div>
            {layerOpen&&<LayerManager layers={layerList} enabled={enabled} counts={layerCounts} catalog={catalog} sources={data?.status||[]} zoom={view?.zoom??1}
              setEnabled={manualLayers} defaults={presets['Global Overview']} favorites={favorites} setFavorites={setFavorites}
              opacity={opacity} setOpacity={setOpacity} savePreset={savePreset} close={()=>setLayerOpen(false)}/>}
          </div>
          <div className="map-legend" aria-label="Legenda aktywnych warstw">
            {activeLayers.map(x=><span key={x.id} title={x.description||x.source}><i style={{background:x.color,borderRadius:x.kind==='area'?1:9}}/>{x.id==='conflict-areas'?'UCDP · zdarzenia wg państwa':x.title}</span>)}
            {enabled.includes('port-activity')&&<span className="heat-key"><i/>Natężenie zawinięć</span>}
          </div>
          {country&&<div className="country-context"><CountryExplorer key={country} code={country} close={()=>setCountry('')} names={names} pick={e=>pick(e,true)} explore={explore}/></div>}
          {selected&&<div className="inspector"><div><span style={{color:palette(selected.cat)[1]}}>{palette(selected.cat)[0]} · {stamp.format(selected.ts)}{selected.high?' · wysoki priorytet':''}</span><h3>{selected.title}</h3>
            <p>{[selected.location,selected.detail,selected.accuracy||'Bez wiarygodnej lokalizacji',names[selected.source]||selected.source].filter(Boolean).join(' · ')}</p>
            {selected.summary&&<p>{selected.summary}</p>}<IntelEventButton key={selected.key} eventKey={selected.key} onOpen={id=>navigateIntel('intelligence',id)}/><a href={selected.url} target="_blank" rel="noopener noreferrer">Oryginalne źródło <ArrowUpRight size={13}/></a></div>
            <button onClick={()=>setSelected(null)} aria-label="Zamknij szczegóły"><X size={17}/></button></div>}
        </section>
        {pagePanels.length>0&&<div className="side-rail">{panel(pagePanels[0])}</div>}
      </div>
      <Masonry layout={JSON.stringify([pagePanels,prefs.closed])}>{pagePanels.slice(1).map(panel)}</Masonry>
      </SeriesProvider>
      {explorer&&<DataExplorer key={startCountry} catalog={catalog} sources={data?.status||[]} pick={e=>pick(e,true)} startCountry={startCountry}
        onOpenCountry={code=>{setCountry(code);document.getElementById('mapa')?.scrollIntoView({behavior:'smooth'});}}/>}
      <footer><span>GlobalPulse v0.2.3</span><span>Retencja szczegółów: {data?.retention??'—'} dni</span></footer>
      </div>
    </main>
  </div>;
}
function App() {
  const [authorized,setAuthorized]=useState<boolean|null>(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    const expired=()=>setAuthorized(false);
    window.addEventListener('gp-expired',expired);
    api<{ok:boolean}>('/api/session').then(r=>setAuthorized(r.ok)).catch(e=>setError(e.message));
    return ()=>window.removeEventListener('gp-expired',expired);
  },[]);
  if (authorized===null) return <main className="login-page"><div className="login panel"><Brand/><p>{error||'Sprawdzanie sesji…'}</p>{error&&<button onClick={()=>window.location.reload()}><CircleAlert size={16}/> Spróbuj ponownie</button>}</div></main>;
  return authorized?<DashboardView onLogout={()=>setAuthorized(false)}/>:<Login onLogin={()=>setAuthorized(true)}/>;
}
createRoot(document.getElementById('root')!).render(<App/>);
