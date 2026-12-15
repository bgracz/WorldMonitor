import {DAY,HOUR} from './scheduling.mjs';
export function reliability(db,t){
  const rows=db.prepare(`SELECT ts,kind,status,quality,retry_of,cost,input,output,reasoning,elapsed,sections_ok,sections_total,
    json_extract(diagnostic,'$.issue') issue, json_extract(diagnostic,'$.findings') findings FROM intel_premium_calls WHERE ts>=? ORDER BY ts`).all(t-30*DAY);
  const hasJobs=db.prepare("SELECT 1 FROM sqlite_schema WHERE name='intel_jobs'").get();
  const skipped=hasJobs?db.prepare("SELECT error reason,count(*) n FROM intel_jobs WHERE state='skipped' AND finished BETWEEN ? AND ? GROUP BY error ORDER BY n DESC LIMIT 12"):null;
  return [1,7,30].map(days=>{
    const window=days===1?HOUR:DAY,size=days===1?24:days;
    const start=t-days*DAY;
    const timeline=Array.from({length:size},(_,i)=>({at:start+i*window,total:0,full:0,partial:0,normalized:0}));
    const r={days,timeline,full:0,partial:0,normalized:0,rejected:0,retry:0,recovered:0,first:0,firstFull:0,
      sections:0,valid:0,usefulCost:0,lostCost:0,unknownCost:0,briefs:0,briefOk:0,input:0,output:0,reasoning:0,elapsed:0,timed:0,errors:{},withStatisticalEvidence:0,withAssociation:0,
      evidencedFindings:0,hypotheses:0,measuredCalls:0,skips:skipped?.all(start,t)??[]};
    for(const x of rows){
      if(x.ts<start||x.status==='pending')continue;
      const outcome=x.quality||(x.status==='ok'?'full':x.status==='częściowa'?'partial':'rejected');
      const bin=timeline[Math.min(size-1,Math.floor((x.ts-start)/window))];
      r[outcome]++;bin.total++;
      const useful=outcome!=='rejected';
      if(useful)bin[outcome]++;
      else r.errors[x.issue||x.status]=(r.errors[x.issue||x.status]||0)+1;
      if(x.retry_of){r.retry++;r.recovered+=Number(useful);}
      else{r.first++;r.firstFull+=Number(useful&&outcome!=='partial');}
      if(useful&&x.findings){
        const f=JSON.parse(x.findings);
        r.measuredCalls++;
        r.withStatisticalEvidence+=Number(f.measurements>0||f.associations>0);
        r.withAssociation+=Number(f.associations>0);
        r.evidencedFindings+=f.evidenced||0;
        r.hypotheses+=f.hypotheses||0;
      }
      if(x.kind==='brief'){r.briefs++;r.briefOk+=Number(useful);}
      if(x.cost==null)r.unknownCost++;
      else r[useful?'usefulCost':'lostCost']+=x.cost;
      r.sections+=x.sections_total||0;r.valid+=x.sections_ok||0;
      if(x.elapsed!=null){r.timed++;r.elapsed+=x.elapsed;}
      for(const field of ['input','output','reasoning'])r[field]+=x[field]||0;
    }
    return r;
  });
}
