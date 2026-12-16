import {performance} from 'node:perf_hooks';
import {confirmCalibrated, exploreCalibrated, lifetimeAlpha} from '../server/statistics/calibrated-discovery.mjs';

const random=initial=>{
  let s=initial;
  const uniform=()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return ((s>>>0)+.5)/2**32;};
  return {uniform,normal:()=>Math.sqrt(-2*Math.log(uniform()))*Math.cos(2*Math.PI*uniform())};
};
function sample(seed,n,options={},offset=0){
  const {normal,uniform}=random(seed);
  const x=[],y=[],factors=[], innovations=[];
  for(let i=0;i<n;i++){
    const draw=()=>options.tail?normal()/Math.sqrt((normal()**2+normal()**2+normal()**2)/3):normal();
    const u=draw(),v=draw(),f=normal();
    const time=offset+i,scale=options.variance&&i>n/2?2.3:1;
    const phase=2*Math.PI*(time/(options.period??11.67)+(options.drift ? .000013*time*time : 0));
    const cycle=options.cycles?4*Math.sin(phase)+2*Math.cos(time/24.4*2*Math.PI):0;
    innovations.push(u);
    const signal=options.lag?(innovations[i-options.lag]??0):u;
    x.push(scale*u+(options.ar??0)*(x.at(-1)??0)+cycle+(options.factor?3*f:0));
    const rho=options.rho??0;
    y.push(scale*(rho*signal+Math.sqrt(1-rho*rho)*v)+(options.ar??0)*(y.at(-1)??0)+cycle+(options.factor?3*f:0));
    factors.push(f+(options.proxy?1.5*normal():0));
    if(options.drop&&i===Math.floor(n/3))y[i]=null;
    if(options.revised&&i===n-15)y[i]+=18*(uniform()-.5);
  }
  return {x,y,factors:options.control?[factors]:[]};
}
const started=performance.now(), cpu=process.cpuUsage();
const fit=(seed,options,n=190,frequency='daily')=>exploreCalibrated({...sample(seed,n,options),frequency,localGuard:'corrected'});
const key=(base,a,b)=>((base+Math.imul(a+1,0x9e3779b9)+Math.imul(b+1,0x85ebca6b))>>>0)||17;
const wilson=(x,n)=>{
  const p=x/n,z=1.959963984540054,d=1+z*z/n,m=(p+z*z/(2*n))/d,r=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;
  return [Math.max(0,m-r),Math.min(1,m+r)];
};

const mode=process.argv[2]??'scenarios';
if(mode==='streams'){
  const streams=192, slots=2056;
  const training=Array.from({length:slots},(_,i)=>fit(key(0x7b442687,i,0),
    i<16||(i+1)%64===0||i>=2048?{rho:.82}:{}));
  let zeroFailures=0,mixedFailures=0,falseTotal=0,trueTotal=0,lateTrue=0,fdr=0,calculated=0;
  for(let k=0;k<streams;k++){
    let falseA=0,falseB=0,trueB=0;
    for(const [i,t] of training.entries()){
      if(t.status!=='DISCOVERED')continue;
      const ordinal=i+1;
      const nullTest=confirmCalibrated(t,{...sample(key(0xdef3861a,k,i),222),ordinal});
      calculated++;
      falseA+=Number(nullTest.status==='VALIDATED');
      if(ordinal%64===0||ordinal>2048){
        const positive=confirmCalibrated(t,{...sample(key(0x458cb641,k,i),222,{rho:.82}),ordinal});
        trueB+=Number(positive.status==='VALIDATED');
        lateTrue+=Number(ordinal>2048&&positive.status==='VALIDATED');
      }else falseB+=Number(nullTest.status==='VALIDATED');
    }
    zeroFailures+=Number(falseA>0);
    mixedFailures+=Number(falseB>0);
    falseTotal+=falseB;trueTotal+=trueB;fdr+=falseB/Math.max(1,falseB+trueB);
  }
  console.log(JSON.stringify({streams,slots,screened:training.filter(t=>t.status==='DISCOVERED').length,calculated,
    zeroFailures,zeroCI:wilson(zeroFailures,streams),mixedFailures,mixedCI:wilson(mixedFailures,streams),
    falseTotal,trueTotal,lateTrue,lateTotal:streams*8,empiricalFDR:fdr/streams}));
}else if(mode==='scenarios'){
  const cases=[
    ['positive',{rho:.82}],['negative',{rho:-.82}],['lag',{rho:.82,lag:1}],['moderate',{rho:.5}],['weak',{rho:.25}],
    ['cycle-positive',{rho:.82,cycles:true}],['cycles',{cycles:true}],['drifting',{cycles:true,drift:true}],
    ['tail-null',{tail:true}],['tail-positive',{tail:true,rho:.82}],['variance',{variance:true}],
    ['serial',{ar:.7}],['integrated',{ar:1}],['known-factor',{factor:true,control:true}],
    ['hidden-factor',{factor:true}],['proxy',{factor:true,control:true,proxy:true}],['changes',{rho:.82},{rho:-.82}],
    ['vanishes',{rho:.82},{}],['lag-changes',{rho:.82,lag:1},{rho:.82}],['gap',{rho:.82},{rho:.82,drop:true}],
    ['outlying-revision',{rho:.82},{rho:.82,revised:true}],['short-daily',{rho:.82},null,76,56],
    ['weekly',{rho:.82},null,54,46,'weekly']
  ];
  const indices=[2049,4097,10001,100001,1000001], repetitions=256;
  for(const [j,[name,training,validation,n=190,m=222,frequency='daily']] of cases.entries()){
    const results=indices.map(()=>0),reasons={};let early=0,correct=0;
    for(let i=0;i<repetitions;i++){
      const fitted=fit(key(0x25d46e3b,i,j),training,n,frequency);
      const test=confirmCalibrated(fitted,{...sample(key(0xb22a1789,i,j),m,validation??training,n+(frequency==='weekly'?4:8)),ordinal:1});
      reasons[test.reason]=(reasons[test.reason]??0)+1;
      if(test.status!=='VALIDATED')continue;
      early++;
      for(const [k,index] of indices.entries())if(test.p<=lifetimeAlpha(index))results[k]++;
      if((training.lag??0)===test.lag&&test.p<=lifetimeAlpha(indices[0]))correct++;
    }
    console.log(JSON.stringify({name,repetitions,early,indices,results,ci:results.map(x=>wilson(x,repetitions)),correct,reasons}));
  }
}else throw Error('Expected streams or scenarios');
const cost=process.cpuUsage(cpu);
console.log(JSON.stringify({mode,wallSeconds:(performance.now()-started)/1000,cpuSeconds:(cost.user+cost.system)/1e6,maxRssMiB:process.resourceUsage().maxRSS/1024}));
