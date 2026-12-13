import { readFileSync, readdirSync, statfsSync, statSync } from 'node:fs';
import { dirname,join } from 'node:path';
import { availableParallelism, freemem, loadavg, totalmem } from 'node:os';

export const MiB=1024**2;
export const thresholds={warning:1600*MiB,optimization:1800*MiB,limit:2048*MiB,sqlite:1792*MiB,
  reserve:96*MiB,stop:1952*MiB,minFree:750*MiB,shorten:1500*MiB};
export const resourceLimits={memoryRatio:.80,minRam:160*MiB,slowCpu:55,mainCache:32,workerCache:16,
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
function cgroup() {
  let group='';
  try {group=readFileSync('/proc/self/cgroup','utf8').split('\n').find(line=>line.startsWith('0::'))?.slice(3)||'';}catch{}
  const root=join('/sys/fs/cgroup',group);
  let cpu=null;
  try {
    const [quota,period]=readFileSync(join(root,'cpu.max'),'utf8').trim().split(' ').map(Number);
    if(quota>0&&period>0)cpu=quota/period;
  }catch{}
  return {memoryMax:numeric(join(root,'memory.max')),memoryCurrent:numeric(join(root,'memory.current')),
    memoryPeak:numeric(join(root,'memory.peak')),cpu};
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

export function guardDecision({disk,available,memoryCurrent,memoryMax,cpu,cores,load,loopDelay=0}) {
  const storage=disk.total>=thresholds.limit?'limit':disk.total>=thresholds.optimization?'optimize':
    disk.total>=thresholds.warning?'warning':'normal';
  const lowDisk=disk.free!==null&&disk.free<thresholds.minFree;
  const unsafe=storage==='limit'||disk.total>=thresholds.stop||lowDisk;
  if(unsafe)return {storage,resource:lowDisk?'wolne-miejsce':'rezerwa-zapisu',pause:true,backfill:false};
  const memoryPressure=available<resourceLimits.minRam||memoryMax!==null&&memoryCurrent!==null&&memoryCurrent>=memoryMax*resourceLimits.memoryRatio;
  if(memoryPressure)return {storage,resource:'presja-pamięci',pause:true,backfill:false};
  if(load>cores*1.35||loopDelay>180)return {storage,resource:'presja-CPU',pause:true,backfill:false};
  const slow=storage==='optimize'||disk.free!==null&&disk.free<thresholds.shorten||load>cores*.8||loopDelay>80||cpu>resourceLimits.slowCpu;
  return {storage,resource:slow?'spowolnienie':'normal',pause:false,backfill:!slow&&storage==='normal'};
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
