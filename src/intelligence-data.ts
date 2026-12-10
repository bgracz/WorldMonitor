import { useEffect, useState } from 'react';
import { api } from './model';

export const base='/api/intelligence';
export function useRead<T>(path:string,interval=0,root=base) {
  const [data,setData]=useState<T>();
  const [error,setError]=useState('');
  const [restart,setRestart]=useState(0);
  useEffect(()=>{
    if(!path)return;
    const controller=new AbortController();
    const run=()=>api<T>(root+path,controller.signal).then(result=>{setData(result);setError('');})
      .catch(e=>{if(e.name!=='AbortError')setError(e.message);});
    const start=setTimeout(run,90);
    const tick=interval?setInterval(()=>{if(!document.hidden)void run();},interval):null;
    return ()=>{clearTimeout(start);if(tick)clearInterval(tick);controller.abort();};
  },[path,interval,restart,root]);
  return {data,error,refresh:()=>setRestart(n=>n+1)};
}
export const resultHref=(kind:'document'|'connection',id:string)=>'#ai-'+kind+'/'+encodeURIComponent(id);
export function resultFromHash(hash:string) {
  const match=/^#ai-(document|connection)\/(.+)$/.exec(hash);
  if(!match)return '';
  try{
    const id=decodeURIComponent(match[2]);
    return /^[\w:.-]{1,160}$/.test(id)?match[1]+':'+id:'';
  }catch{return '';}
}
