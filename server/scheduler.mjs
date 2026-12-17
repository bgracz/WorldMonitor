import {transitSource} from './supply-bottlenecks.mjs';
import {publicError} from './boundaries.mjs';
import {makeResourceGuard,systemSample} from './knowledge/resources.mjs';
import { sources } from './sources.mjs';

export function schedule(store,data,database) {
  const aisGuard=makeResourceGuard();
  const deadlines=new Map();
  let portWatchUntil=0;
  let active=false,stopped=false,lastManual=0,lastRetention=0;
  let priority=false;
  async function tick(force=false) {
    if (active||stopped) return;
    active=true;
    try {
      const now=Date.now();
      if (now-lastRetention>3_600_000) {
        store.maintain(now);
        lastRetention=now;
      }
      const disabled=store.disabled();
      const pending=sources.filter(source=>{
        if (disabled.has(source.id)) return false;
        const state=store.status(source.id);
        const next=deadlines.get(source.id)??state?.next??0;
        return next<=now || (!source.daily && !source.ais && force && !state?.error && now-(state?.attempt??0)>=120_000);
      });
      const important=s=>/^(?:fred-|f-|nbp-|ecb$|bitcoin$|coin-|port-activity$|portwatch$)/.test(s.id);
      pending.sort((a,b)=>Number(important(b))-Number(important(a)));
      if(data)try{
        const offered=data.offer(now);
        pending.unshift(...offered.filter(x=>!x.history));
        pending.push(...offered.filter(x=>x.history));
      }catch{console.error("Data Expansion · odczyt kolejki niedostępny");}
      const hosts=new Set();
      const hostOf=source=>source.ais?'AIS':source.provider==='IMF PortWatch'?'IMF PortWatch':source.url?new URL(source.url).hostname:source.provider||source.id;
      const work=async()=>{
        while (!stopped && pending.length) {
          const index=pending.findIndex(x=>!hosts.has(hostOf(x))&&(!x.history||!pending.some(next=>!next.history)));
          if (index===-1) {await new Promise(r=>setTimeout(r,200));continue;}
          const [source]=pending.splice(index,1);
          const host=hostOf(source);
          if(host==='IMF PortWatch'&&Date.now()<portWatchUntil)continue;
          if(source.ais&&database&&aisGuard(systemSample(database)).pause){
            deadlines.set(source.id,Date.now()+60_000);
            continue;
          }
          if(source.runData){
            hosts.add(host);
            try{
              const retryAfter=await source.runData();
              if(host==='IMF PortWatch'&&retryAfter)portWatchUntil=Date.now()+retryAfter;
            }catch{console.error('Data Expansion · zadanie niedostępne');}finally{hosts.delete(host);}
            continue;
          }
          const attempt=Date.now(),state=store.status(source.id);
          hosts.add(host);
          let error=null,count=0,delay=source.interval;
          try {
            const cursor=source.id===transitSource?store.latestTransitDate():source.id==='nvd'?JSON.parse(store.db.prepare("SELECT state FROM source_cursor WHERE id='nvd'").get()?.state||'null'):undefined;
            const result=await source.load(cursor);
            if(result.more)delay=65000;
            count=result.unchanged?0:store.record(source.id,result);
            if (source.kind==='rss'&&!count) delay*=1.3;
          } catch (reason) {
            error=publicError(reason);
            if(host==='IMF PortWatch'&&error==='HTTP 429')portWatchUntil=Date.now()+Math.max(60_000,reason.retryAfter||0);
            delay=Math.max(Math.min(source.interval*2**Math.min((state?.failures??0)+1,4),21_600_000),reason.retryAfter||0);
          } finally {
            hosts.delete(host);
          }
          if(source.id==='gdelt'&&error==='HTTP 429')delay=Math.max(delay,6*3600000);
          delay+=Math.floor(Math.random()*35_000);
          deadlines.set(source.id,Date.now()+delay);
          store.report(source.id,attempt,Date.now()+delay,count,error);
        }
      };
      await Promise.all(Array.from({length:6},()=>work()));
    } finally {active=false;if (priority) {priority=false;run(false);}}
  }
  const run = (force) => void tick(force).catch(error=>console.error('Scheduler:',error.code||error.name));
  const timer=setInterval(()=>run(false),25_000);
  const start=setTimeout(()=>run(false),500);
  return {
    active:()=>active,lastManual:()=>lastManual,
    changed(id) {deadlines.delete(id); if (active) priority=true; else run(false);},
    refresh() {
      if (active||Date.now()-lastManual<120_000) return false;
      lastManual=Date.now();
      run(true);
      return true;
    },
    stop(){stopped=true;clearInterval(timer);clearTimeout(start);}
  };
}
