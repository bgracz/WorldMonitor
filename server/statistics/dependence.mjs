import {DAY} from './policy.mjs';

export const dependenceVersion='paired-differences-block-permutation-v2';
const minSample=48, blockSize=8, permutations=999;
export const minimumPairedPeriods=2*(minSample+2)+blockSize;
export const holdoutGap={daily:blockSize*DAY,weekly:blockSize*7*DAY,monthly:blockSize*28*DAY};
const supported=new Set(['daily','weekly','monthly']);
const methods=['pearson','spearman'];
const offsets=[0,-1,1];
const mean=values=>values.reduce((sum,value)=>sum+value/values.length,0);

export function pearson(x,y) {
  if(x.length!==y.length||x.length<3||x.some(v=>!Number.isFinite(v))||y.some(v=>!Number.isFinite(v)))return null;
  const scale=values=>{
    const magnitude=Math.max(...values.map(Math.abs))||1;
    const scaled=values.map(v=>v/magnitude),center=mean(scaled);
    return scaled.map(v=>v-center);
  };
  const a=scale(x),b=scale(y);
  let xy=0,xx=0,yy=0;
  for(let i=0;i<a.length;i++){xy+=a[i]*b[i];xx+=a[i]**2;yy+=b[i]**2;}
  return xx&&yy?Math.max(-1,Math.min(1,xy/Math.sqrt(xx*yy))):null;
}
function ranks(values){
  const sorted=values.map((value,i)=>({value,i})).sort((a,b)=>a.value-b.value);
  const out=[];
  for(let lo=0;lo<sorted.length;){
    let hi=lo+1;
    while(hi<sorted.length&&sorted[hi].value===sorted[lo].value)hi++;
    for(let i=lo;i<hi;i++)out[sorted[i].i]=(lo+1+hi)/2;
    lo=hi;
  }
  return out;
}
export function spearman(x,y){
  if(x.some(v=>!Number.isFinite(v))||y.some(v=>!Number.isFinite(v)))return null;
  return pearson(ranks(x),ranks(y));
}

function period(ts,end,frequency){
  const date=new Date(ts);
  if(!Number.isSafeInteger(ts)||!Number.isSafeInteger(end)||ts%DAY!==0)return null;
  if(frequency==='monthly'){
    if(date.getUTCDate()!==1||end!==Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,1))return null;
    return date.getUTCFullYear()*12+date.getUTCMonth();
  }
  const span=frequency==='weekly'?7*DAY:DAY;
  if(end!==ts+span)return null;
  const day=ts/DAY;
  return frequency==='weekly'?Math.floor(day/7)+((day%7+7)%7)/8:day;
}

function differences(rows,frequency,from,to,asOf){
  const points=new Map();
  for(const row of rows){
    if(row.period_start<from||row.period_end>to||row.period_end>asOf)continue;
    if(!row.evidence||!Number.isFinite(row.value)||!Number.isFinite(row.indexed_at)||
      [row.indexed_at,row.available_at,row.fetched_at,row.published_at].some(x=>x!=null&&(!Number.isFinite(x)||x>asOf)))continue;
    const key=period(row.period_start,row.period_end,frequency);
    if(key===null)return null;
    // Input is the PIT-selected revision. Duplicate slots are ambiguous.
    if(points.has(key))return null;
    points.set(key,row);
  }
  const result=new Map();
  for(const [key,row] of points){
    const previous=points.get(key-1);
    if(!previous)continue;
    const value=row.value-previous.value;
    if(Number.isFinite(value))result.set(key,{value,row,previous});
  }
  return result;
}

function sharedRun(x,y,lag){
  let longest=[],active=[],last=-Infinity;
  for(const [slot,a] of [...x].sort(([a],[b])=>a-b)){
    const b=y.get(slot+lag);
    if(!b)continue;
    if(slot!==last+1)active=[];
    active.push({a,b});last=slot;
    if(active.length>longest.length)longest=active;
  }
  return longest;
}
function spread(x){
  const center=mean(x);
  return Math.sqrt(mean(x.map(v=>(v-center)**2)));
}
function roughlyStable(values){
  const mu=mean(values),sd=spread(values);
  if(!Number.isFinite(sd)||sd===0)return false;
  const halves=[values.slice(0,values.length/2),values.slice(values.length/2)];
  const season=values.slice(0,-7);
  return halves.every(v=>Math.abs(mean(v)-mu)<=sd*.5&&spread(v)>=sd*.5&&spread(v)<=sd*2)&&
    Math.abs(pearson(values.slice(0,-1),values.slice(1))??1)<.7&&
    Math.abs(pearson(season,values.slice(7))??1)<.7;
}

function blockTest(rows,method,seed){
  const n=Math.floor(rows.length/blockSize)*blockSize;
  if(n<minSample)return {status:'INSUFFICIENT_HISTORY',n,reason:'mniej niż sześć pełnych bloków'};
  const used=rows.slice(-Math.min(n,256));
  let x=used.map(p=>p.a.value),y=used.map(p=>p.b.value);
  const coefficient=method==='spearman'?spearman:pearson;
  const rolling=[];
  for(let i=0;i+24<=used.length;i+=12)rolling.push({
    first:used[i].a.row.period_start,last:used[i+23].a.row.period_end,
    r:coefficient(x.slice(i,i+24),y.slice(i,i+24))
  });
  if(!roughlyStable(x)||!roughlyStable(y))return {status:'INCONCLUSIVE',n:used.length,reason:'brak wariancji lub niestabilna dynamika/autokorelacja'};
  if(method==='spearman'){x=ranks(x);y=ranks(y);}
  const r=pearson(x,y);
  const blocks=Array.from({length:y.length/blockSize},(_,i)=>y.slice(i*blockSize,(i+1)*blockSize));
  let hits=0;
  const random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/2**32;};
  for(let turn=0;turn<permutations;turn++){
    const order=blocks.slice();
    for(let j=order.length-1;j>0;j--){
      const k=Math.floor(random()*(j+1));
      [order[j],order[k]]=[order[k],order[j]];
    }
    const value=pearson(x,order.flat());
    if(value!==null&&Math.abs(value)>=Math.abs(r)-1e-12)hits++;
  }
  return {status:'DISCOVERED',n:used.length,r,p:(hits+1)/(permutations+1),ci:null,rolling,
    first:used[0].a.row.period_start,last:used.at(-1).a.row.period_end,
    evidence:[...new Set(used.flatMap(({a,b})=>[a.row.evidence,a.previous.evidence,b.row.evidence,b.previous.evidence]))]};
}

/** Benjamini–Yekutieli correction for a declared family, retaining untestable hypotheses as p=1. */
export function adjustFamily(values){
  if(!values.length)return [];
  const sorted=values.map((p,id)=>({id,p:Number.isFinite(p)?Math.min(1,Math.max(0,p)):1})).sort((a,b)=>a.p-b.p);
  const n=sorted.length, harmonic=sorted.reduce((sum,_,i)=>sum+1/(i+1),0);
  const adjusted=[];
  let bound=1;
  for(let i=n-1;i>=0;i--){
    bound=Math.min(bound,sorted[i].p*n*harmonic/(i+1));
    adjusted[sorted[i].id]=bound;
  }
  return adjusted;
}

/**
 * Caller provides independent PIT-selected snapshots at the two cutoffs.
 * Lags are period shifts, never row offsets. Positive lag means y follows x.
 */
export function assessPair({train,holdout,frequency,holdoutFrequency=frequency,split,asOf}){
  if(!supported.has(frequency)||holdoutFrequency!==frequency||!Number.isSafeInteger(split)||
    !Number.isSafeInteger(asOf)||split>=asOf)return {status:'INCOMPATIBLE',tests:[]};
  const validationStart=split+holdoutGap[frequency];
  if(validationStart>=asOf)return {status:'INSUFFICIENT_HISTORY',tests:[]};
  const resolve=(batch,start,end)=>batch.map(rows=>differences(rows,frequency,start,end,end));
  const training=resolve(train,-Infinity,split),testing=resolve(holdout,validationStart,asOf);
  if(training.includes(null)||testing.includes(null))return {status:'INVALIDATED',reason:'zdublowany lub niekanoniczny okres',tests:[]};
  const tests=methods.flatMap((method,m)=>offsets.map((lag,j)=>({
    method,lag,discovery:blockTest(sharedRun(...training,lag),method,0x53712f01+m*17+j)
  })));
  const adjusted=adjustFamily(tests.map(t=>t.discovery.p));
  for(const [i,test] of tests.entries()){
    test.discovery.q=adjusted[i];
    test.status=test.discovery.status;
    if(test.status!=='DISCOVERED')continue;
    if(test.discovery.q>.05||Math.abs(test.discovery.r)<.35){test.status='REJECTED';continue;}
    const valid=blockTest(sharedRun(...testing,test.lag),test.method,0x303712f1+i);
    test.validation=valid;
    if(valid.status!=='DISCOVERED'){test.status='INCONCLUSIVE';continue;}
    valid.q=Math.min(1,valid.p*tests.length);
    const consistent=pass=>pass.rolling.filter(w=>w.r!==null&&Math.sign(w.r)===Math.sign(test.discovery.r)).length/pass.rolling.length;
    test.stability=Math.min(consistent(test.discovery),consistent(valid));
    test.status=valid.q<=.05&&Math.sign(valid.r)===Math.sign(test.discovery.r)&&Math.abs(valid.r)>=.35&&test.stability>=.75?'VALIDATED':'REJECTED';
  }
  return {status:tests.some(t=>t.status==='VALIDATED')?'VALIDATED':'INCONCLUSIVE',version:dependenceVersion,
    split,validationStart,asOf,frequency,transformation:'first-difference',blockSize,permutations,tests,
    limitations:['Brak wniosku przyczynowego','Istotność zależy od przybliżonej wymienności bloków','Brak skalibrowanego przedziału ufności']};
}
