import {DAY} from './policy.mjs';
import {pearson} from './dependence.mjs';

export const eventStudyVersion='daily-benchmark-placebo-v1';
export const eventObservationVersion='daily-benchmark-observation-v2';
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
export function studyEvent({event,overlaps,train,outcome,asOf,horizon=3,frequency='daily',placebos=24}){
  if(frequency!=='daily'||![1,3,5].includes(horizon)||![24,48].includes(placebos))return invalid('Nieobsługiwana częstotliwość lub okno','INCOMPATIBLE');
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
  const trainDays=60;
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
  const lagOne=pearson(effects.slice(0,-1),effects.slice(1));
  const split=effects.length/2, scale=x=>x.reduce((s,v)=>s+v*v,0);
  const variances=[scale(effects.slice(0,split)),scale(effects.slice(split))];
  const diagnostics={lagOne,varianceRatio:Math.min(...variances)>0?Math.max(...variances)/Math.min(...variances):null};
  const p=(1+effects.filter(x=>Math.abs(x)>=Math.abs(effect)).length)/(effects.length+1);
  return {version:eventStudyVersion,status:'DISCOVERED',frequency,horizon,start,end,
    targetChange:observed.reduce((sum,p)=>sum+p.y,0),benchmarkExpectedChange:observed.reduce((sum,p)=>sum+expected(p),0),
    effect,p,placebos,alpha,beta,ci:null,diagnostics,
    proof:[...new Set([event.evidence,...estimation.concat(control,observed).flatMap(p=>p.proofs)])],
    limitations:['Stopy logarytmiczne w dobach UTC, bez interpolacji',
      'Empiryczny wynik placebo, przed korektą rodziny zdarzeń i oceną trwałości',
      'Zmiana względem benchmarku nie dowodzi przyczyny']};
}

// Event evidence is deliberately observational. A conditional placebo ranking
// within an event never serves as confirmation across an unbounded event stream.
export function studyEventFamily(args){
  const horizons=[1,3,5];
  const results=horizons.map(horizon=>{
    const result=studyEvent({...args,horizon,placebos:48});
    if(result.status!=='DISCOVERED')return {horizon,status:result.status,reason:result.reason};
    const {diagnostics,p,...data}=result;
    const adequate=diagnostics.lagOne!==null&&Math.abs(diagnostics.lagOne)<.45&&
      diagnostics.varianceRatio!==null&&diagnostics.varianceRatio<4;
    return {...data,version:eventObservationVersion,status:adequate?'OBSERVED':'INCONCLUSIVE',
      diagnostic:adequate?'placebo-rank-only':'placebo-exchangeability-unverified',
      placeboRank:p,withinEventUpperBound:adequate?Math.min(1,p*horizons.length):null,diagnostics};
  });
  const errors=results.map(r=>r.status);
  const status=errors.includes('OBSERVED')?'OBSERVED':errors.every(x=>x==='INSUFFICIENT_HISTORY')?'INSUFFICIENT_HISTORY':
    errors.every(x=>x==='VALIDATION_PENDING')?'VALIDATION_PENDING':errors.every(x=>x==='INVALIDATED')?'INVALIDATED':'INCONCLUSIVE';
  return {version:eventObservationVersion,status,frequency:'daily',cutoff:args.asOf,
    windows:results,proof:[...new Set(results.flatMap(r=>r.proof??[]))],
    limits:['Porównanie z benchmarkiem przy tym samym oknie i 48 niepokrywających się próbach placebo.',
      'Skorygowano trzy horyzonty w obrębie zdarzenia. Minimalna skorygowana ranga 3/49 przekracza 5%.',
      'Wynik obserwacyjny pozostaje poza formalną publikacją i wnioskowaniem przyczynowym.']};
}
