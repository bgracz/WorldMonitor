import {DAY} from './policy.mjs';

export const eventStudyVersion='daily-benchmark-placebo-v1';
const invalid=(reason,status='INCONCLUSIVE')=>({status,reason,version:eventStudyVersion});
const average=x=>x.reduce((sum,v)=>sum+v/x.length,0);
function canonical(rows,cutoff){
  const byDay=new Map();
  for(const p of rows){
    if(!Number.isSafeInteger(p.period_start)||p.period_start%DAY||p.period_end!==p.period_start+DAY||
      !Number.isFinite(p.value)||!p.evidence||!Number.isFinite(p.indexed_at))return null;
    if(p.period_end>cutoff||[p.indexed_at,p.available_at,p.fetched_at,p.published_at]
      .some(x=>x!=null&&(!Number.isFinite(x)||x>cutoff)))continue;
    if(byDay.has(p.period_start))return null;
    byDay.set(p.period_start,p);
  }
  return byDay;
}

/** Separate point-in-time inputs for estimation and retrospective outcome. */
export function studyEvent({event,overlaps,train,outcome,asOf,horizon=3,frequency='daily'}){
  if(frequency!=='daily'||![1,3,5].includes(horizon))return invalid('Nieobsługiwana częstotliwość lub okno','INCOMPATIBLE');
  if(!event?.evidence||event.precision!=='exact'||!Number.isSafeInteger(event.at)||!Number.isSafeInteger(event.available)||
    !Number.isSafeInteger(asOf)||event.available>asOf||event.at>asOf||!Array.isArray(overlaps)||
    overlaps.some(x=>!Number.isSafeInteger(x)))return invalid('Brak potwierdzonego czasu zdarzenia, dostępności lub kontroli nakładania','INVALIDATED');
  const start=(Math.floor(Math.max(event.at,event.available)/DAY)+1)*DAY;
  const end=start+horizon*DAY;
  if(overlaps.some(x=>x>=start-DAY&&x<end))return invalid('Nakładające się udokumentowane zdarzenia');
  if(end>asOf)return invalid('Okno efektu jeszcze trwa','VALIDATION_PENDING');

  const before=train.map(rows=>canonical(rows,Math.min(event.at,event.available)));
  const after=outcome.map(rows=>canonical(rows,asOf));
  if(before.length!==2||after.length!==2||[...before,...after].some(x=>!x))return invalid('Niespójne lub powielone okresy','INVALIDATED');
  function block(series,first,count){
    const paired=[];
    for(let i=0;i<count;i++){
      const t=first+i*DAY;
      const [a,b]=series.map(s=>s.get(t));
      const [a0,b0]=series.map(s=>s.get(t-DAY));
      if(!a||!b||!a0||!b0||Math.min(a.value,a0.value,b.value,b0.value)<=0)return null;
      paired.push({t,y:Math.log(a.value)-Math.log(a0.value),x:Math.log(b.value)-Math.log(b0.value),
        proofs:[a.evidence,a0.evidence,b.evidence,b0.evidence]});
    }
    return paired;
  }
  const boundary=Math.floor(Math.min(event.at,event.available)/DAY)*DAY;
  const placebos=24, trainDays=60;
  const estimation=block(before,boundary-(trainDays+placebos*horizon)*DAY,trainDays);
  const control=block(before,boundary-placebos*horizon*DAY,placebos*horizon);
  const observed=block(after,start,horizon);
  if(!estimation||!control||!observed)return invalid('Za krótka lub nieciągła historia instrumentu i benchmarku','INSUFFICIENT_HISTORY');
  const x=average(estimation.map(p=>p.x)),y=average(estimation.map(p=>p.y));
  const variance=estimation.reduce((sum,p)=>sum+(p.x-x)**2,0);
  if(variance<=Number.EPSILON)return invalid('Benchmark bez dostatecznej wariancji');
  const beta=estimation.reduce((sum,p)=>sum+(p.x-x)*(p.y-y),0)/variance,alpha=y-beta*x;
  const expected=p=>alpha+beta*p.x;
  const residual=rows=>rows.reduce((sum,p)=>sum+p.y-expected(p),0);
  const effects=Array.from({length:placebos},(_,i)=>residual(control.slice(i*horizon,(i+1)*horizon)));
  const effect=residual(observed);
  const p=(1+effects.filter(x=>Math.abs(x)>=Math.abs(effect)).length)/(effects.length+1);
  return {version:eventStudyVersion,status:'DISCOVERED',frequency,horizon,start,end,
    targetChange:observed.reduce((sum,p)=>sum+p.y,0),benchmarkExpectedChange:observed.reduce((sum,p)=>sum+expected(p),0),
    effect,p,placebos,alpha,beta,ci:null,
    proof:[...new Set([event.evidence,...estimation.concat(control,observed).flatMap(p=>p.proofs)])],
    limitations:['Stopy logarytmiczne w dobach UTC, bez interpolacji',
      'Empiryczny wynik placebo, przed korektą rodziny zdarzeń i oceną trwałości',
      'Zmiana względem benchmarku nie dowodzi przyczyny']};
}
