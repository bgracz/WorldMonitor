import { performance } from 'node:perf_hooks';
import { buildGraph } from './graph.mjs';
import { DAY,state,transaction,VERSION } from './storage.mjs';
import { snapshotLayers } from './normalization.mjs';
import { thresholds,MiB,systemSample,guardDecision,profiles } from './resources.mjs';

const HOUR=3_600_000;
const inputs={event:['events','ts'],group:['intel_groups','last'],quote:['quotes','ts'],
  snapshot:['snapshots','ts'],pair:['intel_connections','created']};
const snapshotFilter="layer IN ("+snapshotLayers.map(x=>"'"+x+"'").join(',')+")";
const warsaw=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw',hour:'2-digit',year:'numeric',month:'2-digit',day:'2-digit',hourCycle:'h23'});
const phases=[7,30,90];

export function knowledgeScheduler(db,path,{now=Date.now,windows}={}) {
  const saved=state(db),graph=buildGraph(db,{windows});
  const select=db.prepare('SELECT * FROM kg_inbox ORDER BY queued,kind,source_row LIMIT ?');
  const dequeue=db.prepare('DELETE FROM kg_inbox WHERE kind=? AND source_row=?');
  const reads=Object.fromEntries(Object.entries(inputs).map(([k,[table]])=>[k,db.prepare('SELECT * FROM '+table+' WHERE rowid=?')]));
  const archive=Object.fromEntries(Object.entries(inputs).map(([k,[table,col]])=>[k,db.prepare(
    `SELECT rowid AS input_row,* FROM ${table} WHERE (${col},rowid)>(?,?) AND ${col}<=?
    ${k==='snapshot'?'AND '+snapshotFilter:''} ORDER BY ${col},rowid LIMIT ?`)]));
  const addStats=db.prepare(`INSERT INTO kg_daily_metrics(day,processed,added,updated,rejected,contested,elapsed_ms,batches)
    VALUES(?,?,?,?,?,?,?,1) ON CONFLICT(day) DO UPDATE SET processed=processed+excluded.processed,added=added+excluded.added,
    updated=updated+excluded.updated,rejected=rejected+excluded.rejected,contested=contested+excluded.contested,
    elapsed_ms=elapsed_ms+excluded.elapsed_ms,batches=batches+1`);
  let lastSample=0;
  let previousCpu=null;

  function batch(runner,t) {
    const start=performance.now();
    const before={...graph.counters};
    try {
      return transaction(db,()=>{
        const n=runner();
        if(n) {
          const values=Object.keys(before).map(k=>graph.counters[k]-before[k]);
          addStats.run(Math.floor(t/DAY),n,...values,Math.max(1,Math.round(performance.now()-start)));
        }
        return n;
      });
    } catch(error) {
      Object.assign(graph.counters,before);
      throw error;
    }
  }
  function live(limit,t) {
    const pending=select.all(limit);
    if(!pending.length)return 0;
    return batch(()=>{
      for(const row of pending) {
        const input=reads[row.kind]?.get(row.source_row);
        graph.ingest(row.kind,input,t,row.queued);
        dequeue.run(row.kind,row.source_row);
      }
      return pending.length;
    },t);
  }
  function history(limit,t) {
    const progress=saved.get('backfill',{anchor:t,phase:0,index:0,cursor:null,processed:0,version:VERSION});
    if(progress.phase>=phases.length||progress.paused)return 0;
    // Name order gives energy, transport and finance useful coverage in the first few batches.
    const order=['quote','snapshot','event','group','pair'];
    const upper=progress.anchor-(phases[progress.phase-1]||0)*DAY;
    const floor=progress.anchor-phases[progress.phase]*DAY;
    const kind=order[progress.index];
    const col=inputs[kind][1];
    const cursor=progress.cursor||[floor-1,0];
    const rows=archive[kind].all(cursor[0],cursor[1],upper,limit);
    return batch(()=>{
      for(const row of rows)graph.ingest(kind,row,t);
      progress.version=VERSION;
      progress.processed+=rows.length;
      if(rows.length===limit)progress.cursor=[rows.at(-1)[col],rows.at(-1).input_row];
      else {
        progress.cursor=null;
        if(++progress.index>=order.length){progress.phase++;progress.index=0;}
      }
      saved.set('backfill',progress);
      return rows.length;
    },t);
  }
  function tidy(t,urgent) {
    const start=systemSample(path).disk.total;
    const recent=t-90*DAY;
    const eligible=t-(urgent?2:14)*DAY;
    transaction(db,()=>{
      db.prepare('DELETE FROM kg_unresolved WHERE id IN (SELECT id FROM kg_unresolved WHERE seen<? LIMIT 500)').run(eligible);
      db.prepare(`DELETE FROM kg_relations WHERE id IN (SELECT id FROM kg_relations WHERE
        status IN ('niepotwierdzona','ograniczona') AND updated<? LIMIT 350)`).run(eligible);
      db.prepare(`DELETE FROM kg_relations WHERE id IN (SELECT id FROM kg_relations WHERE updated<? AND valid_to IS NOT NULL LIMIT 350)`).run(t-730*DAY);
      db.prepare(`DELETE FROM kg_entities WHERE id IN (SELECT o.id FROM kg_observations o WHERE period_start<?
        AND NOT EXISTS(SELECT 1 FROM kg_hypotheses h WHERE h.cause=o.id OR h.effect=o.id) LIMIT 350)`).run(recent);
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
    if(urgent&&systemSample(path).disk.free>750*MiB)db.exec('PRAGMA incremental_vacuum(128)');
    const end=systemSample(path).disk.total;
    saved.set('maintenance',{at:t,before:start,after:end,recovered:Math.max(0,start-end)});
  }
  function stats(sample,t) {
    const hour=Math.floor(t/HOUR);
    const counts=db.prepare('SELECT type,count(*) n FROM kg_relations GROUP BY type ORDER BY type').all();
    const value=(sql)=>db.prepare(sql).get().n;
    let usage;
    try{usage=db.prepare(`SELECT CASE WHEN name LIKE 'kg_%' THEN 'knowledge' WHEN name LIKE 'intel_%' THEN 'intelligence'
      ELSE 'monitoring' END area,sum(pgsize) bytes,sum(iif(pagetype='internal',pgsize,0)) internal
      FROM dbstat GROUP BY area`).all();}catch{usage=null;}
    const summary={at:t,sample,counts,usage,indexBytes:usage?value(`SELECT sum(pgsize) n FROM dbstat WHERE name IN
      (SELECT name FROM sqlite_schema WHERE type='index')`):null,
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
    const guard=guardDecision({...sample,cpu:sample.cpuPercent,loopDelay});
    const settings=saved.get('settings',{profile:'BALANCED',paused:false});
    const profile=profiles[settings.profile]||profiles.BALANCED;
    const lastMaintenance=saved.get('maintenance',{at:0});
    const date=Object.fromEntries(warsaw.formatToParts(t).map(x=>[x.type,x.value]));
    const civil=date.year+'-'+date.month+'-'+date.day;
    const daySlot=saved.get('daily');
    const due=maintenance||sample.disk.total>=thresholds.optimization&&t-lastMaintenance.at>30*60_000
      ||t-lastMaintenance.at>=6*HOUR||date.hour==='03'&&daySlot!==civil;
    let task='oczekiwanie',count=0,summary=null;
    const diskPressure=guard.resource==='rezerwa-zapisu';
    if(due&&(!guard.pause||diskPressure)&&sample.disk.free>450*MiB) {
      task='konserwacja';tidy(t,sample.disk.total>=thresholds.optimization);
      if(date.hour==='03')saved.set('daily',civil);
    } else if(!settings.paused&&!guard.pause) {
      if(sample.queue) {
        task='nowe dane';count=live(guard.resource==='normal'?profile.batch:profiles.ECO.batch,t);
      } else if(guard.backfill&&sample.disk.total<thresholds.optimization) {
        count=history(profile.batch,t);
        if(count)task='historia';
      }
    }
    if(!guard.pause&&(forceSummary||t-lastSample>(lastSample?3600_000:300_000)))summary=stats(sample,t);
    return {t,sample,guard,settings,task,count,summary,maintenance:saved.get('maintenance'),
      progress:saved.get('backfill'),delay:guard.pause?15_000:task==='oczekiwanie'?8_000:profile.delay};
  }
  return {cycle,history,live,graph,stats};
}
