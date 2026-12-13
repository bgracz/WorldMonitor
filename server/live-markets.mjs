import {freshness} from './freshness.mjs';
import {value} from './sources.mjs';
const minute=60_000;
const products=['BTC','ETH','SOL','XRP','ADA'];
export function ticker(raw,fetched){
  const ts=typeof raw?.time==='string'?Date.parse(raw.time):NaN;
  const price=typeof raw?.price==='string'&&/^\d+(?:\.\d+)?$/.test(raw.price)?Number(raw.price):NaN;
  if(!Number.isFinite(ts)||ts>fetched+minute||!Number.isFinite(price)||price<=0)throw Error('Nieprawidłowe notowanie Coinbase');
  return {ts,value:price,fetched};
}
export function liveMarkets({enabled=true,load=product=>value('https://api.exchange.coinbase.com/products/'+product+'-USD/ticker')(),now=Date.now}={}){
  const cache=new Map();
  let active=false,stopped=false,next=0;
  async function refresh(){
    if(!enabled||stopped||active||now()<next)return false;
    active=true;
    next=now()+5*minute;
    try{
      for(const product of products){
        if(stopped)break;
        const old=cache.get(product)||{};
        if(old.retry>now())continue;
        try{
          const tick=ticker(await load(product),now());
          cache.set(product,{tick:old.tick?.ts>tick.ts?{...old.tick,fetched:tick.fetched}:tick});
        }catch(error){
          cache.set(product,{...old,error:true,retry:now()+Math.max(5*minute,Math.min(error.retryAfter||0,60*minute))});
          if(error.message==='HTTP 429'){next=cache.get(product).retry;break;}
        }
      }
      return true;
    }finally{active=false;}
  }
  function rows(){
    return products.map(product=>{
      const {tick,error}=cache.get(product)||{};
      return {symbol:product+'/USD',source:'Coinbase Exchange',...tick,freshness:freshness({
        at:tick?.ts,fetched:tick?.fetched,error,access:enabled,now:now(),cadence:5*minute,policy:'trade'
      })};
    });
  }
  const timer=enabled?setInterval(()=>void refresh(),minute):null;
  timer?.unref();
  if(enabled)void refresh();
  return {rows,refresh,stop(){stopped=true;clearInterval(timer);}};
}
