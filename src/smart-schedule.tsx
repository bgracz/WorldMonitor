import { useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { number } from './model';

type Pool={pool:string;limit:number;used:number;left:number;protected:boolean;next:number|null;reason:string|null};
type Hour={at:number;planned:Record<string,number>;briefs:string[];actual:number|null;kinds:Record<string,number>;
  accepted:number;partial:number;rejected:number;pending:number;cumulative:number|null};
export type Scheduler={pools:Pool[];hours:Hour[];hour:number;nextWindow:number;nextReport:{slot:string;at:number};
  briefSlots:{slot:string;at:number;used:boolean}[];reserved:number;protectedCost:number;globalLeft:number;monthLeft:number};
export type Selection={candidates:number;unchanged:number;processed:number;recent:{scope:string;title:string|null;score:number;reason:string;factors:Record<string,number>}[];
  reasons:{reason:string;n:number}[];waiting:{kind:string;scope:string;due:number;error:string}[];
  planned:{kind:string;scope:string;due:number;error:string|null}|null};
export type BatchStats={calls:number;batches:number;groups:number;batchGroups:number;accepted:number;rejected:number;saved:number};
export const labels:Record<string,string>={event:'Wydarzenia',country:'Obszary',pair:'Powiązania',brief:'Briefingi',analyst:'AI Analyst',
  test:'Test Connection · wydarzenia',rank:'Selekcja wydarzeń',region:'Aktualizacja regionów',
  morning:'Morning Briefing',weekly:'Weekly Intelligence Report',evening:'Evening Briefing'};
const fmt=new Intl.DateTimeFormat('pl-PL',{timeZone:'Europe/Warsaw',hour:'2-digit',minute:'2-digit',timeZoneName:'short'});
const day=new Intl.DateTimeFormat('pl-PL',{timeZone:'Europe/Warsaw',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',timeZoneName:'short'});
const utc=new Intl.DateTimeFormat('pl-PL',{timeZone:'UTC',hour:'2-digit',minute:'2-digit'});
const hhmm=(n:number)=>fmt.format(n);
const date=(n:number)=>day.format(n);
const usd=(n:number)=>new Intl.NumberFormat('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:9}).format(n/1e9)+' USD';
const label=(key:string)=>labels[key]||key;

export function SmartSchedule({schedule,selection,batching,attempts,remaining,active,errors}:{
  schedule:Scheduler;selection:Selection;batching:BatchStats;attempts:number;remaining:number;active:boolean;errors:Record<string,number>}) {
  const [picked,setPicked]=useState<number|null>(null);
  const selected=schedule.hours.find(x=>x.at===(picked??schedule.hour))??schedule.hours[0];
  const max=Math.max(1,...schedule.hours.map(h=>h.actual??0));
  const stats:[string,number][]=[['Przetworzone odczyty dzisiaj',selection.processed],['Sprawdzenia kandydatów dzisiaj',selection.candidates],
    ['Niezmienione przy sprawdzeniu',selection.unchanged],['Próby API w miesiącu',attempts],['Grupy w pakietach',batching.batchGroups],
    ['Zaakceptowane grupy',batching.accepted],['Odrzucone grupy',batching.rejected],['Zaoszczędzone próby (szacunek)',batching.saved]];
  const peak=Math.max(1,...stats.map(([,value])=>value));
  return <section className="panel premium-main" aria-label="Smart AI Scheduler">
    <div className="panel-title"><h2><CalendarClock size={16}/>Smart AI Scheduler</h2><span className="intel-model">{active?'Aktywny':'Wstrzymany'}</span></div>
    <div className="intel-pad smart-layout">
      <dl className="smart-overview">
        <div><dt>Aktualne okno</dt><dd>{hhmm(schedule.hour)} – {hhmm(schedule.nextWindow)}</dd></div>
        <div><dt>Następna analiza w kolejce</dt><dd>{selection.planned?label(selection.planned.kind)+' · '+date(selection.planned.due):'Oczekuje na kandydatów'}</dd></div>
        <div><dt>Następny zaplanowany briefing</dt><dd>{label(schedule.nextReport.slot)} · {date(schedule.nextReport.at)}</dd></div>
        <div><dt>Pozostałe próby dziś / w miesiącu</dt><dd>{schedule.globalLeft} / {schedule.monthLeft}</dd></div>
        <div><dt>Pozostały budżet</dt><dd>{usd(remaining)}</dd></div>
        <div><dt>Chronione w budżecie miesiąca</dt><dd>{schedule.reserved} prób · do {usd(schedule.protectedCost)}</dd></div>
      </dl>
      <div className="smart-pools">{schedule.pools.map(pool=><div key={pool.pool} className={pool.protected?'smart-protected':''}>
        <strong>{label(pool.pool)}</strong><span>{pool.used} / {pool.limit} · {pool.left} pozostało</span>
        <progress value={Math.min(pool.used,pool.limit)} max={pool.limit} aria-label={label(pool.pool)}/>
        <small>{pool.protected?'Pula chroniona':pool.next?'Następne okno '+date(pool.next):'Okno otwarte'}</small>
      </div>)}</div>
      <div className="intel-meta">Dzienne limity resetują się o północy UTC. Godziny widoku podano dla Warszawy.</div>
      <div className="smart-briefs">{schedule.briefSlots.map(x=><span className="intel-model" key={x.slot}>
        {label(x.slot)} · {hhmm(x.at)} · {x.used?'Próba zapisana':'Rezerwa'}</span>)}</div>
      <div>
        <h3>Godzinowe wykorzystanie API</h3>
        <div className="smart-legend"><span className="smart-ok">Zaakceptowane</span><span className="smart-partial">Częściowe</span>
          <span className="smart-fail">Odrzucone</span><span className="smart-pending">W toku</span><span>— Przyszłe okno</span></div>
        <div className="smart-hours" aria-label="24 godziny bieżącej doby UTC">{schedule.hours.map(h=><button key={h.at} type="button"
          className={h.actual===null?'smart-future':''} aria-pressed={selected.at===h.at}
          aria-label={hhmm(h.at)+', UTC '+utc.format(h.at)+', '+(h.actual??'przyszłe okno')}
          onClick={()=>setPicked(h.at)}>
          <span>{hhmm(h.at).split(' ')[0]}</span><b>{h.actual??'—'}</b>
          <span className="smart-stack" aria-hidden="true">
            {([['smart-ok',h.accepted],['smart-partial',h.partial],['smart-fail',h.rejected],['smart-pending',h.pending]] as const).map(([cls,n])=>
              n>0&&<i key={cls} className={cls} style={{width:100*n/max+'%'}}/>)}
          </span>
        </button>)}</div>
        <div className="smart-hour-detail" aria-live="polite">
          <strong>{date(selected.at)} · {utc.format(selected.at)} UTC</strong>
          <span>{selected.actual===null?'Przyszłe okno':`${selected.actual} prób · ${selected.accepted} zaakceptowanych · ${selected.partial} częściowych · ${selected.rejected} odrzuconych · ${selected.pending} w toku · ${selected.cumulative} łącznie`}</span>
          <small>Plan okna · {Object.entries(selected.planned).map(([kind,n])=>label(kind)+' '+n).join(' · ')||'Brak otwieranych pul'}</small>
          {selected.actual!==null&&Object.keys(selected.kinds).length>0&&
            <small>Próby · {Object.entries(selected.kinds).map(([kind,n])=>label(kind)+' '+n).join(' · ')}</small>}
        </div>
      </div>
      <div className="intel-work-grid">
        <div><h3>Efektywność agenta</h3><div className="smart-bars">{stats.map(([name,value])=><div key={name}>
          <span>{name}</span><b>{number.format(value)}</b><progress value={value} max={peak} aria-label={name}/></div>)}</div>
          <p className="intel-meta">Średnia grup na próbę wydarzeń · {batching.calls?number.format(batching.groups/batching.calls):'—'}</p></div>
        <div><h3>Przyczyny odrzuceń i błędów</h3><div className="smart-bars">
          {Object.entries(errors).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([name,value])=>
            <div key={name}><span>{name}</span><b>{value}</b><progress aria-label={name} value={value} max={Math.max(...Object.values(errors))}/></div>)}
          {!Object.keys(errors).length&&<p className="intel-meta">Brak zapisanych błędów w miesiącu.</p>}
        </div></div>
      </div>
      <details className="premium-call"><summary>Odroczenia i pominięcia</summary>
        {selection.waiting.length>0&&<ul>{selection.waiting.map((x,i)=><li key={i}>{label(x.kind)} · {x.error} · {date(x.due)}</li>)}</ul>}
        {selection.reasons.length>0&&<ul>{selection.reasons.map(x=><li key={x.reason}>{x.reason} · {x.n}</li>)}</ul>}
        {!selection.waiting.length&&!selection.reasons.length&&<p className="intel-meta">Brak odroczeń i pominięć.</p>}
      </details>
      <details className="premium-call"><summary>Uzasadnienie wyboru kandydatów</summary>
        {selection.recent.map(x=><div key={x.scope} className="smart-decision"><strong>{x.title||x.scope} · {x.score}</strong><small>{x.reason} ·
          {' '+Object.entries(x.factors).map(([key,v])=>key+' '+v).join(' · ')}</small></div>)}
      </details>
    </div>
  </section>;
}
