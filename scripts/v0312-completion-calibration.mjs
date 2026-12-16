import {confirmCalibrated,exploreCalibrated,lifetimeAlpha} from '../server/statistics/calibrated-discovery.mjs';
import {studyProfiles} from '../server/statistics/study-profiles.mjs';

function random(seed){
  let x=seed||13;
  const u=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return ((x>>>0)+.5)/2**32;};
  return {u,normal:()=>Math.sqrt(-2*Math.log(u()))*Math.cos(2*Math.PI*u())};
}
const key=(a,b,c)=>((a+Math.imul(b+1,0x9e3779b9)+Math.imul(c+1,0x85ebca6b))>>>0)||17;
const fit=values=>exploreCalibrated({...values,localGuard:'corrected'});
function sample(seed,n,{rho=0,ar=0,cycles=false,drift=false,tails=false,lag=0,at=0}={}){
  const {normal,u}=random(seed),x=[],y=[],innovation=[];
  const phase=u()*2*Math.PI;
  const draw=()=>tails?normal()/Math.sqrt((normal()**2+normal()**2+normal()**2)/3):normal();
  for(let i=0;i<n;i++){
    const a=draw(),b=draw(),t=i+at;
    const wave=cycles?3*Math.sin(phase+t/13.73*2*Math.PI+(drift ? .00004*t*t : 0))+2*Math.cos(t/6.41*2*Math.PI):0;
    innovation.push(a);
    x.push(a+ar*(x.at(-1)??0)+wave);
    y.push(rho*(innovation[i-lag]??0)+Math.sqrt(1-rho*rho)*b+ar*(y.at(-1)??0)+wave);
  }
  return {x,y};
}
const wilson=(x,n)=>{
  const p=x/n,z=1.959963984540054,d=1+z*z/n,m=(p+z*z/(2*n))/d,r=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;
  return [Math.max(0,m-r),Math.min(1,m+r)];
};
const mode=process.argv[2]??'scenarios', profiles=Object.entries(studyProfiles), started=performance.now();
if(mode==='scenarios'){
  const indices=[2049,10_001,100_001];
  const cases={positive:{rho:.82},negative:{rho:-.82},lag:{rho:.82,lag:1},moderate:{rho:.5},weak:{rho:.25},
    white:{},autocorrelation:{ar:.7},tails:{tails:true},strongTails:{rho:.82,tails:true},
    stableCycles:{cycles:true},driftingCycles:{cycles:true,drift:true},effectWithCycles:{rho:.82,cycles:true}};
  for(const [k,[profile,p]] of profiles.slice(0,2).entries()){
    for(const [j,[name,options]] of Object.entries(cases).entries()){
      const counts=indices.map(()=>0);let early=0,correctLag=0;
      for(let i=0;i<256;i++){
        const model=fit(sample(key(0x653f09bb+k*177,i,j),p.training,options));
        const outcome=confirmCalibrated(model,{...sample(key(0xfaa1cde7+k*179,i,j),p.validation,{...options,at:p.training+p.gap}),ordinal:1});
        if(outcome.status!=='VALIDATED')continue;
        early++;
        if(outcome.lag===(options.lag??0)&&outcome.p<=lifetimeAlpha(indices[0]))correctLag++;
        indices.forEach((ordinal,index)=>{if(outcome.p<=lifetimeAlpha(ordinal))counts[index]++;});
      }
      console.log(JSON.stringify({profile,name,early,correctLag,counts,ci:counts.map(x=>wilson(x,256))}));
    }
  }
}else if(mode==='streams'){
  const repetitions=192, prescreens=2056;
  // A fixed deck of independent training populations, with full future draws per stream.
  const deck=Array.from({length:prescreens},(_,i)=>{
    const [name,p]=profiles[i%profiles.length];
    const strong=i<16||i>=2048||i%64===63;
    return {name,p,model:fit(sample(key(0x9a5376fd,i,0),p.training,strong?{rho:.82}:{})),positive:i>=2048||i%64===63,i};
  });
  const queued=deck.filter(t=>t.model.status==='DISCOVERED');
  let nullFailures=0,mixedFailures=0,lateDetected=0,lateCount=0;
  let laterForcedDetected=0,laterForcedCount=0;
  for(let j=0;j<repetitions;j++){
    let hits=0,mixed=0,ordinal=0;
    for(const {model,p,i,positive} of queued){
      ordinal++;
      const v=confirmCalibrated(model,{...sample(key(0xd38f291b,j,i),p.validation),ordinal});
      hits+=Number(v.status==='VALIDATED');
      if(!positive){mixed+=Number(v.status==='VALIDATED');continue;}
      const actual=confirmCalibrated(model,{...sample(key(0xa4b726fe,j,i),p.validation,{rho:.82}),ordinal});
      if(i>=2048){
        lateCount++;
        lateDetected+=Number(actual.status==='VALIDATED');
        laterForcedCount++;
        laterForcedDetected+=Number(actual.status==='VALIDATED'&&actual.p<=lifetimeAlpha(2049+ordinal));
      }
    }
    nullFailures+=Number(hits>0);
    mixedFailures+=Number(mixed>0);
  }
  console.log(JSON.stringify({repetitions,prescreens,reachedOrdinal:queued.length,
    screeningsByProfile:Object.fromEntries(profiles.map(([name])=>[name,queued.filter(t=>t.name===name).length])),
    nullFailures,mixedFailures,nullCI:wilson(nullFailures,repetitions),mixedCI:wilson(mixedFailures,repetitions),
    lateDetected,lateCount,laterForcedDetected,laterForcedCount}));
}else if(mode==='robust-screen'){
  // Engineering screen only. The T null after an estimated nonlinear
  // transformation still requires an independent model and rejection trial.
  const median=values=>{
    const sorted=values.toSorted((a,b)=>a-b),mid=Math.floor(values.length/2);
    return values.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
  };
  const clamp=training=>{
    const center=median(training),scale=1.4826*median(training.map(v=>Math.abs(v-center)));
    return x=>Math.max(center-4*scale,Math.min(center+4*scale,x));
  };
  const scenarios={
    shortCycles:{p:studyProfiles['SHORT-TERM'],options:{rho:.82,cycles:true}},
    shortHeavy:{p:studyProfiles['SHORT-TERM'],options:{rho:.82,tails:true}},
    standardHeavy:{p:studyProfiles.STANDARD,options:{rho:.82,tails:true}},
    heavyNull:{p:studyProfiles.STANDARD,options:{tails:true}},
    shortDrifting:{p:studyProfiles['SHORT-TERM'],options:{rho:.82,cycles:true,drift:true}},
    weekly:{p:{training:52,validation:48,gap:4},options:{rho:.82},frequency:'weekly'},
    weeklyNull:{p:{training:52,validation:48,gap:4},options:{ar:.65},frequency:'weekly'},
  };
  const n=96;
  for(const [j,[name,{p,options,frequency='daily'}]] of Object.entries(scenarios).entries()){
    const results={};
    for(let i=0;i<n;i++){
      const train=sample(key(0x10ad248f,i,j),p.training,options);
      const test=sample(key(0xdbaf310b,i,j),p.validation,{...options,at:p.training+p.gap});
      const clipX=clamp(train.x),clipY=clamp(train.y);
      for(const variant of ['baseline','winsorized',...(frequency==='weekly'?['fixedLagZero']:[])]){
        const transform=variant==='winsorized'?d=>({x:d.x.map(clipX),y:d.y.map(clipY)}):d=>d;
        let model=fit({...transform(train),frequency});
        if(variant==='fixedLagZero'&&model.status==='DISCOVERED'){
          const selected=model.candidates.find(x=>x.lag===0);
          model=selected.r!==null&&selected.df>=24&&Math.abs(selected.r)>=.30?
            {...model,selected}:{status:'REJECTED',reason:'weak-exploratory-zero-lag'};
        }
        const result=confirmCalibrated(model,{...transform(test),ordinal:2049});
        const reasons=results[variant]??={};
        const label=result.reason==='model-assumptions'?result.flags.join('+'):result.reason;
        reasons[label]=(reasons[label]??0)+1;
      }
    }
    console.log(JSON.stringify({name,n,results}));
  }
}else throw Error('Expected scenarios, streams or robust-screen');
console.log(JSON.stringify({mode,wallSeconds:(performance.now()-started)/1000,cpuSeconds:Object.values(process.cpuUsage()).reduce((a,b)=>a+b)/1e6,
  maxRssMiB:process.resourceUsage().maxRSS/1024}));
