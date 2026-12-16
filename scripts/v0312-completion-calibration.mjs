import {confirmCalibrated,exploreCalibrated,lifetimeAlpha} from '../server/statistics/calibrated-discovery.mjs';
import {studyProfiles} from '../server/statistics/study-profiles.mjs';
import {nbpPublicationDay,nysePublicationDay} from '../server/freshness.mjs';
import {DAY} from '../server/statistics/policy.mjs';
import {conditionalLabelScore} from '../server/statistics/label-score.mjs';
import {confirmSingleDaySessions,singleDaySessionWindow} from '../server/statistics/single-day-session.mjs';

function random(seed){
  let x=seed||13;
  const u=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return ((x>>>0)+.5)/2**32;};
  return {u,normal:()=>Math.sqrt(-2*Math.log(u()))*Math.cos(2*Math.PI*u())};
}
const key=(a,b,c)=>((a+Math.imul(b+1,0x9e3779b9)+Math.imul(c+1,0x85ebca6b))>>>0)||17;
const fit=values=>exploreCalibrated({...values,localGuard:'corrected'});
function sample(seed,n,{rho=0,ar=0,cycles=false,drift=false,tails=false,lag=0,at=0,randomCycles=false,varianceShift=false}={}){
  const {normal,u}=random(seed),x=[],y=[],innovation=[];
  const phase=u()*2*Math.PI;
  const [long,short]=randomCycles?[11.4+3.4*u(),5.3+2.2*u()]:[13.73,6.41];
  const draw=()=>tails?normal()/Math.sqrt((normal()**2+normal()**2+normal()**2)/3):normal();
  for(let i=0;i<n;i++){
    const scale=varianceShift?(i<n/2?.7:2.5):1;
    const a=draw()*scale,b=draw()*scale,t=i+at;
    const wave=cycles?3*Math.sin(phase+t/long*2*Math.PI+(drift ? (randomCycles?.00024:.00004)*t*t : 0))+2*Math.cos(t/short*2*Math.PI):0;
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
const median=values=>{
  const sorted=values.toSorted((a,b)=>a-b),mid=Math.floor(values.length/2);
  return values.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
};

function clippedScore(train,holdout,ordinal){
  const model=fit(train);
  if(model.status!=='DISCOVERED')return model;
  const {lag,r}=model.selected;
  const center=median(train.x), deviation=1.4826*median(train.x.map(v=>Math.abs(v-center)));
  if(!(deviation>0))return {status:'INCONCLUSIVE',reason:'zero-scale'};
  const threshold=median(train.y), weights=[],labels=[];
  for(let i=0;i<holdout.x.length;i++){
    if(i+lag<0||i+lag>=holdout.y.length)continue;
    weights.push(6+Math.sign(r)*Math.max(-6,Math.min(6,Math.round(1.5*(holdout.x[i]-center)/deviation))));
    labels.push(holdout.y[i+lag]>threshold);
  }
  const p=conditionalLabelScore(weights,labels);
  return {status:p<=lifetimeAlpha(ordinal)?'VALIDATED':'REJECTED',reason:'conditional-label-score',p};
}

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
}else if(mode==='windows-screen'){
  // Keep the entire reference test fixed. Vary only the allocation of periods
  // between training and confirmation, with disjoint windows and fresh draws.
  const windows={
    weekly48:{training:52,validation:48,gap:4,frequency:'weekly'},
    weekly56:{training:44,validation:56,gap:4,frequency:'weekly'},
    short60:{...studyProfiles['SHORT-TERM'],frequency:'daily'},
    short80:{training:120,validation:80,gap:8,frequency:'daily'},
    short86:{training:128,validation:86,gap:8,frequency:'daily'}
  };
  const n=96;
  const cases={positive:{rho:.82},cycles:{rho:.82,cycles:true},drift:{rho:.82,cycles:true,drift:true},tails:{rho:.82,tails:true},
    nullCycles:{cycles:true},nullDrift:{cycles:true,drift:true},nullAr:{ar:.7}};
  for(const [name,w] of Object.entries(windows)){
    for(const [j,[scenario,options]] of Object.entries(cases).entries()){
      const reasons={};
      let pass=0,maxDf=0;
      for(let i=0;i<n;i++){
        const training=sample(key(0x71fd8591,i,j),w.training,options);
        const validation=sample(key(0xaf20d04d,i,j),w.validation,{...options,at:w.training+w.gap});
        const model=fit({...training,frequency:w.frequency});
        const result=confirmCalibrated(model,{...validation,ordinal:2049});
        maxDf=Math.max(maxDf,result.df??0);
        pass+=Number(result.status==='VALIDATED');
        const label=result.reason==='model-assumptions'?result.flags.join('+'):result.reason;
        reasons[label]=(reasons[label]??0)+1;
      }
      console.log(JSON.stringify({name,scenario,n,pass,maxDf,reasons}));
    }
  }
}else if(mode==='exact-score-screen'){
  // Different generating parameters exercise invalid exchangeability,
  // rather than using observed outliers to choose the null law.
  const cases={heavyEffect:{rho:.82,tails:true},heavyNull:{tails:true},normalEffect:{rho:.82},
    seasonalNull:{cycles:true},driftNull:{cycles:true,drift:true},autoNull:{ar:.8}};
  for(const [j,[scenario,options]] of Object.entries(cases).entries()){
    const n=96, early=1, late=2049;
    let passedEarly=0,passedLate=0,prescreen=0;
    for(let i=0;i<n;i++){
      const training=sample(key(0x9e8d82ff,i,j),144,options), validation=sample(key(0xd86f4912,i,j),100,{...options,at:152});
      const result=clippedScore(training,validation,early);
      prescreen+=Number(result.p!=null);
      passedEarly+=Number(result.status==='VALIDATED');
      passedLate+=Number(result.p!=null&&result.p<=lifetimeAlpha(late));
    }
    console.log(JSON.stringify({scenario,n,prescreen,passedEarly,passedLate}));
  }
}else if(mode==='closure-acceptance'){
  const name=process.argv[3];
  const windows={
    weekly:{training:44,validation:56,gap:4,frequency:'weekly'},
    short:{training:120,validation:80,gap:8,frequency:'daily'},
    score:{training:144,validation:100,gap:8,frequency:'daily'}
  };
  const w=windows[name];
  if(!w)throw Error('Choose weekly, short or score');
  const indices=[1,2049,10_001,100_001],n=384;
  const cases={positive:{rho:.82},negative:{rho:-.82},lag:{rho:.82,lag:1},cycles:{rho:.82,cycles:true,randomCycles:true},
    moving:{rho:.82,cycles:true,drift:true,randomCycles:true},heavy:{rho:.82,tails:true},
    moderate:{rho:.5},weak:{rho:.25},variance:{rho:.82,varianceShift:true}};
  const run=(model,training,validation,ordinal)=>name==='score'?clippedScore(training,validation,ordinal):
    confirmCalibrated(model,{...validation,ordinal});
  const fitWindow=training=>name==='score'?null:fit({...training,frequency:w.frequency});
  const slice=(rows,a,b)=>({x:rows.x.slice(a,b),y:rows.y.slice(a,b)});
  for(const [j,[scenario,options]] of Object.entries(cases).entries()){
    const counts=indices.map(()=>0),reasons={};
    for(let i=0;i<n;i++){
      const rows=sample(key(0x731b6caf,i,j),w.training+w.gap+w.validation,options);
      const training=slice(rows,0,w.training), validation=slice(rows,w.training+w.gap);
      const result=run(fitWindow(training),training,validation,1);
      const label=result.reason==='model-assumptions'?result.flags.join('+'):result.reason;
      reasons[label]=(reasons[label]??0)+1;
      if(result.status==='VALIDATED')
        indices.forEach((ordinal,index)=>{if(result.p<=lifetimeAlpha(ordinal))counts[index]++;});
    }
    console.log(JSON.stringify({name,scenario,n,counts,ci:counts.map(x=>wilson(x,n)),reasons}));
  }
  const strata={white:{},heavy:{tails:true},auto:{ar:.75},variance:{varianceShift:true},
    fixedCycles:{cycles:true,randomCycles:true},movingCycles:{cycles:true,drift:true,randomCycles:true}};
  for(const [j,[scenario,options]] of Object.entries(strata).entries()){
    const perStream=16;
    let falseStreams=0,hits=0,reserved=0;
    for(let i=0;i<n;i++){
      let ordinal=0,falseHits=0;
      for(let trial=0;trial<perStream;trial++){
        // Each stream has its own selected training. Every subsequent
        // holdout is a complete null for the innovations; the effect
        // present in training vanishes regardless of its sign/lag.
        const k=i*perStream+trial;
        const training=sample(key(0x6bb2af59,k,j),w.training,{rho:trial%2===0?.85:-.85,
          cycles:options.cycles,drift:options.drift,randomCycles:options.randomCycles});
        const validation=sample(key(0x25faf238,k,j),w.validation,{...options,at:w.training+w.gap});
        const result=run(fitWindow(training),training,validation,ordinal+1);
        if(['weak-exploratory-effect','zero-variance-or-degrees-of-freedom'].includes(result.reason))continue;
        ordinal++;reserved++;
        falseHits+=Number(result.status==='VALIDATED');
      }
      hits+=falseHits;
      falseStreams+=Number(falseHits>0);
    }
    console.log(JSON.stringify({name,scenario,n,reserved,hits,falseStreams,ci:wilson(falseStreams,n)}));
  }
}else if(mode==='session-screen'){
  const n=96;
  const w=studyProfiles.STANDARD;
  for(const [name,open] of [['NYSE',nysePublicationDay],['NBP',nbpPublicationDay]]){
    const dates=[];
    for(let day=Date.UTC(2026,0,1);day<Date.UTC(2028,0,1);day+=DAY)if(open(day))dates.push(day);
    for(const [scenario,rho,shift] of [['stableEffect',.82,false],['whiteNull',0,false],['holidayCenterNull',0,true]]){
      const counts={raw:0,calendarScaled:0};
      for(let i=0;i<n;i++){
        const count=w.training+w.gap+w.validation;
        const offset=i%(dates.length-count-1);
        const {normal}=random(key(0x238ae196,i,Object.keys(counts).length));
        const first=dates[offset],last=dates[offset+count];
        const distances=[],x=[],y=[];
        for(let day=first,j=offset+1,a=0,b=0;day<last;day+=DAY){
          const innovation=normal(),other=normal();
          a+=innovation;b+=rho*innovation+Math.sqrt(1-rho*rho)*other;
          if(day+DAY!==dates[j])continue;
          const span=(dates[j]-dates[j-1])/DAY,jump=shift&&span>1?6*Math.sqrt(span):0;
          distances.push(span);x.push(a+jump);y.push(b+jump);
          a=0;b=0;j++;
        }
        for(const format of Object.keys(counts)){
          const weights=format==='raw'?distances.map(()=>1):distances.map(span=>Math.sqrt(span));
          const sample=rows=>rows.map((v,j)=>v/weights[j]);
          const a=sample(x),b=sample(y);
          const discovery=fit({x:a.slice(0,w.training),y:b.slice(0,w.training)});
          const result=confirmCalibrated(discovery,{x:a.slice(w.training+w.gap),y:b.slice(w.training+w.gap),
            ordinal:scenario==='stableEffect'?2049:1});
          counts[format]+=Number(result.status==='VALIDATED');
        }
      }
      console.log(JSON.stringify({name,scenario,n,counts}));
    }
  }
}else if(mode==='seasonal-control-screen'){
  const n=96, w={training:120,validation:80,gap:8};
  for(const rho of [0,.82]){
    for(const proxy of ['none','exact','noisy']){
      let accepted=0,proposed=0;
      for(let i=0;i<n;i++){
        const {u,normal}=random(key(0xb402c519,i,0)), x=[],y=[],factors=[];
        let phase=u()*2*Math.PI;
        const length=w.training+w.gap+w.validation,rate=8+u()*11;
        for(let j=0;j<length;j++){
          phase+=2*Math.PI/rate+(j>w.training?.0015*(j-w.training):0);
          const shared=(2+1.6*Math.sin(j/27))*Math.sin(phase)+1.4*Math.cos(j/5.33*2*Math.PI);
          const a=normal(),b=normal(),noise=normal();
          x.push(shared+a);y.push(shared+rho*a+Math.sqrt(1-rho*rho)*b);
          factors.push(shared+(proxy==='noisy'?noise:0));
        }
        const read=(lo,hi)=>({x:x.slice(lo,hi),y:y.slice(lo,hi),factors:proxy==='none'?[]:[factors.slice(lo,hi)]});
        const train=fit(read(0,w.training));
        proposed+=Number(train.status==='DISCOVERED');
        const result=confirmCalibrated(train,{...read(w.training+w.gap),ordinal:rho?2049:1});
        accepted+=Number(result.status==='VALIDATED');
      }
      console.log(JSON.stringify({rho,proxy,n,proposed,accepted}));
    }
  }
}else if(mode==='reference-cycle-stress'){
  // New stress targeting regime switches exposed by the closure trial.
  // Leave STANDARD and LONG-TERM code and profiles unchanged.
  for(const [name,w] of profiles.filter(([name])=>name!=='SHORT-TERM')){
    const n=128,perStream=12;
    let passed=0,hits=0,reserved=0;
    for(let i=0;i<n;i++){
      let ordinal=0,falseHits=0;
      for(let trial=0;trial<perStream;trial++){
        const k=i*perStream+trial;
        const training=sample(key(0x3c1cd479,k,1),w.training,{rho:trial%2===0?.85:-.85,cycles:true,randomCycles:true});
        const validation=sample(key(0x95c91e51,k,1),w.validation,{cycles:true,randomCycles:true,at:w.training+w.gap});
        const model=fit(training);
        if(model.status!=='DISCOVERED')continue;
        ordinal++;reserved++;
        falseHits+=Number(confirmCalibrated(model,{...validation,ordinal}).status==='VALIDATED');
      }
      hits+=falseHits;
      passed+=Number(falseHits>0);
    }
    console.log(JSON.stringify({name,n,perStream,reserved,hits,falseStreams:passed,ci:wilson(passed,n)}));
  }
}else if(mode==='spectral-transfer-screen'){
  // A change of prominent shared frequency is an extra abstention
  // criterion. The model inspected in holdout never supplies a p-value,
  // lag, transformation or training fit for the confirmation test.
  const w={training:120,validation:80,gap:8};
  function newSharedCycle(model,validation){
    const checked=fit(validation);
    if(!checked.model)return false;
    const {x,y}=checked.model,frequencies=model.model.cycles;
    const near=(a,b)=>Math.abs(a-b)<=1/w.validation;
    return x.cycles.some(a=>y.cycles.some(b=>near(a,b)&&frequencies.every(old=>!near((a+b)/2,old))));
  }
  const n=96;
  for(const name of ['positive','stableCycles','switchedNull','movingNull']){
    let accepted=0,retained=0,streams=0,retainedStreams=0;
    for(let i=0;i<n;i++){
      let got=0,kept=0,ordinal=0;
      const isNull=name.endsWith('Null');
      for(let j=0;j<(isNull?16:1);j++){
        let training,validation;
        if(!isNull){
          const rows=sample(key(0x5c82aa27,i,0),w.training+w.gap+w.validation,
            {cycles:name==='stableCycles',randomCycles:true,rho:.82});
          training={x:rows.x.slice(0,w.training),y:rows.y.slice(0,w.training)};
          validation={x:rows.x.slice(w.training+w.gap),y:rows.y.slice(w.training+w.gap)};
        }else {
          const k=i*16+j;
          training=sample(key(0x58ab0157,k,1),w.training,
            {rho:j%2===0?.85:-.85,cycles:true,randomCycles:true});
          validation=sample(key(0x1924cc41,k,1),w.validation,
            {cycles:true,randomCycles:true,drift:name==='movingNull',at:w.training+w.gap});
        }
        const model=fit(training);
        if(model.status!=='DISCOVERED')continue;
        ordinal++;
        if(confirmCalibrated(model,{...validation,ordinal:isNull?ordinal:2049}).status!=='VALIDATED')continue;
        got++;
        if(!newSharedCycle(model,validation))kept++;
      }
      accepted+=got;retained+=kept;
      streams+=Number(got>0);retainedStreams+=Number(kept>0);
    }
    console.log(JSON.stringify({name,n,accepted,retained,streams,retainedStreams}));
  }
}else if(mode==='session-acceptance'){
  const n=384,ordinals=[1,2049,10_001,100_001];
  for(const [j,[calendar,open]] of [['nyse',nysePublicationDay],['nbp-a',nbpPublicationDay]].entries()){
    const dates=[];
    for(let at=Date.UTC(2026,0,1);at<Date.UTC(2028,0,1);at+=DAY)if(open(at))dates.push(at);
    const simulate=(slots,seed,{rho=0,holiday=false,ar=0}={})=>{
      const {normal}=random(seed);
      let a=100,b=100,previousX=0,previousY=0;
      const data=[[],[]];
      for(const [i,t] of slots.entries()){
        const delta=i>0?(t-slots[i-1])/DAY:1;
        const gx=normal(),gy=normal();
        previousX=ar*previousX+gx;previousY=ar*previousY+rho*gx+Math.sqrt(1-rho*rho)*gy;
        const jump=holiday&&delta>1?6*Math.sqrt(delta):0;
        a*=Math.exp(.01*(previousX*Math.sqrt(delta)+jump));
        b*=Math.exp(.01*(previousY*Math.sqrt(delta)+jump));
        const period_end=t+DAY, row={period_start:t,period_end,indexed_at:period_end,available_at:period_end};
        data[0].push({...row,evidence:'x:'+t,value:a});data[1].push({...row,evidence:'y:'+t,value:b});
      }
      return singleDaySessionWindow({calendar,start:slots[0],end:slots.at(-1)+DAY,cutoff:slots.at(-1)+DAY,rows:data});
    };
    for(const [scenario,options] of Object.entries({positive:{rho:.82},negative:{rho:-.82},
      white:{},holiday:{holiday:true},auto:{ar:.8}})){
      const positive='rho' in options;
      const counts=ordinals.map(()=>0);
      let tested=0,falseStreams=0,hits=0,minN=Infinity;
      for(let i=0;i<n;i++){
        const offset=i%(dates.length-215);
        const train=dates.slice(offset,offset+100), holdout=dates.slice(offset+108,offset+208);
        let ordinal=0,falseHits=0;
        for(let trial=0;trial<(positive?1:8);trial++){
          const k=i*8+trial;
          const training=simulate(train,key(0xe4c6220b,k,j),{rho:options.rho??.85});
          const validation=simulate(holdout,key(0x51c4bcb1,k,j),options);
          if(!training||!validation)throw Error('Incomplete simulated sessions');
          const result=confirmSingleDaySessions(training,validation,ordinal+1);
          if(result.reason==='weak-exploratory-effect')continue;
          ordinal++;tested++;
          minN=Math.min(minN,result.n);
          if(positive&&result.status==='VALIDATED')
            ordinals.forEach((value,k)=>{counts[k]+=Number(result.p<=lifetimeAlpha(value));});
          if(!positive)falseHits+=Number(result.status==='VALIDATED');
        }
        hits+=falseHits;
        falseStreams+=Number(falseHits>0);
      }
      console.log(JSON.stringify({calendar,scenario,n,tested,minN,
        ...(positive?{ordinals,counts,ci:counts.map(value=>wilson(value,n))}:{hits,falseStreams,ci:wilson(falseStreams,n)})}));
    }
  }
}else throw Error('Unknown calibration mode');
console.log(JSON.stringify({mode,wallSeconds:(performance.now()-started)/1000,cpuSeconds:Object.values(process.cpuUsage()).reduce((a,b)=>a+b)/1e6,
  maxRssMiB:process.resourceUsage().maxRSS/1024}));
