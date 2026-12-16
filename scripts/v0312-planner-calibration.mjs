import {DatabaseSync} from 'node:sqlite';
import {threadId,Worker,workerData,isMainThread,parentPort} from 'node:worker_threads';
import {migrate,transaction} from '../server/knowledge/storage.mjs';
import {statisticsEngine} from '../server/statistics/engine.mjs';
import {migrateStatistics} from '../server/statistics/storage.mjs';
import {migrateCatalog} from '../server/statistics/catalog.mjs';
import {migrateProspective,openProspective} from '../server/statistics/prospective.mjs';
import {DAY} from '../server/statistics/policy.mjs';
import {lifetimeAlpha} from '../server/statistics/calibrated-discovery.mjs';

const streams=384, width=6, first=20_000*DAY, step=600_000;
const calendars=['energy','transport','economy','trade','infrastructure','other'];
const profiles=['STANDARD','LONG-TERM'];
const modes=['gaussian','ar','tails','time-shifted-cycles','common-factor','regime'];
const epochs=[0,460];
const names=calendars.map((_,i)=>'sim:'+i);

function random(seed){
  let x=seed||13;
  const u=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return ((x>>>0)+.5)/2**32;};
  return {u,normal:()=>Math.sqrt(-2*Math.log(u()))*Math.cos(2*Math.PI*u())};
}

function createStream(replicate,mixed){
  const mode=modes[replicate%modes.length], db=new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  migrate(db);migrateStatistics(db);migrateCatalog(db);
  transaction(db,()=>migrateProspective(db));
  const evidence=db.prepare(`INSERT INTO kg_evidence(id,source,origin,fingerprint,title,url,excerpt,kind,
    quality,published_at,indexed_at,precision,version) VALUES(?,'synthetic','synthetic',?,'test',
    'https://example.test/data','','official',100,?,?,'day','1')`);
  const observe=db.prepare(`INSERT INTO kg_observations(id,target,source,metric,value,unit,frequency,
    period_start,period_end,fetched_at,available_at,indexed_at,evidence,quality,version)
    VALUES(?,?,'synthetic','index',?,'point','daily',?,?,?,?,?,?,'official','1')`);
  const entity=db.prepare(`INSERT INTO kg_entities(id,type,name,norm,namespace,first_seen,last_seen,confidence)
    VALUES(?,'ECONOMIC_INDICATOR',?,?,?,0,0,100)`);
  const {u,normal}=random((0xcf8ee79e+Math.imul(replicate+1,0x85157af5)+Math.imul(Number(mixed),0xae158bb1))>>>0);
  const phase=u()*2*Math.PI, cycle=9+u()*11;
  const put=(position,i,value)=>{
    const start=first+position*DAY,end=start+DAY;
    const id=names[i]+':'+position, proof='proof:'+id;
    entity.run(id,id,id,calendars[i]);
    evidence.run(proof,proof,end,end);
    observe.run(id,names[i],value,start,end,end,end,end,proof);
  };
  transaction(db,()=>{
    db.exec("INSERT INTO kg_sources VALUES('synthetic','Test','https://example.test','official',0)");
    names.forEach((id,i)=>entity.run(id,id,id,calendars[i]));
  });
  const catalog=statisticsEngine(db,{dynamic:true});
  const getNames=db.prepare("SELECT series,json_extract(configuration,'$.target') target FROM si_catalog");
  const jobs=db.prepare('SELECT * FROM si_studies WHERE cutoff>=? AND cutoff<? ORDER BY ordinal');
  const examined=db.prepare('SELECT examined FROM si_prospective_plan');
  const result={mode,mixed,attempted:0,registered:0,refused:0,falseHits:0,trueHits:0,truthScheduled:0,
    truthEligible:0,repeated:0,onboarding:[],pairs:new Set(),late:[0,0],maxOrdinal:0};
  try{
    for(const [epoch,slot] of epochs.entries()){
      const shift=(replicate+epoch)%2;
      const profile=profiles[shift], cutoff=first+(slot+192)*DAY;
      const activeEnd=first+(slot+440)*DAY;
      const active=[];const mask=mode==='common-factor'&&mixed;
      const changes=Array(width).fill(0);
      const seedPrefix=examined.get().examined;
      transaction(db,()=>{
        for(let j=0;j<440;j++){
          const innovation=Array.from({length:width},()=>{
            const z=normal();
            return mode==='tails'?z/Math.sqrt((normal()**2+normal()**2+normal()**2)/3):z;
          });
          const correlated=mixed&&!(mode==='regime'&&j>194);
          if(correlated)innovation[1]=.85*innovation[0]+Math.sqrt(1-.85**2)*innovation[1];
          if(mask){const factor=normal(); innovation[2]+=1.7*factor;innovation[3]+=1.7*factor;}
          const shared=mode==='time-shifted-cycles'?2.5*Math.sin(2*Math.PI*(j+(j>192?.004*(j-192)**2:0))/cycle+phase)
            +2*Math.cos(j/5.83*2*Math.PI):0;
          for(let i=0;i<width;i++){
            // Keep a deliberate noneligible series with missing periods and delayed capture.
            if(i===5&&(j%5!==0||j>180&&j<205))continue;
            const value=changes[i]=(mode==='ar'?.58*changes[i]:0)+innovation[i];
            put(slot+j,i,value+shared);
          }
        }
      });
      for(let i=0;i<96;i++)catalog.tick(cutoff-90_000*100+i*90_000);
      const mapping=new Map(getNames.all().map(row=>[row.series,row.target]));
      if(mapping.size!==width)throw Error('catalog did not discover expected fixture');
      const engine=openProspective(db,{profile});
      for(let i=0;i<50;i++)engine.tick(cutoff+i*step,{batchScale:1});
      result.attempted+=examined.get().examined-seedPrefix;
      result.onboarding.push(profile);
      const reserved=jobs.all(cutoff,cutoff+DAY);
      const reopened=openProspective(db,{profile});
      for(let i=0;i<reserved.length+2;i++)reopened.tick(activeEnd+i*60_000,{batchScale:1});
      for(const row of jobs.all(cutoff,cutoff+DAY)){
        const pair=[mapping.get(row.a),mapping.get(row.b)].sort();
        if(result.pairs.has(row.pair))result.repeated++;
        result.pairs.add(row.pair);
        result.registered++;
        result.maxOrdinal=Math.max(result.maxOrdinal,row.ordinal);
        if(row.alpha!==lifetimeAlpha(row.ordinal))throw Error('ordinal diverged');
        const truth=mixed&&(pair.join('|')==='sim:0|sim:1'&&mode!=='regime'||mask&&pair.join('|')==='sim:2|sim:3');
        if(truth)result.truthScheduled++;
        if(row.status==='WAITING')throw Error('study did not finish');
        const r=JSON.parse(row.result);
        if(row.status==='HOLDOUT_SUPPORTED'){
          if(truth){result.trueHits++;result.late[0]+=Number(r.p<=lifetimeAlpha(2048+row.ordinal));
            result.late[1]+=Number(r.p<=lifetimeAlpha(10_000+row.ordinal));}
          else {
            // A disappearing planted relationship belongs to the holdout null.
            result.falseHits++;
          }
        }
        active.push(row.ordinal);
      }
      if(active.some((n,i)=>n!==result.maxOrdinal-active.length+i+1))throw Error('noncontiguous executed ordinals');
      result.truthEligible+=Number(mixed&&mode!=='regime')+Number(mask);
    }
    const {pairs,...data}=result;
    return {...data,refused:result.attempted-result.registered,distinct:pairs.size};
  }finally{db.close();}
}

if(isMainThread){
  const start=performance.now();
  const threads=Number(process.argv[2]??4);
  if(!Number.isInteger(threads)||threads<1||threads>8)throw Error('Use 1–8 calibration workers');
  await Promise.all(Array.from({length:threads},(_,shard)=>new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:{shard,threads}});
    worker.on('message',x=>console.log(JSON.stringify(x)));
    worker.on('error',reject);worker.on('exit',code=>code===0?resolve():reject(new Error('Worker '+code)));
  })));
  console.log(JSON.stringify({wallSeconds:(performance.now()-start)/1000,maxRssMiB:process.resourceUsage().maxRSS/1024,
    cpuSeconds:Object.values(process.cpuUsage()).reduce((a,b)=>a+b)/1e6}));
}else{
  for(let i=workerData.shard;i<streams;i+=workerData.threads){
    for(const mixed of [false,true])parentPort.postMessage({i,threadId,...createStream(i,mixed)});
  }
}
