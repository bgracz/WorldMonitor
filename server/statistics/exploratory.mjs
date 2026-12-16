import {nysePublicationDay} from '../freshness.mjs';
import {DAY} from './policy.mjs';
import {pearson,spearman} from './dependence.mjs';
import {historyReader} from './history.mjs';

const price=/^(?:daily-close|spot-price|fx-fixing|index)$/;
const supported=new Set(['daily','weekly','monthly']);
const weekend=t=>[0,6].includes(new Date(t).getUTCDay());

function adjacent(previous,current,definition){
  if(previous.period_start>=current.period_start)return false;
  const {calendar,frequency}=definition;
  const delta=current.period_start-previous.period_start;
  if(frequency==='weekly')return calendar==='weekly'&&delta===7*DAY&&previous.period_end===current.period_start;
  if(frequency==='monthly')return calendar==='monthly'&&previous.period_end===current.period_start;
  if(calendar==='daily')return delta===DAY&&previous.period_end===current.period_start;
  if(!['nyse','weekday'].includes(calendar)||delta>10*DAY)return false;
  for(let t=previous.period_start+DAY;t<=current.period_start;t+=DAY){
    const session=calendar==='nyse'?nysePublicationDay(t):!weekend(t);
    if(session===null||session!==(t===current.period_start))return false;
  }
  return calendar==='nyse'?nysePublicationDay(previous.period_start)===true:!weekend(previous.period_start);
}

function canonical(row,definition){
  const t=row.period_start,end=row.period_end;
  if(!Number.isSafeInteger(t)||t%DAY||!Number.isSafeInteger(end)||!Number.isFinite(row.value)||!row.evidence)return false;
  if(definition.frequency==='monthly'){
    const d=new Date(t);
    return d.getUTCDate()===1&&end===Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1);
  }
  return end===t+(definition.frequency==='weekly'?7:1)*DAY;
}

function changes(rows,definition){
  const log=definition.unit!=='%'&&price.test(definition.metric), values=[];
  for(let i=1;i<rows.length;i++){
    const a=rows[i-1],b=rows[i];
    if(!canonical(a,definition)||!canonical(b,definition)||!adjacent(a,b,definition))continue;
    if(log&&!(a.value>0&&b.value>0))continue;
    const value=log?Math.log(b.value)-Math.log(a.value):b.value-a.value;
    if(Number.isFinite(value))values.push({from:a.period_start,to:b.period_start,value,evidence:[a.evidence,b.evidence]});
  }
  return {method:log?'log-return':definition.unit==='%'?'percentage-point-change':'difference',values};
}

export function exploreHistory(defs,rows){
  const [a,b]=defs;
  if(!a||!b||a.semantic!==true||b.semantic!==true||a.target===b.target||!a.unit||!b.unit)
    return {reason:'incompatible-series'};
  if(a.frequency!==b.frequency||!supported.has(a.frequency))return {reason:'incompatible-frequency'};
  const validCalendar=d=>d.frequency==='daily'?['daily','nyse','weekday'].includes(d.calendar):d.calendar===d.frequency;
  if(!defs.every(validCalendar))return {reason:'calendar-unverified'};
  const [x,y]=rows.map((r,i)=>changes(r,defs[i]));
  const map=new Map(y.values.map(p=>[p.to,p]));
  const markers=new Map(x.values.map(p=>[p.to,p]));
  const starts=new Map(y.values.map(p=>[p.from,p]));
  const lags=a.calendar===b.calendar?[0,-1,1]:[0];
  const tests=lags.map(lag=>{
    const matched=[];
    for(const p of x.values){
      // A lag is one verified session/period. The predecessor must itself
      // belong to an observed, calendar-consistent change.
      const q=lag===0?map.get(p.to):lag===-1?map.get(p.from):starts.get(p.to);
      if(!q||lag===0&&q.from!==p.from||lag===-1&&markers.get(p.from)?.from!==q.from)continue;
      // The shifted interval must also be observed in the left calendar.
      if(lag===1&&markers.get(q.to)?.from!==p.to)continue;
      matched.push([p,q]);
    }
    const px=matched.map(([p])=>p.value),py=matched.map(([,p])=>p.value);
    return {lag,n:matched.length,first:matched[0]?.[0].to??null,last:matched.at(-1)?.[0].to??null,
      pearson:matched.length>=24?pearson(px,py):null,spearman:matched.length>=24?spearman(px,py):null,
      evidence:matched.slice(-4).map(([p,q])=>[...p.evidence,...q.evidence])};
  });
  return {reason:tests[0].n<24?'insufficient-common-periods':tests[0].pearson===null?'constant-series':null,
    frequency:a.frequency,calendars:defs.map(d=>d.calendar),transformations:[x.method,y.method],
    observedChanges:[x.values.length,y.values.length],tests};
}

export function exploratoryRead(db,a,b,now){
  const config=db.prepare('SELECT configuration FROM si_catalog WHERE series=?');
  const defs=[a,b].map(id=>config.get(id)).map(row=>row&&JSON.parse(row.configuration));
  if(defs.some(d=>!d))return null;
  const read=historyReader(db,{strictEvidence:true});
  const rows=defs.map(d=>read(d,now));
  return {enabled:true,profile:'EXPLORATORY',cutoff:now,series:defs.map(({id,name,unit})=>({id,name,unit})),
    ...exploreHistory(defs,rows),
    caveat:'Współzmienność historyczna w przekroju dostępnym dziś. Brak niezależnego potwierdzenia i wniosku przyczynowego.'};
}
