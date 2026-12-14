import { Worker } from 'node:worker_threads';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { profiles,resourceLimits } from './resources.mjs';
import { state } from './storage.mjs';

export function startKnowledge(store,path,{enabled=true,statistics=false}={}) {
  const pending=new Map();
  let serial=0;
  function read(path,query){
    if(!ready||!worker||pending.size>=4)throw Error('busy');
    return new Promise((resolve,reject)=>{
      const request=++serial;
      const timer=setTimeout(()=>{pending.delete(request);reject(Error('timeout'));},4000);
      pending.set(request,x=>{clearTimeout(timer);pending.delete(request);if(x)resolve(x);else reject(Error('read'));});
      worker.postMessage({request,path,query});
    });
  }
  let worker,timer,ready=false,task=null,stopped=false,latest=null,error=null,waiting=false,maintenance=false,forceSummary=false,retries=0;
  let restartDelay=5000;
  const loop=monitorEventLoopDelay({resolution:40});
  if(enabled)loop.enable();
  const next=ms=>{
    clearTimeout(timer);
    timer=setTimeout(run,ms);
    timer.unref();
  };
  function run() {
    if(stopped||!enabled)return;
    if(worker&&!ready)return;
    if(!worker){start();return;}
    if(waiting)return;
    const loopDelay=(loop.percentile(95)||0)/1e6;
    loop.reset();
    task={started:Date.now()};
    waiting=true;
    worker.postMessage({loopDelay,maintenance,forceSummary});
  }
  function failed(instance,reason) {
    if(instance!==worker)return;
    worker=null;
    ready=false;
    waiting=false;
    task=null;
    error=reason;
    instance.terminate().catch(()=>{});
    if(!stopped) {
      next(restartDelay);
      restartDelay=Math.min(restartDelay*2,120_000);
    }
  }
  function start() {
    const instance=new Worker(new URL('./worker.mjs',import.meta.url),{
      workerData:{path,statistics},resourceLimits:resourceLimits.worker
    });
    worker=instance;
    instance.on('message',message=>{
      if(instance!==worker||stopped)return;
      if(message.request){pending.get(message.request)?.(message.data);return;}
      if(message.ready){ready=true;restartDelay=5000;run();return;}
      waiting=false;
      task=null;
      if(message.result) {
        latest=message.result;
        if(latest.task==='konserwacja')maintenance=false;
        if(latest.summary)forceSummary=false;
        error=null;retries=0;
        next(latest.delay);
      } else {
        error=message.error;
        retries++;
        if(retries===1||retries%20===0)console.error('Knowledge Engine:',error);
        next(Math.min(60_000,3000*retries));
      }
    });
    instance.on('error',e=>{console.error('Knowledge worker:',e.code||e.name);failed(instance,e.code||e.name);});
    instance.on('exit',code=>failed(instance,'worker-exit-'+code));
  }
  if(enabled)next(1500);
  function change(input) {
    if(!ready||!store.canWrite())return false;
    const settings=state(store.db);
    const previous=settings.get('settings',{profile:'BALANCED',paused:false});
    if(input.action==='pause'||input.action==='resume')settings.set('settings',{...previous,paused:input.action==='pause'});
    else if(input.action==='profile'&&Object.hasOwn(profiles,input.profile))settings.set('settings',{...previous,profile:input.profile});
    else if(input.action==='maintenance') {
      if(maintenance||Date.now()-(latest?.maintenance?.at||0)<120_000)return false;
      maintenance=true;
    } else if(input.action==='report') {
      if(forceSummary||Date.now()-(reportAt||0)<60_000)return false;
      forceSummary=true;
      reportAt=Date.now();
    } else return false;
    next(0);
    return true;
  }
  let reportAt=0;
  return {read,change,status:()=>({ready,enabled,task,latest,error,maintenance}),stop:()=>{
    stopped=true;clearTimeout(timer);loop.disable();worker?.terminate().catch(()=>{});
  }};
}
