import { sources } from './sources.mjs';

export function schedule(store) {
  const deadlines=new Map();
  let active=false,stopped=false,lastManual=0,lastRetention=0;
  async function tick(force=false) {
    if (active||stopped) return;
    active=true;
    try {
      const now=Date.now();
      if (now-lastRetention>3_600_000) {
        store.maintain(now);
        lastRetention=now;
      }
      const pending=sources.filter(source=>{
        const state=store.status(source.id);
        const next=deadlines.get(source.id)??state?.next??0;
        return next<=now || (force && !state?.error && now-(state?.attempt??0)>=120_000);
      });
      const work=async()=>{
        for (let source; !stopped && (source=pending.shift());) {
          const attempt=Date.now(),state=store.status(source.id);
          let error=null,count=0,delay=source.interval;
          try {
            count=store.record(source.id,await source.load());
          } catch (reason) {
            error=reason instanceof SyntaxError?'Nieprawidłowa odpowiedź':String(reason.message).slice(0,130);
            delay=Math.max(Math.min(source.interval*2**Math.min((state?.failures??0)+1,4),21_600_000),reason.retryAfter||0);
          }
          deadlines.set(source.id,Date.now()+delay);
          store.report(source.id,attempt,Date.now()+delay,count,error);
        }
      };
      await Promise.all([work(),work(),work()]);
    } finally { active=false; }
  }
  const run = (force) => void tick(force).catch(error=>console.error('Scheduler:',error.code||error.name));
  const timer=setInterval(()=>run(false),30_000);
  const start=setTimeout(()=>run(false),500);
  return {
    active:()=>active,lastManual:()=>lastManual,
    refresh() {
      if (active||Date.now()-lastManual<120_000) return false;
      lastManual=Date.now();
      run(true);
      return true;
    },
    stop(){stopped=true;clearInterval(timer);clearTimeout(start);}
  };
}
