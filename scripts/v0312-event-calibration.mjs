import {studyJointEvent} from '../server/statistics/event-study.mjs';
import {fSurvival,lifetimeAlpha} from '../server/statistics/calibrated-discovery.mjs';
import {DAY} from '../server/statistics/policy.mjs';

const n=384, origin=19_000*DAY, offset=338;
const event={at:origin+offset*DAY+12*60*60*1000,available:origin+offset*DAY+13*60*60*1000,
  precision:'exact',evidence:'announcement'};
const asOf=origin+(offset+9)*DAY;
const scenarios={
  iid:{}, commonShock:{shock:12}, ar:{ar:.6}, t3:{tails:true},
  variableScale:{changing:true}, cycling:{cycle:true}, strong:{effect:8},
  moderate:{effect:3}, strongTail:{effect:8,tails:true}, strongAr:{effect:8,ar:.6}
};

function random(seed){
  let x=seed;
  const u=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return ((x>>>0)+.5)/2**32;};
  return {u,normal:()=>Math.sqrt(-2*Math.log(u()))*Math.cos(2*Math.PI*u())};
}
const wilson=(x,n)=>{
  const p=x/n,z=1.959963984540054,d=1+z*z/n,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;
  return [Math.max(0,(p+z*z/(2*n))/d-h),Math.min(1,(p+z*z/(2*n))/d+h)];
};
const relativeScale=process.argv[2]==='relative-scale-screen';
// Favorable Gaussian diagnostic with unknown common event variance and
// oracle zero baseline drift. Null fits one benchmark slope; the full
// fit adds the three disjoint increments spanning the declared horizons.
function relativeScaleP(portfolio,benchmark,first){
  const window=series=>Array.from({length:5},(_,i)=>Math.log(series[first+i].value/series[first+i-1].value));
  const x=window(benchmark),y=window(portfolio);
  const energy=values=>values.reduce((sum,z)=>sum+z*z,0);
  const residual=(a,b)=>{
    const xx=energy(a);
    if(!(xx>0))return null;
    const beta=a.reduce((sum,z,i)=>sum+z*b[i],0)/xx;
    return energy(b.map((z,i)=>z-beta*a[i]));
  };
  const removeMeans=values=>[values.slice(0,1),values.slice(1,3),values.slice(3)].flatMap(group=>{
    const average=group.reduce((sum,z)=>sum+z/group.length,0);
    return group.map(z=>z-average);
  });
  const constrained=residual(x,y), full=residual(removeMeans(x),removeMeans(y));
  if(!(full>0)||constrained===null)return null;
  return fSurvival(Math.max(0,constrained-full)/(3*full),3,1);
}
function simulate(seed,options){
  const {u,normal}=random(seed);
  const portfolio=[], benchmark=[];
  const phase=u()*2*Math.PI, period=8+u()*19;
  let a=100,b=100,previous=0;
  for(let i=0;i<offset+9;i++){
    const eventDay=i===offset+1, between=i>offset&&i<=offset+5;
    const x=(normal()+(eventDay?(options.shock??0):0))*.012;
    const scale=options.changing?(i>offset?3:1+.45*Math.sin(i/23)):1;
    const draw=options.tails?normal()/Math.sqrt((normal()**2+normal()**2+normal()**2)/3):normal();
    const innovation=draw*scale+(options.cycle?2*Math.cos(i/period*2*Math.PI+phase):0);
    previous=innovation+(options.ar??0)*previous;
    const y=1.25*x+.012*(previous+(between?(options.effect??0)/Math.sqrt(5):0));
    a*=Math.exp(y);b*=Math.exp(x);
    const period_start=origin+i*DAY,period_end=period_start+DAY;
    const row={period_start,period_end,indexed_at:period_end};
    portfolio.push({...row,value:a,evidence:'a'+i});
    benchmark.push({...row,value:b,evidence:'b'+i});
  }
  if(relativeScale)return relativeScaleP(portfolio,benchmark,offset+1);
  return studyJointEvent({event,overlaps:[],asOf,train:[portfolio,benchmark],outcome:[portfolio,benchmark]});
}
const ordinals=[1,2049,10_001];
if(relativeScale){
  // Prescreen on separate seeds. The oracle grants the alternative more
  // information than production so its low power cannot justify activation.
  for(const [i,[name,options]] of Object.entries(scenarios).entries()){
    const n=96,counts=ordinals.map(()=>0);
    let atNominal=0;
    for(let j=0;j<n;j++){
      const p=simulate((0xda519e15+Math.imul(i+1,0x9e3779b9)+Math.imul(j+1,0x85ebca6b))>>>0,options);
      atNominal+=Number(p!==null&&p<=.05);
      ordinals.forEach((value,k)=>{counts[k]+=Number(p!==null&&p<=lifetimeAlpha(value));});
    }
    console.log(JSON.stringify({name,n,atNominal,ordinals,counts}));
  }
}else for(const [i,[name,options]] of Object.entries(scenarios).entries()){
  const counts=ordinals.map(()=>0), withVeto=ordinals.map(()=>0);
  let nominal=0, nominalVeto=0, rank=0, comparable=0;
  for(let j=0;j<n;j++){
    const seed=(0x765ae513+Math.imul(i+1,0x9e3779b9)+Math.imul(j+1,0x85ebca6b))>>>0;
    const r=simulate(seed,options), accepted=r.status==='OBSERVED';
    nominal+=Number(r.modelDiagnostic?.p<=.05);
    nominalVeto+=Number(accepted&&r.modelDiagnostic?.p<=.05);
    rank+=Number(r.placebo?.diagnosticRank<=.05);
    comparable+=Number(accepted);
    ordinals.forEach((value,k)=>{
      const test=r.modelDiagnostic?.p<=lifetimeAlpha(value);
      counts[k]+=Number(test);
      withVeto[k]+=Number(test&&accepted);
    });
  }
  console.log(JSON.stringify({name,n,nominal,nominalCI:wilson(nominal,n),nominalVeto,rank,comparable,
    ordinals,counts,withVeto,vetoCI:withVeto.map(x=>wilson(x,n))}));
}
