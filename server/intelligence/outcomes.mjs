export function reliability(db,from,to){
 const read=(sql)=>db.prepare(sql).all(from,to);
 const quality=read(`SELECT kind,cat,coalesce(json_extract(body,'$.assessment'),'bez oceny') label,count(*) n
   FROM intel_document WHERE created>=? AND created<? GROUP BY kind,cat,label`);
 // Exactly one bucket per generation, even for mixed batches.
 const costs=read(`WITH calls AS (
 SELECT c.id,c.cost,c.quality,c.published,c.status,
 CASE WHEN count(distinct g.cat)>1 THEN 'batch mieszany' ELSE coalesce(min(g.cat),c.kind) END cat,
 json_extract(c.diagnostic,'$.step') step
 FROM intel_premium_calls c LEFT JOIN intel_call_results r ON r.call_id=c.id
 LEFT JOIN intel_groups g ON g.id=r.scope WHERE c.ts>=? AND c.ts<? GROUP BY c.id)
 SELECT cat,count(*) n,sum(cost) nano,sum(cost IS NULL) pending,sum(published>0) published,
 sum(quality='rejected') rejected,sum(quality='rejected' AND step IN ('quality','numbers','dates','refs')) evidenceErrors,
 sum(CASE WHEN published>0 THEN cost END) publishedCost FROM calls GROUP BY cat`);
 return {from,to,quality,costs};
}
