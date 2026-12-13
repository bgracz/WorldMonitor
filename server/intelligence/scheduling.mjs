export const HOUR=3_600_000, DAY=24*HOUR;
export const POOLS={event:24,country:6,pair:6,brief:3,analyst:9};
const grid={
  event:Array.from({length:24},(_,i)=>i),
  country:[0,4,8,12,16,20],
  pair:[2,6,10,14,18,22]
};
export const poolFor=kind=>kind==='test'?'event':Object.hasOwn(POOLS,kind)?kind:'event';
const local=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Warsaw',hour:'2-digit',hourCycle:'h23'});
const reports={morning:7,evening:21,weekly:20};
const dayOf=t=>Math.floor(t/DAY)*DAY;
export const reportNames=day=>new Date(day).getUTCDay()===0?['morning','weekly','evening']:['morning','evening'];
export function reportTime(day,slot) {
  if(!reportNames(day).includes(slot))return null;
  const hour=reports[slot];
  const summer=day+(hour-2)*HOUR;
  return Number(local.format(summer))===hour?summer:summer+HOUR;
}
export function nextReport(t) {
  for(const day of [dayOf(t),dayOf(t)+DAY]) {
    const next=reportNames(day).map(slot=>({slot,at:reportTime(day,slot)})).find(x=>x.at>t);
    if(next)return next;
  }
}
export const briefSlot=row=>row.brief_slot||(/^brief:(morning|evening|weekly):\d{4}-\d{2}-\d{2}$/.exec(row.job||'')?.[1]??'extra');
const rowPool=row=>row.quotaKind||(row.brief_slot==='weekly-retry'?'event':poolFor(row.kind));
export function debitHistory(rows,day) {
  let extras=0;
  const capacity=POOLS.brief-reportNames(day).length;
  return rows.map(row=>{
    if(row.kind!=='brief')return row;
    if(row.brief_slot==='weekly-retry')return {...row,quotaKind:'event'};
    const slot=briefSlot(row);
    if(slot!=='extra'||row.brief_slot==='extra')return row;
    if(extras++<capacity)return row;
    // Excess legacy/manual calls remain in the global ledger and debit automation.
    return {...row,quotaKind:'event'};
  });
}
const slots=(day,pool)=>grid[pool].map(hour=>day+hour*HOUR);
function allocation(t,pool,rows,critical) {
  const start=dayOf(t), calendar=slots(start,pool);
  const taken=new Set(rows.filter(row=>row.slot!=null).map(row=>row.slot));
  // Older calls have only a timestamp. Debit the earliest free credits, including future ones if necessary.
  for(const row of rows)if(row.slot==null) {
    const available=calendar.find(slot=>!taken.has(slot));
    if(available!==undefined)taken.add(available);
  }
  const free=calendar.filter(slot=>!taken.has(slot));
  const size=pool==='event'?2:4, phase=pool==='pair'?2:0;
  const hour=(t-start)/HOUR;
  const begin=start+(Math.floor((hour-phase)/size)*size+phase)*HOUR;
  const current=free.filter(slot=>slot>=begin&&slot<=t);
  const previous=free.filter(slot=>slot<begin&&slot>=begin-size*HOUR&&slot<=t);
  const carryUsed=rows.some(row=>row.slot!=null&&row.slot<begin&&row.ts>=begin);
  const slot=current[0]??(!carryUsed?previous.at(-1):undefined);
  if(slot!==undefined)return {slot};
  const next=free.find(slot=>slot>t);
  if(critical&&pool==='event'&&next!==undefined&&rows.filter(row=>row.slot!=null&&row.slot>row.ts).length<2)
    return {slot:next,accelerated:true};
  return {reason:'okno-harmonogramu',until:next??start+DAY};
}

export function quota(t,rows,kind,{critical=false,report=null}={}) {
  const pool=poolFor(kind), day=dayOf(t), end=day+DAY;
  const scoped=rows.filter(row=>rowPool(row)===pool);
  if(pool==='brief'&&report&&scoped.some(row=>briefSlot(row)===report))return {reason:'briefing-już-rozliczony'};
  if(scoped.length>=POOLS[pool])return {reason:'limit-puli-'+pool,until:end};
  if(pool==='analyst')return {};
  if(pool!=='brief')return allocation(t,pool,scoped,critical&&kind==='event');
  const used=scoped.map(briefSlot);
  if(report) {
    const at=reportTime(day,report);
    if(at===null||t<at)return {reason:'termin-briefingu',until:at??end};
    if(used.includes(report))return {reason:'briefing-już-rozliczony'};
    return {briefSlot:report};
  }
  if(used.filter(slot=>slot==='extra').length>=POOLS.brief-reportNames(day).length)
    return {reason:'rezerwa-briefingów',until:end};
  return {briefSlot:'extra'};
}

// Reserve today's full protected capacity and future scheduled reports plus one Analyst call per day.
export function protectedCalls(t,reset,rows,kind) {
  const day=dayOf(t);
  let brief=Math.max(0,POOLS.brief-rows.filter(r=>rowPool(r)==='brief').length);
  let analyst=Math.max(0,POOLS.analyst-rows.filter(r=>rowPool(r)==='analyst').length);
  if(kind==='brief')brief=Math.max(0,brief-1);
  if(kind==='analyst')analyst=Math.max(0,analyst-1);
  for(let next=day+DAY;next<reset;next+=DAY){brief+=reportNames(next).length;analyst++;}
  return brief+analyst;
}
export function scheduleView(t,rows) {
  const day=dayOf(t);
  const pools=Object.entries(POOLS).map(([pool,limit])=>{
    const used=rows.filter(r=>rowPool(r)===pool).length;
    const gate=quota(t,rows,pool);
    return {pool,limit,used,left:Math.max(0,limit-used),protected:pool==='analyst'||pool==='brief',next:gate.until??null,reason:gate.reason??null};
  });
  let cumulative=0;
  const hours=Array.from({length:24},(_,h)=>{
    const at=day+h*HOUR, future=at>t, actual=rows.filter(x=>x.ts>=at&&x.ts<at+HOUR);
    const kinds={};
    for(const row of actual)kinds[row.kind]=(kinds[row.kind]||0)+1;
    const planned=Object.fromEntries(Object.keys(grid).filter(key=>grid[key].includes(h)).map(key=>[key,1]));
    const briefs=reportNames(day).filter(slot=>Math.floor((reportTime(day,slot)-day)/HOUR)===h);
    if(briefs.length)planned.brief=briefs.length;
    cumulative+=actual.length;
    return {at,planned,briefs,actual:future?null:actual.length,kinds,
      accepted:actual.filter(row=>row.status==='ok').length,partial:actual.filter(row=>row.status==='częściowa').length,
      rejected:actual.filter(row=>!['ok','częściowa','pending'].includes(row.status)).length,
      pending:actual.filter(row=>row.status==='pending').length,cumulative:future?null:cumulative};
  });
  const hour=day+Math.floor((t-day)/HOUR)*HOUR;
  return {pools,hours,hour,nextWindow:hour+HOUR,nextReport:nextReport(t),
    briefSlots:reportNames(day).map(slot=>({slot,at:reportTime(day,slot),used:rows.some(r=>r.kind==='brief'&&briefSlot(r)===slot)}))};
}
