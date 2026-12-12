import {spawn} from 'node:child_process';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {fileURLToPath} from 'node:url';
import {check} from './public.mjs';
export const lists=[
 {id:'ofac',source:'OFAC',url:'https://ofac.treasury.gov/sanctions-list-service',endpoint:'https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.CSV',min:9000},
 {id:'eu',source:'EU FSF',url:'https://finance.ec.europa.eu/eu-and-world/sanctions-restrictive-measures/overview-sanctions-and-related-resources_en',
 endpoint:'https://webgate.ec.europa.eu/fsd/fsf/public/files/xmlFullSanctionsList/content?token=dG9rZW4tMjAxNw',min:1600}
].map(x=>({...x,hours:6,domain:'sanctions',request:()=>[x.endpoint]}));
export async function readList(job,body){
 const proc=spawn('/usr/bin/python3',['-I','-B',fileURLToPath(new URL('./lists.py',import.meta.url)),job.source],{stdio:['pipe','pipe','ignore'],env:{},timeout:50000});
 const closed=new Promise((res,rej)=>{proc.on('close',res);proc.on('error',rej);});
 let size=0,text='';
 proc.stdout.setEncoding('utf8');proc.stdout.on('data',s=>{text+=s;if(text.length>8000000)proc.kill();});
 const [code]=await Promise.all([closed,pipeline(Readable.from(body),async function*(chunks){
  for await(const chunk of chunks){size+=chunk.length;check(size<=48e6);yield chunk;}
 },proc.stdin)]);
 check(code===0);
 return text.trim().split('\n').map(s=>JSON.parse(s));
}
export function compare(previous,rows,min){
 const next=new Map(rows.map(x=>[x[0],x]));
 check(rows.length>=min&&next.size===rows.length);
 const changes=[];
 if(previous.size){
  for(const [id,x] of next){
   const old=previous.get(id);
   if(!old||old[3]!==x[3])changes.push([!old?'dodano':old[2]!==x[2]?'zmiana programu':'aktualizacja',x,old]);
  }
  for(const [id,x] of previous)if(!next.has(id))changes.push(['usunięto',x,x]);
  check(changes.filter(x=>x[0]==='usunięto').length<=Math.max(1,previous.size*.02)&&changes.length<=500);
 }
 return changes;
}
