import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {Worker} from 'node:worker_threads';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {migrate,transaction} from './knowledge/storage.mjs';
import {migrateStatistics} from './statistics/storage.mjs';
import {migrateCatalog} from './statistics/catalog.mjs';
import {migrateDiscovery} from './statistics/discovery.mjs';
import {statisticalRead} from './statistics/api.mjs';
import {dailyProtocol,migrateProspective,openProspective} from './statistics/prospective.mjs';
import {DAY,dimensions,intelligenceFlags,seriesId} from './statistics/policy.mjs';

const from=20_000*DAY;
const cutoff=from+(dailyProtocol.training+dailyProtocol.trainingDelay)*DAY;
const flagEnv={GP_STATISTICS:'1', GP_DYNAMIC_STATISTICS:'1',GP_ADVANCED_STATISTICS:'1',
  GP_REASONING:'1',GP_STRUCTURED_EVIDENCE:'1'};
function fixture(db,{periods=420}={}){
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000');
  migrate(db);migrateStatistics(db);migrateCatalog(db);migrateDiscovery(db);
  transaction(db,()=>{migrateProspective(db);migrateProspective(db);});
  const entity=db.prepare(`INSERT INTO kg_entities(id,type,name,norm,first_seen,last_seen,confidence) VALUES(?,'ECONOMIC_INDICATOR',?,?,0,0,100)`);
  const evidence=db.prepare(`INSERT INTO kg_evidence(id,source,origin,fingerprint,title,url,excerpt,kind,quality,published_at,indexed_at,precision,version)
     VALUES(?,'source','source',?,'Pomiar','https://example.test/data','', 'official',100,?,?,'day','1')`);
  const observe=db.prepare(`INSERT INTO kg_observations(id,target,source,metric,value,unit,frequency,period_start,period_end,fetched_at,available_at,indexed_at,evidence,quality,version)
     VALUES(?,?,'source','index',?,'point','daily',?,?,?,?,?,?,'official','1')`);
  let seed=0x5a89bd12;
  const uniform=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return ((seed>>>0)+.5)/2**32;};
  const normal=()=>Math.sqrt(-2*Math.log(uniform()))*Math.cos(2*Math.PI*uniform());
  const defs=['a','b'].map((target,i)=>{
    const def={target,source:'source',metric:'index',unit:'point',calendar:'daily',frequency:'daily',semantic:true,name:target,
      domain:i?'transport':'economy',freshDays:8};
    return {...def,id:seriesId(def)};
  });
  const put=(target,i,value,delay=0,suffix='')=>{
    const start=from+i*DAY,end=start+DAY,available=end+delay;
    const id=target+':observation:'+i+suffix,proof='evidence:'+id;
    entity.run(id,id,id);
    evidence.run(proof,proof,available,available);
    observe.run(id,target,value,start,end,available,available,available,proof);
  };
  transaction(db,()=>{
    db.exec("INSERT INTO kg_sources VALUES('source','Evidence','https://example.test','official',0);");
    for(const d of defs){
      entity.run(d.target,d.target,d.target);
      db.prepare('INSERT INTO si_catalog VALUES(?,?,?,?,?)').run(d.id,JSON.stringify(dimensions.map(key=>d[key]??null)),JSON.stringify(d),cutoff,cutoff);
      db.prepare('INSERT INTO si_state VALUES(?,?,?,NULL,?,?,NULL)').run(d.id,d.target,cutoff,JSON.stringify(d),
        JSON.stringify({status:'READY',count:190,lastEnd:cutoff-2*DAY}));
    }
    for(let i=0;i<periods;i++){
      const x=normal(),y=x*.93+.36*normal();
      put('a',i,x);
      put('b',i,y);
    }
  });
  return {ids:defs.map(d=>d.id).sort(),put};
}

test('no new publication or AI evidence from observation mode, and event flag is independent',()=>{
  const flags=intelligenceFlags(flagEnv);
  assert.equal(flags.advanced,true);
  assert.equal(flags.prospective,true);
  assert.equal(flags.publication,false);
  assert.equal(flags.statisticalEvidence,false);
  assert.equal(intelligenceFlags({...flagEnv,GP_AI_STATISTICAL_EVIDENCE:'1'}).statisticalEvidence,false);
  assert.equal(intelligenceFlags({...flagEnv,GP_STATISTICAL_PUBLICATION:'1'}).statisticalEvidence,false);
  assert.equal(intelligenceFlags({...flagEnv,GP_STATISTICAL_PUBLICATION:'1',GP_AI_STATISTICAL_EVIDENCE:'1'}).statisticalEvidence,true);
  assert.equal(intelligenceFlags({...flagEnv,GP_ADVANCED_STATISTICS:'0',GP_EVENT_STUDIES:'1'}).eventStudy,true);
  assert.equal(intelligenceFlags({...flagEnv,GP_DYNAMIC_STATISTICS:'0'}).advanced,false);
});

test('planner, future holdout, persisted alpha, availability and later revision across opens',()=>{
  const db=new DatabaseSync(':memory:');
  try{
    const {ids,put}=fixture(db);
    const [a,b]=ids;
    const flags=intelligenceFlags(flagEnv);
    assert.equal(openProspective(db).tick(cutoff),1);
    const before=db.prepare('SELECT * FROM si_studies').get();
    assert.equal(before.cutoff,cutoff);
    assert.equal(before.validation_start,from+198*DAY);
    assert.equal(before.validation_end,from+420*DAY);
    assert.equal(before.alpha,.025);
    assert.equal(openProspective(db).register(b,a,cutoff+DAY),'already-registered');
    assert.equal(openProspective(db).tick(before.due-1),0);
    assert.equal(db.prepare('SELECT status FROM si_studies').get().status,'WAITING');
    const pending=statisticalRead(db,'stat-pair',{id:before.id,a,b},flags,cutoff);
    assert.equal(pending.series[0].rows.length,190);
    assert.equal(pending.outcome,null);
    assert.equal(openProspective(db).tick(before.due),1);
    const done=db.prepare('SELECT * FROM si_studies').get();
    assert.equal(done.ordinal,before.ordinal);
    assert.equal(done.status,'HOLDOUT_SUPPORTED');
    assert.equal(done.training_evidence,before.training_evidence);
    const detail=statisticalRead(db,'stat-pair',{id:before.id,a,b},flags,before.due);
    assert.equal(detail.outcome.proofs,444);
    assert.equal(detail.series[0].rows.length,412);
    assert.ok(detail.series[0].residuals.length>400);
    assert.equal(statisticalRead(db,'stat-discovery',{},flags,before.due).states[0].status,'HOLDOUT_SUPPORTED');
    assert.equal(db.prepare('SELECT count(*) n FROM si_publication').get().n,0);
    const futureAt=before.due+DAY;
    put('a',202,10,futureAt-(from+203*DAY),':later');
    assert.equal(openProspective(db).tick(before.due+7*DAY),1);
    const revised=db.prepare('SELECT * FROM si_studies').get();
    assert.equal(revised.freshness,'EVIDENCE_REVISED');
    assert.equal(revised.result,done.result);
    assert.equal(statisticalRead(db,'stat-pair',{id:before.id,a,b},flags,before.due+7*DAY).series[0].rows.length,412);
    assert.equal(db.prepare('SELECT count(*) n FROM si_study_history').get().n,3);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  }finally{db.close();}
});

test('simultaneous connections can reserve the pair only once',async()=>{
  const base=mkdtempSync(join(tmpdir(),'gp-v0312-concurrency-'));
  const path=join(base,'isolated.sqlite');
  const db=new DatabaseSync(path);
  try{
    const {ids}=fixture(db);
    const source=`
      import { parentPort,workerData } from 'node:worker_threads';
      import { DatabaseSync } from 'node:sqlite';
      import {openProspective} from ${JSON.stringify(new URL('./statistics/prospective.mjs',import.meta.url))};
      const db=new DatabaseSync(workerData.path);
      db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000');
      parentPort.postMessage('ready');
      parentPort.once('message',()=>{
        parentPort.postMessage(openProspective(db).register(...workerData.ids,workerData.cutoff));
        db.close();
      });
    `;
    const workers=Array.from({length:2},()=>new Worker(new URL('data:text/javascript,'+encodeURIComponent(source)),{workerData:{path,ids,cutoff}}));
    try{
      const message=w=>new Promise((resolve,reject)=>{w.once('message',resolve);w.once('error',reject);});
      assert.deepEqual(await Promise.all(workers.map(message)),['ready','ready']);
      const done=workers.map(message);
      for(const w of workers)w.postMessage('go');
      assert.deepEqual((await Promise.all(done)).sort(),['already-registered','registered']);
      assert.equal(db.prepare('SELECT count(*) n FROM si_studies').get().n,1);
      assert.equal(db.prepare('SELECT seq FROM sqlite_sequence WHERE name=?').get('si_prospective').seq,1);
    }finally{await Promise.all(workers.map(w=>w.terminate()));}
  }finally{db.close();rmSync(base,{recursive:true});}
});

test('many years of nonoverlapping STUDIES consume one global sequence across profiles and archive losslessly',()=>{
  const db=new DatabaseSync(':memory:');
  try{
    const {ids}=fixture(db,{periods:2600});
    db.prepare('UPDATE si_study_sequence SET value=1024').run();
    let now=cutoff,previous=null;
    for(let i=0;i<15;i++){
      const engine=openProspective(db,{profile:i%3===0?'LONG-TERM':'STANDARD'});
      assert.equal(engine.register(...ids,now),'registered');
      const row=db.prepare('SELECT * FROM si_studies ORDER BY ordinal DESC LIMIT 1').get();
      assert.equal(row.ordinal,1025+i);
      if(previous)assert.ok(row.validation_start>=previous.validation_end);
      assert.equal(openProspective(db).register(...ids,now),'already-registered');
      assert.equal(openProspective(db,{profile:'SHORT-TERM'}).tick(row.due),1);
      const closed=db.prepare('SELECT * FROM si_studies WHERE ordinal=?').get(row.ordinal);
      assert.notEqual(closed.status,'WAITING');
      const later=row.due+181*DAY;
      if(closed.next_review!==null)openProspective(db).tick(later);
      for(let a=0;a<=i;a++)if(!engine.archiveOne(later))break;
      assert.ok(db.prepare('SELECT archive FROM si_studies WHERE ordinal=?').get(row.ordinal).archive);
      const details=statisticalRead(db,'stat-pair',{id:row.id,a:ids[0],b:ids[1]},intelligenceFlags(flagEnv),later);
      assert.equal(details.archived,true);
      assert.equal(details.alpha,row.alpha);
      assert.ok(details.outcome.proofs>0);
      assert.deepEqual(details.history.slice(0,2).map(h=>h.status),['WAITING',closed.status]);
      assert.equal(details.history.at(-1).status,'ARCHIVED');
      previous=row;
      now=row.due+DAY;
    }
    assert.ok(previous.validation_end-cutoff>4*365*DAY);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{db.close();}
});

test('migration imports a checkpoint reservation once and retains the unused ordinal high-water mark',()=>{
  const db=new DatabaseSync(':memory:');
  try{
    const {ids}=fixture(db);
    const engine=openProspective(db);
    assert.equal(engine.register(...ids,cutoff),'registered');
    const old='ordinal,id,a,b,version,alpha,training_start,training_end,cutoff,validation_start,validation_end,due,frequency,kind,controls,model,training_evidence,status,result,completed,freshness,next_review,monitor';
    db.exec(`INSERT INTO si_prospective(${old}) SELECT ${old} FROM si_studies;
      INSERT INTO si_prospective_history SELECT ordinal,status,at FROM si_study_history;
      DELETE FROM si_study_history; DELETE FROM si_studies; DELETE FROM si_study_migration;
      UPDATE sqlite_sequence SET seq=2049 WHERE name='si_prospective'`);
    transaction(db,()=>{migrateProspective(db);migrateProspective(db);});
    const result=db.prepare('SELECT ordinal,profile,alpha FROM si_studies').get();
    assert.deepEqual({...result},{ordinal:1,profile:'LONG-TERM',alpha:.025});
    assert.equal(db.prepare('SELECT value FROM si_study_sequence').get().value,2049);
    assert.equal(db.prepare('SELECT count(*) n FROM si_study_history').get().n,1);
  }finally{db.close();}
});

test('only a stable, current study reaches graph and briefing evidence, and a new vintage revokes it immediately',async()=>{
  const {buildGraph}=await import('./knowledge/graph.mjs');
  const {openStudyPublication}=await import('./statistics/study-publication.mjs');
  const {reasoningPacket}=await import('./reasoning/packet.mjs');
  const {briefingPacket}=await import('./reasoning/briefings.mjs');
  const db=new DatabaseSync(':memory:');
  try{
    const {ids,put}=fixture(db,{periods:480});
    const engine=openProspective(db),graph=buildGraph(db),delivery=openStudyPublication(db,graph);
    assert.equal(engine.register(...ids,cutoff),'registered');
    const row=db.prepare('SELECT * FROM si_studies').get();
    assert.equal(delivery.tick(cutoff),0);
    assert.equal(engine.tick(row.due),1);
    assert.equal(delivery.tick(row.due),0);
    const stable=row.validation_end+63*DAY;
    assert.equal(engine.tick(stable),1);
    assert.equal(db.prepare('SELECT freshness FROM si_studies').get().freshness,'DIRECTION_RETAINED');
    assert.equal(delivery.tick(stable),1);
    assert.equal(openStudyPublication(db,graph).tick(stable),0);
    const publication=db.prepare('SELECT * FROM si_study_publication').get();
    assert.equal(publication.state,'ACTIVE');
    const on=intelligenceFlags({...flagEnv,GP_STATISTICAL_PUBLICATION:'1'});
    const alerts=(at,flags=on)=>statisticalRead(db,'stat-discovery',{},flags,at).notices;
    const notice=alerts(stable);
    assert.deepEqual(notice,alerts(stable+1000));
    assert.deepEqual(notice.map(item=>item.id),[publication.id]);
    assert.deepEqual(alerts(stable,intelligenceFlags(flagEnv)),[]);
    assert.deepEqual(alerts(stable+8*DAY),[]);
    assert.equal(db.prepare("SELECT count(*) n FROM kg_relations WHERE type='STATISTICAL_ASSOCIATION'").get().n,2);
    const packet=reasoningPacket(db,{entity:'a',cutoff:stable,statisticalEvidence:true});
    const fact=packet.associations[0];
    assert.equal(fact?.study?.id,row.id);
    assert.equal(fact.knowledgeId,publication.id);
    assert.equal(reasoningPacket(db,{entity:'a',cutoff:stable,statisticalEvidence:false}).associations.length,0);
    const report=briefingPacket(db,{scope:'weekly',end:stable,evidence:[],job:{payload:{}}},true);
    assert.equal(report.sections.reasoning.associations[0].study.profile,'LONG-TERM');
    const revised=stable+DAY;
    put('a',202,10,revised-(from+203*DAY),':revised');
    assert.equal(reasoningPacket(db,{entity:'a',cutoff:revised,statisticalEvidence:true}).associations.length,0);
    assert.deepEqual(alerts(revised),[]);
    assert.equal(delivery.tick(revised),1);
    assert.equal(db.prepare('SELECT state FROM si_study_publication').get().state,'INVALIDATED');
    assert.equal(db.prepare('SELECT count(*) n FROM si_study_pub_history').get().n,2);
    assert.equal(db.prepare("SELECT max(valid_to) deadline FROM kg_relations WHERE type='STATISTICAL_ASSOCIATION'").get().deadline,revised);
  }finally{db.close();}
});
