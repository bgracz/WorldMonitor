import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {basename,dirname} from 'node:path';
import {realpathSync,statSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {migrate} from '../server/knowledge/storage.mjs';
import {enforcePageBudget} from '../server/knowledge/resources.mjs';
import {migrateStatistics} from '../server/statistics/storage.mjs';
import {migrateCatalog,openCatalog} from '../server/statistics/catalog.mjs';
import {migrateEventStudies} from '../server/statistics/event-jobs.mjs';
import {migrateDiscovery,openDiscovery} from '../server/statistics/discovery.mjs';
import {statisticsEngine} from '../server/statistics/engine.mjs';
import {statisticalRead} from '../server/statistics/api.mjs';
import {dimensions} from '../server/statistics/policy.mjs';

const path=realpathSync(process.argv[2]);
assert.equal(basename(dirname(path)),'restore','Use a private isolated restore');
assert.ok(!path.startsWith('/var/lib/'),'Never use the live database');
const cutoff=Date.parse(process.argv[3]);
assert.ok(Number.isSafeInteger(cutoff));
const db=new DatabaseSync(path);
db.exec('PRAGMA foreign_keys=ON; PRAGMA cache_size=-8192; PRAGMA busy_timeout=1000');
enforcePageBudget(db);
const protectedTables=['events','kg_entities','kg_observations','kg_evidence','kg_inbox','dx_jobs','dx_pending',
  'kg_state','kg_relation_evidence','intel_jobs','intel_document','intel_premium_calls','kg_relations','kg_mentions','intel_messages'];
function snapshot(){
  return Object.fromEntries(protectedTables.map(table=>{
    const hash=createHash('sha256');
    let count=0;
    for(const row of db.prepare('SELECT * FROM '+table+' ORDER BY rowid').iterate()){
      count++;
      hash.update(JSON.stringify(row)).update('\n');
    }
    return [table,{count,digest:hash.digest('hex')}];
  }));
}
function check(){
  assert.equal(db.prepare('PRAGMA quick_check').get().quick_check,'ok');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
}
const before=snapshot(),size=statSync(path).size;
console.log('protected before',JSON.stringify(Object.fromEntries(Object.entries(before).map(([k,v])=>[k,v.count]))));
for(let i=0;i<2;i++){migrate(db);migrateStatistics(db);migrateCatalog(db);migrateDiscovery(db);migrateEventStudies(db);}
assert.deepEqual(snapshot(),before);
const started=performance.now(),cpu=process.cpuUsage();
const registry=openCatalog(db);
let discoveryPages=0;
while(registry.discover(cutoff))discoveryPages++;
const distinct=db.prepare(`SELECT count(*) n FROM (SELECT 1 FROM kg_observations GROUP BY ${dimensions.join(',')})`).get().n;
assert.equal(db.prepare('SELECT count(*) n FROM si_catalog').get().n,distinct);
const discoveryMs=performance.now()-started;
const engine=statisticsEngine(db,{dynamic:true});
for(let i=0;i<=distinct;i++)engine.tick(cutoff+i*16_000);
const profiles=db.prepare(`SELECT json_extract(s.profile,'$.status') status,count(*) n
  FROM si_catalog c LEFT JOIN si_state s USING(series) GROUP BY 1 ORDER BY 1`).all();
assert.equal(profiles.some(x=>x.status===null),false);
const flags={statistics:true,dynamicCatalog:true,advanced:true,reasoning:true,eventStudy:true};
const planner=openDiscovery(db,{automatic:true});
const elapsedStart=performance.now(),planningCpu=process.cpuUsage();
const planningStart=cutoff+(distinct+1)*16_000;
for(let i=0;i<48*60;i++)planner.tick(planningStart+i*60_000);
const progress=statisticalRead(db,'stat-discovery',{},flags,planningStart+48*3600_000);
console.log('planner',JSON.stringify({eligible:progress.eligible,covered:progress.covered,plan:progress.plan,
  families:progress.families,states:progress.states,cpu:process.cpuUsage(planningCpu),wallMs:performance.now()-elapsedStart}));
const latency=[];
for(let i=0;i<16;i++){
  const t=performance.now();
  const result=statisticalRead(db,'stat-catalog',{page:i%3},flags,cutoff);
  assert.ok(result.series.length<=25);
  latency.push(performance.now()-t);
}
const p95=latency.sort((a,b)=>a-b)[Math.ceil(latency.length*.95)-1];
console.log('catalog',JSON.stringify({distinct,discoveryPages,profiles,discoveryMs,p95,
  cpu:process.cpuUsage(cpu),wallMs:performance.now()-started,rssPeakKiB:process.resourceUsage().maxRSS,
  sqliteBytesAdded:statSync(path).size-size}));
db.exec('DROP TRIGGER si_observation_insert; DROP TRIGGER si_observation_delete');
check();
assert.deepEqual(snapshot(),before);
assert.equal(db.prepare("SELECT count(*) n FROM sqlite_schema WHERE name IN ('si_observation_insert','si_observation_delete')").get().n,0);
assert.deepEqual(db.prepare('PRAGMA integrity_check').all(),[{__proto__:null,integrity_check:'ok'}]);
db.close();
console.log('CATALOG AND RESTORE PASS');
