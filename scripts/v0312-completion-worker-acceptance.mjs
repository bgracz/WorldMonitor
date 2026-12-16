import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {basename,dirname} from 'node:path';
import {realpathSync,statSync} from 'node:fs';
import {seriesDefinition} from '../server/statistics/catalog.mjs';
import {historyReader,qualify} from '../server/statistics/history.mjs';
import {DAY,dimensions} from '../server/statistics/policy.mjs';
import {openProspective,prospectiveOverview} from '../server/statistics/prospective.mjs';
import {studyProfiles} from '../server/statistics/study-profiles.mjs';
import {snapshotWindow} from '../server/statistics/calibration-history.mjs';
import {transaction} from '../server/knowledge/storage.mjs';

const path=realpathSync(process.argv[2]),cutoff=Math.floor(Date.parse(process.argv[3])/DAY)*DAY;
assert.equal(basename(dirname(path)),'restore');
assert.ok(path.startsWith('/opt/globalpulse/v0312-completion-')||path.startsWith('/tmp/'));
assert.ok(Number.isSafeInteger(cutoff));
const p=studyProfiles.STANDARD,last=cutoff-p.trainingDelay*DAY,from=last-p.training*DAY;
const db=new DatabaseSync(path),before=statSync(path).size,cpu=process.cpuUsage(),started=performance.now();
try{
  db.exec('PRAGMA foreign_keys=ON;PRAGMA cache_size=-4096;PRAGMA busy_timeout=1000;PRAGMA temp_store=MEMORY');
  const read=historyReader(db,{strictEvidence:true}), cols=dimensions.join(',');
  const candidates=db.prepare(`SELECT ${cols} FROM kg_observations WHERE frequency='daily' AND period_start>=?
    AND period_end<=? GROUP BY ${cols} HAVING count(*)>=?`).all(from,last,p.training);
  const defs=[];
  const entity=db.prepare('SELECT type,name,namespace,country,region FROM kg_entities WHERE id=?');
  const add=db.prepare('INSERT OR IGNORE INTO si_catalog VALUES(?,?,?,?,?)');
  const profile=db.prepare('INSERT OR IGNORE INTO si_state VALUES(?,?,?,NULL,?,?,NULL)');
  transaction(db,()=>{
    for(const entry of candidates){
      const ids=dimensions.map(key=>entry[key]),def=seriesDefinition(ids,entity.get(entry.target));
      if(!def.semantic||def.calendar!=='daily')continue;
      const rows=read(def,cutoff,from);
      if(!snapshotWindow([rows],from,p.training,DAY,cutoff))continue;
      const metrics=qualify(def,rows,cutoff), config=JSON.stringify(def);
      add.run(def.id,JSON.stringify(ids),config,cutoff,cutoff);
      profile.run(def.id,def.target,cutoff,config,JSON.stringify(metrics));
      defs.push(def);
    }
  });
  const latency=[], reasons={};
  for(let i=0;i<defs.length;i++)for(let j=i+1;j<defs.length;j++){
    if(defs[i].target===defs[j].target)continue;
    const t=performance.now(),engine=openProspective(db,{profile:'STANDARD'});
    const reason=engine.register(defs[i].id,defs[j].id,cutoff);
    reasons[reason]=(reasons[reason]??0)+1;
    latency.push(performance.now()-t);
  }
  const resumed=prospectiveOverview(db,cutoff,'STANDARD',false);
  assert.equal(db.prepare('SELECT count(*) n FROM si_study_publication').get().n,0);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check(si_studies)').all(),[]);
  const eventCandidates=db.prepare(`SELECT count(DISTINCT e.id) n FROM kg_relation_evidence l
    JOIN kg_evidence e ON e.id=l.evidence JOIN kg_relations r ON r.id=l.relation JOIN kg_entities n ON n.id=r.b
    WHERE l.polarity='support' AND n.type='EVENT' AND r.type='MENTIONED_IN'
    AND r.a IN ('coinbase:ETH/USD','coinbase:SOL/USD','coinbase:XRP/USD','coinbase:ADA/USD')
    AND e.kind='official' AND e.precision='event' AND e.event_at BETWEEN ? AND ?`).get(cutoff-60*DAY,cutoff).n;
  db.prepare('PRAGMA wal_checkpoint(PASSIVE)').get();
  const usage=process.cpuUsage(cpu);
  latency.sort((a,b)=>a-b);
  console.log(JSON.stringify({profile:'STANDARD',pool:defs.length,examinations:latency.length,reasons,states:resumed.states,eventCandidates,
    p50:latency[Math.ceil(latency.length*.5)-1]??null,p95:latency[Math.ceil(latency.length*.95)-1]??null,
    wallMs:performance.now()-started,cpuSeconds:(usage.user+usage.system)/1e6,maxRssMiB:process.resourceUsage().maxRSS/1024,
    sqliteBytesAdded:statSync(path).size-before}));
}finally{db.close();}
