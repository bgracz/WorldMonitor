import { DAY } from './storage.mjs';
import { AI_LIMITS } from '../intelligence/budget.mjs';

// Input for the existing paid router. Runs only inside an existing analysis and never submits a job.
export function graphContext(db,spec,now=Date.now()) {
  if(process.env.GP_KG_AI_CONTEXT!=='1'||!spec.evidence.length)return spec.evidence;
  if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='kg_mentions'").get())return spec.evidence;
  const cutoff=Math.min(spec.end||now,now);
  const scopes=new Set();
  for(const scope of [spec.scope,...(spec.sections?.group||[]).map(x=>x.id)])if(typeof scope==='string'&&scope.length<100)scopes.add('group:'+scope);
  const selection=db.prepare(`SELECT DISTINCT e.id,e.source,e.title,e.excerpt,e.url,e.measured_at,e.published_at,e.event_at
    FROM kg_mentions m JOIN kg_relations r ON r.b=m.entity AND r.type='EXPOSED_TO'
    JOIN kg_observations o ON o.target=r.a JOIN kg_evidence e ON e.id=o.evidence
    WHERE m.subject=? AND o.period_start BETWEEN ? AND ? AND o.indexed_at<=? AND o.available_at<=?
    AND o.current=1 ORDER BY o.period_start DESC LIMIT 6`);
  const facts=[];
  const from=Math.max(spec.start||0,cutoff-7*DAY);
  for(const scope of [...scopes].slice(0,5))facts.push(...selection.all(scope,from,cutoff,now,now));
  if(!facts.length&&spec.country&&/^[A-Z]{2}$/.test(spec.country))facts.push(...db.prepare(`
    SELECT e.id,e.source,e.title,e.excerpt,e.url,e.measured_at,e.published_at,e.event_at
    FROM kg_entities n JOIN kg_observations o ON o.target=n.id JOIN kg_evidence e ON e.id=o.evidence
    WHERE n.country=? AND n.type='PORT' AND o.period_start BETWEEN ? AND ? AND o.indexed_at<=? AND o.available_at<=?
    AND o.current=1 ORDER BY o.period_start DESC LIMIT 6`).all(spec.country,from,cutoff,now,now));
  const selected=[];
  const identity=x=>[x.url,x.ts,x.title].join('|');
  const known=new Set(spec.evidence.map(identity));
  for(const fact of facts) {
    if(selected.length>=AI_LIMITS.graphFacts)break;
    if(!fact.url)continue;
    const candidate={key:fact.id,graphFact:true,source:fact.source,title:fact.title,detail:fact.excerpt,
      ts:fact.measured_at??fact.event_at??fact.published_at,url:fact.url,verification:'official'};
    if(known.has(identity(candidate)))continue;
    known.add(identity(candidate));
    selected.push(candidate);
  }
  const combine=()=>[...spec.evidence.slice(0,AI_LIMITS.evidence-selected.length),...selected];
  while(selected.length&&Buffer.byteLength(JSON.stringify(combine()))>16_000)selected.pop();
  return combine().map((item,i)=>({...item,id:'E'+(i+1)}));
}


export function safeGraphContext(db,spec,now) {
  try{return graphContext(db,spec,now);}
  catch{return spec.evidence;}
}

// Proposals for the existing intelligence workflow, using independently indexed material.
export function graphConnections(db,now) {
  try{
    if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='kg_relations'").get())return null;
    if(!db.prepare("SELECT 1 FROM kg_state WHERE key='backfill'").get())return null;
    return db.prepare(`SELECT r.id,a.external_id a,b.external_id b,r.reason FROM kg_relations r
      JOIN kg_entities a ON a.id=r.a JOIN kg_entities b ON b.id=r.b
      JOIN intel_groups ga ON ga.id=a.external_id JOIN intel_groups gb ON gb.id=b.external_id
      WHERE r.updated>? AND r.type IN ('SAME_TOPIC','RELATED_TO') AND r.origin='deterministic' AND r.quality>=55
      AND a.type='EVENT_GROUP' AND b.type='EVENT_GROUP' AND ga.last>=? AND gb.last>=? AND ga.cat<>gb.cat
      ORDER BY r.updated DESC LIMIT 24`).all(now-3*DAY,now-2*DAY,now-2*DAY);
  }catch{return null;}
}
