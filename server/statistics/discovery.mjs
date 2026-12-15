import {createHash} from 'node:crypto';
import {adjustFamily,assessPair,dependenceVersion} from './dependence.mjs';
import {DAY} from './policy.mjs';
import {historyReader} from './history.mjs';
import {transaction} from '../knowledge/storage.mjs';

export function migrateDiscovery(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS si_discovery_plan(id INTEGER PRIMARY KEY CHECK(id=1), last TEXT NOT NULL, round INTEGER NOT NULL, next INTEGER NOT NULL);
    INSERT OR IGNORE INTO si_discovery_plan VALUES(1,'',0,0);
    CREATE TABLE IF NOT EXISTS si_family(
      id TEXT PRIMARY KEY, split INTEGER NOT NULL, as_of INTEGER NOT NULL, status TEXT NOT NULL, finished INTEGER
    );
    CREATE INDEX IF NOT EXISTS si_family_pending ON si_family(status,as_of);
    CREATE TABLE IF NOT EXISTS si_trial(
      family TEXT NOT NULL REFERENCES si_family(id), a TEXT NOT NULL, b TEXT NOT NULL,
      status TEXT NOT NULL, result TEXT, PRIMARY KEY(family,a,b), CHECK(a<b)
    );
  `);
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

/** A frozen family is committed before testing any of its pairs. */
export function openDiscovery(db,{evaluate=assessPair,automatic=false}={}){
  const read=historyReader(db);
  const waiting=db.prepare("SELECT id,split,as_of FROM si_family WHERE status='WAITING' ORDER BY as_of,id LIMIT 1");
  const pair=db.prepare("SELECT a,b FROM si_trial WHERE family=? AND status='PENDING' ORDER BY a,b LIMIT 1");
  const begin=db.prepare("INSERT OR IGNORE INTO si_family VALUES(?,?,?,'WAITING',NULL)");
  const enqueue=db.prepare("INSERT INTO si_trial VALUES(?,?,?,'PENDING',NULL)");
  const finish=db.prepare('UPDATE si_trial SET status=?,result=? WHERE family=? AND a=? AND b=?');
  const close=db.prepare("UPDATE si_family SET status='COMPLETE',finished=? WHERE id=?");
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
    const family=createHash('sha256').update(JSON.stringify([dependenceVersion,pairs,split,asOf])).digest('hex');
    return transaction(db,()=>{
      if(depth.get().n+pairs.length>32||!begin.run(family,split,asOf).changes)return null;
      for(const p of pairs)enqueue.run(family,...p);
      return family;
    });
  }
  const position=db.prepare('SELECT last,round,next FROM si_discovery_plan WHERE id=1');
  const advance=db.prepare('UPDATE si_discovery_plan SET last=?,round=?,next=? WHERE id=1');
  const eligible=`SELECT c.series,c.configuration,s.profile FROM si_catalog c JOIN si_state s USING(series)
    WHERE json_extract(s.profile,'$.qualification.methods.correlation.status')='PENDING'
      AND json_extract(s.profile,'$.count')>=100
      AND json_extract(c.configuration,'$.calendar') IN ('daily','weekly','monthly')`;
  const anchors=db.prepare(eligible+' AND c.series>? ORDER BY c.series LIMIT 1');
  const peers=db.prepare(eligible+` AND c.series>? AND json_extract(c.configuration,'$.frequency')=?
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
    const candidates=peers.all(row.series,a.frequency,profile.last,profile.first).map(b=>({
      id:b.series,config:JSON.parse(b.configuration),profile:JSON.parse(b.profile)
    })).filter(b=>b.config.target!==a.target);
    // Rotate one exploratory peer and prefer a cross-domain peer from the bounded page.
    const exploration=candidates[cursor.round%candidates.length];
    const contextual=candidates.find(b=>b!==exploration&&a.domain!==b.config.domain&&a.country&&a.country===b.config.country)||
      candidates.find(b=>b!==exploration&&a.domain!==b.config.domain);
    const chosen=[exploration,contextual].filter(Boolean);
    const from=Math.max(profile.first,...chosen.map(b=>b.profile.first));
    const end=Math.min(profile.last,...chosen.map(b=>b.profile.last));
    const split=Math.floor(from+(end-from)*.55),asOf=Math.floor(now/DAY)*DAY;
    if(chosen.length&&end>from) schedule(chosen.map(b=>[row.series,b.id]),split,asOf);
    // Schedule stores frozen inputs first. Retrying after a crash is idempotent.
    advance.run(row.series,cursor.round,now+window);
    return Number(chosen.length>0&&end>from);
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
      const rows=stats.all(family.id),corrected=correctDiscoveryFamily(rows.map(row=>JSON.parse(row.result)));
      transaction(db,()=>{
        rows.forEach((row,i)=>finish.run(corrected[i].status,JSON.stringify(corrected[i]),family.id,row.a,row.b));
        close.run(now,family.id);
      });
    }
    return 1;
  }
  return {schedule,tick};
}
