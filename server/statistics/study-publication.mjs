import {createHash} from 'node:crypto';
import {DAY} from './policy.mjs';
import {transaction} from '../knowledge/storage.mjs';
import {historyReader} from './history.mjs';
import {snapshotWindow} from './calibration-history.mjs';
import {correctedCalibrationVersion} from './calibrated-discovery.mjs';

export function migrateStudyPublication(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS si_study_publication(
      study INTEGER PRIMARY KEY REFERENCES si_studies(ordinal), id TEXT NOT NULL UNIQUE,
      target_a TEXT NOT NULL, target_b TEXT NOT NULL, edge_a TEXT NOT NULL, edge_b TEXT NOT NULL,
      created INTEGER NOT NULL, valid_until INTEGER NOT NULL, state TEXT NOT NULL, proof TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS si_study_pub_current ON si_study_publication(state,created DESC);
    CREATE TABLE IF NOT EXISTS si_study_pub_history(
      study INTEGER NOT NULL REFERENCES si_study_publication(study), at INTEGER NOT NULL, state TEXT NOT NULL,
      PRIMARY KEY(study,at,state)
    ) WITHOUT ROWID;
  `);
}

const caveat='Nieobserwowane wspólne czynniki mogą wyjaśniać współzmienność. Wynik nie dowodzi przyczynowości.';
const method='pearson';
const verifiedProfile=new Set(['STANDARD','LONG-TERM']);

function authenticateStudy(db,row,asOf){
  if(row.version!==correctedCalibrationVersion||!verifiedProfile.has(row.profile)||row.frequency!=='daily'||
    row.status!=='HOLDOUT_SUPPORTED'||row.freshness!=='DIRECTION_RETAINED'||row.completed>asOf||
    row.validation_end+90*DAY<=asOf||!row.training_evidence||!row.result)return null;
  const result=JSON.parse(row.result);
  if(!Number.isFinite(result.p)||result.p<0||!(row.alpha>0)||result.p>row.alpha||
    !Number.isFinite(result.r)||Math.abs(result.r)<.30||Math.abs(result.r)>1||!Number.isSafeInteger(result.n)||
    result.n<24||![-1,0,1].includes(result.lag)||!Array.isArray(result.evidence)||result.evidence.length!==2)return null;
  const config=db.prepare('SELECT configuration FROM si_catalog WHERE series=?');
  const descriptors=[row.a,row.b].map(id=>config.get(id)).map(r=>r&&JSON.parse(r.configuration));
  if(descriptors.some(d=>!d)||descriptors[0].target===descriptors[1].target)return null;
  const read=historyReader(db,{strictEvidence:true});
  const references=JSON.parse(row.training_evidence);
  // A new vintage or loss of source evidence invalidates reuse immediately,
  // even when the background freshness review has not yet run.
  for(const [from,to,ids] of [[row.training_start,row.training_end,references],
    [row.validation_start,row.validation_end,result.evidence]]){
    const snapshot=snapshotWindow(descriptors.map(d=>read(d,asOf,from,to-1)),from,(to-from)/DAY,DAY,asOf);
    if(!snapshot||JSON.stringify(snapshot.evidence)!==JSON.stringify(ids))return null;
  }
  return {result,descriptors,proof:[...new Set([...references.flat(),...result.evidence.flat()])],
    witnesses:[...new Set([...references.flatMap(r=>r.slice(-1)),...result.evidence.flatMap(r=>r.slice(-1))])]};
}

export function openStudyPublication(db,graph,{allowPublication=true}={}) {
  const active=db.prepare(`SELECT s.*,p.edge_a,p.edge_b,p.valid_until FROM si_study_publication p JOIN si_studies s ON s.ordinal=p.study
    WHERE p.state='ACTIVE' AND p.study>? ORDER BY p.study LIMIT 1`);
  const candidate=db.prepare(`SELECT s.* FROM si_studies s LEFT JOIN si_study_publication p ON s.ordinal=p.study
    WHERE p.study IS NULL AND s.status='HOLDOUT_SUPPORTED' AND s.freshness='DIRECTION_RETAINED'
    ORDER BY s.ordinal LIMIT 1`);
  const record=db.prepare("INSERT INTO si_study_publication VALUES(?,?,?,?,?,?,?,?,'ACTIVE',?)");
  const history=db.prepare('INSERT INTO si_study_pub_history VALUES(?,?,?)');
  const finish=db.prepare("UPDATE si_study_publication SET state=? WHERE study=? AND state='ACTIVE'");
  const retract=db.prepare(`UPDATE kg_relations SET valid_to=min(valid_to,?),updated=max(updated+1,?),status='nieaktualna'
    WHERE id=? AND status<>'nieaktualna' RETURNING updated,quality,components,version`);
  const revision=db.prepare("INSERT OR IGNORE INTO kg_revisions VALUES(?,?,'nieaktualna',?,?,?)");
  const mark=db.prepare("UPDATE si_studies SET freshness='PUBLICATION_INELIGIBLE',next_review=NULL WHERE ordinal=?");
  const decision=db.prepare("INSERT INTO si_study_history(ordinal,status,at) VALUES(?,'PUBLICATION_INELIGIBLE',?)");
  let next=0,from=0;
  return {tick(now){
    if(now<next)return 0;
    next=now+60_000;
    const item=active.get(from)??active.get(0);
    if(item){
      from=item.ordinal;
      if(item.valid_until<=now||!authenticateStudy(db,item,now)){
        const state=item.valid_until<=now?'EXPIRED':'INVALIDATED';
        transaction(db,()=>{
          if(!finish.run(state,item.ordinal).changes)return;
          for(const edge of [item.edge_a,item.edge_b]){
            const retired=retract.get(now,now,edge);
            if(retired)revision.run(edge,retired.updated,retired.quality,retired.components,retired.version);
          }
          history.run(item.ordinal,now,state);
        });
        return 1;
      }
    }
    const row=allowPublication?candidate.get():null;
    if(!row)return 0;
    const admitted=authenticateStudy(db,row,now);
    if(!admitted){
      transaction(db,()=>{mark.run(row.ordinal);decision.run(row.ordinal,now);});
      return 1;
    }
    const {descriptors,proof,witnesses}=admitted;
    const targets=descriptors.map(d=>d.target);
    if(targets.some(id=>!db.prepare('SELECT 1 FROM kg_entities WHERE id=?').get(id)))return 0;
    const id='stat:'+createHash('sha256').update(row.id).digest('hex').slice(0,32);
    const valid=row.validation_end+90*DAY;
    transaction(db,()=>{
      graph.entity({id,type:'CLAIM',name:descriptors.map(d=>d.name).join(' ↔ ').slice(0,170),
        aliases:[],namespace:'statistical-publication',confidence:100},now);
      const edges=targets.map(target=>graph.relation(id,target,'STATISTICAL_ASSOCIATION',witnesses,now,{
        origin:'statistics',reason:'Współzmienność sprawdzona poza treningiem. '+caveat,from:now,to:valid}));
      if(edges.some(edge=>!edge))throw new Error('Unlinked statistical publication');
      record.run(row.ordinal,id,...targets,...edges,now,valid,JSON.stringify(proof));
      history.run(row.ordinal,now,'ACTIVE');
    });
    return 1;
  }};
}

// A dashboard notice is derived from the verified publication. No separate
// delivery queue or duplicate copy of the evidence is needed.
export function studyNotices(db,now){
  const rows=db.prepare(`SELECT s.*,p.id knowledge_id,p.created,p.proof,n.name
    FROM si_study_publication p JOIN si_studies s ON s.ordinal=p.study
    JOIN kg_entities n ON n.id=p.id JOIN kg_relations ra ON ra.id=p.edge_a JOIN kg_relations rb ON rb.id=p.edge_b
    WHERE p.state='ACTIVE' AND p.created BETWEEN ? AND ? AND p.valid_until>? AND ra.valid_to>? AND rb.valid_to>?
      AND ra.status<>'nieaktualna' AND rb.status<>'nieaktualna'
    ORDER BY p.created DESC,p.study DESC LIMIT 8`).all(now-7*DAY,now,now,now,now);
  const notices=[],days=new Set(),pairs=new Set();
  for(const row of rows){
    const day=Math.floor(row.created/DAY);
    if(days.has(day)||pairs.has(row.pair))continue;
    const verified=authenticateStudy(db,row,now);
    if(!verified||JSON.stringify(verified.proof)!==row.proof)continue;
    notices.push({id:row.knowledge_id,study:row.id,name:row.name,created:row.created,
      r:verified.result.r,validationEnd:row.validation_end,profile:row.profile});
    days.add(day);pairs.add(row.pair);
    if(notices.length===3)break;
  }
  return notices;
}

export function prospectiveFindings(db,cutoff,scope,verifiedProof){
  if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='si_study_publication'").get())return [];
  const rows=db.prepare(`SELECT s.*,p.id knowledge_id,p.target_a,p.target_b,p.created,p.proof,n.name
    FROM si_study_publication p JOIN si_studies s ON p.study=s.ordinal
    JOIN kg_entities n ON n.id=p.id JOIN kg_relations ra ON ra.id=p.edge_a JOIN kg_relations rb ON rb.id=p.edge_b
    WHERE p.state='ACTIVE' AND p.created<=? AND p.valid_until>? AND ra.valid_to>? AND rb.valid_to>?
    ORDER BY p.created DESC LIMIT 16`).all(cutoff,cutoff,cutoff,cutoff);
  const items=[];
  for(const row of rows){
    const config=db.prepare('SELECT configuration FROM si_catalog WHERE series=?');
    const defs=[row.a,row.b].map(id=>JSON.parse(config.get(id).configuration));
    if(!scope(defs))continue;
    const admitted=authenticateStudy(db,row,cutoff);
    if(!admitted||JSON.stringify(admitted.proof)!==row.proof)continue;
    const evidence=verifiedProof(db,admitted.proof,cutoff);
    if(evidence.length!==admitted.proof.length)continue;
    const outcome=admitted.result;
    items.push({id:row.knowledge_id,name:row.name,created:row.created,target_a:row.target_a,target_b:row.target_b,evidence,
      study:{id:row.id,version:row.version,profile:row.profile,freshness:row.freshness,trainingStart:row.training_start,trainingEnd:row.training_end},
      result:{frequency:'daily',transformation:'frozen-harmonics-residuals',limitations:[caveat]},
      test:{method,lag:outcome.lag,validation:{first:row.validation_start,last:row.validation_end,r:outcome.r,n:outcome.n},
        admission:{adjusted:Math.min(1,.05*outcome.p/row.alpha)}}});
    if(items.length===2)break;
  }
  return items;
}
