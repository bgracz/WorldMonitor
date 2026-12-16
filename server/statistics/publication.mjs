import {createHash} from 'node:crypto';
import {DAY} from './policy.mjs';
import {prospectiveFindings} from './study-publication.mjs';

export const publicationVersion='statistical-publication-v1';
const reference=/^[\w:/.-]{1,140}$/u;

export function migratePublication(db){
  db.exec(`CREATE TABLE IF NOT EXISTS si_publication(
    id TEXT PRIMARY KEY, family TEXT NOT NULL, a TEXT NOT NULL, b TEXT NOT NULL,
    method TEXT NOT NULL, lag INTEGER NOT NULL, created INTEGER NOT NULL,
    target_a TEXT NOT NULL, target_b TEXT NOT NULL, edge_a TEXT NOT NULL, edge_b TEXT NOT NULL,
    version TEXT NOT NULL, proof TEXT NOT NULL,
    UNIQUE(family,a,b,method,lag), FOREIGN KEY(family,a,b) REFERENCES si_trial(family,a,b)
  );
  CREATE INDEX IF NOT EXISTS si_publications_recent ON si_publication(created DESC);`);
}

export function verifiedProof(db,ids,cutoff){
  if(!Array.isArray(ids)||ids.length===0||ids.length>3000||ids.some(id=>!reference.test(id)))return [];
  return db.prepare(`SELECT e.id,e.title,e.url,e.source,e.indexed_at,e.fingerprint
    FROM json_each(?) j JOIN kg_evidence e ON e.id=j.value
    WHERE e.indexed_at<=? AND coalesce(e.fetched_at,e.indexed_at)<=?
      AND coalesce(e.available_at,e.indexed_at)<=? AND coalesce(e.published_at,e.indexed_at)<=?
    ORDER BY j.key`).all(JSON.stringify(ids),cutoff,cutoff,cutoff,cutoff);
}

// Called inside the worker transaction that closes the frozen family.
export function publishRelationships(db,graph,{family,a,b,result,now}){
  const config=db.prepare('SELECT configuration FROM si_catalog WHERE series=?');
  const descriptors=[a,b].map(id=>config.get(id)).map(row=>row?JSON.parse(row.configuration):null);
  if(descriptors.some(d=>!d)||descriptors[0].target===descriptors[1].target)return;
  const targets=descriptors.map(d=>d.target);
  const find=db.prepare('SELECT id FROM si_publication WHERE id=?');
  const insert=db.prepare('INSERT INTO si_publication VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)');
  for(const test of result.tests){
    if(test.status!=='VALIDATED'||test.admission?.reason!=='passed'||!Number.isFinite(test.validation?.r))continue;
    const proof=[...new Set([...test.discovery.evidence,...test.validation.evidence])];
    const evidence=verifiedProof(db,proof,result.asOf);
    if(evidence.length!==proof.length)continue;
    const id='stat:'+createHash('sha256').update(JSON.stringify([publicationVersion,family,a,b,test.method,test.lag])).digest('hex').slice(0,32);
    if(find.get(id))continue;
    const name=descriptors.map(d=>d.name).join(' ↔ ').slice(0,170);
    const witnesses=[...new Set([...test.discovery.evidence.slice(-2),...test.validation.evidence.slice(-2)])];
    graph.entity({id,type:'CLAIM',name,aliases:[],namespace:'statistical-publication',confidence:100},now);
    const options={origin:'statistics',reason:'Zwalidowane powiązanie statystyczne · '+test.method+' · '+result.transformation,
      from:test.discovery.first,to:test.validation.last};
    const edges=targets.map(target=>graph.relation(id,target,'STATISTICAL_ASSOCIATION',witnesses,now,options));
    if(edges.every(Boolean))insert.run(id,family,a,b,test.method,test.lag,now,...targets,...edges,publicationVersion,JSON.stringify(proof));
  }
}

export function publishedAssociations(db,cutoff,scope=()=>true){
  const rows=db.prepare(`SELECT p.*,t.result,n.name,
    x.configuration configurationA,y.configuration configurationB
    FROM si_publication p JOIN si_trial t USING(family,a,b)
    JOIN kg_entities n ON n.id=p.id
    JOIN kg_relations ra ON ra.id=p.edge_a JOIN kg_relations rb ON rb.id=p.edge_b
    JOIN si_catalog x ON x.series=p.a JOIN si_catalog y ON y.series=p.b
    WHERE p.created BETWEEN ? AND ? ORDER BY p.created DESC,p.id LIMIT 24`).all(cutoff-30*DAY,cutoff);
  const findings=prospectiveFindings(db,cutoff,scope,verifiedProof);
  for(const row of rows){
    if(findings.length>=2)break;
    if(!scope([row.configurationA,row.configurationB].map(x=>JSON.parse(x))))continue;
    const proof=JSON.parse(row.proof);
    const result=JSON.parse(row.result);
    const test=result.tests.find(t=>t.method===row.method&&t.lag===row.lag);
    const maxAge={daily:30,weekly:90,monthly:180}[result.frequency];
    if(test?.status!=='VALIDATED'||test.admission?.reason!=='passed'||!maxAge||
      test.validation.last<cutoff-maxAge*DAY)continue;
    const evidence=verifiedProof(db,proof,cutoff);
    if(evidence.length===proof.length)findings.push({...row,result,test,evidence});
  }
  return findings;
}
