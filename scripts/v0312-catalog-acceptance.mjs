import {DatabaseSync} from 'node:sqlite';
import {basename,dirname} from 'node:path';
import {realpathSync,statSync} from 'node:fs';
import {seriesDefinition} from '../server/statistics/catalog.mjs';
import {historyReader,qualify} from '../server/statistics/history.mjs';
import {exploreCalibrated} from '../server/statistics/calibrated-discovery.mjs';
import {studyProfiles} from '../server/statistics/study-profiles.mjs';
import {replayCalibration} from '../server/statistics/calibration-history.mjs';
import {DAY,dimensions} from '../server/statistics/policy.mjs';

const path=realpathSync(process.argv[2]), asOf=Date.parse(process.argv[3]), pairLimit=Number(process.argv[4]??100);
if(basename(dirname(path))!=='restore'||!['/tmp/','/workspace/','/opt/globalpulse/v0312-acceptance-','/opt/globalpulse/v0312-completion-'].some(p=>path.startsWith(p))||
  !Number.isSafeInteger(asOf)||!Number.isInteger(pairLimit)||pairLimit<1||pairLimit>1000)throw new Error('Isolated restore, ISO cutoff and pair limit 1–1000 required');
const db=new DatabaseSync(path,{readOnly:true}),size=statSync(path).size,cpu=process.cpuUsage(),started=performance.now();
const inc=(map,key,n=1)=>{map[key]=(map[key]??0)+n;};
db.exec('PRAGMA query_only=ON; PRAGMA cache_size=-4096; PRAGMA busy_timeout=1000');
try{
  const columns=dimensions.join(',');
  const read=db.prepare(`SELECT rowid, ${columns} FROM kg_observations WHERE rowid>? ORDER BY rowid LIMIT 256`);
  const entity=db.prepare('SELECT type,name,namespace,country,region FROM kg_entities WHERE id=?');
  const ids=new Map();
  let cursor=0;
  for(;;){
    const rows=read.all(cursor);
    if(!rows.length)break;
    for(const row of rows){
      const values=dimensions.map(key=>row[key]),id=JSON.stringify(values);
      if(!ids.has(id))ids.set(id,seriesDefinition(values,entity.get(row.target)));
    }
    cursor=rows.at(-1).rowid;
  }
  const history=historyReader(db,{strictEvidence:true}), frequencies={},lengths={},statuses={},calendars={},eligible={},daily=[],trained=[],trainingGroups=Object.fromEntries(Object.keys(studyProfiles).map(key=>[key,[]]));
  let observations=0, dated=0, indexedOnly=0, revisions=0, linkRevisions=0,badPeriod=0,earlyPublication=0;
  const times=[];
  const profileStart=performance.now();
  const cutoff=Math.floor(asOf/DAY)*DAY,end=cutoff-2*DAY;
  for(const def of ids.values()){
    const at=performance.now(),rows=history(def,asOf),p=qualify(def,rows,asOf);
    if(times.length<10_000)times.push(performance.now()-at);
    inc(frequencies,def.frequency??'unknown');
    inc(calendars,def.calendar??'unknown');
    inc(lengths,p.count<30?'0–29':p.count<60?'30–59':p.count<108?'60–107':p.count<200?'108–199':p.count<420?'200–419':'420+');
    inc(statuses,p.status);
    observations+=p.count;dated+=p.publicationCount;indexedOnly+=p.indexedOnly;revisions+=p.revisions;linkRevisions+=p.revisionsLinked;
    earlyPublication+=rows.filter(r=>r.published_at!=null&&r.published_at<r.period_end).length;
    if(def.frequency!=='daily'||def.calendar!=='daily'||!def.semantic){inc(eligible,'unsupported-daily-scope');continue;}
    const points=rows.filter(r=>r.period_start%DAY===0&&r.period_end-r.period_start===DAY);
    badPeriod+=rows.length-points.length;
    const run=[];
    let consecutive=0,last=null;
    for(const row of points){
      consecutive=row.period_start===last?consecutive+1:1;
      last=row.period_end;
      run.push({end:last,length:consecutive});
    }
    const best=run.reduce((a,b)=>a.length>=b.length?a:b,{length:0,end:null});
    if(best.length>=420)daily.push({def,from:best.end-best.length*DAY,end:best.end});
    if(points.length>=96&&(p.lastEnd??0)>=end){
      for(const [name,window] of Object.entries(studyProfiles)){
        const start=end-window.training*DAY;
        const batch=history(def,cutoff,start).filter(r=>r.period_start>=start&&r.period_end<=end);
        if(batch.length===window.training&&batch.every((r,i)=>r.period_start===start+i*DAY&&r.period_end===r.period_start+DAY))
          trainingGroups[name].push({def,values:batch.map(r=>r.value)});
      }
    }
    if(points.length<190){inc(eligible,'too-few-periods');continue;}
    if((p.lastEnd??0)<end){inc(eligible,'stale-at-training-cutoff');continue;}
    const training=history(def,cutoff,end-190*DAY).filter(r=>r.period_start>=end-190*DAY&&r.period_end<=end);
    if(training.length!==190||training.some((r,i)=>r.period_start!==end-(190-i)*DAY||r.period_end!==r.period_start+DAY)){
      inc(eligible,'training-gap-or-late-data');continue;
    }
    trained.push({def,values:training.map(r=>r.value)});inc(eligible,'training-ready');
  }
  const profileMs=performance.now()-profileStart;
  function pairs(list,optional){
    let n=0;
    for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++)
      if(optional(list[i],list[j]))n++;
    return n;
  }
  const common420=(a,b)=>a.def.target!==b.def.target&&Math.min(a.end,b.end)-Math.max(a.from,b.from)>=420*DAY;
  const potential=pairs(daily,common420), prospective=pairs(trained,(a,b)=>a.def.target!==b.def.target);
  const screenedGroups={};
  for(const [profile,list] of Object.entries(trainingGroups)){
    const screens={};let screened=0;
    for(let distance=1;distance<list.length&&screened<pairLimit;distance++){
      for(let i=0;i+distance<list.length&&screened<pairLimit;i++){
        const a=list[i],b=list[i+distance];
      if(a.def.target===b.def.target)continue;
      screened++;
      const fit=exploreCalibrated({x:a.values,y:b.values,localGuard:'corrected'});
        inc(screens,fit.reason??fit.status);
      }
    }
    screenedGroups[profile]={series:list.length,eligiblePairs:pairs(list,(a,b)=>a.def.target!==b.def.target),screened,screens};
  }
  const reasons={},lateSeries={};let sample=0;
  for(let distance=1;distance<daily.length&&sample<pairLimit;distance++){
    for(let i=0;i+distance<daily.length&&sample<pairLimit;i++){
      const a=daily[i],b=daily[i+distance];
      if(!common420(a,b))continue;
      const from=Math.min(a.end,b.end)-420*DAY,split=from+190*DAY;
      const train=[a.def,b.def].map(def=>history(def,split,from));
      const holdout=[a.def,b.def].map(def=>history(def,asOf,split+8*DAY));
      sample++;
      const result=replayCalibration({frequency:'daily',from,split,asOf,training:190,validation:222,ordinal:sample,train,holdout});
      inc(reasons,result.reason);
      if(result.reason==='training-period-gap-or-revision'){
        const snapshot=[a.def,b.def].map(def=>history(def,asOf,from));
        snapshot.forEach((rows,i)=>{
          const known=rows.filter(r=>r.period_start>=from&&r.period_end<=split);
          inc(lateSeries,known.length<190?'calendar-gap':train[i].length<190?'not-available-at-cutoff':'period-noncanonical');
        });
      }
    }
  }
  const usage=process.cpuUsage(cpu);
  times.sort((a,b)=>a-b);
  console.log(JSON.stringify({cutoff:new Date(asOf).toISOString(), identities:ids.size,frequencies,lengths,calendars,statuses,
    observations,dated,indexedOnly,revisions,linkRevisions,earlyPublication,badPeriod,eligible,
    daily420:daily.length,prospectiveSeries:trained.length,prospectivePairs:prospective,potential420Pairs:potential,
    registeredControls:0,prospectiveScreen:screenedGroups,retrospectiveOnly:{sample,reasons,lateSeries}, elapsedMs:performance.now()-started,profileMs,
    profileP95Ms:times.length?times[Math.ceil(times.length*.95)-1]:null,
    cpuSeconds:(usage.user+usage.system)/1e6,maxRssMiB:process.resourceUsage().maxRSS/1024,sqliteBytesAdded:statSync(path).size-size}));
}finally{db.close();}
