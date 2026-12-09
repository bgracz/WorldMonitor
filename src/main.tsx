import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, ArrowDown, ArrowUpRight, CircleAlert, Crosshair, Database, Globe2, Layers3, LockKeyhole, LogOut, Radio, RefreshCw, Search, Signal, X } from 'lucide-react';
import { api, categories, clock, day, layers, number, palette, periods, sections, stamp, type Category, type Dashboard, type EventItem, type Market } from './model';
import { WorldMap } from './map';
import './style.css';

const tabs={news:'Wiadomości',geo:'Geopolityka',natural:'Zjawiska',tech:'Technologia'};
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
function useEvents(hours:number,cats:readonly string[],query:string,mode:'list'|'map',offset:number,revision:number) {
  const [result,setResult]=useState<{items:EventItem[];more:boolean}>({items:[],more:false});
  const [status,setStatus]=useState('loading');
  const filter=cats.join(',');
  useEffect(()=>{
    const controller=new AbortController();
    const params=new URLSearchParams({hours:String(hours),cat:filter,q:query,mode,offset:String(offset)});
    if (mode==='map'&&!filter) {setResult({items:[],more:false});setStatus('');return;}
    const task=setTimeout(()=>{
      api<typeof result>('/api/events?'+params,controller.signal).then(data=>{
        setResult(data);setStatus('');
      }).catch(e=>{if(e.name!=='AbortError')setStatus(e.message);});
    },query?250:0);
    return ()=>{clearTimeout(task);controller.abort();};
  },[hours,filter,query,mode,offset,revision]);
  return {...result,status};
}
function PanelTitle({icon,title,children}:{icon:ReactNode;title:string;children?:ReactNode}) {
  return <div className="panel-title"><h2>{icon}{title}</h2><div className="panel-actions">{children}</div></div>;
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
      <span className="event-footer">{names[e.source]||e.source}{e.location?' · '+e.location:''}{e.detail?' · '+e.detail:''}{e.lat!==null&&<Crosshair size={12}/>}</span>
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
function Markets({data,names}:{data:Market[];names:Record<string,string>}) {
  return <section className="panel markets" id="rynki">
    <PanelTitle icon={<Signal size={17}/>} title="Monitor gospodarczy"><span className="muted small">Odczyty dzienne</span></PanelTitle>
    {!data.length&&<p className="empty">Brak dostępnych odczytów.</p>}
    <div className="market-grid">{data.map(m=><article key={m.symbol} className="market">
      <div className="market-top"><strong>{m.symbol}</strong><span className={m.stale?'error':'muted'}>{m.stale?'Nieaktualne':'Opóźnione'}</span></div>
      <b>{number.format(m.value)}</b><Spark history={m.history} change={m.change}/>
      <div className="market-bottom"><span className={(m.change??0)<0?'error':'positive'}>{m.change===null?'—':(m.change>=0?'+':'')+number.format(m.change)+'%'}</span><span>{stamp.format(m.ts)}</span></div>
      <small>{names[m.source]||m.source}</small>
    </article>)}</div>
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
  const [now,setNow]=useState(Date.now);
  const [data,setData]=useState<Dashboard|null>(null);
  const [notice,setNotice]=useState('');
  const [revision,setRevision]=useState(0);
  const [hours,setHours]=useState(24);
  const [enabled,setEnabled]=useState<Category[]>([...layers]);
  const [feed,setFeed]=useState<Feed>('news');
  const [feedCat,setFeedCat]=useState('');
  const [feedQuery,setFeedQuery]=useState('');
  const [timelineCat,setTimelineCat]=useState('');
  const [timelineQuery,setTimelineQuery]=useState('');
  const [page,setPage]=useState(0);
  const [selected,setSelected]=useState<EventItem|null>(null);
  const [focus,setFocus]=useState(0);
  const [pending,setPending]=useState(false);
  const map=useEvents(hours,enabled,'','map',0,revision);
  const stream=useEvents(hours,feedCat?[feedCat]:sections[feed],feedQuery,'list',0,revision);
  const timeline=useEvents(hours,timelineCat?[timelineCat]:[] ,timelineQuery,'list',page*50,revision);
  const names=Object.fromEntries((data?.status||[]).map(s=>[s.id,s.name]));
  const good=data?.status.filter(s=>s.state==='ok').length;
  const last=Math.max(0,...(data?.status||[]).map(s=>s.last||0));
  const chips=[['Wydarzenia · 24 h',data?.counts.n],['Wysoki priorytet',data?.counts.high],['Aktywne źródła',good]];
  useEffect(()=>{
    const controller=new AbortController();
    const load=()=>api<Dashboard>('/api/dashboard',controller.signal).then(setData).catch(e=>{if(e.name!=='AbortError')setNotice(e.message);});
    void load();
    const timer=setInterval(()=>{void load();setRevision(x=>x+1);},25_000);
    const time=setInterval(()=>setNow(Date.now()),1_000);
    return ()=>{controller.abort();clearInterval(timer);clearInterval(time);};
  },[]);
  function pick(item:EventItem,scroll=false) {
    setSelected(item);
    if (scroll) {
      if (item.lat!==null) {
        setEnabled(old=>old.includes(item.cat)?old:[...old,item.cat]);
        setFocus(x=>x+1);
      }
      document.getElementById('mapa')?.scrollIntoView({behavior:'smooth'});
    }
  }
  function period(value:number){setHours(value);setPage(0);setSelected(null);}
  async function refresh() {
    setPending(true);
    try {
      await api('/api/refresh',undefined,{});
      setData(d=>d?{...d,lastManual:Date.now(),busy:true}:d);
      setNotice('Zlecono synchronizację źródeł.');
    } catch (e) {setNotice((e as Error).message);}
    finally {setPending(false);}
  }
  async function logout() {
    try {await api('/api/logout',undefined,{});onLogout();}
    catch(e){setNotice((e as Error).message);}
  }
  return <>
    <header className="top"><div className="top-inner"><Brand/><nav aria-label="Sekcje dashboardu"><a href="#mapa">Mapa</a><a href="#rynki">Rynki</a><a href="#os">Oś czasu</a><a href="#zrodla">Źródła</a></nav>
    <div className="header-controls"><time>{day.format(now)} <b>{clock.format(now)}</b></time><button aria-label="Wyloguj" title="Wyloguj" onClick={logout}><LogOut size={17}/></button></div></div></header>
    <main className="dashboard">
      <div className="overview"><div><div className="system"><i className={good?'online':''}/>{data?.diskLow?'Ograniczone zapisy':data?.busy?'Synchronizacja':good?'System aktywny':'Oczekiwanie na dane'}</div><h1>Monitoring globalny</h1></div>
        <div className="stats">{chips.map(([label,value],i)=><div key={label} className={'stat stat-'+i}><span>{label}</span><strong>{value==null?'—':number.format(Number(value))}</strong></div>)}
        <div className="sync"><span>Ostatni odczyt</span><strong>{last?stamp.format(last):'—'}</strong><button title="Odśwież źródła" aria-label="Odśwież źródła" disabled={pending||data?.busy||now-(data?.lastManual||0)<120_000} onClick={refresh}><RefreshCw size={16} className={data?.busy?'rotate':''}/></button></div></div>
      </div>
      {notice&&<div className="notice" role="status">{notice}<button onClick={()=>setNotice('')} aria-label="Zamknij komunikat"><X size={15}/></button></div>}
      <div className="top-grid">
        <section className="panel map-panel" id="mapa">
          <PanelTitle icon={<Globe2 size={17}/>} title="Mapa sytuacyjna"><div className="segments" aria-label="Okres mapy">{periods.map(([n,label])=><button key={n} className={hours===n?'active':''} onClick={()=>period(n)}>{label}</button>)}</div></PanelTitle>
          <div className="map-tools"><Layers3 size={15}/>{layers.map(cat=><button key={cat} aria-pressed={enabled.includes(cat)} onClick={()=>setEnabled(old=>old.includes(cat)?old.filter(x=>x!==cat):[...old,cat])}><i style={{background:palette(cat)[1]}}/>{palette(cat)[0]}</button>)}</div>
          <div className="map-body">
            <WorldMap items={map.items} selected={selected} focus={focus} onPick={e=>{setFocus(0);pick(e);}}/>
            <div className="map-count"><Crosshair size={14}/> {number.format(map.items.length)} punktów{map.more?' · limit 2000':''}{map.status&&map.status!=='loading'?' · błąd pobierania':''}</div>
          </div>
          {selected&&<div className="inspector"><div><span style={{color:palette(selected.cat)[1]}}>{palette(selected.cat)[0]} · {stamp.format(selected.ts)}{selected.high?' · wysoki priorytet':''}</span><h3>{selected.title}</h3>
            <p>{[selected.location,selected.detail,selected.accuracy||'Bez wiarygodnej lokalizacji',names[selected.source]||selected.source].filter(Boolean).join(' · ')}</p>
            {selected.summary&&<p>{selected.summary}</p>}<a href={selected.url} target="_blank" rel="noopener noreferrer">Oryginalne źródło <ArrowUpRight size={13}/></a></div>
            <button onClick={()=>setSelected(null)} aria-label="Zamknij szczegóły"><X size={17}/></button></div>}
        </section>
        <section className="panel monitor" id="monitor">
          <PanelTitle icon={<Radio size={17}/>} title="Strumień wydarzeń"><span className="small muted">{periods.find(([n])=>n===hours)?.[1]}</span></PanelTitle>
          <div className="tabs" aria-label="Rodzaj informacji">{Object.entries(tabs).map(([id,label])=><button key={id} className={id===feed?'active':''} onClick={()=>{setFeed(id as Feed);setFeedCat('');}}>{label}</button>)}</div>
          <div className="filter"><label className="search"><Search size={15}/><input aria-label="Szukaj w strumieniu" placeholder="Szukaj wiadomości…" value={feedQuery} onChange={e=>setFeedQuery(e.target.value)}/></label>
            <select value={feedCat} onChange={e=>setFeedCat(e.target.value)} aria-label="Kategoria strumienia"><option value="">Wszystkie</option>{sections[feed].map(x=><option key={x} value={x}>{palette(x as Category)[0]}</option>)}</select></div>
          <div className="monitor-scroll"><EventRows {...stream} onPick={e=>pick(e,true)} names={names} compact/></div>
        </section>
        <Markets data={data?.markets||[]} names={names}/>
        <ActivityPanel data={data}/>
      </div>
      <div className="bottom-grid">
        <section className="panel timeline" id="os">
          <PanelTitle icon={<ArrowDown size={17}/>} title="Oś czasu"><div className="segments" aria-label="Okres osi czasu">{periods.map(([n,label])=><button key={n} className={hours===n?'active':''} onClick={()=>period(n)}>{label}</button>)}</div></PanelTitle>
          <div className="filter"><label className="search"><Search size={15}/><input aria-label="Szukaj na osi czasu" placeholder="Szukaj na osi czasu…" value={timelineQuery} onChange={e=>{setTimelineQuery(e.target.value);setPage(0);}}/></label>
          <select aria-label="Kategoria osi czasu" value={timelineCat} onChange={e=>{setTimelineCat(e.target.value);setPage(0);}}><option value="">Wszystkie kategorie</option>{Object.entries(categories).map(([x,[label]])=><option key={x} value={x}>{label}</option>)}</select></div>
          <div className="timeline-scroll"><EventRows {...timeline} names={names} onPick={e=>pick(e,true)}/></div>
          {(page>0||timeline.more)&&<div className="pager"><button disabled={page===0} onClick={()=>setPage(x=>x-1)}>Wstecz</button><span>Strona {page+1}</span><button disabled={!timeline.more} onClick={()=>setPage(x=>x+1)}>Dalej</button></div>}
        </section>
        <section className="panel sources" id="zrodla"><PanelTitle icon={<Database size={17}/>} title="Źródła danych"><span className="small muted">{good??0} aktywnych</span></PanelTitle>
          <div className="source-list">{data?.status.map(s=><div key={s.id} className="source-row"><i className={s.state}/><div><strong>{s.name}</strong><small>{s.error||({ok:'Aktualne',stale:'Nieaktualne',pending:'Oczekiwanie',error:'Błąd'}[s.state])}</small></div><div><time>{s.last?stamp.format(s.last):'—'}</time><small>{number.format(s.count)} rekordów</small></div></div>)||<p className="empty">Pobieranie statusu źródeł…</p>}</div>
        </section>
      </div>
      <footer><span>GlobalPulse v0.1.0</span><span>Retencja szczegółów: {data?.retention??'—'} dni</span><span>Priorytet: USGS, GDACS i progi pogodowe</span></footer>
    </main>
  </>;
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
