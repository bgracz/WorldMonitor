import {useEffect,useRef,useState} from 'react';
import {api} from './model';
const key='gp.knowledge.poll';
export const automatic=()=>localStorage.getItem(key)!=='off';
export function togglePolling(on:boolean){
  localStorage.setItem(key,on?'on':'off');
  window.dispatchEvent(new Event('kg-toggle'));
}
export function reloadGraph(){window.dispatchEvent(new Event('kg-refresh'))}
const flights=new Map<string,{ctrl:AbortController;promise:Promise<unknown>;users:number}>();
export function useGraph<T>(path:string,interval=30000){
  const [last,set]=useState<{path:string;data:T;at:number}>();
  const [error,setError]=useState('');
  const ref=useRef(()=>{});
  useEffect(()=>{
    if(!path)return;
    let active=true,busy=false,retried=false,retry:number|undefined;
    let release=()=>{};
    const read=()=>{
      if(!active||document.hidden||busy)return;
      clearTimeout(retry);busy=true;
      let job=flights.get(path);
      if(!job){
        const ctrl=new AbortController();
        job={ctrl,promise:api('/api/knowledge'+path,ctrl.signal),users:0};
        flights.set(path,job);
      }
      job.users++;
      release=()=>{if(!--job.users&&flights.get(path)===job){flights.delete(path);job.ctrl.abort()}};
      job.promise.then(data=>{
        if(active){retried=false;set({path,data:data as T,at:Date.now()});setError('')}
      }).catch(e=>{if(active){
        setError(e.message);
        if(!retried&&automatic()&&/chwilowo|uruchamia|fetch/i.test(e.message)){
          retried=true;retry=window.setTimeout(auto,5000);
        }
      }}).finally(()=>{if(active){release();busy=false}});
    };
    ref.current=read;
    const auto=()=>{if(automatic())read()};
    const start=setTimeout(read,150),tick=setInterval(auto,interval);
    document.addEventListener('visibilitychange',auto);
    window.addEventListener('kg-toggle',auto);window.addEventListener('kg-refresh',read);
    return ()=>{active=false;clearTimeout(retry);clearTimeout(start);clearInterval(tick);if(busy)release();
      document.removeEventListener('visibilitychange',auto);window.removeEventListener('kg-toggle',auto);window.removeEventListener('kg-refresh',read)};
  },[path,interval]);
  return {data:last?.path===path?last.data:undefined,at:last?.at,error,refresh:()=>ref.current()};
}
