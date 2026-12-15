/**
 * Offline calibration of a prospective block-score e-test.
 * Statistical Discovery on Mikrus does not use this experiment.
 */
const trials=2048, repetitions=256, alpha=.05, bet=.75, blockSize=8;
let seed=0x8e203147;
function random(){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return (seed+.5)/2**32;
}
function innovation(){
  return (random()+random()+random()+random()+random()+random()-3)*Math.SQRT2;
}
function weight(index){
  const level=Math.floor(Math.log2(index));
  return 1/(2**level*(level+1)*(level+2));
}
function threshold(index,rejections=0){
  return Math.log(1/(alpha*weight(index)*(1+rejections)));
}
function logBet(sign){
  return Math.log1p(sign*bet);
}
function anyNullRejection(){
  for(let trial=1;trial<=trials;trial++){
    let logE=0;
    for(let b=0;b<48;b++){
      logE+=logBet(random()<.5?1:-1);
      if(logE>=threshold(trial))return true;
    }
  }
  return false;
}
function outcome({strength,lag=0,drift=false,period=0,fitWeekly=false,ar=0,blocks=48,lateDecay=false}){
  let logE=0,previous=0,ax=0,ay=0;
  const phaseX=Array(7).fill(0),phaseY=Array(7).fill(0);
  // Separate training samples. The weekly calendar is fixed before the holdout.
  if(fitWeekly)for(let t=0;t<280;t++){
    const cycle=period?Math.sin(t/period*2*Math.PI)*2:0;
    phaseX[t%7]+=(innovation()+cycle)/40;
    phaseY[t%7]+=(innovation()+cycle)/40;
  }
  for(let block=0;block<blocks;block++){
    let score=0, centeredX=[], centeredY=[];
    for(let i=0;i<blockSize;i++){
      const n=block*blockSize+i+(fitWeekly?280:0);
      const trend=drift?Math.sin(n/80)*2:0;
      const cycle=period?Math.sin(n/period*2*Math.PI)*2:0;
      ax=ar*ax+innovation();
      ay=ar*ay+innovation();
      const effect=lateDecay&&block>=8?0:strength;
      const x=ax+trend+cycle;
      const y=effect*previous+Math.sqrt(1-effect*effect)*ay+trend+cycle;
      // The lag and direction are assumed to have been nominated by data outside this sample.
      centeredX.push(x-phaseX[n%7]);
      centeredY.push((lag?y:effect*ax+Math.sqrt(1-effect*effect)*ay+trend+cycle)-phaseY[n%7]);
      previous=ax;
    }
    const sign=strength<0?-1:1;
    const dx=centeredX.reduce((a,b)=>a+b)/blockSize;
    const dy=centeredY.reduce((a,b)=>a+b)/blockSize;
    for(let i=lag;i<blockSize;i++)score+=(centeredX[i-lag]-dx)*(centeredY[i]-dy);
    logE+=logBet(Math.sign(score)*sign);
  }
  // Release testing uses this fixed terminal window so persistence is evaluated too.
  return logE>=threshold(1024);
}
function report(name,matches,total){
  const p=matches/total,z=1.96,scale=1+z*z/total;
  const middle=(p+z*z/(2*total))/scale;
  const width=z*Math.sqrt(p*(1-p)/total+z*z/(4*total*total))/scale;
  return {name,matches,total,rate:p,wilson95:[Math.max(0,middle-width),Math.min(1,middle+width)]};
}
const started=performance.now();
const nullTests=Array.from({length:repetitions},()=>anyNullRejection()).filter(Boolean).length;
const cases=[
  {name:'independent',strength:0},
  {name:'strong-positive',strength:.8},
  {name:'strong-negative',strength:-.8},
  {name:'weak',strength:.25},
  {name:'strong-lag-1',strength:.8,lag:1},
  {name:'strong-short-history',strength:.8,blocks:24},
  {name:'effect-disappears',strength:.8,lateDecay:true},
  {name:'shared-drift',strength:0,drift:true},
  {name:'shared-seasonality',strength:0,period:7},
  {name:'weekly-seasonality-frozen-training',strength:0,period:7,fitWeekly:true},
  {name:'weekly-seasonality-with-strong-effect',strength:.8,period:7,fitWeekly:true},
  {name:'unmodeled-seasonality-after-weekly-training',strength:0,period:11,fitWeekly:true},
  {name:'autoregressive-null',strength:0,ar:.8}
];
const empirical=cases.map(({name,...test})=>report(name,Array.from({length:repetitions},()=>outcome(test)).filter(Boolean).length,repetitions));
const nullResult=report('familywise error over 2048 fair sign tests',nullTests,repetitions);
console.log(JSON.stringify({version:'prospective-block-e-lond-v0',trials,repetitions,
  thresholdAt1024:Math.exp(threshold(1024)),nullResult,empirical,
  rssPeakKiB:process.resourceUsage().maxRSS,elapsedMs:performance.now()-started},null,2));
