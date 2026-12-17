import {freshness} from './freshness.mjs';

const day=86_400_000;
const invalid=()=>Error('FRED · nieprawidłowy CSV frachtu');
const monthIndex=ts=>{
  const date=new Date(ts);
  return date.getUTCFullYear()*12+date.getUTCMonth();
};

export function parseFreightCsv(csv,series,symbol,now=Date.now()){
  const [header,...rows]=csv.trim().replace(/^\uFEFF/,'').split(/\r?\n/);
  if(header!=='observation_date,'+series)throw invalid();
  const quotes=[];
  let previous=-Infinity;
  for(const row of rows){
    const match=/^(\d{4}-\d{2}-01),(\.|[+-]?\d+(?:\.\d+)?|)$/.exec(row);
    if(!match)throw invalid();
    const [,date,raw]=match,ts=Date.parse(date);
    if(!Number.isFinite(ts)||ts<=previous||ts>now||new Date(ts).toISOString().slice(0,10)!==date)throw invalid();
    previous=ts;
    if(raw===''||raw==='.')continue;
    const value=Number(raw);
    if(!Number.isFinite(value)||value<0)throw invalid();
    quotes.push({symbol,ts,value});
  }
  if(!quotes.length)throw Error('FRED · brak odczytów frachtu');
  return quotes;
}

export function freightSource(value,{id,symbol}){
  return async()=>{
    const now=Date.now(),start=new Date(now-730*day).toISOString().slice(0,10);
    const url='https://fred.stlouisfed.org/graph/fredgraph.csv?'+new URLSearchParams({id,cosd:start});
    return {quotes:parseFreightCsv(await value(url,'text')(),id,symbol,now)};
  };
}

export function freightReading(index,history,status,now=Date.now()){
  const latest=history.at(-1),previous=history.at(-2);
  const adjacent=latest&&previous&&monthIndex(latest.ts)===monthIndex(previous.ts)+1;
  const state=freshness({at:latest?.ts,fetched:status?.last,error:status?.error,cadence:30*day,policy:'publication',now});
  return {...index,history,at:latest?.ts??null,value:latest?.value??null,change:adjacent?latest.value-previous.value:null,
    error:status?.error??null,freshness:latest&&status?.error?{...state,state:'nieaktualne'}:state};
}
