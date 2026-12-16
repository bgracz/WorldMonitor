import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {realpathSync,statSync} from 'node:fs';
import {basename,dirname} from 'node:path';
import {transaction} from '../server/knowledge/storage.mjs';
import {migrateStatistics} from '../server/statistics/storage.mjs';
import {migrateCatalog} from '../server/statistics/catalog.mjs';
import {migrateDiscovery} from '../server/statistics/discovery.mjs';
import {migrateProspective} from '../server/statistics/prospective.mjs';
import {catalog} from '../server/statistics/policy.mjs';

const path=realpathSync(process.argv[2]);
assert.equal(basename(dirname(path)),'restore');
assert.ok(['/tmp/','/workspace/','/opt/globalpulse/v0312-acceptance-','/opt/globalpulse/v0312-completion-'].some(prefix=>path.startsWith(prefix)));
const db=new DatabaseSync(path), before=statSync(path).size;
const nbpIds=new Set(catalog.filter(row=>row.calendar==='nbp-a').map(row=>row.id));
const tables=['kg_state','kg_observations','kg_evidence','intel_premium_calls','si_state','si_catalog_cursor'];
function digest(){
  return Object.fromEntries(tables.map(table=>{
    if(!db.prepare('SELECT 1 FROM sqlite_schema WHERE name=?').get(table))return [table,null];
    const hash=createHash('sha256');let n=0;
    for(const row of db.prepare('SELECT * FROM '+table+' ORDER BY rowid').iterate()){
      if(table==='si_state'&&nbpIds.has(row.series)){
        const {calendar,...configuration}=JSON.parse(row.configuration);
        // Calendar and the dirty revision can change; all retained results,
        // raw history, method profile and stamps must stay byte-equivalent.
        hash.update(JSON.stringify({...row,configuration,revision:null})).update('\n');
      }else hash.update(JSON.stringify(row)).update('\n');
      n++;
    }
    return [table,{n,sha256:hash.digest('hex')}];
  }));
}
try{
  db.exec('PRAGMA foreign_keys=ON;PRAGMA cache_size=-4096;PRAGMA busy_timeout=1000');
  const initial=digest(), cpu=process.cpuUsage();
  const migrate=()=>transaction(db,()=>{migrateStatistics(db);migrateCatalog(db);migrateDiscovery(db);migrateProspective(db);});
  migrate();
  const first=db.prepare(`SELECT name,sql FROM sqlite_schema WHERE name LIKE 'si_%' ORDER BY name`).all();
  const firstDigest=digest();
  migrate();
  assert.deepEqual(db.prepare(`SELECT name,sql FROM sqlite_schema WHERE name LIKE 'si_%' ORDER BY name`).all(),first);
  const migrated=digest();
  assert.deepEqual(migrated,firstDigest);
  const nbp=db.prepare("SELECT json_extract(configuration,'$.calendar') calendar FROM si_catalog WHERE series=?");
  for(const id of nbpIds){const row=nbp.get(id);if(row)assert.equal(row.calendar,'nbp-a');}
  for(const name of tables)if(initial[name])assert.deepEqual(migrated[name],initial[name],name);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check(si_prospective)').all(),[]);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check(si_prospective_history)').all(),[]);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check(si_studies)').all(),[]);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check(si_study_history)').all(),[]);
  assert.equal(db.prepare('PRAGMA integrity_check(si_prospective)').get().integrity_check,'ok');
  db.prepare('PRAGMA wal_checkpoint(PASSIVE)').get();
  const usage=process.cpuUsage(cpu);
  console.log(JSON.stringify({initial,migrated,integrity:'ok',foreignKeys:'ok',migrations:2,
    sqliteBytesAdded:statSync(path).size-before,cpuSeconds:(usage.user+usage.system)/1e6,maxRssMiB:process.resourceUsage().maxRSS/1024}));
}finally{db.close();}
