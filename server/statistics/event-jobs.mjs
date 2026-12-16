import {createHash} from 'node:crypto';
import {transaction} from '../knowledge/storage.mjs';
import {DAY} from './policy.mjs';
import {historyReader} from './history.mjs';
import {eventJointDesign,eventJointVersion,eventObservationVersion,eventStudyVersion,studyEvent,studyEventFamily,studyJointEvent} from './event-study.mjs';

const benchmarkTarget='coinbase:BTC/USD';
const targetForStudy=/^coinbase:(ETH|SOL|XRP|ADA)\/USD$/;

export function migrateEventStudies(db){
  db.exec(`CREATE TABLE IF NOT EXISTS si_event_cursor(id INTEGER PRIMARY KEY CHECK(id=1), row_number INTEGER NOT NULL);
    INSERT OR IGNORE INTO si_event_cursor VALUES(1,0);
    CREATE TABLE IF NOT EXISTS si_event_study(
      id TEXT PRIMARY KEY, evidence TEXT NOT NULL, series TEXT NOT NULL REFERENCES si_catalog(series),
      benchmark TEXT NOT NULL REFERENCES si_catalog(series), event_at INTEGER NOT NULL, available INTEGER NOT NULL,
      due INTEGER NOT NULL, status TEXT NOT NULL, version TEXT NOT NULL, result TEXT, finished INTEGER
    );
    CREATE INDEX IF NOT EXISTS si_event_waiting ON si_event_study(due,id) WHERE status='VALIDATION_PENDING';`);
}

export function openEventStudies(db){
  const read=historyReader(db,{strictEvidence:true});
  const benchmark=db.prepare(`SELECT configuration FROM si_catalog
    WHERE json_extract(configuration,'$.target')=? AND json_extract(configuration,'$.metric')='daily-close'
      AND json_extract(configuration,'$.currency')='USD' AND json_extract(configuration,'$.frequency')='daily'
      AND json_extract(configuration,'$.calendar')='daily' ORDER BY series LIMIT 2`);
  const target=db.prepare(`SELECT configuration FROM si_catalog WHERE json_extract(configuration,'$.target')=?
    AND json_extract(configuration,'$.metric')='daily-close' AND json_extract(configuration,'$.currency')='USD'
    AND json_extract(configuration,'$.frequency')='daily' AND json_extract(configuration,'$.calendar')='daily'
    ORDER BY series LIMIT 2`);
  const cursor=db.prepare('SELECT row_number FROM si_event_cursor WHERE id=1');
  const scan=db.prepare(`SELECT rowid,id,event_at,available_at FROM kg_evidence WHERE rowid>? ORDER BY rowid LIMIT 96`);
  const select=db.prepare(`SELECT r.a entity FROM kg_relation_evidence l
    JOIN kg_relations r ON r.id=l.relation JOIN kg_entities n ON n.id=r.b
    WHERE l.evidence=? AND l.polarity='support' AND r.type='MENTIONED_IN' AND n.type='EVENT'
      AND r.a IN ('coinbase:ETH/USD','coinbase:SOL/USD','coinbase:XRP/USD','coinbase:ADA/USD') LIMIT 2`);
  const proof=db.prepare(`SELECT id,precision,kind,event_at,available_at,indexed_at,fetched_at,published_at
    FROM kg_evidence WHERE id=?`);
  const overlaps=db.prepare(`SELECT DISTINCT e.event_at FROM kg_mentions m JOIN kg_evidence e ON e.id=m.evidence
    WHERE m.entity=? AND m.seen>=? AND m.seen<=? AND e.event_at>=? AND e.event_at<?
    AND e.id<>? AND e.precision='event' AND e.kind='official' AND e.indexed_at<=? LIMIT 101`);
  const pending=db.prepare("SELECT count(*) n FROM si_event_study WHERE status='VALIDATION_PENDING'");
  const next=db.prepare("SELECT * FROM si_event_study WHERE status='VALIDATION_PENDING' AND due<=? ORDER BY due,id LIMIT 1");
  const advance=db.prepare('UPDATE si_event_cursor SET row_number=? WHERE id=1');
  const enqueue=db.prepare("INSERT OR IGNORE INTO si_event_study VALUES(?,?,?,?,?,?,?,'VALIDATION_PENDING',?,NULL,NULL)");
  const end=db.prepare('UPDATE si_event_study SET status=?,result=?,finished=? WHERE id=?');
  const configuration=db.prepare('SELECT configuration FROM si_catalog WHERE series=?');
  const isExact=item=>item?.kind==='official'&&item.precision==='event'&&Number.isSafeInteger(item.event_at)&&
    Number.isSafeInteger(item.available_at);
  const seen=item=>Math.max(item.available_at,item.indexed_at,item.fetched_at??0,item.published_at??0);
  const evaluators=new Map([[eventStudyVersion,studyEvent],[eventObservationVersion,studyEventFamily],[eventJointVersion,studyJointEvent]]);
  const jointLookback=eventJointDesign.training+eventJointDesign.horizons.at(-1)*eventJointDesign.placebos+eventJointDesign.gap+1;
  let scheduled=0;
  function discover(now){
    const reference=benchmark.all(benchmarkTarget);
    if(reference.length!==1||pending.get().n>=16)return 0;
    const control=JSON.parse(reference[0].configuration);
    const rows=scan.all(cursor.get().row_number);
    if(!rows.length)return 0;
    let last=0;
    transaction(db,()=>{
      for(const row of rows){
        last=row.rowid;
        if(!row.event_at||row.event_at<now-60*DAY)continue;
        const source=proof.get(row.id);
        if(!isExact(source)||seen(source)-row.event_at>DAY)continue;
        const subjects=select.all(row.id).filter(r=>targetForStudy.test(r.entity));
        if(subjects.length!==1)continue;
        const series=target.all(subjects[0].entity);
        // Retry this witness after the catalog has registered the instrument.
        if(series.length===0){last=row.rowid-1;break;}
        if(series.length!==1)continue;
        const instrument=JSON.parse(series[0].configuration);
        const at=seen(source);
        const due=(Math.floor(Math.max(at,row.event_at)/DAY)+9)*DAY;
        const id=createHash('sha256').update(JSON.stringify([eventJointVersion,row.id,instrument.id,control.id])).digest('hex');
        if(enqueue.run(id,row.id,instrument.id,control.id,row.event_at,at,due,eventJointVersion).changes)break;
      }
      if(last>0)advance.run(last);
    });
    return Number(last>0);
  }
  function tick(now){
    if(now<scheduled)return 0;
    scheduled=now+180_000;
    const job=next.get(now);
    if(!job)return discover(now);
    const legacy=job.version===eventStudyVersion;
    const joint=job.version===eventJointVersion;
    const asOf=legacy?Math.floor(now/DAY)*DAY:job.due;
    const source=proof.get(job.evidence);
    const pair=[job.series,job.benchmark].map(id=>configuration.get(id)).map(row=>row?JSON.parse(row.configuration):null);
    const evaluate=evaluators.get(job.version);
    let result={status:'INVALIDATED',reason:'Brak udokumentowanego zdarzenia, instrumentu lub metody',version:job.version};
    if(evaluate&&isExact(source)&&seen(source)===job.available&&pair.every(Boolean)){
      const cutoff=Math.min(job.event_at,job.available);
      const earliest=joint?Math.floor(cutoff/DAY)*DAY-jointLookback*DAY:job.event_at-7*DAY;
      const subjects=joint?pair:[pair[0]];
      const times=subjects.map(s=>overlaps.all(s.target,earliest,asOf,earliest,asOf,job.evidence,asOf));
      if(times.every(rows=>rows.length<101)){
        result=evaluate({event:{at:job.event_at,available:job.available,precision:'exact',evidence:job.evidence},
          overlaps:times.flat().map(x=>x.event_at),asOf,
          train:pair.map(s=>read(s,cutoff,joint?earliest:undefined)),
          outcome:pair.map(s=>read(s,asOf,job.due-(legacy?4:9)*DAY))});
      }else result={status:'INCONCLUSIVE',reason:'Zbyt wiele współwystępujących zdarzeń do sprawdzenia',version:job.version};
    }
    transaction(db,()=>end.run(result.status,JSON.stringify(result),now,job.id));
    return 1;
  }
  return {tick};
}

export function eventOverview(db){
  const rows=db.prepare(`SELECT e.id,e.event_at,e.available,e.status,e.due,e.version,e.result,
    json_extract(s.configuration,'$.name') label,json_extract(b.configuration,'$.name') benchmark
    FROM si_event_study e JOIN si_catalog s ON s.series=e.series JOIN si_catalog b ON b.series=e.benchmark
    ORDER BY e.event_at DESC,e.id LIMIT 24`).all();
  return {enabled:true,observation:true,version:eventJointVersion,rows:rows.map(({result,...row})=>{
    const value=JSON.parse(result??'null');
    return {...row,proofs:value?.proof?.length??0,limits:value?.limits??null,reason:value?.reason??null,
      placebo:value?.placebo??null,
      windows:value?.windows?.map(({proof,...window})=>({...window,proofs:proof?.length??0}))??[]};
  })};
}
