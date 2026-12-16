import {minimumPairedPeriods} from './dependence.mjs';
import {nbpPublicationDay,nysePublicationDay} from '../freshness.mjs';
import {eventJointDesign,eventJointTrainingPeriods} from './event-study.mjs';
import {DAY,dimensions,frequency} from './policy.mjs';

export const HISTORY_DAYS=730;
const utcDay=at=>Math.floor(at/DAY);
const unitPeriod=(at,step)=>{
  const d=new Date(at);
  return Math.floor((d.getUTCFullYear()*12+d.getUTCMonth())/step);
};
function expectedPeriods(calendar,from,to) {
  if(['monthly','quarterly','annual'].includes(calendar)){
    const step={monthly:1,quarterly:3,annual:12}[calendar];
    return unitPeriod(to,step)-unitPeriod(from,step)+1;
  }
  if(calendar==='weekly')return Math.round((utcDay(to)-utcDay(from))/7)+1;
  if(calendar==='daily')return utcDay(to)-utcDay(from)+1;
  if(!['weekday','nyse','nbp-a'].includes(calendar))return null;
  let count=0;
  for(let day=utcDay(from);day<=utcDay(to);day++){
    if(calendar==='nyse'||calendar==='nbp-a'){
      const session=(calendar==='nyse'?nysePublicationDay:nbpPublicationDay)(day*DAY);
      if(session===null)return null;
      count+=Number(session);
    }else{
      const weekday=(day+4)%7;
      if(weekday>=1&&weekday<=5)count++;
    }
  }
  return count;
}

const matches=dimensions.map(key=>'o.'+key+' IS ?').join(' AND ');
const PIT=`o.period_start BETWEEN ? AND ? AND o.period_end<=?
  AND o.indexed_at<=? AND coalesce(o.available_at,o.indexed_at)<=?
  AND coalesce(o.fetched_at,o.indexed_at)<=?
  AND (e.published_at IS NULL OR e.published_at<=?)`;

export function historyReader(db,{strictEvidence=false}={}) {
  const proof=strictEvidence?` AND e.indexed_at<=? AND coalesce(e.fetched_at,e.indexed_at)<=?
    AND coalesce(e.available_at,e.indexed_at)<=?`:'';
  const read=db.prepare(`WITH observations AS (
    SELECT o.id,o.period_start,o.period_end,o.value,o.quality,o.evidence,o.supersedes,
      o.fetched_at,o.available_at,o.indexed_at,e.published_at,e.precision AS evidence_precision,e.url,e.origin,e.version AS evidence_version,o.version,
      row_number() OVER (PARTITION BY o.period_start
        ORDER BY coalesce(o.fetched_at,-1) DESC,o.indexed_at DESC,o.rowid DESC) AS revision,
      count(*) OVER (PARTITION BY o.period_start) AS versions
    FROM kg_observations o JOIN kg_evidence e ON e.id=o.evidence
    WHERE ${matches} AND ${PIT}${proof}
  ) SELECT * FROM observations WHERE revision=1 ORDER BY period_start`);
  return (series,cutoff,from=cutoff-HISTORY_DAYS*DAY,through=cutoff)=>{
    if(!Number.isSafeInteger(cutoff)||!Number.isSafeInteger(from)||!Number.isSafeInteger(through)||from>cutoff||through<from)throw new RangeError('Nieprawidłowy okres statystyk');
    const start=Math.max(from,cutoff-HISTORY_DAYS*DAY);
    const clocks=strictEvidence?Array(8).fill(cutoff):Array(5).fill(cutoff);
    return read.all(...dimensions.map(k=>series[k]??null),start,Math.min(through,cutoff),...clocks);
  };
}

export function qualify(series,rows,cutoff) {
  const policy=frequency[series.frequency];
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
      &&(series.calendar!=='nyse'||nysePublicationDay(r.period_start)!==false)
      &&(series.calendar!=='nbp-a'||nbpPublicationDay(r.period_start)!==false)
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
  if(series.semantic===false||!policy||!series.unit||!series.calendar){
    issues.push('częstotliwość lub jednostka poza kontraktem metod');
    return {...profile,status:'UNSUPPORTED'};
  }
  if(!valid||periodCount!==null&&count>periodCount||profile.completeness!==null&&profile.completeness<.8){
    issues.push('niespójne lub niekompletne okresy');return {...profile,status:'DATA_QUALITY_ISSUE'};
  }
  if(count<policy.min+1){issues.push('zbyt krótka historia');return {...profile,status:'INSUFFICIENT_HISTORY'};}
  if(series.calendar==='market-unverified'||['nyse','nbp-a'].includes(series.calendar)&&periodCount===null)issues.push('kalendarz sesji lub publikacji niezweryfikowany');
  if(missing)issues.push(series.calendar==='weekday'?'brak w dni robocze, w tym możliwe święta i zamknięte sesje':'luki okresów');
  if(cutoff-last.period_end>series.freshDays*DAY)issues.push('starsze dane niż próg źródła');
  if(profile.indexedOnly)issues.push('część pomiarów dostępna konserwatywnie od indeksacji');
  if(series.frequency==='monthly'||series.frequency==='quarterly')issues.push('za krótka historia na ocenę sezonowości');
  const methods=['baseline','trend','change','ewma'];
  if(series.calendar!=='market-unverified'&&(!['nyse','nbp-a'].includes(series.calendar)||periodCount!==null)&&(series.frequency==='daily'||series.frequency==='weekly'))methods.push('anomaly');
  return {...profile,status:issues.length?'LIMITED':'READY',methods};
}

export function methodQualifications(series,profile,rows,now){
  const first=rows[0],last=rows.at(-1),issues=profile.issues.join('; ');
  let min=Infinity,max=-Infinity,mean=0,squares=0,count=0;
  for(const {value} of rows){
    if(!Number.isFinite(value))continue;
    min=Math.min(min,value);max=Math.max(max,value);
    const delta=value-mean;
    mean+=delta/++count;
    squares+=delta*(value-mean);
  }
  const distribution=count?{min,max,mean:Number.isFinite(mean)?mean:null,
    deviation:count>1&&Number.isFinite(squares)?Math.sqrt(Math.max(0,squares)/(count-1)):null}:null;
  const decision=(status,reason)=>({status,reason});
  const base=profile.status==='UNSUPPORTED'?decision('INCOMPATIBLE',issues):
    profile.status==='DATA_QUALITY_ISSUE'?decision(profile.completeness!==null&&profile.completeness<.8?'LOW_COVERAGE':'INVALID_DATA',issues):
    profile.status==='INSUFFICIENT_HISTORY'?decision(profile.status,issues):
    last&&now-last.period_end>series.freshDays*DAY?decision('STALE','Ostatni okres przekroczył próg świeżości'):
    decision(profile.status,issues||'Spełniono warunki opisowe');
  const eligible=['READY','LIMITED'].includes(base.status);
  const dependent=(condition,yes,no)=>eligible?(condition?yes:no):base;
  const variation=min<max;
  const continuous=['daily','weekly','monthly'].includes(series.calendar);
  const pair=variation&&continuous?rows.length>=minimumPairedPeriods?
    decision('PENDING','Wymagana kwalifikacja wspólnych okresów'):
    decision('INSUFFICIENT_HISTORY','Minimum '+minimumPairedPeriods+' porównywalnych okresów przed dopasowaniem pary'):
    decision('INCOMPATIBLE',variation?'Brak obsługi tego kalendarza w teście zależności':'Brak zmienności');
  const event=/^coinbase:(ETH|SOL|XRP|ADA)\/USD$/.test(series.target)&&series.calendar==='daily'&&variation?
    (rows.length>=eventJointTrainingPeriods?decision('PENDING','Wymagany wspólny ciąg okresów, udokumentowane zdarzenie i benchmark'):
      decision('INSUFFICIENT_HISTORY','Przed zdarzeniem potrzeba co najmniej '+eventJointTrainingPeriods+' odczytów dla '+eventJointDesign.placebos+' bloków placebo')):
    decision('INCOMPATIBLE','Obecne badanie obsługuje dzienne instrumenty USD z dedykowanym benchmarkiem');
  return {methods:{
    trend:base,momentum:base,ewma:base,
    anomaly:dependent(profile.methods.includes('anomaly')&&variation,base,decision('INCOMPATIBLE','Wymagany zgodny kalendarz i zmienność')),
    seasonality:dependent(series.calendar==='daily'&&rows.length>=366&&variation,base,
      decision(series.calendar==='daily'?'INSUFFICIENT_HISTORY':'INCOMPATIBLE','Wymagana dobowa historia i próby tego samego dnia tygodnia')),
    correlation:eligible?pair:base,laggedCorrelation:eligible?pair:base,eventStudy:eligible?event:base
  },spanDays:first&&last?(last.period_end-first.period_start)/DAY:0,uniquePeriods:rows.length,
    historyRows:rows.reduce((n,r)=>n+(r.versions??1),0),range:distribution?[min,max]:null,distribution,proofs:rows.filter(r=>r.evidence).length};
}
