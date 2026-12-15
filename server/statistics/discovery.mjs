import {createHash} from 'node:crypto';
import {adjustFamily,assessPair,dependenceVersion,minimumPairedPeriods,holdoutGap} from './dependence.mjs';
import {DAY} from './policy.mjs';
import {historyReader} from './history.mjs';
import {buildGraph} from '../knowledge/graph.mjs';
import {migratePublication,publishRelationships} from './publication.mjs';
import {transaction} from '../knowledge/storage.mjs';

export function migrateDiscovery(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS si_discovery_plan(id INTEGER PRIMARY KEY CHECK(id=1), last TEXT NOT NULL, round INTEGER NOT NULL, next INTEGER NOT NULL);
    INSERT OR IGNORE INTO si_discovery_plan VALUES(1,'',0,0);
    CREATE TABLE IF NOT EXISTS si_family(
      id TEXT PRIMARY KEY, split INTEGER NOT NULL, as_of INTEGER NOT NULL, status TEXT NOT NULL, finished INTEGER
    );
    CREATE INDEX IF NOT EXISTS si_family_pending ON si_family(status,as_of);
    CREATE TABLE IF NOT EXISTS si_peer_cursor(anchor TEXT PRIMARY KEY, peer TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS si_family_budget(
      ordinal INTEGER PRIMARY KEY AUTOINCREMENT, family TEXT NOT NULL UNIQUE REFERENCES si_family(id)
    );
    CREATE TABLE IF NOT EXISTS si_discovery_daily(
      day INTEGER PRIMARY KEY, families INTEGER NOT NULL, pairs INTEGER NOT NULL, tests INTEGER NOT NULL,
      accepted INTEGER NOT NULL, rejected INTEGER NOT NULL, inconclusive INTEGER NOT NULL,
      insufficient INTEGER NOT NULL, resolution INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS si_trial(
      family TEXT NOT NULL REFERENCES si_family(id), a TEXT NOT NULL, b TEXT NOT NULL,
      status TEXT NOT NULL, result TEXT, PRIMARY KEY(family,a,b), CHECK(a<b)
    );
  `);
  migratePublication(db);
}

export function correctDiscoveryFamily(results){
  const tested=results.flatMap(r=>r.tests);
  // Families include preparation failures and unselected holdout tests as p=1.
  const pad=results.length*6-tested.length;
  const discovery=adjustFamily([...tested.map(t=>t.discovery.p),...Array(pad).fill(1)]);
  const validation=adjustFamily([...tested.map(t=>t.validation?.p),...Array(pad).fill(1)]);
  let at=0;
  return results.map(r=>{
    const tests=r.tests.map(t=>{
      const discoveryQ=discovery[at],validationQ=validation[at++];
      const status=t.status==='VALIDATED'&&(discoveryQ>.05||validationQ>.05)?'REJECTED':t.status;
      return {...t,status,familyDiscoveryQ:discoveryQ,familyValidationQ:validationQ};
    });
    const status=tests.some(t=>t.status==='VALIDATED')?'VALIDATED':
      tests.length&&tests.every(t=>t.status==='REJECTED')?'REJECTED':r.status==='VALIDATED'?'INCONCLUSIVE':r.status;
    return {...r,status,tests};
  });
}

/**
 * Strong lifetime FWER under marginally valid p-values. No independence between
 * trials or families is used. Use a union bound over the prespecified tests
 * and spend 0.05/(k(k+1)) on family k. Never recycle cancelled or spent slots.
 */
export function applyFamilyAdmission(results,ordinal){
  const valid=Number.isSafeInteger(ordinal)&&ordinal>0;
  const alpha=(valid ? 0.05/(ordinal*(ordinal+1)) : 0);
  const size=results.length*6;
  return results.map(r=>{
    const tests=r.tests.map(t=>{
      if(t.status!=='VALIDATED')return t;
      const p=Math.max(t.discovery?.p??1,t.validation?.p??1),adjusted=Math.min(1,p*size);
      const accepted=valid&&adjusted<=alpha;
      const resolution=r.permutations?size/(r.permutations+1):null;
      return {...t,localStatus:t.status,status:accepted?'VALIDATED':'INCONCLUSIVE',
        admission:{ordinal:ordinal??null,alpha,adjusted,
          reason:accepted?'passed':valid&&resolution!=null&&resolution>alpha?'permutation-resolution':'lifetime-budget',resolution,method:'fwer-alpha-spending-v1'}};
    });
    const status=r.status==='VALIDATED'&&!tests.some(t=>t.status==='VALIDATED')?'INCONCLUSIVE':r.status;
    return {...r,status,tests};
  });
}

// Keep compact diagnostics for rejected trials. Exact evidence is retained for
// admitted findings, where it is necessary for verification and publication.
function compactTrial(result){
  const sample=trial=>trial&&Array.isArray(trial.evidence)?
    {...trial,evidenceCount:trial.evidence.length,evidence:trial.evidence.slice(-4)}:trial;
  return {...result,tests:result.tests.map(t=>t.status==='VALIDATED'?t:
    {...t,discovery:sample(t.discovery),validation:sample(t.validation)})};
}

/** A frozen family is committed before testing any of its pairs. */
export const eligibleSeries="json_extract(s.profile,'$.qualification.methods.correlation.status')='PENDING'"+
  ` AND json_extract(s.profile,'$.count')>=${minimumPairedPeriods}`;

export function openDiscovery(db,{evaluate=assessPair,automatic=false,publication=false}={}){
  const read=historyReader(db);
  const graph=publication?buildGraph(db):null;
  const waiting=db.prepare(`SELECT f.id,f.split,f.as_of,b.ordinal FROM si_family f
    LEFT JOIN si_family_budget b ON b.family=f.id WHERE f.status='WAITING' ORDER BY f.as_of,f.id LIMIT 1`);
  const pair=db.prepare("SELECT a,b FROM si_trial WHERE family=? AND status='PENDING' ORDER BY a,b LIMIT 1");
  const begin=db.prepare("INSERT OR IGNORE INTO si_family VALUES(?,?,?,'WAITING',NULL)");
  const reserve=db.prepare('INSERT INTO si_family_budget(family) VALUES(?)');
  const enqueue=db.prepare("INSERT INTO si_trial VALUES(?,?,?,'PENDING',NULL)");
  const finish=db.prepare('UPDATE si_trial SET status=?,result=? WHERE family=? AND a=? AND b=?');
  const close=db.prepare("UPDATE si_family SET status='COMPLETE',finished=? WHERE id=?");
  const daily=db.prepare(`INSERT INTO si_discovery_daily VALUES(?,1,?,?,?,?,?,?,?)
    ON CONFLICT(day) DO UPDATE SET families=families+1,pairs=pairs+excluded.pairs,tests=tests+excluded.tests,
    accepted=accepted+excluded.accepted,rejected=rejected+excluded.rejected,inconclusive=inconclusive+excluded.inconclusive,
    insufficient=insufficient+excluded.insufficient,resolution=resolution+excluded.resolution`);
  const stats=db.prepare("SELECT a,b,result FROM si_trial WHERE family=? ORDER BY a,b");
  const config=db.prepare('SELECT configuration FROM si_catalog WHERE series=?');
  const depth=db.prepare("SELECT count(*) n FROM si_trial WHERE family IN (SELECT id FROM si_family WHERE status='WAITING')");
  function schedule(input,split,asOf){
    if(!Array.isArray(input)||input.length<1||input.length>2||!Number.isSafeInteger(split)||
      !Number.isSafeInteger(asOf)||split>=asOf)return null;
    const pairs=input.map(p=>Array.isArray(p)?p.slice().sort():[]);
    if(pairs.some(p=>p.length!==2||p.some(id=>typeof id!=='string'||!/^series:[a-f0-9]{32}$/.test(id))||p[0]===p[1]))return null;
    pairs.sort(([a,b],[c,d])=>a.localeCompare(c)||b.localeCompare(d));
    if(new Set(pairs.map(p=>p.join('/'))).size!==pairs.length)return null;
    const family=createHash('sha256').update(JSON.stringify([dependenceVersion,'fwer-alpha-spending-v1',pairs,split,asOf])).digest('hex');
    return transaction(db,()=>{
      if(depth.get().n+pairs.length>32||!begin.run(family,split,asOf).changes)return null;
      reserve.run(family);
      for(const p of pairs)enqueue.run(family,...p);
      return family;
    });
  }
  const position=db.prepare('SELECT last,round,next FROM si_discovery_plan WHERE id=1');
  const advance=db.prepare('UPDATE si_discovery_plan SET last=?,round=?,next=? WHERE id=1');
  const eligible=`SELECT c.series,c.configuration,s.profile FROM si_catalog c JOIN si_state s USING(series)
    WHERE ${eligibleSeries} AND json_extract(c.configuration,'$.calendar') IN ('daily','weekly','monthly')`;
  const anchors=db.prepare(eligible+' AND c.series>? ORDER BY c.series LIMIT 1');
  const peerPosition=db.prepare('SELECT peer FROM si_peer_cursor WHERE anchor=?');
  const advancePeer=db.prepare('INSERT INTO si_peer_cursor VALUES(?,?) ON CONFLICT(anchor) DO UPDATE SET peer=excluded.peer');
  const peers=db.prepare(eligible+` AND c.series>? AND c.series<>? AND json_extract(c.configuration,'$.target')<>?
    AND json_extract(c.configuration,'$.frequency')=?
    AND json_extract(s.profile,'$.first')<? AND json_extract(s.profile,'$.last')>?
    ORDER BY c.series LIMIT 24`);
  function plan(now){
    const cursor=position.get();
    if(now<cursor.next)return 0;
    const row=anchors.get(cursor.last);
    const window=15*60_000;
    if(!row){
      advance.run('',cursor.round+1,now+window);
      return 0;
    }
    const a=JSON.parse(row.configuration),profile=JSON.parse(row.profile);
    const previous=peerPosition.get(row.series)?.peer??'';
    const find=after=>peers.all(after,row.series,a.target,a.frequency,profile.last,profile.first);
    let slice=find(previous);
    if(!slice.length&&previous)slice=find('');
    const candidates=slice.map(b=>({id:b.series,config:JSON.parse(b.configuration),profile:JSON.parse(b.profile)}));
    const exploration=candidates[0];
    const contextual=candidates.find(b=>b!==exploration&&a.domain!==b.config.domain&&a.country&&a.country===b.config.country)||
      candidates.find(b=>b!==exploration&&a.domain!==b.config.domain);
    const chosen=[exploration,contextual].filter(Boolean);
    const from=Math.max(profile.first,...chosen.map(b=>b.profile.first));
    const end=Math.min(profile.last,...chosen.map(b=>b.profile.last));
    const split=Math.floor(from+(end-from-holdoutGap[a.frequency])/2),asOf=Math.floor(now/DAY)*DAY;
    const enough=split>from&&split<asOf;
    if(chosen.length&&enough)schedule(chosen.map(b=>[row.series,b.id]),split,asOf);
    // Schedule stores frozen inputs first. Retrying after a crash is idempotent.
    transaction(db,()=>{
      if(exploration)advancePeer.run(row.series,exploration.id);
      advance.run(row.series,cursor.round,now+window);
    });
    return Number(chosen.length>0&&enough);
  }
  let next=0;
  function tick(now){
    if(automatic&&now<next)return 0;
    if(automatic)next=now+60_000;
    const family=waiting.get();
    if(!family)return automatic?plan(now):0;
    const job=pair.get(family.id);
    if(job){
      const descriptors=[job.a,job.b].map(id=>config.get(id)).map(row=>row?JSON.parse(row.configuration):null);
      const result=descriptors.every(Boolean)?evaluate({
        train:descriptors.map(d=>read(d,family.split)),
        holdout:descriptors.map(d=>read(d,family.as_of,family.split)),
        frequency:descriptors[0].frequency,holdoutFrequency:descriptors[1].frequency,split:family.split,asOf:family.as_of
      }):{status:'INVALIDATED',tests:[]};
      transaction(db,()=>finish.run('TESTED',JSON.stringify(result),family.id,job.a,job.b));
    }else{
      const rows=stats.all(family.id);
      const corrected=applyFamilyAdmission(correctDiscoveryFamily(rows.map(row=>JSON.parse(row.result))),family.ordinal);
      const tests=corrected.flatMap(result=>result.tests);
      const trials=tests.reduce((n,t)=>n+Number(Number.isFinite(t.discovery?.p))+Number(Number.isFinite(t.validation?.p)),0);
      const count=status=>corrected.filter(r=>r.status===status).length;
      const lacking=corrected.filter(r=>r.status==='INSUFFICIENT_HISTORY'||r.tests.length&&
        r.tests.every(t=>t.status==='INSUFFICIENT_HISTORY')).length;
      transaction(db,()=>{
        rows.forEach((row,i)=>{
          const result=corrected[i];
          finish.run(result.status,JSON.stringify(compactTrial(result)),family.id,row.a,row.b);
          if(graph&&result.status==='VALIDATED')publishRelationships(db,graph,{family:family.id,a:row.a,b:row.b,result,now});
        });
        daily.run(Math.floor(now/DAY),corrected.length,trials,count('VALIDATED'),count('REJECTED'),count('INCONCLUSIVE'),
          lacking,tests.filter(t=>t.admission?.reason==='permutation-resolution').length);
        close.run(now,family.id);
      });
    }
    return 1;
  }
  return {schedule,tick};
}
