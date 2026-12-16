import {DAY} from './policy.mjs';
import {pearson} from './dependence.mjs';
import {fSurvival} from './calibrated-discovery.mjs';

export const eventStudyVersion='daily-benchmark-placebo-v1';
export const eventObservationVersion='daily-benchmark-observation-v2';
export const eventJointVersion='daily-benchmark-joint-v3';
export const eventJointDesign=Object.freeze({training:60,horizons:Object.freeze([1,3,5]),placebos:48,gap:7});
export const eventJointTrainingPeriods=eventJointDesign.training+eventJointDesign.horizons.at(-1)*eventJointDesign.placebos+eventJointDesign.gap+1;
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

// The non-overlapping increments span the three nested horizon contrasts.
function predictionTest(observed, expected, xMean, xSS, variance, count, horizons){
  const blocks=horizons.map((end,i)=>observed.slice(horizons[i-1]??0,end));
  const terms=blocks.map(rows=>({
    length:rows.length,
    centered:rows.reduce((sum,p)=>sum+(p.x-xMean),0),
    residual:rows.reduce((sum,p)=>sum+p.y-expected(p),0),
  }));
  const q=terms.length, lower=[], whitened=[];
  for(let i=0;i<q;i++){
    const a=terms[i];
    lower[i]=[];
    for(let j=0;j<=i;j++){
      const b=terms[j];
      let v=a.length*b.length/count+a.centered*b.centered/xSS;
      if(i===j)v+=a.length;
      for(let k=0;k<j;k++)v-=lower[i][k]*lower[j][k];
      lower[i][j]=i===j?Math.sqrt(v):v/lower[j][j];
    }
    const projection=whitened.reduce((sum,value,j)=>sum+value*lower[i][j],0);
    whitened.push((a.residual-projection)/lower[i][i]);
  }
  const f=whitened.reduce((sum,x)=>sum+x*x,0)/(q*variance), df=count-2;
  const p=fSurvival(f,q,df);
  return p===null?null:{f,p,df:[q,df]};
}

export function studyJointEvent({event,overlaps,train,outcome,asOf,frequency='daily'}){
  const {training,horizons,placebos,gap}=eventJointDesign, width=horizons.at(-1);
  const refuse=(status,reason)=>({version:eventJointVersion,status,reason});
  if(frequency!=='daily')return refuse('INCOMPATIBLE','Nieobsługiwana częstotliwość');
  if(!event?.evidence||event.precision!=='exact'||!Number.isSafeInteger(event.at)||!Number.isSafeInteger(event.available)||
    !Number.isSafeInteger(asOf)||event.available>asOf||event.at>asOf||!Array.isArray(overlaps)||
    overlaps.some(x=>!Number.isSafeInteger(x)))return refuse('INVALIDATED','Nieweryfikowalny czas zdarzenia lub kontroli');
  const start=(Math.floor(Math.max(event.at,event.available)/DAY)+1)*DAY, end=start+width*DAY;
  if(end>asOf)return refuse('VALIDATION_PENDING','Okno reakcji nadal trwa');
  if(overlaps.some(x=>x>=start-DAY&&x<end))return refuse('INCONCLUSIVE','Nakładające się udokumentowane zdarzenia');
  const cutoff=Math.min(event.at,event.available);
  const before=train.map(rows=>canonical(rows,cutoff)), after=outcome.map(rows=>canonical(rows,asOf));
  if(before.length!==2||after.length!==2||[...before,...after].some(x=>!x))return refuse('INVALIDATED','Niespójne lub powielone okresy');
  const controlEnd=(Math.floor(cutoff/DAY)-gap)*DAY, controlStart=controlEnd-placebos*width*DAY;
  const estimation=block(before,controlStart-training*DAY,training);
  const control=block(before,controlStart,placebos*width);
  const observed=block(after,start,width);
  if(!estimation||!control||!observed)return refuse('INSUFFICIENT_HISTORY','Za krótka lub nieciągła historia instrumentu i benchmarku');
  const xMean=average(estimation.map(p=>p.x)), yMean=average(estimation.map(p=>p.y));
  const xSS=estimation.reduce((sum,p)=>sum+(p.x-xMean)**2,0);
  if(xSS<=Number.EPSILON)return refuse('INCONCLUSIVE','Benchmark bez dostatecznej wariancji');
  const beta=estimation.reduce((sum,p)=>sum+(p.x-xMean)*(p.y-yMean),0)/xSS;
  const alpha=yMean-beta*xMean, expected=p=>alpha+beta*p.x;
  const residual=rows=>rows.reduce((sum,p)=>sum+p.y-expected(p),0);
  const scale=values=>values.reduce((sum,x)=>sum+x*x,0);
  const variance=scale(estimation.map(p=>p.y-expected(p)))/(training-2);
  if(!(variance>Number.EPSILON))return refuse('INCONCLUSIVE','Model bez dostatecznej wariancji reszt');
  const windowsFor=rows=>horizons.map(horizon=>{
    const window=rows.slice(0,horizon);
    const centered=window.reduce((sum,p)=>sum+(p.x-xMean),0);
    const predictionVariance=variance*(horizon+horizon*horizon/training+centered*centered/xSS);
    const effect=residual(window);
    return {horizon,effect,score:Math.abs(effect)/Math.sqrt(predictionVariance),
      targetChange:window.reduce((sum,p)=>sum+p.y,0),benchmarkExpectedChange:window.reduce((sum,p)=>sum+expected(p),0)};
  });
  const controlBlocks=Array.from({length:placebos},(_,i)=>control.slice(i*width,(i+1)*width))
    .filter(rows=>!overlaps.some(at=>at>=rows[0].t-DAY&&at<rows.at(-1).t+DAY));
  if(controlBlocks.length<24)return refuse('INCONCLUSIVE','Zbyt mało prób placebo bez nakładających się zdarzeń');
  const maxScore=rows=>Math.max(...rows.map(p=>p.score));
  const maxima=controlBlocks.map(rows=>maxScore(windowsFor(rows))), windows=windowsFor(observed);
  const empiricalRank=score=>(1+maxima.filter(x=>x>=score).length)/(maxima.length+1);
  const errors=control.map(p=>p.y-expected(p));
  const lagOne=pearson(errors.slice(0,-1),errors.slice(1));
  const quarters=Array.from({length:4},(_,i)=>scale(errors.slice(i*errors.length/4,(i+1)*errors.length/4)));
  const varianceRatio=Math.min(...quarters)>0?Math.max(...quarters)/Math.min(...quarters):null;
  const squared=errors.map(x=>x*x);
  const volatilityLag=pearson(squared.slice(0,-1),squared.slice(1));
  // These vetoes flag visible violations; passing them does not establish a null law.
  const comparable=lagOne!==null&&Math.abs(lagOne)<.2&&varianceRatio!==null&&varianceRatio<4&&
    volatilityLag!==null&&Math.abs(volatilityLag)<.2;
  return {version:eventJointVersion,status:comparable?'OBSERVED':'INCONCLUSIVE',
    reason:comparable?null:'Widoczna niestabilność wariancji lub zależność czasowa reszt',
    frequency,start,end,cutoff:asOf,
    estimation:{from:estimation[0].t,to:controlStart,alpha,beta,variance},
    placebo:{from:controlStart,to:controlEnd,count:maxima.length,omitted:placebos-maxima.length,diagnosticRank:empiricalRank(maxScore(windows))},
    modelDiagnostic:predictionTest(observed,expected,xMean,xSS,variance,training,horizons),
    diagnostics:{lagOne,varianceRatio,volatilityLag,comparable},
    windows:windows.map(({score,...row})=>({...row,status:comparable?'OBSERVED':'INCONCLUSIVE',
      diagnosticRank:empiricalRank(score),proof:[...new Set(observed.slice(0,row.horizon).flatMap(p=>p.proofs))]})),
    proof:[...new Set([event.evidence,...estimation.concat(control,observed).flatMap(p=>p.proofs)])],
    limits:['Trzy horyzonty oceniane wspólnie na tych samych rozłącznych blokach pięciodniowych.',
      'Ranga placebo i test F są diagnostyczne. Wymienność bloków i model niezależnych reszt wymagają odrębnego potwierdzenia.',
      'Zmiana względem benchmarku pozostaje obserwacją. Wynik może zależeć od pominiętych zdarzeń i wspólnych szoków.']};
}
