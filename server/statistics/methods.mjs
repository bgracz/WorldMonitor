import {nbpPublicationDay,nysePublicationDay} from '../freshness.mjs';
import {DAY,STAT_VERSION,frequency} from './policy.mjs';

const mean=values=>values.reduce((sum,value)=>sum+value/values.length,0);
function median(values){
  const ordered=[...values].sort((a,b)=>a-b);
  const mid=Math.floor(ordered.length/2);
  return ordered.length%2?ordered[mid]:ordered[mid-1]/2+ordered[mid]/2;
}

export function baseline(points,value){
  const scale=Math.max(...points.map(p=>Math.abs(p.value)),Math.abs(value))||1;
  const values=points.map(p=>p.value/scale);
  const average=mean(values),middle=median(values);
  const deviation=Math.sqrt(values.reduce((acc,v)=>acc+(v-average)**2,0)/(values.length-1));
  const mad=median(values.map(v=>Math.abs(v-middle)));
  const current=value/scale;
  return {mean:average*scale,median:middle*scale,stddev:deviation*scale,mad:mad*scale,
    z:deviation>Number.EPSILON?(current-average)/deviation:null,
    robustZ:mad>Number.EPSILON?(current-middle)/(1.4826*mad):null};
}

function trend(points){
  const origin=points[0].period_start,anchor=points[0].value;
  const scale=Math.max(...points.map(p=>Math.abs(p.value)))||1;
  const x=points.map(p=>(p.period_start-origin)/DAY),y=points.map(p=>p.value/scale-anchor/scale);
  const mx=mean(x),my=mean(y);
  let cov=0,xx=0,yy=0;
  for(let i=0;i<points.length;i++){
    const dx=x[i]-mx,dy=y[i]-my;
    cov+=dx*dy;
    xx+=dx*dx;
    yy+=dy*dy;
  }
  const slope=xx?cov/xx*scale:0;
  return {slopePerDay:slope,direction:slope===0?'flat':slope>0?'up':'down',
    rSquared:xx&&yy?Math.min(1,cov**2/(xx*yy)):null};
}

function change(recent,prior,unit){
  if(!prior)return null;
  const absolute=recent.value-prior.value;
  return {absolute,percent:unit==='%'||unit==='percent'||unit==='σ'||prior.value<=0?null:absolute/prior.value*100,
    percentagePoints:unit==='%'||unit==='percent'?absolute:null,
    elapsedDays:(recent.period_start-prior.period_start)/DAY,previous:{value:prior.value,period:prior.period_start,evidence:prior.evidence}};
}

function weeklySeasonality(rows,current,series){
  if(series.calendar!=='daily'||rows.length<365)return null;
  const weekday=new Date(current.period_start).getUTCDay();
  const previous=rows.filter(p=>new Date(p.period_start).getUTCDay()===weekday).slice(-26);
  if(previous.length<26||current.period_start-previous[0].period_start>30*7*DAY)return null;
  return {weekday,samples:previous.length,...baseline(previous,current.value)};
}

function contiguous(previous,current,series){
  const span=(current.period_start-previous.period_start)/DAY;
  if(series.calendar==='daily')return span===1;
  if(series.calendar==='weekly')return span===7;
  if(series.calendar==='nyse'||series.calendar==='nbp-a'){
    const open=series.calendar==='nyse'?nysePublicationDay:nbpPublicationDay;
    if(span<1||span>7||open(previous.period_start)!==true||open(current.period_start)!==true)return false;
    for(let i=1;i<span;i++)if(open(previous.period_start+i*DAY)!==false)return false;
    return true;
  }
  // A larger interval may include holidays or missing sessions.
  return series.calendar==='weekday'&&span>=1&&span<=3;
}

function isExtreme(point,threshold){
  return point.z!==null&&point.robustZ!==null&&Math.abs(point.z)>=threshold&&
    Math.abs(point.robustZ)>=threshold&&Math.sign(point.z)===Math.sign(point.robustZ);
}

export function analyzeSeries(series,rows,profile,cutoff){
  const policy=frequency[series.frequency];
  if(!policy||!profile.methods.includes('baseline')||rows.length<=policy.window)return null;
  const current=rows.at(-1),history=rows.slice(0,-1),sample=history.slice(-policy.window);
  const reference=baseline(sample,current.value);
  const smoothing=2/(sample.length+1);
  const ewma=sample.slice(1).reduce((avg,p)=>avg*(1-smoothing)+p.value*smoothing,sample[0].value);
  const seasonal=weeklySeasonality(history,current,series);
  const observations=rows.slice(-3);
  const previousWeek=history.findLast(p=>p.period_start<=current.period_start-7*DAY);
  const result={version:STAT_VERSION,asOf:cutoff,unit:series.unit,frequency:series.frequency,
    value:current.value,period:current.period_start,periodEnd:current.period_end,evidence:current.evidence,
    baseline:{...reference,count:sample.length,from:sample[0].period_start,to:sample.at(-1).period_start,
      latestEvidence:sample.at(-1).evidence,evidenceIds:sample.map(p=>p.evidence)},
    ewma:{value:ewma,alpha:smoothing},seasonal,trend:trend([...sample,current]),
    change:change(current,history.at(-1),series.unit),
    momentum:change(current,rows.at(-1-policy.compare),series.unit),momentumPeriods:policy.compare,
    weeklyChange:previousWeek&&current.period_start-previousWeek.period_start<=14*DAY?
      change(current,previousWeek,series.unit):null,
    ratePerDay:(current.value-sample.at(-1).value)*DAY/(current.period_start-sample.at(-1).period_start),
    signal:null};
  // Isolated outliers must agree under both dispersion estimators. Missing recent
  // periods, old readings and stationary baselines cannot produce a live alarm.
  if(!profile.methods.includes('anomaly')||cutoff-current.period_end>series.freshDays*DAY||
    observations.some((p,i)=>i>0&&!contiguous(observations[i-1],p,series)))return result;
  const consistent=seasonal===null||isExtreme(seasonal,3);
  if(consistent&&isExtreme(reference,3)){
    result.signal={method:'z-and-mad',direction:reference.z>0?'up':'down',level:Math.abs(reference.z)>=5?'high':'elevated',
      baseline:reference.median,scale:reference.mad*1.4826,standardized:reference.robustZ,
      deviation:current.value-reference.median,evidence:[current.evidence,sample.at(-1).evidence]};
  }
  // Score each recent reading against a window ending before that reading.
  const sustained=observations.map((p,i)=>{
    const past=rows.slice(0,rows.length-3+i).slice(-policy.window);
    return past.length===policy.window?baseline(past,p.value):null;
  });
  const sign=Math.sign(reference.z??0);
  if(sign&&consistent&&sustained.every(x=>x&&isExtreme(x,2)&&Math.sign(x.z)===sign)){
    result.signal={method:'sustained-z-and-mad',direction:sign>0?'up':'down',level:'high',
      baseline:reference.median,scale:reference.mad*1.4826,standardized:reference.robustZ,
      deviation:current.value-reference.median,evidence:[...observations.map(p=>p.evidence),sample.at(-1).evidence]};
  }
  return result;
}
