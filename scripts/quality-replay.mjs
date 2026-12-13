import {DatabaseSync} from 'node:sqlite';
import {pool,seismicMatch} from '../server/intelligence/relevance.mjs';
import {assessment} from '../server/intelligence/alerts.mjs';
import {unsupported} from '../server/intelligence/quality.mjs';
const db=new DatabaseSync(process.argv[2],{readOnly:true}),t=Date.parse(process.argv[3]),h=3600000;
const read=(hours,level,n)=>db.prepare('SELECT * FROM intel_groups WHERE last BETWEEN ? AND ? AND level>=? ORDER BY score DESC,last DESC LIMIT ?')
 .all(t-hours*h,t,level,n).map(g=>({...g,evidence:JSON.parse(g.evidence)}));
function measure(task){
 const start=performance.now(),rows=task(),ms=Math.round(performance.now()-start);
 const dist=key=>Object.fromEntries(Object.entries(Object.groupBy(rows,g=>g[key])).map(([k,a])=>[k,a.length]));
 console.log({ms,n:rows.length,cats:dist('cat'),levels:dist('level'),context:rows.filter(g=>g.evidence[0]?.url&&g.evidence[0]?.detail).length});
 return rows;
}
console.log('old ranking');
const old=measure(()=>read(36,2,250).filter(g=>!(g.evidence[0]?.source==='nvd'&&/^CVE-/i.test(g.title)&&!/actively exploited|in the wild/i.test(g.evidence[0].detail)||g.cat==='warning'&&g.level<4)).slice(0,36));
console.log('new ranking');
const candidates=pool(db,t);
const next=measure(()=>pool(db,t).filter(g=>g.signal.eligible));
console.log({screened:candidates.length,reasons:Object.fromEntries(Object.entries(Object.groupBy(candidates.filter(g=>!g.signal.eligible),g=>g.signal.reason)).map(([k,v])=>[k,v.length])),
 lostCritical:old.filter(g=>g.level===4&&!next.some(x=>x.id===g.id)).map(g=>g.cat)});
console.log('alert candidates old and new');
measure(()=>read(48,3,30).filter(g=>g.verification==='official'||g.level>=4));
measure(()=>pool(db,t,{},t-48*h).filter(g=>(g.level>=3||g.signal.urgent)&&assessment(g,t)));
const saved=db.prepare("SELECT source,ts,summary,detail,lat,lon FROM events WHERE cat='earthquake' AND ts BETWEEN ? AND ? ORDER BY ts").all(t-36*h,t);
let possible=0,shared=0;
saved.forEach((a,i)=>{for(let k=i+1;k<saved.length&&saved[k].ts-a.ts<=20000;k++){
 const type=seismicMatch(a,saved[k]);if(type==='possible')possible++;if(type==='shared')shared++;
}});
let points=0,flagged=0,zones=0;
for(const {body} of db.prepare('select body from intel_document where created<=?').iterate(t)){
 const d=JSON.parse(body);
 for(const x of d.interpretation||[]){
  const refs=d.evidence?.filter((e,i)=>x.refs?.includes(e.id||'E'+(i+1)));
  if(!refs?.length)continue;
  const why=unsupported(x.text,refs.map(e=>[e.title,e.detail].join(' ')).join(' '));
  points++;if(why)flagged++;if(why==='strefa')zones++;
 }
}
console.log({earthquakes:saved.length,shared,possible,points,flagged,zones,rss:process.memoryUsage().rss});
db.close();
