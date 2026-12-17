const minute=60_000, day=1440*minute;
export const portLayers=['port-activity','chokepoints'];
const ny=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

// Regular NYSE calendar on years supported by the deployment. Early closes
// matter only for labeling the session while waiting for end-of-day values.
const closed=new Set([
 '2026-01-01','2026-01-19','2026-02-16','2026-04-03','2026-05-25','2026-06-19','2026-07-03','2026-09-07','2026-11-26','2026-12-25',
 '2027-01-01','2027-01-18','2027-02-15','2027-03-26','2027-05-31','2027-06-18','2027-07-05','2027-09-06','2027-11-25','2027-12-24'
]);
const earlyClose=new Set(['2026-11-27','2026-12-24','2027-11-26']);
function usSession(now){
  const p=Object.fromEntries(ny.formatToParts(now).map(x=>[x.type,x.value]));
  const minutes=Number(p.hour)*60+Number(p.minute);
  const date=[p.year,p.month,p.day].join('-');
  return !closed.has(date)&&!['Sat','Sun'].includes(p.weekday)&&minutes>=570&&minutes<(earlyClose.has(date)?780:960);
}

export function freshness({at,fetched,now=Date.now(),cadence,policy,error,access=true}){
  const age=Number.isFinite(at)?Math.max(0,now-at):Infinity;
  let state='aktualne';
  if(!access)state='brak dostępu';
  else if(error)state='błąd źródła';
  else if(!Number.isFinite(age))state='oczekiwanie na publikację';
  else if(policy==='trade')state=age>35*minute?'nieaktualne':age>12*minute?'opóźnione':'aktualne';
  else if(policy==='market-close'){
    state=age>6*day?'nieaktualne':age>4*day?'opóźnione':usSession(now)?'oczekiwanie na publikację':'rynek zamknięty';
  } else {
    const expected=policy==='port'?4*day:cadence;
    state=age>expected*2.5?'nieaktualne':age>expected*1.5?'opóźnione':
      age>cadence?'oczekiwanie na publikację':'aktualne';
  }
  return {state,at:at??null,fetched:fetched??null,cadence,policy};
}

export function latestDay(rows){
  const at=rows.reduce((last,row)=>Number.isFinite(row.ts)?Math.max(last,row.ts):last,0);
  return {at:at||null,rows:rows.filter(row=>row.ts===at)};
}

export function marketPolicy(source,symbol){
  if(/^f-(?:pcoppusd|pwheamt|cpiauc|unrate|ipg221|pcu483|tsifrght)/i.test(source))return {cadence:30*day,policy:'publication'};
  const index=/S&P|Nasdaq|Dow Jones|VIX/i.test(symbol);
  return {cadence:day,policy:index?'market-close':/^coin|bitcoin/.test(source)?'daily-close':'publication'};
}

// UTC market observation dates stand for local trading dates, rather than instants.
export function nysePublicationDay(t){
  const date=new Date(t);
  if(![2026,2027].includes(date.getUTCFullYear()))return null;
  return ![0,6].includes(date.getUTCDay())&&!closed.has(date.toISOString().slice(0,10));
}


const nbpFixedHolidays=new Set(['01-01','01-06','05-01','05-03','08-15','11-01','11-11','12-24','12-25','12-26']);
const nbpMovableHolidays=new Map([
  [2025,new Set(['04-21','06-19'])],[2026,new Set(['04-06','06-04'])],[2027,new Set(['03-29','05-27'])]
]);

// NBP Table A uses the Polish publication day as a calendar label.
export function nbpPublicationDay(t){
  const date=new Date(t), holidays=nbpMovableHolidays.get(date.getUTCFullYear());
  if(!holidays)return null;
  const label=date.toISOString().slice(5,10);
  return ![0,6].includes(date.getUTCDay())&&!nbpFixedHolidays.has(label)&&!holidays.has(label);
}
