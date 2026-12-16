import {nbpPublicationDay,nysePublicationDay} from '../freshness.mjs';
import {DAY} from './policy.mjs';
import {pearson} from './dependence.mjs';
import {lifetimeAlpha,twoSidedCorrelationP} from './calibrated-discovery.mjs';

const calendars=new Map([['nbp-a',nbpPublicationDay],['nyse',nysePublicationDay]]);
const minimum=64;
const method='same-calendar-one-day-log-returns-v1';

// A fixed scope for research. This cannot certify exchangeability, Gaussian
// innovations or homoskedasticity from a financial series by itself.
export function singleDaySessionWindow({calendar,start,end,cutoff,rows}){
  const open=calendars.get(calendar);
  if(!open||![start,end,cutoff].every(Number.isSafeInteger)||start%DAY||end%DAY||
    end<=start||end-start>730*DAY||cutoff<end||!Array.isArray(rows)||rows.length!==2)return null;
  const labels=[];
  for(let day=start;day<end;day+=DAY){
    const session=open(day);
    if(session===null)return null;
    if(session)labels.push(day);
  }
  if(labels.length<minimum+1)return null;
  const collected=rows.map(series=>{
    if(!Array.isArray(series)||series.length!==labels.length)return null;
    for(const [i,row] of series.entries()){
      if(row?.period_start!==labels[i]||row.period_end!==labels[i]+DAY||
        !Number.isFinite(row.value)||row.value<=0||!row.evidence||
        ![row.indexed_at,row.available_at].every(x=>Number.isSafeInteger(x)&&x<=cutoff)||
        [row.fetched_at,row.published_at].some(x=>x!=null&&(!Number.isSafeInteger(x)||x>cutoff)))return null;
    }
    const returns=[];
    for(let i=1;i<labels.length;i++){
      if(labels[i]-labels[i-1]!==DAY)continue;
      returns.push(Math.log(series[i].value)-Math.log(series[i-1].value));
    }
    return returns;
  });
  if(collected.some(series=>!series||series.length<minimum))return null;
  return {calendar,start,end,cutoff,returns:collected};
}

export function confirmSingleDaySessions(training,validation,ordinal){
  if(!training||!validation||training.calendar!==validation.calendar||training.cutoff>validation.start)
    return {method,status:'INCONCLUSIVE',reason:'calendar-period-or-PIT'};
  const rTrain=pearson(...training.returns);
  if(rTrain===null||Math.abs(rTrain)<.30)return {method,status:'REJECTED',reason:'weak-exploratory-effect'};
  const n=validation.returns[0].length;
  const r=pearson(...validation.returns),alpha=lifetimeAlpha(ordinal);
  if(r===null||!alpha)return {method,status:'INCONCLUSIVE',reason:'invalid-variance-or-reservation'};
  const p=twoSidedCorrelationP(r,n-2),concordant=Math.sign(r)===Math.sign(rTrain)&&Math.abs(r)>=.30;
  return {method,n,r,p,alpha,status:p!==null&&p<=alpha&&concordant?'VALIDATED':'REJECTED'};
}
