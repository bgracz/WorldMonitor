import {DatabaseSync} from 'node:sqlite';
import {reliability} from '../server/intelligence/outcomes.mjs';
const db=new DatabaseSync(process.argv[2],{readOnly:true});
const start=Date.parse(process.argv[3]),now=Date.now();
if(!Number.isFinite(start)||start>now)throw Error('Podaj datę wdrożenia w ISO UTC');
for(const h of [24,72,168]){
 const end=Math.min(now,start+h*3600000);
 const read=sql=>db.prepare(sql).all(start,end);
 const report=reliability(db,start,end);
 console.log(JSON.stringify({h,complete:end-start===h*3600000,...report,
 events:read('SELECT cat,count(*) n,sum(high) high FROM events WHERE ts>=? AND ts<? GROUP BY cat'),
 alerts:read("SELECT cat,count(*) n,sum(json_extract(body,'$.action') is not null) contextual FROM intel_alerts WHERE created>=? AND created<? GROUP BY cat"),
 groups:read('SELECT cat,count(*) n,sum(articles>1) multi FROM intel_groups WHERE last>=? AND last<? GROUP BY cat'),
 flow:read("SELECT bucket,json_extract(body,'$.lag') lag,json_extract(body,'$.peak') peak,json_extract(body,'$.duration') duration FROM kg_rollup WHERE period='h' AND cast(bucket as integer)*3600000>=? AND cast(bucket as integer)*3600000<?"),
 resources:read("SELECT info FROM kg_resource_metrics WHERE hour*3600000>=? AND hour*3600000<?").map(x=>{
 const s=JSON.parse(x.info).sample||{};return [s.disk?.total,s.cpuPercent,s.memoryCurrent,s.queue];}),
 unsupported:db.prepare('SELECT count(*) n FROM kg_relations r WHERE NOT EXISTS (SELECT 1 FROM kg_relation_evidence e WHERE e.relation=r.id)').get().n}));
}
db.close();
