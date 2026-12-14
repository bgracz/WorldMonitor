import {DAY,dimensions,frequency} from './policy.mjs';

export const HISTORY_DAYS=730;
const utcDay=at=>Math.floor(at/DAY);
const unitPeriod=(at,step)=>{
  const d=new Date(at);
  return Math.floor((d.getUTCFullYear()*12+d.getUTCMonth())/step);
};
function expectedPeriods(calendar,from,to) {
  if(calendar==='monthly'||calendar==='quarterly'){
    const step=calendar==='monthly'?1:3;
    return unitPeriod(to,step)-unitPeriod(from,step)+1;
  }
  if(calendar==='weekly')return Math.round((utcDay(to)-utcDay(from))/7)+1;
  if(calendar==='daily')return utcDay(to)-utcDay(from)+1;
  if(calendar!=='weekday')return null;
  let count=0;
  for(let day=utcDay(from);day<=utcDay(to);day++){
    const weekday=(day+4)%7;
    if(weekday>=1&&weekday<=5)count++;
  }
  return count;
}

const matches=dimensions.map(key=>'o.'+key+' IS ?').join(' AND ');
const PIT=`o.period_start BETWEEN ? AND ? AND o.period_end<=?
  AND o.indexed_at<=? AND coalesce(o.available_at,o.indexed_at)<=?
  AND coalesce(o.fetched_at,o.indexed_at)<=?
  AND (e.published_at IS NULL OR e.published_at<=?)`;

export function historyReader(db) {
  const read=db.prepare(`WITH observations AS (
    SELECT o.id,o.period_start,o.period_end,o.value,o.quality,o.evidence,o.supersedes,
      o.fetched_at,o.available_at,o.indexed_at,e.published_at,e.url,e.origin,e.version AS evidence_version,o.version,
      row_number() OVER (PARTITION BY o.period_start
        ORDER BY coalesce(o.fetched_at,-1) DESC,o.indexed_at DESC,o.rowid DESC) AS revision,
      count(*) OVER (PARTITION BY o.period_start) AS versions
    FROM kg_observations o JOIN kg_evidence e ON e.id=o.evidence
    WHERE ${matches} AND ${PIT}
  ) SELECT * FROM observations WHERE revision=1 ORDER BY period_start`);
  return (series,cutoff,from=cutoff-HISTORY_DAYS*DAY)=>{
    if(!Number.isSafeInteger(cutoff)||!Number.isSafeInteger(from)||from>cutoff)throw new RangeError('Nieprawidłowy okres statystyk');
    const start=Math.max(from,cutoff-HISTORY_DAYS*DAY);
    return read.all(...dimensions.map(k=>series[k]??null),start,cutoff,cutoff,cutoff,cutoff,cutoff,cutoff);
  };
}

export function qualify(series,rows,cutoff) {
  const policy=frequency[series.frequency];
  if(!policy||!series.unit||!series.calendar)return {status:'UNSUPPORTED',methods:[],issues:['częstotliwość lub jednostka poza kontraktem'],count:rows.length};
  const first=rows[0],last=rows.at(-1),count=rows.length;
  const periodCount=first?expectedPeriods(series.calendar,first.period_start,last.period_start):null;
  const missing=periodCount===null?null:Math.max(0,periodCount-count);
  const issues=[];
  const observed=new Set();
  const valid=rows.every(r=>{
    const normalized=series.calendar==='monthly'?unitPeriod(r.period_start,1):
      series.calendar==='quarterly'?unitPeriod(r.period_start,3):utcDay(r.period_start);
    const weekday=(utcDay(r.period_start)+4)%7;
    const ok=Number.isFinite(r.value)&&r.period_end>r.period_start&&!observed.has(normalized)
      &&(series.calendar!=='weekday'||(weekday>=1&&weekday<=5))
      &&(series.calendar!=='weekly'||(normalized-utcDay(first.period_start))%7===0);
    observed.add(normalized);
    return ok;
  });
  const published=rows.filter(r=>r.published_at!=null);
  const delays=published.map(r=>r.published_at-r.period_end).sort((a,b)=>a-b);
  const profile={count,first:first?.period_start??null,last:last?.period_start??null,lastEnd:last?.period_end??null,
    assessedAt:cutoff,frequency:series.frequency,calendar:series.calendar,possiblePeriods:periodCount,
    completeness:periodCount>0?Math.min(1,count/periodCount):null,missing,publicationCount:published.length,
    medianPublicationLagMs:delays.length?delays[Math.floor(delays.length/2)]:null,
    indexedOnly:rows.filter(r=>r.available_at==null).length,
    revisions:rows.reduce((sum,r)=>sum+(r.versions??1)-1,0),
    revisionsLinked:rows.filter(r=>r.supersedes!=null).length,
    aggregation:series.frequency==='daily'?'oryginalne odczyty dobowe lub sesyjne':'oryginalne okresy dostawcy',
    issues,methods:[]};
  if(!valid||periodCount!==null&&count>periodCount||profile.completeness!==null&&profile.completeness<.8){
    issues.push('niespójne lub niekompletne okresy');return {...profile,status:'DATA_QUALITY_ISSUE'};
  }
  if(count<policy.min+1){issues.push('zbyt krótka historia');return {...profile,status:'INSUFFICIENT_HISTORY'};}
  if(missing)issues.push(series.calendar==='weekday'?'brak w dni robocze, w tym możliwe święta i zamknięte sesje':'luki okresów');
  if(cutoff-last.period_end>series.freshDays*DAY)issues.push('starsze dane niż próg źródła');
  if(profile.indexedOnly)issues.push('część pomiarów dostępna konserwatywnie od indeksacji');
  if(series.frequency==='monthly'||series.frequency==='quarterly')issues.push('za krótka historia na ocenę sezonowości');
  const methods=['baseline','trend','change','ewma'];
  if(series.frequency==='daily'||series.frequency==='weekly')methods.push('anomaly');
  return {...profile,status:issues.length?'LIMITED':'READY',methods};
}
