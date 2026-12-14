import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {performance} from 'node:perf_hooks';
import {realpathSync} from 'node:fs';
import {basename,dirname} from 'node:path';
import {migrateStatistics} from '../server/statistics/storage.mjs';
import {catalog} from '../server/statistics/policy.mjs';
import {statisticsEngine} from '../server/statistics/engine.mjs';
import {historyReader,qualify} from '../server/statistics/history.mjs';
import {statisticalRead} from '../server/statistics/api.mjs';
import {enforcePageBudget,guardDecision,thresholds,systemSample} from '../server/knowledge/resources.mjs';

const path=realpathSync(process.argv[2]);
assert.equal(basename(dirname(path)),'restore','Use the isolated restoration directory only');
assert.ok(!path.startsWith('/var/lib/'),'Never use the live database');
const db=new DatabaseSync(path);
db.exec('PRAGMA foreign_keys=ON; PRAGMA cache_size=-16384; PRAGMA busy_timeout=1000');
enforcePageBudget(db);
const tableNames=['events','kg_entities','kg_observations','kg_evidence','kg_inbox','dx_jobs','intel_jobs','intel_document','intel_premium_calls'];
const snapshot=()=>Object.fromEntries(tableNames.map(table=>[table,db.prepare('SELECT count(*) n FROM '+table).get().n]));
const baseline=snapshot();
const ledger=db.prepare('SELECT count(*) n,sum(cost) cost,sum(reserved) reserved,max(id) latest FROM intel_premium_calls');
const beforeLedger=ledger.get();
const now=Date.now();
const stats={statistics:true,reasoning:true,evidence:true,briefing:true};
const before=process.cpuUsage(),started=performance.now();
migrateStatistics(db);
migrateStatistics(db);
const sample=systemSample(path);
const selected=catalog.filter(series=>series.source!=='US Treasury Fiscal Data');
const engine=statisticsEngine(db,{series:selected});
const read=historyReader(db);
const cold=[];
const results=[];
for(const [i,s] of selected.entries()){
  const time=now-(selected.length-i)*16_000;
  const start=performance.now();
  assert.equal(engine.tick(time),1);
  cold.push(performance.now()-start);
  const known=qualify(s,read(s,time),time);
  results.push({source:s.source,metric:s.metric,n:known.count,status:known.status});
}
const ready=results.filter(s=>s.status==='READY');
assert.ok(ready.length>=4,'Representative real data must qualify');
const overview=statisticalRead(db,'stat-overview',{},stats,now);
assert.equal(overview.series.length,selected.length);
const selection=overview.series.filter(s=>s.result).slice(0,8);
const timings=[];
const statisticsSize=db.prepare("SELECT coalesce(sum(pgsize),0) n FROM dbstat WHERE name GLOB 'si_*' OR name GLOB 'sqlite_autoindex_si_*'").get().n;
assert.ok(statisticsSize<4*1024**2,'Registration fits bounded SQLite budget');
for(let repetition=0;repetition<4;repetition++)for(const series of selection){
  const at=performance.now();
  const history=statisticalRead(db,'stat-history',{id:series.id},stats,now);
  const context=statisticalRead(db,'stat-context',{id:series.id},stats,now);
  assert.ok(history.rows.length<=731);
  assert.ok(context.facts.every(f=>f.indexed<=now&&f.url.startsWith('https://')));
  timings.push(performance.now()-at);
}
db.close();
const reopened=new DatabaseSync(path);
reopened.exec('PRAGMA foreign_keys=ON; PRAGMA cache_size=-8192');
assert.equal(statisticsEngine(reopened,{series:selected}).tick(now+1),0,'Startup does not duplicate computations');
for(const [table,count] of Object.entries(baseline))
  assert.equal(reopened.prepare('SELECT count(*) n FROM '+table).get().n,count,table);
assert.deepEqual(reopened.prepare('SELECT count(*) n,sum(cost) cost,sum(reserved) reserved,max(id) latest FROM intel_premium_calls').get(),beforeLedger);
assert.equal(reopened.prepare('PRAGMA quick_check').get().quick_check,'ok');
assert.deepEqual(reopened.prepare('PRAGMA foreign_key_check').all(),[]);
reopened.close();
const pressure=guardDecision({...sample,cores:1,load:0,available:25*1024**2});
assert.equal(pressure.pause,true);
assert.equal(guardDecision({...sample,disk:{...sample.disk,total:thresholds.stop}}).pause,true);
const quantile=(samples,f)=>Math.round([...samples].sort((a,b)=>a-b)[Math.ceil(samples.length*f)-1]);
const cpu=process.cpuUsage(before);
const final=systemSample(path);
console.log(JSON.stringify({version:'v031-acceptance',results,statisticsSize,signals:overview.signals.length,
  coldMs:quantile(cold,.95),mixedReadP95Ms:quantile(timings,.95),mixedReads:timings.length,wallMs:Math.round(performance.now()-started),
  cpuMs:Math.round((cpu.user+cpu.system)/1000),peakNodeRSSKiB:process.resourceUsage().maxRSS,
  cgroupBefore:sample.memoryCurrent,cgroupAfter:final.memoryCurrent,psi:final.memoryPsi,beforeEvents:sample.memoryEvents,afterEvents:final.memoryEvents}));
