import {ingestData} from '../data/store.mjs';
import {monitor} from './monitor.mjs';
import { performance } from 'node:perf_hooks';
import { buildGraph } from './graph.mjs';
import { DAY,state,transaction,VERSION } from './storage.mjs';
import { snapshotLayers } from './normalization.mjs';
import { thresholds,MiB,systemSample,makeResourceGuard,profiles,resourceLimits,retention } from './resources.mjs';

const HOUR=3_600_000;
const inputs={event:['events','ts'],group:['intel_groups','last'],quote:['quotes','ts'],
  snapshot:['snapshots','ts'],pair:['intel_connections','created']};
const snapshotFilter="layer IN ("+snapshotLayers.map(x=>"'"+x+"'").join(',')+")";
const warsaw=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw',hour:'2-digit',year:'numeric',month:'2-digit',day:'2-digit',hourCycle:'h23'});
const phases=[7,30,90];

const storageCategories={
 events:['events'], observations:['kg_observations','quotes','snapshots'],
 entities:['kg_entities','kg_aliases','kg_mentions'], relations:['kg_relations','kg_revisions'],
 evidence:['kg_evidence','kg_relation_evidence','event_sources'],
 queues:['kg_inbox','dx_pending','intel_jobs']
};
export function storageBreakdown(db,t) {
  const categories=Object.fromEntries(Object.keys(storageCategories).map(k=>[k,0]));
  Object.assign(categories,{statistics:0,analyses:0,indexes:0,other:0});
  const areas={monitoring:{bytes:0,internal:0},knowledge:{bytes:0,internal:0},intelligence:{bytes:0,internal:0}};
  const names=db.prepare("SELECT name,type,tbl_name FROM sqlite_schema").all();
  const schema=new Map(names.map(row=>[row.name,row]));
  for(const row of db.prepare("SELECT name,pgsize FROM dbstat WHERE aggregate=TRUE").iterate()){
    const item=schema.get(row.name);
    const table=item?.tbl_name??row.name;
    const area=table.startsWith('kg_')?'knowledge':table.startsWith('intel_')?'intelligence':'monitoring';
    areas[area].bytes+=row.pgsize;
    const category=item?.type==='index'?'indexes':Object.keys(storageCategories).find(k=>storageCategories[k].includes(table))??
      (table.startsWith('si_')?'statistics':table.startsWith('intel_')?'analyses':'other');
    categories[category]+=row.pgsize;
  }
  return {at:t,categories,usage:Object.entries(areas).map(([area,info])=>({area,bytes:info.bytes}))};
}

export function knowledgeScheduler(db,path,{now=Date.now,windows,statistics,discovery,eventStudies,publications,publicationDates=false}={}) {
  const saved=state(db),graph=buildGraph(db,{windows});
  const observe=monitor(db);
  const select=db.prepare('SELECT * FROM kg_inbox ORDER BY queued,kind,source_row LIMIT ?');
  const dequeue=db.prepare('DELETE FROM kg_inbox WHERE kind=? AND source_row=?');
  const reads=Object.fromEntries(Object.entries(inputs).map(([k,[table]])=>[k,db.prepare('SELECT * FROM '+table+' WHERE rowid=?')]));
  const nbpSymbols=['CHF','EUR','USD'];
  const nbpHistory=publicationDates?db.prepare(`SELECT * FROM quotes WHERE symbol=? AND source=? AND ts>? AND ts<=?
    ORDER BY ts LIMIT ?`):null;
  const archive=Object.fromEntries(Object.entries(inputs).map(([k,[table,col]])=>[k,db.prepare(
    `SELECT rowid AS input_row,* FROM ${table} WHERE (${col},rowid)>(?,?) AND ${col}<=?
    ${k==='snapshot'?'AND '+snapshotFilter:''} ORDER BY ${col},rowid LIMIT ?`)]));
  const addStats=db.prepare(`INSERT INTO kg_daily_metrics(day,processed,added,updated,rejected,contested,elapsed_ms,batches)
    VALUES(?,?,?,?,?,?,?,1) ON CONFLICT(day) DO UPDATE SET processed=processed+excluded.processed,added=added+excluded.added,
    updated=updated+excluded.updated,rejected=rejected+excluded.rejected,contested=contested+excluded.contested,
    elapsed_ms=elapsed_ms+excluded.elapsed_ms,batches=batches+1`);
  // Avoid repeating dbstat at startup when a recent hourly snapshot exists.
  const latestSample=db.prepare("SELECT info FROM kg_resource_metrics ORDER BY hour DESC LIMIT 1").get();
  const prior=latestSample?JSON.parse(latestSample.info):null;
  let lastSample=prior?.at||0, diskBreakdown=prior?.diskBreakdown??null;
  let previousCpu=null;
  let batchMs=0;
  let guardReason=null;
  const protectResources=makeResourceGuard();
  let nextPressureCheck=0,pagePressure=false;
  const statsOfWork={cycles:0,milliseconds:0,records:0};

  function batch(runner,t) {
    const start=performance.now();
    const before={...graph.counters};
    try {
      const result=transaction(db,()=>{
        const n=runner(()=>performance.now()-start>=resourceLimits.writeMs);
        if(n) {
          const values=Object.keys(before).map(k=>graph.counters[k]-before[k]);
          addStats.run(Math.floor(t/DAY),n,...values,Math.max(1,Math.round(performance.now()-start)));
        }
        return n;
      });
      batchMs=performance.now()-start;
      if(result){statsOfWork.cycles++;statsOfWork.milliseconds+=batchMs;statsOfWork.records+=result;}
      return result;
    } catch(error) {
      Object.assign(graph.counters,before);
      throw error;
    }
  }
  function live(limit,t) {
    if(!select.get(1))return 0;
    return batch(expired=>{
      const current=select.all(limit);
      let count=0;
      for(const row of current) {
        if(row.kind==='prior'){
          graph.ingest('quote',db.prepare('SELECT * FROM kg_quote_pending WHERE rowid=?').get(row.source_row),t);
          db.prepare('DELETE FROM kg_quote_pending WHERE rowid=?').run(row.source_row);
        }else if(row.kind==='dx'){
          const pending=db.prepare('SELECT payload FROM dx_pending WHERE id=?').get(row.source_row);
          if(pending)ingestData(graph,JSON.parse(pending.payload),t);
          db.prepare('DELETE FROM dx_pending WHERE id=?').run(row.source_row);
        }else{
        const input=reads[row.kind]?.get(row.source_row);
        graph.ingest(row.kind,input,t,row.queued);
        }
        dequeue.run(row.kind,row.source_row);
        count++;
        if(expired())break;
      }
      return count;
    },t);
  }
  function scan(progress,kind,upper,floor,limit,t,save) {
    const col=inputs[kind][1];
    const cursor=progress.cursor||[floor-1,0];
    const rows=archive[kind].all(cursor[0],cursor[1],upper,limit);
    return batch(expired=>{
      let count=0;
      for(const row of rows) {
        if(progress.added===undefined||kind!=='event'||row.source==='usgs'&&row.cat==='earthquake')graph.ingest(kind,row,t);
        count++;
        if(expired())break;
      }
      progress.processed+=count;
      const more=count<rows.length||rows.length===limit;
      progress.cursor=more?[rows[count-1][col],rows[count-1].input_row]:null;
      save(more);
      return count;
    },t);
  }
  function history(limit,t) {
    const progress=saved.get('backfill',{anchor:t,phase:0,index:0,cursor:null,processed:0,version:VERSION});
    if(progress.phase>=phases.length||progress.paused)return 0;
    const order=['quote','snapshot','event','group','pair'];
    const upper=progress.anchor-(phases[progress.phase-1]||0)*DAY;
    const floor=progress.anchor-phases[progress.phase]*DAY;
    return scan(progress,order[progress.index],upper,floor,limit,t,more=>{
      progress.version=VERSION;
      if(!more&&++progress.index>=order.length){progress.phase++;progress.index=0;}
      saved.set('backfill',progress);
    });
  }
  function olderQuotes(limit,t) {
    const history=saved.get('backfill');
    if(!history||history.phase<phases.length||history.paused)return 0;
    const key='backfill-quotes-730-v1';
    const progress=saved.get(key,{anchor:history.anchor,processed:0,cursor:null,done:false});
    if(progress.done)return 0;
    return scan(progress,'quote',progress.anchor-90*DAY-1,t-retention.observations*DAY,limit,t,more=>{
      progress.done=!more;
      saved.set(key,progress);
    });
  }
  // Independent, resumable sweep of retained raw inputs. DX already uses a durable payload queue.
  function reconcile(limit,t) {
    const key='reconcile-v2';
    const p=saved.get(key,{index:0,cursor:null,anchor:t,processed:0,added:0});
    const kind=['quote','snapshot','event'][p.index];
    if(!kind||saved.get('backfill')?.paused)return 0;
    const before=db.prepare('SELECT max(rowid) id FROM kg_observations').get().id??0;
    return scan(p,kind,p.anchor,p.anchor-(kind==='event'?90:730)*DAY,limit,t,more=>{
      p.added+=db.prepare('SELECT count(*) n FROM kg_observations WHERE rowid>?').get(before).n;
      if(!more)p.index++;
      saved.set(key,p);
    });
  }
  function repairPublicationDates(limit,t) {
    if(!nbpHistory||saved.get('backfill')?.paused)return 0;
    const key='pit-nbp-publication-date-v1';
    const progress=saved.get(key,{anchor:t,index:0,last:t-retention.observations*DAY-1});
    const code=nbpSymbols[progress.index];
    if(!code)return 0;
    const size=Math.max(1,Math.min(16,limit));
    const rows=nbpHistory.all(code+'/PLN','nbp-'+code.toLowerCase(),progress.last,progress.anchor,size);
    return batch(expired=>{
      let count=0;
      for(const row of rows){
        graph.ingest('quote',row,t);
        progress.last=row.ts;
        count++;
        if(expired())break;
      }
      if(count===rows.length&&count<size){
        progress.index++;
        progress.last=progress.anchor-retention.observations*DAY-1;
      }
      saved.set(key,progress);
      return count;
    },t);
  }
  function tidy(t,urgent) {
    const start=systemSample(path).disk.total;
    const recent=t-retention.events*DAY;
    const eligible=t-retention.candidates*DAY;
    transaction(db,()=>{

      db.prepare('DELETE FROM kg_unresolved WHERE id IN (SELECT id FROM kg_unresolved WHERE seen<? LIMIT 500)').run(eligible);
      db.prepare(`DELETE FROM kg_relations WHERE id IN (SELECT id FROM kg_relations WHERE
        status IN ('niepotwierdzona','ograniczona') AND updated<? LIMIT 350)`).run(eligible);
      db.prepare(`DELETE FROM kg_relations WHERE id IN (SELECT id FROM kg_relations WHERE updated<? ORDER BY updated LIMIT 350)`).run(t-retention.graphRelations*DAY);
      db.prepare(`DELETE FROM kg_entities WHERE id IN (SELECT o.id FROM kg_observations o WHERE period_start<?
        AND NOT EXISTS(SELECT 1 FROM kg_hypotheses h WHERE h.cause=o.id OR h.effect=o.id) LIMIT 350)`).run(t-retention.observations*DAY);
      db.prepare(`DELETE FROM kg_entities WHERE id IN (SELECT n.id FROM kg_entities n WHERE n.type IN ('EVENT','EVENT_GROUP','CLAIM')
        AND n.last_seen<? AND NOT EXISTS(SELECT 1 FROM kg_relations WHERE a=n.id)
        AND NOT EXISTS(SELECT 1 FROM kg_relations WHERE b=n.id) AND NOT EXISTS(SELECT 1 FROM kg_hypotheses WHERE cause=n.id OR effect=n.id)
        LIMIT 500)`).run(recent);
      db.prepare(`DELETE FROM kg_evidence WHERE id IN (SELECT e.id FROM kg_evidence e WHERE indexed_at<?
        AND NOT EXISTS(SELECT 1 FROM kg_relation_evidence l WHERE l.evidence=e.id)
        AND NOT EXISTS(SELECT 1 FROM kg_mentions m WHERE m.evidence=e.id)
        AND NOT EXISTS(SELECT 1 FROM kg_observations o WHERE o.evidence=e.id) LIMIT 500)`).run(eligible);
      db.prepare('DELETE FROM kg_resource_metrics WHERE hour<?').run(Math.floor((t-90*DAY)/HOUR));
      for(const table of ['kg_daily_resources','kg_daily_metrics'])db.prepare('DELETE FROM '+table+' WHERE day<?').run(Math.floor((t-730*DAY)/DAY));
      saved.set('maintenance',{at:t,before:start,recovered:0});
    });
    db.prepare('PRAGMA wal_checkpoint(PASSIVE)').get();
    if(urgent&&systemSample(path).disk.free>thresholds.minFree)db.exec('PRAGMA incremental_vacuum(128)');
    const end=systemSample(path).disk.total;
    saved.set('maintenance',{at:t,before:start,after:end,recovered:Math.max(0,start-end)});
  }
  function stats(sample,t,measureDisk=false) {
    const hour=Math.floor(t/HOUR);
    const counts=db.prepare('SELECT type,count(*) n FROM kg_relations GROUP BY type ORDER BY type').all();
    const value=(sql)=>db.prepare(sql).get().n;
    if(measureDisk&&(!diskBreakdown||t-diskBreakdown.at>=6*HOUR)){
      try{diskBreakdown=storageBreakdown(db,t);}catch{/* dbstat is not available in all SQLite builds. */}
    }
    const summary={at:t,sample,counts,usage:diskBreakdown?.usage??null,diskBreakdown,indexBytes:diskBreakdown?.categories.indexes??null,
      entities:value("SELECT count(*) n FROM kg_entities WHERE status='active'"),
      observations:value('SELECT count(*) n FROM kg_observations'),
      valuable:value("SELECT count(*) n FROM kg_relations WHERE status='udokumentowana'"),
      contested:value("SELECT count(*) n FROM kg_relations WHERE status='sporna'"),
      unresolved:value('SELECT count(*) n FROM kg_unresolved'),
      sources:value("SELECT count(DISTINCT origin) n FROM kg_evidence WHERE origin<>'media-origin-undetermined'"),
      freePages:db.prepare('PRAGMA freelist_count').get().freelist_count};
    const encoded=JSON.stringify(summary);
    transaction(db,()=>{
      db.prepare('INSERT OR REPLACE INTO kg_resource_metrics VALUES(?,?)').run(hour,encoded);
      db.prepare('INSERT OR REPLACE INTO kg_daily_resources VALUES(?,?)').run(Math.floor(t/DAY),encoded);
    });
    lastSample=t;
    return summary;
  }
  function makeSample(t,loopDelay) {
    const sample=systemSample(path),cpu=process.cpuUsage();
    const wall=performance.now();
    const cpuPercent=previousCpu?((cpu.user+cpu.system-previousCpu.us)/1000)/(wall-previousCpu.wall)*100:null;
    previousCpu={us:cpu.user+cpu.system,wall};
    const oldest=db.prepare('SELECT queued FROM kg_inbox ORDER BY queued LIMIT 1').get()?.queued;
    sample.cpuPercent=cpuPercent;
    sample.loopDelay=loopDelay;
    sample.queue=db.prepare('SELECT count(*) n FROM kg_inbox').get().n;
    sample.lag=oldest==null?0:Math.max(0,t-oldest);
    return sample;
  }
  function cycle({loopDelay=0,maintenance=false,forceSummary=false}={}) {
    const t=now();
    const sample=makeSample(t,loopDelay);
    const guard=protectResources({...sample,cpu:sample.cpuPercent,loopDelay},t);
    if(guard.resource!==guardReason) {
      if(guard.resource!=='normal')console.info('Knowledge Guard:',guard.resource);
      guardReason=guard.resource;
    }
    if(t>=nextPressureCheck) {
      const reusable=db.prepare('PRAGMA freelist_count').get().freelist_count*db.prepare('PRAGMA page_size').get().page_size;
      pagePressure=sample.disk.sqlite-reusable>thresholds.sqlite-24*MiB;
      nextPressureCheck=t+(pagePressure?10_000:60_000);
    }
    const pressure=pagePressure||sample.disk.total>=thresholds.optimization;
    const settings=saved.get('settings',{profile:'BALANCED',paused:false});
    const profile=profiles[settings.profile]||profiles.BALANCED;
    const lastMaintenance=saved.get('maintenance',{at:0});
    const date=Object.fromEntries(warsaw.formatToParts(t).map(x=>[x.type,x.value]));
    const civil=date.year+'-'+date.month+'-'+date.day;
    const daySlot=saved.get('daily');
    const due=maintenance||pressure&&t-lastMaintenance.at>900_000
      ||t-lastMaintenance.at>=6*HOUR||date.hour==='03'&&daySlot!==civil;
    let task='oczekiwanie',count=0,summary=null;
    const diskPressure=guard.resource==='rezerwa-zapisu';
    if(due&&(!guard.pause||diskPressure&&sample.disk.total<thresholds.limit)&&sample.disk.free>thresholds.minFree) {
      task='konserwacja';tidy(t,pressure);
      if(date.hour==='03')saved.set('daily',civil);
    } else if(!settings.paused&&!guard.pause) {
      if(sample.queue) {
        task='nowe dane';count=live(Math.max(1,Math.floor(profile.batch*guard.batchScale)),t);
      } else if(guard.backfill&&!pressure) {
        count=statistics?.tick(t)??0;
        if(count)task='statystyka';
        else if(sample.disk.total<thresholds.warning&&(count=discovery?.tick(t,guard)))task='odkrywanie statystyczne';
        else if(sample.disk.total<thresholds.warning&&(count=publications?.tick(t)))task='publikacja statystyczna';
        else if(sample.disk.total<thresholds.warning&&(count=eventStudies?.tick(t)))task='badanie zdarzeń';
        else if((count=history(profile.batch,t)))task='historia';
        else if((count=olderQuotes(profile.batch,t)))task='historia notowań';
        else if((count=repairPublicationDates(profile.batch,t)))task='daty publikacji NBP';
        else if((count=reconcile(profile.batch,t)))task='uzgodnienie';
      }
    }
    if(!guard.pause&&(forceSummary||t-lastSample>(lastSample?3600_000:300_000)))summary=stats(sample,t,guard.backfill&&sample.queue===0&&!pressure);
    try{if(sample.disk.total<thresholds.stop&&sample.disk.free>thresholds.minFree)observe(t,sample,task,count,guard,settings.paused,batchMs);}catch(e){if(e.errcode!==5)throw e;}
    return {t,sample,guard,settings,task,count,summary,maintenance:saved.get('maintenance'),
      progress:saved.get('backfill'),olderQuotes:saved.get('backfill-quotes-730-v1'),batchMs,work:{...statsOfWork},delay:guard.pause?15_000:task==='oczekiwanie'?8_000:Math.max(profile.delay,guard.memory.stage>=4?6000:guard.memory.stage>=3?3000:0)};
  }
  return {cycle,reconcile,history,olderQuotes,repairPublicationDates,live,graph,stats};
}
