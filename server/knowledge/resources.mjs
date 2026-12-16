import { readFileSync, readdirSync, statfsSync, statSync } from 'node:fs';
import { dirname,join } from 'node:path';
import { availableParallelism, freemem, loadavg, totalmem } from 'node:os';

export const MiB=1024**2;
const targetMiB=process.env.GP_DATA_TARGET_MIB==='2048'?2048:3072;
export const thresholds={target:targetMiB*MiB,warning:1600*MiB,optimization:1800*MiB,limit:2048*MiB,sqlite:1792*MiB,
  reserve:96*MiB,stop:1952*MiB,minFree:750*MiB,shorten:1500*MiB};
export const resourceLimits={memoryRatio:.80,memoryRecoveryMs:45000,minRam:160*MiB,slowCpu:55,mainCache:32,workerCache:16,
  worker:{maxOldGenerationSizeMb:96,maxYoungGenerationSizeMb:16,stackSizeMb:2},writeMs:90};
export const retention={events:90,eventLimit:2_000_000,observations:730,aggregates:730,
  graphRelations:730,candidates:14,groups:100_000,legacyRelations:12_000,analyses:180,
  documentLimit:30_000,briefings:730,diagnostics:14};
export const graphLimits={candidates:100,evidence:16,revisions:16,autoDepth:4,manualDepth:6,nodes:150,edges:250,
  traversalMs:100,series:2000,windows:{markets:7,trade:30,policy:30}};
export const profiles={ECO:{batch:30,delay:2600},BALANCED:{batch:100,delay:1350},PERFORMANCE:{batch:200,delay:950}};
export const size=path=>{try{return statSync(path).size;}catch{return 0;}};

function numeric(path) {
  try {
    const value=Number(readFileSync(path,'utf8').trim());
    return Number.isFinite(value)?value:null;
  }catch{return null;}
}
function counters(path) {
  try {
    return Object.fromEntries(readFileSync(path,'utf8').trim().split('\n').flatMap(line=>{
      const [key,value]=line.split(/\s+/);
      return key&&/^\d+$/.test(value)?[[key,Number(value)]]:[];
    }));
  }catch{return null;}
}
function pressure(path) {
  try {
    const readings=readFileSync(path,'utf8');
    const read=(kind,window)=>{
      const value=Number(new RegExp('^'+kind+' .*\\bavg'+window+'=(\\d+(?:\\.\\d+)?)','m').exec(readings)?.[1]);
      return Number.isFinite(value)?value:null;
    };
    const some=read('some',10);
    return some===null?null:{some,full:read('full',10),some300:read('some',300)};
  }catch{return null;}
}
function pressureLevels(root,suffix='') {
  return Object.fromEntries(['memory','cpu','io'].map(metric=>[metric,pressure(join(root,metric+suffix))]));
}
function cgroup() {
  let group;
  try {group=readFileSync('/proc/self/cgroup','utf8').split('\n').find(line=>line.startsWith('0::'))?.slice(3);}catch{}
  if(!group)return {memoryMax:null,memoryCurrent:null,memoryHigh:null,memoryPeak:null,cpu:null};
  const root=join('/sys/fs/cgroup',group);
  let cpu=null;
  try {
    const [quota,period]=readFileSync(join(root,'cpu.max'),'utf8').trim().split(' ').map(Number);
    if(quota>0&&period>0)cpu=quota/period;
  }catch{}
  const stat=counters(join(root,'memory.stat'));
  const keys=['anon','file','active_file','inactive_file','shmem','kernel','slab','file_dirty','file_writeback'];
  const events=counters(join(root,'memory.events'));
  const psi={service:pressureLevels(root,'.pressure'),container:group==='/'?null:pressureLevels('/sys/fs/cgroup','.pressure'),
    host:pressureLevels('/proc/pressure')};
  return {memoryMax:numeric(join(root,'memory.max')),memoryCurrent:numeric(join(root,'memory.current')),
    memoryHigh:numeric(join(root,'memory.high')),memoryPeak:numeric(join(root,'memory.peak')),cpu,
    memoryStat:stat?Object.fromEntries(keys.map(k=>[k,stat[k]??null])):null,
    memoryEvents:events?Object.fromEntries(['high','max','oom','oom_kill'].map(k=>[k,events[k]??null])):null,
    psi,memoryPsi:psi.service.memory,hostMemoryPsi:psi.host.memory};
}

export function operationalFiles(path) {
  if(path===':memory:')return {sqlite:0,wal:0,shm:0,other:0,total:0,free:null};
  const directory=dirname(path);
  const known=new Set([path,path+'-wal',path+'-shm']);
  let other=0;
  let free=null;
  try{
    const info=statfsSync(directory);
    free=info.bavail*info.bsize;
    const queue=[directory];
    for(let i=0;i<queue.length;i++)for(const entry of readdirSync(queue[i],{withFileTypes:true})) {
      const file=join(queue[i],entry.name);
      if(entry.isDirectory())queue.push(file);
      if(entry.isFile()&&!known.has(file))other+=size(file);
    }
  }catch{}
  const sqlite=size(path),wal=size(path+'-wal'),shm=size(path+'-shm');
  return {sqlite,wal,shm,other,total:sqlite+wal+shm+other,free};
}

function memoryRisk(s,events) {
  const max=s.memoryMax,current=s.memoryCurrent,available=s.available;
  const ratio=max>0&&Number.isFinite(current)?current/max:0;
  const high=s.memoryHigh>0&&Number.isFinite(current)&&current>=s.memoryHigh;
  const stat=s.memoryStat,psi=s.psi?.service?.memory??s.memoryPsi,container=s.psi?.container?.memory;
  const usageKnown=stat&&Number.isFinite(stat.anon)&&Number.isFinite(stat.inactive_file);
  const stalled=psi&&(psi.full>=.5||psi.some>=2);
  const cleanInactive=usageKnown?Math.max(0,stat.inactive_file-(stat.shmem??0)-(stat.file_dirty??0)-(stat.file_writeback??0)):0;
  const working=Number.isFinite(current)?current-Math.min(cleanInactive*.5,64*MiB):null;
  if(available<96*MiB||ratio>=.97||events.oom||events.oom_kill||events.max)
    return {stage:6,reason:available<96*MiB?'Awaryjna rezerwa RAM VPS':events.max||events.oom||events.oom_kill?'Nowe zdarzenie max lub OOM':'Pamięć blisko MemoryMax',working};
  if(available<resourceLimits.minRam)return {stage:5,reason:'Mało dostępnego RAM VPS',working};
  if(available<192*MiB&&container?.full>=1)
    return {stage:5,reason:'Mały zapas RAM i presja PSI kontenera',working};
  if(stalled&&(ratio>=.75||psi.full>=2))return {stage:5,reason:'Presja cgroup potwierdzona przez PSI',working};
  if((!usageKnown&&ratio>=resourceLimits.memoryRatio)||(!psi&&ratio>=.9))
    return {stage:5,reason:'Wysokie użycie i niepełna telemetria pamięci',working};
  if(ratio>=.94||high&&(!psi||events.high||working>=max*.85))
    return {stage:4,reason:'Mały zapas cgroup lub odzyskiwanie cache przy MemoryHigh',working};
  if(high||events.high||max>0&&working>=max*.80||(!psi&&ratio>=.80))
    return {stage:3,reason:'MemoryHigh lub wysoka szacowana pamięć robocza',working};
  if(ratio>=.82||available<192*MiB)return {stage:2,reason:'Ograniczony zapas pamięci',working};
  if(ratio>=.75)return {stage:1,reason:'Zwiększone użycie pamięci pod obserwacją',working};
  return {stage:0,reason:'Pamięć w normie',working};
}

// A new sample may escalate immediately. Recovery requires a stable interval
// of lower pressure, with at least two observations and no long sampling gap.
export function makeResourceGuard() {
  let prev={},lastAt=null,latched=null,calmSince=null,pausedAt=null,lastResume=null;
  return (sample,t=Date.now())=>{
    const deltas={};
    for(const [key,value] of Object.entries(sample.memoryEvents||{}))
      if(Number.isFinite(value)&&Number.isFinite(prev[key]))deltas[key]=Math.max(0,value-prev[key]);
    prev=sample.memoryEvents||{};
    const next=memoryRisk(sample,deltas);
    if(!latched||next.stage>=latched.stage){
      if(next.stage>=5&&pausedAt===null)pausedAt=t;
      latched=next;calmSince=null;
    }else{
      if(calmSince===null||lastAt===null||t-lastAt>30000||t<lastAt)calmSince=t;
      const wait=latched.stage>=5?resourceLimits.memoryRecoveryMs:20000;
      if(t-calmSince>=wait){
        if(pausedAt!==null&&next.stage<5){pausedAt=null;lastResume=t;}
        latched=next;calmSince=null;
      }
    }
    lastAt=t;
    return guardDecision(sample,{...latched,working:next.working,pausedAt,lastResume,deltas,
      recovering:calmSince!==null,pauseMs:pausedAt===null?null:Math.max(0,t-pausedAt)});
  };
}

export function guardDecision({disk,cpu,cores,load,loopDelay=0,...sample},memory=memoryRisk(sample,{})) {
  const storage=disk.total>=thresholds.limit?'limit':disk.total>=thresholds.optimization?'optimize':
    disk.total>=thresholds.warning?'warning':'normal';
  const lowDisk=disk.free!==null&&disk.free<thresholds.minFree;
  const unsafe=storage==='limit'||disk.total>=thresholds.stop||lowDisk;
  if(unsafe)return {storage,memory,resource:lowDisk?'wolne-miejsce':'rezerwa-zapisu',pause:true,backfill:false};
  if(memory.stage>=5)return {storage,memory,resource:memory.stage===6?'awaryjna-pamięć':'presja-pamięci',pause:true,backfill:false};
  if(load>cores*1.35||loopDelay>180)return {storage,memory,resource:'presja-CPU',pause:true,backfill:false};
  const localStall=[sample.psi?.service,sample.psi?.container].some(level=>level?.io?.full>=2||level?.cpu?.full>=2);
  const slow=localStall||storage==='optimize'||disk.free!==null&&disk.free<thresholds.shorten||load>cores*.8||loopDelay>80||cpu>resourceLimits.slowCpu;
  const batchScale=Math.min(slow ? 0.3 : 1,memory.stage>=4 ? 0.25 : memory.stage>=3 ? 0.5 : 1);
  return {storage,memory,resource:memory.stage>=2?'ograniczenie-pamięci':slow?'spowolnienie':memory.stage?'obserwacja-pamięci':'normal',
    batchScale,pause:false,backfill:!slow&&storage==='normal'&&memory.stage<2};
}

function availableMemory() {
  try {
    const amount=/^MemAvailable:\s+(\d+)/m.exec(readFileSync('/proc/meminfo','utf8'));
    if(amount)return Number(amount[1])*1024;
  }catch{}
  return freemem();
}

export function systemSample(path) {
  const group=cgroup();
  return {disk:operationalFiles(path),...group,available:availableMemory(),ramTotal:totalmem(),
    cores:availableParallelism(),load:loadavg()[0],rss:process.memoryUsage().rss,
    threadHeap:process.memoryUsage().heapUsed};
}

// Shared admission check for all application writes. SQLite retains its independent page cap.
export function storageAdmission(path,minimumFree) {
  if(path===':memory:')return ()=>true;
  let last=0,other=0,available=0;
  return ()=>{
    if(Date.now()-last>2500) {
      const info=operationalFiles(path);
      available=info.free??0;
      other=info.other;
      last=Date.now();
    }
    const total=size(path)+size(path+'-wal')+size(path+'-shm')+other;
    return total<thresholds.stop&&available>=minimumFree;
  };
}

export function enforcePageBudget(db) {
  const {page_size}=db.prepare('PRAGMA page_size').get();
  db.exec('PRAGMA max_page_count='+Math.floor(thresholds.sqlite/page_size));
}
