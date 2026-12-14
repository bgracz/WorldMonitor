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
 const functions=read(`SELECT kind,count(*) n,sum(cost) nano,
   sum(quality IN ('full','normalized')) AS "full",sum(quality='partial') partial,sum(quality='rejected') rejected,
   sum(CASE WHEN quality='rejected' THEN cost ELSE 0 END) rejectedCost,
   sum(coalesce(json_extract(diagnostic,'$.structuredFacts'),0)>0) structured
   FROM intel_premium_calls WHERE ts>=? AND ts<? GROUP BY kind ORDER BY n DESC`);
 const failures=read(`SELECT status,coalesce(json_extract(diagnostic,'$.issue'),status) issue,count(*) n,sum(cost) nano
   FROM intel_premium_calls WHERE ts>=? AND ts<? AND quality='rejected' GROUP BY status,issue ORDER BY n DESC LIMIT 20`);
 const feedback=read(`SELECT kind,value,count(*) n FROM intel_feedback WHERE updated>=? AND updated<? GROUP BY kind,value`);
 return {from,to,quality,costs,functions,failures,feedback};
}

export function auditWindows(db,now,activated){
 const split=Date.parse('2026-12-13T13:49:49+01:00');
 const end=Date.parse('2026-12-14T10:33:16+01:00');
 const duration=end-split;
 const windows=[['Przed Quality & Reliability',split-duration,split],['Po Quality & Reliability',split,end]];
 if(Number.isFinite(activated)&&activated>=end&&activated<now)windows.push(['Po aktywacji Reliability v0.3.1',activated,Math.min(now,activated+duration)]);
 const read=db.prepare(`SELECT count(*) attempts,sum(quality IN ('full','normalized')) AS "full",
   sum(quality='partial') partial,sum(quality='rejected') rejected,sum(cost) cost,
   sum(CASE WHEN quality='rejected' THEN cost ELSE 0 END) rejectedCost
   FROM intel_premium_calls WHERE ts>=? AND ts<?`);
 return windows.map(([label,from,to])=>({label,from,to,...read.get(from,to)}));
}
