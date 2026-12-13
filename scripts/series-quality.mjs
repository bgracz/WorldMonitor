// Run on a verified copy. No assumptions about trading calendars.
import {DatabaseSync} from 'node:sqlite';
import {completeness} from '../server/data/api.mjs';
const db=new DatabaseSync(process.argv[2],{readOnly:true});
for(const row of db.prepare(`SELECT o.target,o.source,o.metric,o.unit,o.currency,o.frequency,
 group_concat(distinct o.version) methodology,min(period_start) first,max(period_start) last,
 sum(current) n,count(*)-sum(current) revisions,sum(e.published_at is not null and current) published,
 sum(o.available_at is null and current) unknownAvailability,count(distinct case when current then period_start end) periods
 FROM kg_observations o JOIN kg_evidence e ON o.evidence=e.id
 GROUP BY o.target,o.source,o.metric,o.unit,o.currency,o.frequency`).iterate()){
 const gaps=row.target.startsWith('dx:')?completeness(row.frequency,row.first,row.last,row.periods):null;
 const readiness=row.n!==row.periods?'duplicate':row.unknownAvailability?'unknown availability':
  gaps===null?'verify calendar':gaps?'missing periods':row.n<30?'short':'verify methodology and release dates';
 console.log(JSON.stringify({...row,gaps,coverage:gaps===null?null:row.periods/(row.periods+gaps),readiness}));
}
db.close();
