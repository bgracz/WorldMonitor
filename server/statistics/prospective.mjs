import {createHash} from 'node:crypto';
import {deflateRawSync,inflateRawSync} from 'node:zlib';
import {migrateStudyPublication} from './study-publication.mjs';
import {studyMethods,studyProfiles} from './study-profiles.mjs';
import {DAY} from './policy.mjs';
import {pearson} from './dependence.mjs';
import {transaction} from '../knowledge/storage.mjs';
import {historyReader} from './history.mjs';
import {snapshotWindow} from './calibration-history.mjs';
import {correctedCalibrationVersion, exploreCalibrated, lifetimeAlpha} from './calibrated-discovery.mjs';

export const dailyProtocol = studyProfiles['LONG-TERM'];
const MAX_OPEN=128;
const legacy='si_prospective';
const columns='ordinal,id,a,b,version,alpha,training_start,training_end,cutoff,validation_start,validation_end,due,frequency,kind,controls,model,training_evidence,status,result,completed,freshness,next_review,monitor';
const identity = (a,b) => createHash('sha256').update(JSON.stringify([a,b])).digest('hex');
export function migrateProspective(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS si_prospective(
      ordinal INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE,
      a TEXT NOT NULL REFERENCES si_catalog(series), b TEXT NOT NULL REFERENCES si_catalog(series),
      version TEXT NOT NULL, alpha REAL NOT NULL CHECK(alpha>0 AND alpha<=0.05), training_start INTEGER NOT NULL, training_end INTEGER NOT NULL, cutoff INTEGER NOT NULL,
      validation_start INTEGER NOT NULL, validation_end INTEGER NOT NULL, due INTEGER NOT NULL,
      frequency TEXT NOT NULL DEFAULT 'daily' CHECK(frequency='daily'),
      kind TEXT NOT NULL DEFAULT 'co-movement', controls TEXT NOT NULL DEFAULT '[]',
      model TEXT NOT NULL, training_evidence TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'WAITING', result TEXT, completed INTEGER, freshness TEXT, next_review INTEGER, monitor TEXT,
      UNIQUE(a,b), CHECK(a<b), CHECK(training_start<training_end AND training_end<=cutoff AND cutoff<validation_start AND validation_start<validation_end AND validation_end<=due)
    );
    CREATE INDEX IF NOT EXISTS si_prospective_due ON si_prospective(due,ordinal) WHERE status='WAITING';
    CREATE INDEX IF NOT EXISTS si_prospective_review ON si_prospective(next_review,ordinal) WHERE next_review IS NOT NULL;
    CREATE TABLE IF NOT EXISTS si_prospective_history(
      ordinal INTEGER NOT NULL REFERENCES si_prospective(ordinal), status TEXT NOT NULL, at INTEGER NOT NULL,
      PRIMARY KEY(ordinal,status)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS si_prospective_plan(
      singleton INTEGER PRIMARY KEY CHECK(singleton=1), anchor TEXT NOT NULL, next INTEGER NOT NULL,
      examined INTEGER NOT NULL, reason TEXT
    );
    INSERT OR IGNORE INTO si_prospective_plan VALUES(1,'',0,0,NULL);
    CREATE TABLE IF NOT EXISTS si_prospective_peers(anchor TEXT PRIMARY KEY, peer TEXT NOT NULL) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS si_prospective_daily(
      day INTEGER NOT NULL, status TEXT NOT NULL, n INTEGER NOT NULL, ms REAL NOT NULL, PRIMARY KEY(day,status)
    ) WITHOUT ROWID;
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS si_studies(
      ordinal INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE,
      a TEXT NOT NULL REFERENCES si_catalog(series), b TEXT NOT NULL REFERENCES si_catalog(series),
      version TEXT NOT NULL, alpha REAL NOT NULL, training_start INTEGER NOT NULL, training_end INTEGER NOT NULL,
      cutoff INTEGER NOT NULL, validation_start INTEGER NOT NULL, validation_end INTEGER NOT NULL, due INTEGER NOT NULL,
      frequency TEXT NOT NULL DEFAULT 'daily', kind TEXT NOT NULL DEFAULT 'co-movement', controls TEXT NOT NULL DEFAULT '[]',
      model TEXT, training_evidence TEXT, status TEXT NOT NULL DEFAULT 'WAITING', result TEXT, completed INTEGER,
      freshness TEXT, next_review INTEGER, monitor TEXT, profile TEXT NOT NULL, pair TEXT NOT NULL, archive BLOB,
      CHECK(a<b), CHECK(training_start<training_end AND training_end<=cutoff AND cutoff<validation_start AND validation_start<validation_end AND validation_end<=due),
      UNIQUE(pair,validation_start), CHECK((archive IS NULL AND model IS NOT NULL AND training_evidence IS NOT NULL) OR
        (archive IS NOT NULL AND model IS NULL AND training_evidence IS NULL))
    );
    CREATE INDEX IF NOT EXISTS si_study_pair_end ON si_studies(pair,validation_end DESC);
    CREATE INDEX IF NOT EXISTS si_study_pair_member ON si_studies(a,b,validation_end DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS si_study_pair_open ON si_studies(pair) WHERE status='WAITING';
    CREATE INDEX IF NOT EXISTS si_study_due ON si_studies(due,ordinal) WHERE status='WAITING';
    CREATE INDEX IF NOT EXISTS si_study_review ON si_studies(next_review,ordinal) WHERE next_review IS NOT NULL;
    CREATE INDEX IF NOT EXISTS si_study_archive ON si_studies(completed,ordinal)
      WHERE archive IS NULL AND completed IS NOT NULL AND next_review IS NULL;
    CREATE TABLE IF NOT EXISTS si_study_history(
      sequence INTEGER PRIMARY KEY, ordinal INTEGER NOT NULL REFERENCES si_studies(ordinal), status TEXT NOT NULL, at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS si_study_history_read ON si_study_history(ordinal,sequence);
    CREATE TABLE IF NOT EXISTS si_study_sequence(singleton INTEGER PRIMARY KEY CHECK(singleton=1), value INTEGER NOT NULL);
    INSERT OR IGNORE INTO si_study_sequence VALUES(1,0);
    CREATE TABLE IF NOT EXISTS si_study_migration(singleton INTEGER PRIMARY KEY CHECK(singleton=1));
  `);
  migrateStudyPublication(db);
  // The checkpoint tables remain readable by the previous binary during rollback.
  if(!db.prepare('SELECT 1 FROM si_study_migration').get()){
    const write=db.prepare(`INSERT INTO si_studies(${columns},profile,pair)
      SELECT ${columns},'LONG-TERM',? FROM ${legacy} WHERE ordinal=?`);
    for(const row of db.prepare(`SELECT ordinal,a,b FROM ${legacy} ORDER BY ordinal`).iterate())
      write.run(identity(row.a,row.b),row.ordinal);
    db.exec(`INSERT INTO si_study_history(ordinal,status,at)
      SELECT ordinal,status,at FROM si_prospective_history ORDER BY ordinal,at,status;
      UPDATE si_study_sequence SET value=max(value,
        coalesce((SELECT seq FROM sqlite_sequence WHERE name='si_prospective'),0),
        coalesce((SELECT max(ordinal) FROM si_studies),0)) WHERE singleton=1;
      INSERT INTO si_study_migration VALUES(1)`);
  }
}

const field=(job,key)=>job.archive?JSON.parse(inflateRawSync(job.archive,{maxOutputLength:1_048_576}))[key]:job[key];
const length=(from,to)=>(to-from)/DAY;
const profileFilter=`json_extract(c.configuration,'$.calendar')='daily'
  AND json_extract(c.configuration,'$.frequency')='daily' AND json_extract(c.configuration,'$.semantic')=1
  AND json_extract(s.profile,'$.count')>=? AND json_extract(s.profile,'$.status') IN ('READY','LIMITED')
  AND json_extract(s.profile,'$.lastEnd')>=?`;
const candidateBase=`SELECT c.series,c.configuration FROM si_catalog c JOIN si_state s USING(series) WHERE ${profileFilter}`;

function evidenceMatches(snapshot, ids) {
  if (!snapshot) return 'EVIDENCE_UNAVAILABLE';
  return JSON.stringify(snapshot.evidence)===JSON.stringify(ids)?'CURRENT':'EVIDENCE_REVISED';
}

export function openProspective(db,{profile='LONG-TERM'}={}) {
  const protocol=studyProfiles[profile];
  if(!protocol)throw new RangeError('Unsupported study profile');
  const read=historyReader(db,{strictEvidence:true}), getConfig=db.prepare('SELECT configuration FROM si_catalog WHERE series=?');
  const descriptors=ids=>ids.map(id=>getConfig.get(id)).map(row=>row&&JSON.parse(row.configuration));
  const pending=db.prepare("SELECT count(*) n FROM si_studies WHERE status='WAITING'");
  const total=db.prepare("SELECT max(value,coalesce((SELECT seq FROM sqlite_sequence WHERE name='si_prospective'),0)) n FROM si_study_sequence WHERE singleton=1");
  const allocate=db.prepare('UPDATE si_study_sequence SET value=? WHERE singleton=1');
  const coverLegacy=db.prepare("UPDATE sqlite_sequence SET seq=? WHERE name='si_prospective'");
  const initLegacy=db.prepare("INSERT INTO sqlite_sequence(name,seq) VALUES('si_prospective',?)");
  const latest=db.prepare('SELECT status,validation_end FROM si_studies WHERE pair=? ORDER BY validation_end DESC LIMIT 1');
  const record=db.prepare(`INSERT INTO si_studies
    (ordinal,id,a,b,version,alpha,training_start,training_end,cutoff,validation_start,validation_end,due,model,training_evidence,profile,pair)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const decision=db.prepare('INSERT INTO si_study_history(ordinal,status,at) VALUES(?,?,?)');
  const due=db.prepare("SELECT * FROM si_studies WHERE status='WAITING' AND due<=? ORDER BY due,ordinal LIMIT 1");
  const finish=db.prepare(`UPDATE si_studies SET status=?,result=?,completed=?,freshness=?,next_review=?
    WHERE ordinal=? AND status='WAITING'`);
  const review=db.prepare('SELECT * FROM si_studies WHERE next_review<=? ORDER BY next_review,ordinal LIMIT 1');
  const mark=db.prepare('UPDATE si_studies SET freshness=?,next_review=?,monitor=? WHERE ordinal=?');
  const daily=db.prepare(`INSERT INTO si_prospective_daily VALUES(?,?,1,?)
    ON CONFLICT(day,status) DO UPDATE SET n=n+1, ms=ms+excluded.ms`);
  const plan=db.prepare('SELECT * FROM si_prospective_plan WHERE singleton=1');
  const advance=db.prepare('UPDATE si_prospective_plan SET anchor=?,next=?,examined=examined+?,reason=? WHERE singleton=1');
  const trimDaily=db.prepare('DELETE FROM si_prospective_daily WHERE day<?');
  const peerCursor=db.prepare('SELECT peer FROM si_prospective_peers WHERE anchor=?');
  const peerAdvance=db.prepare(`INSERT INTO si_prospective_peers VALUES(?,?)
    ON CONFLICT(anchor) DO UPDATE SET peer=excluded.peer`);
  const anchor=db.prepare(candidateBase+' AND c.series>? ORDER BY c.series LIMIT 1');
  const peers=db.prepare(candidateBase+` AND c.series>? AND c.series<>?
    AND NOT EXISTS (SELECT 1 FROM si_studies r WHERE r.a=min(?,c.series) AND r.b=max(?,c.series)
      AND (r.status='WAITING' OR r.validation_end>?))
    ORDER BY c.series LIMIT 8`);
  const toArchive=db.prepare("SELECT * FROM si_studies WHERE archive IS NULL AND completed<=? AND next_review IS NULL ORDER BY completed,ordinal LIMIT 1");
  const archive=db.prepare('UPDATE si_studies SET archive=?,model=NULL,training_evidence=NULL,result=? WHERE ordinal=? AND archive IS NULL');
  const profileTime=db.prepare("SELECT json_extract(profile,'$.lastEnd') last FROM si_state WHERE series=?");
  const window=(defs,first,len,cutoff)=>{
    const rows=defs.map(def=>read(def,cutoff,first,first+len*DAY-1));
    return snapshotWindow(rows,first,len,DAY,cutoff);
  };

  function register(first,second,now,capacity=MAX_OPEN){
    if(first===second||!Number.isSafeInteger(now))return 'invalid-pair';
    const [a,b]=[first,second].sort(),pair=identity(a,b);
    const cutoff=Math.floor(now/DAY)*DAY;
    const trainEnd=cutoff-protocol.trainingDelay*DAY;
    const from=trainEnd-protocol.training*DAY;
    const validationStart=trainEnd+protocol.gap*DAY;
    const validationEnd=validationStart+protocol.validation*DAY;
    const id=createHash('sha256').update(JSON.stringify([pair,profile,correctedCalibrationVersion,validationStart,validationEnd])).digest('hex');
    const blocked=()=>{
      const previous=latest.get(pair);
      return previous&&(previous.status==='WAITING'||validationStart<previous.validation_end);
    };
    if(blocked())return 'already-registered';
    if(pending.get().n>=capacity)return 'registry-capacity';
    const defs=descriptors([a,b]);
    if(defs.some(d=>!d||d.semantic!==true||d.calendar!=='daily'||d.frequency!=='daily')||defs[0].target===defs[1].target)
      return 'unsupported-pair';
    const input=window(defs,from,protocol.training,cutoff);
    if(!input)return 'training-period-gap-or-late-data';
    const model=exploreCalibrated({...input, frequency:'daily',localGuard:'corrected'});
    if(model.status!=='DISCOVERED')return model.reason;
    return transaction(db,()=>{
      if(blocked())return 'already-registered';
      if(pending.get().n>=capacity)return 'registry-capacity';
      const ordinal=total.get().n+1;
      record.run(ordinal,id,a,b,correctedCalibrationVersion,lifetimeAlpha(ordinal),from,trainEnd,cutoff,validationStart,validationEnd,
        validationEnd+protocol.publicationGrace*DAY,JSON.stringify(model),JSON.stringify(input.evidence),profile,pair);
      allocate.run(ordinal);
      if(!coverLegacy.run(ordinal).changes)initLegacy.run(ordinal);
      decision.run(ordinal,'WAITING',now);
      return 'registered';
    });
  }

  function confirm(job,now){
    const defs=descriptors([job.a,job.b]),started=performance.now(),model=JSON.parse(job.model);
    let status='INCONCLUSIVE',result={reason:'method-or-series-unavailable'},freshness=null;
    const method=studyMethods[job.version];
    if(defs.every(Boolean)&&method&&job.alpha>0&&job.alpha<=.05){
      const input=window(defs,job.validation_start,length(job.validation_start,job.validation_end),job.due);
      if(input){
        const test=method.confirm(model,{...input,ordinal:job.ordinal,allocatedAlpha:job.alpha});
        result={...test,evidence:input.evidence,
          interpretation:'co-movement',caveat:'Nieobserwowane wspólne czynniki mogą wyjaśniać współzmienność.'};
        status=test.status==='VALIDATED'?'HOLDOUT_SUPPORTED':test.status;
        if(status==='HOLDOUT_SUPPORTED')freshness='CURRENT';
      }else result={reason:'validation-period-gap-or-late-data'};
    }
    transaction(db,()=>{
      if(!finish.run(status,JSON.stringify(result),now,freshness,freshness===null?null:now+7*DAY,job.ordinal).changes)return;
      decision.run(job.ordinal,status,now);
      daily.run(Math.floor(now/DAY),status,performance.now()-started);
    });
  }

  function reviewEvidence(job,now){
    const defs=descriptors([job.a,job.b]),previous=JSON.parse(job.result);
    let state='EVIDENCE_UNAVAILABLE',monitor=job.monitor;
    if(defs.every(Boolean)){
      state=evidenceMatches(window(defs,job.training_start,length(job.training_start,job.training_end),now),JSON.parse(job.training_evidence));
      if(state==='CURRENT')state=evidenceMatches(window(defs,job.validation_start,length(job.validation_start,job.validation_end),now),previous.evidence);
      if(state==='CURRENT'&&now>=job.validation_end+90*DAY)state='REVALIDATION_NEEDED';
      else if(state==='CURRENT'&&now>=job.validation_end+63*DAY){
        const first=job.validation_end+8*DAY,cutoff=job.validation_end+63*DAY,periods=48;
        const input=window(defs,first,periods,cutoff);
        const frozen=JSON.parse(job.model);
        const trace=input&&studyMethods[job.version]?.trace(frozen,input,(first-job.training_start)/DAY);
        const effect=trace&&pearson(...trace.map(rows=>rows.map(r=>r.value)));
        if(effect==null)state='REVALIDATION_NEEDED';
        else state=Math.sign(effect)===Math.sign(previous.r)&&Math.abs(effect)>=.15?'DIRECTION_RETAINED':'DIRECTION_CHANGED';
        monitor=JSON.stringify({from:first,to:first+periods*DAY,cutoff,effect,n:trace?.[0].length??0,
          interpretation:'descriptive-only'});
      }
    }
    transaction(db,()=>{
      mark.run(state,['CURRENT','DIRECTION_RETAINED'].includes(state)?now+7*DAY:null,monitor,job.ordinal);
      if(state!==job.freshness)decision.run(job.ordinal,state,now);
    });
  }

  let next=0;
  function archiveOne(now){
    const row=toArchive.get(now-180*DAY);
    if(!row)return false;
    const result=JSON.parse(row.result);
    const payload={model:row.model,training_evidence:row.training_evidence,result:row.result};
    const packed=deflateRawSync(JSON.stringify(payload));
    const summary={...result,evidence:undefined,archived:true,proofs:result?.evidence?.flat().length??0};
    transaction(db,()=>{
      if(archive.run(packed,JSON.stringify(summary),row.ordinal).changes)decision.run(row.ordinal,'ARCHIVED',now);
    });
    return true;
  }
  function tick(now,guard){
    if(now<next)return 0;
    next=now+15_000;
    const job=due.get(now);
    if(job){confirm(job,now);return 1;}
    const refreshing=review.get(now);
    if(refreshing){reviewEvidence(refreshing,now);return 1;}
    const current=plan.get();
    if(now<current.next)return 0;
    const started=performance.now();
    const scale=guard?.batchScale??.25;
    const capacity=Math.max(16,Math.floor(MAX_OPEN*Math.min(1,scale)));
    const nextPlanning=now+(scale>=.75?5:scale>=.5?10:15)*60_000;
    archiveOne(now);
    if(pending.get().n>=capacity){
      advance.run(current.anchor,nextPlanning,0,'registry-capacity');return 0;
    }
    const last=Math.floor(now/DAY)*DAY-dailyProtocol.trainingDelay*DAY;
    const nowAnchor=anchor.get(protocol.training,last,current.anchor);
    if(!nowAnchor){
      advance.run('',nextPlanning,0,current.anchor?'catalog-round-complete':'no-eligible-series');
      return 0;
    }
    const id=nowAnchor.series, previous=peerCursor.get(id)?.peer??'';
    const earliest=last+protocol.gap*DAY;
    const batch=peers.all(protocol.training,last,previous,id,id,id,earliest);
    if(!batch.length){
      transaction(db,()=>{
        peerAdvance.run(id,'');
        advance.run(id,nextPlanning,0,'no-available-peer');
      });
      return 0;
    }
    const domain=JSON.parse(nowAnchor.configuration).domain;
    const crossDomain=batch.find(row=>JSON.parse(row.configuration).domain!==domain);
    const chosen=current.examined%2===0&&crossDomain?crossDomain:batch[0];
    const reason=profileTime.get(chosen.series)?.last>=last?register(id,chosen.series,now,capacity):'stale-profile';
    transaction(db,()=>{
      // Advance the sequential peer cursor only past the first candidate.
      peerAdvance.run(id,batch[0].series);
      advance.run(id,nextPlanning,1,reason);
      daily.run(Math.floor(now/DAY),reason,performance.now()-started);
      trimDaily.run(Math.floor(now/DAY)-90);
    });
    return 1;
  }
  return {register,tick,archiveOne};
}

export const prospectiveLimits=Object.freeze({pending:MAX_OPEN});

export function prospectiveOverview(db,now,profile='LONG-TERM',publication=false) {
  const states=db.prepare('SELECT status,count(*) n FROM si_studies GROUP BY status').all();
  const recent=db.prepare(`SELECT p.id,p.a,p.b,p.status,p.freshness,p.due,p.profile,
    json_extract(x.configuration,'$.name') labelA,json_extract(y.configuration,'$.name') labelB
    FROM si_studies p JOIN si_catalog x ON x.series=p.a JOIN si_catalog y ON y.series=p.b
    ORDER BY ordinal DESC LIMIT 20`).all();
  const plan=db.prepare('SELECT next,examined,reason FROM si_prospective_plan WHERE singleton=1').get();
  const eligible=db.prepare(candidateBase.replace('c.series,c.configuration','count(*) n')).get(studyProfiles[profile].training,Math.floor(now/DAY)*DAY-2*DAY).n;
  const currentGuard=db.prepare("SELECT body FROM kg_rollup WHERE period='h' ORDER BY bucket DESC LIMIT 1").get();
  const status=currentGuard?JSON.parse(currentGuard.body):null;
  const guard=status&&now-status.at<120_000?status.reason:null;
  const history=db.prepare('SELECT day,status,n,ms FROM si_prospective_daily WHERE day>=? ORDER BY day DESC,status')
    .all(Math.floor(now/DAY)-29);
  return {enabled:true,prospective:true,version:correctedCalibrationVersion,frequency:'daily',publication,
    states,recent,plan,eligible,profile,profiles:studyProfiles,guard:guard??null,history,at:now,limits:prospectiveLimits};
}

export function prospectiveDetails(db,id,a,b){
  const row=db.prepare('SELECT * FROM si_studies WHERE id=? AND a=? AND b=?').get(id,a,b);
  if(!row)return null;
  const config=db.prepare('SELECT configuration FROM si_catalog WHERE series=?');
  const defs=[a,b].map(key=>JSON.parse(config.get(key).configuration));
  const read=historyReader(db,{strictEvidence:true});
  const model=JSON.parse(field(row,'model')),result=JSON.parse(field(row,'result')??'null'),trainingEvidence=JSON.parse(field(row,'training_evidence'));
  const pairs=[{first:row.training_start,length:length(row.training_start,row.training_end),cutoff:row.cutoff,ids:trainingEvidence,offset:0}];
  if(result?.evidence)pairs.push({first:row.validation_start,length:length(row.validation_start,row.validation_end),cutoff:row.due,
    ids:result.evidence,offset:length(row.training_start,row.validation_start)});
  const series=defs.map(({id,name,unit})=>({id,name,unit,rows:[],residuals:[]}));
  for(const entry of pairs){
    const snapshot=snapshotWindow(defs.map(def=>read(def,entry.cutoff,entry.first)),entry.first,entry.length,DAY,entry.cutoff);
    if(evidenceMatches(snapshot,entry.ids)!=='CURRENT')continue;
    const trace=studyMethods[row.version]?.trace(model,snapshot,entry.offset)??[[],[]];
    for(const [i,values] of [snapshot.x,snapshot.y].entries()){
      series[i].rows.push(...values.map((value,j)=>({period:entry.first+j*DAY,value})));
      series[i].residuals.push(...trace[i].map(({slot,value})=>({period:entry.first+slot*DAY,value})));
    }
  }
  const history=db.prepare('SELECT status,at FROM si_study_history WHERE ordinal=? ORDER BY sequence').all(row.ordinal);
  const publication=db.prepare('SELECT id,state,valid_until validUntil FROM si_study_publication WHERE study=?').get(row.ordinal)??null;
  return {enabled:true,prospective:true,version:row.version,status:row.status,freshness:row.freshness,profile:row.profile,archived:!!row.archive,ordinal:row.ordinal,
    alpha:row.alpha,trainingStart:row.training_start,split:row.cutoff,trainingEnd:row.training_end,
    validationStart:row.validation_start,validationEnd:row.validation_end,asOf:row.due,model,
    controls:JSON.parse(row.controls),outcome:result&&{...result,evidence:undefined,proofs:result.evidence?.flat().length??0},
    series,history,publication,monitor:JSON.parse(row.monitor??'null'),limitations:['Współzmienność po zamrożonym preprocessingu. Brak jawnych czynników zewnętrznych w tym zakresie.',
      'Nieobserwowane wspólne czynniki mogą wyjaśniać współzmienność. Wynik nie dowodzi przyczynowości.']};
}
