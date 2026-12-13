import {reliability} from './reliability.mjs';
import { makeCallResults } from './call-results.mjs';
import { DAY,HOUR,debitHistory,protectedCalls,quota,scheduleView } from './scheduling.mjs';
export const NANO=1_000_000_000;
export const CAPS={rpm:3,day:48,month:1500,reserve:12,budget:NANO,output:4096,inputPrice:100,outputPrice:400};

export const AI_LIMITS={context:20_000,wire:28_000,evidence:24,graphFacts:6,groups:3,timeout:90_000};
export const MAX_WIRE_BYTES=AI_LIMITS.wire;
export const compactRequest={wire:10_000,output:2048};
export const estimatePrice=(wire,output)=>(wire+2048)*CAPS.inputPrice+output*CAPS.outputPrice;
export const protectedPrice=estimatePrice(compactRequest.wire,compactRequest.output);
export function money(value,round=Math.ceil) {
  if(typeof value!=='number'&&typeof value!=='string')return null;
  const parts=/^(\d{1,20})(?:\.(\d{1,30}))?(?:e([+-]?\d{1,2}))?$/i.exec(String(value));
  if(!parts)return null;
  const fraction=parts[2]||'', magnitude=9+Number(parts[3]||0)-fraction.length;
  const numerator=BigInt(parts[1]+fraction);
  if(magnitude>16)return numerator===0n?0:null;
  const scale=10n**BigInt(Math.abs(magnitude));
  const result=magnitude>=0?numerator*scale:numerator/scale+BigInt(round===Math.ceil&&numerator%scale!==0n);
  return result<=BigInt(Number.MAX_SAFE_INTEGER)?Number(result):null;
}
export const period=t=>{
  const date=new Date(t),day=date.toISOString().slice(0,10);
  return {day,month:day.slice(0,7),dayStart:Math.floor(t/DAY)*DAY,
    monthStart:Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),1),reset:Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,1)};
};

export function makeBudget(db,limits) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS intel_premium_calls(
      id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, kind TEXT NOT NULL, job TEXT UNIQUE,
      reserved INTEGER NOT NULL, cost INTEGER, generation TEXT, elapsed INTEGER,
      status TEXT NOT NULL DEFAULT 'pending', stage INTEGER NOT NULL DEFAULT 0, published INTEGER NOT NULL DEFAULT 0,
      input INTEGER, output INTEGER, reasoning INTEGER, cached INTEGER, diagnostic TEXT, reconciled_at INTEGER,
      settled_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS intel_premium_ts ON intel_premium_calls(ts);
    CREATE INDEX IF NOT EXISTS intel_premium_unsettled ON intel_premium_calls(ts) WHERE cost IS NULL;
    CREATE TABLE IF NOT EXISTS intel_premium_meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  // Keep the existing ledger and its day/month counters through upgrades and rollback.
  db.exec('BEGIN IMMEDIATE');
  try {
    const columns=db.prepare('PRAGMA table_info(intel_premium_calls)').all().map(row=>row.name);
    for(const [name,type] of Object.entries({quality:'TEXT',retry_of:'INTEGER',sections_ok:'INTEGER',sections_total:'INTEGER',slot:'INTEGER',brief_slot:'TEXT',groups_n:'INTEGER',accepted_n:'INTEGER',group_keys:'TEXT'}))
      if(!columns.includes(name))db.exec('ALTER TABLE intel_premium_calls ADD COLUMN '+name+' '+type);
    db.exec('COMMIT');
  } catch(e){db.exec('ROLLBACK');throw e;}
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS intel_single_retry ON intel_premium_calls(retry_of) WHERE retry_of IS NOT NULL');
  const results=makeCallResults(db);
  const query=(sql,...params)=>db.prepare(sql).get(...params);
  const meta=(key,fallback=null)=>{
    const row=query('SELECT value FROM intel_premium_meta WHERE key=?',key);
    return row?JSON.parse(row.value):fallback;
  };
  const set=(key,value)=>db.prepare('INSERT INTO intel_premium_meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .run(key,JSON.stringify(value));
  function totals(t) {
    const p=period(t);
    const settled=query(`SELECT count(*) month,coalesce(sum(cost),0) spent,
      count(*) FILTER(WHERE ts>=?) day,coalesce(sum(cost) FILTER(WHERE ts>=?),0) today,
      count(*) FILTER(WHERE ts>?) minute FROM intel_premium_calls WHERE ts>=?`,p.dayStart,p.dayStart,t-60_000,p.monthStart);
    const outstanding=query('SELECT count(*) unresolved, coalesce(sum(reserved),0) held FROM intel_premium_calls WHERE cost IS NULL');
    return {...p,...settled,...outstanding,month:p.month,attemptsMonth:settled.month,
      remaining:Math.max(0,limits.budget-settled.spent-outstanding.held)};
  }
  const today=p=>debitHistory(db.prepare('SELECT ts,kind,job,slot,brief_slot,status FROM intel_premium_calls WHERE ts>=? AND ts<? ORDER BY id')
    .all(p.dayStart,p.dayStart+DAY),p.dayStart);
  function decision(t,kind,amount,job,options={}) {
    const stop=meta('stop');
    if(stop)return {reason:'naruszenie-budżetu'};
    const backoff=meta('backoff');
    if(backoff?.until>t)return {reason:'przerwa-dostawcy',until:backoff.until};
    if(job&&query('SELECT 1 FROM intel_premium_calls WHERE job=?',job))return {reason:'próba-już-zapisana'};
    let weeklyRetry=false;
    if(options.retryOf){
      const parent=query('SELECT * FROM intel_premium_calls WHERE id=?',options.retryOf);
      weeklyRetry=parent?.brief_slot==='weekly'&&/^brief:weekly:\d{4}-\d{2}-\d{2}$/.test(parent.job||'');
      const outsideWindow=weeklyRetry?parent.ts<t-36*HOUR:parent&&
        (parent.ts<t-HOUR||Math.floor(t/DAY)!==Math.floor(parent.ts/DAY));
      if(!parent||parent.retry_of||parent.kind!==kind||kind!=='brief'||options.report||!parent.job||job!==parent.job+':retry'||
        parent.cost==null||outsideWindow||
        !['błędny-schemat','odpowiedź-ucięta','pusta-odpowiedź','błędny-json'].includes(parent.status)||
        query('SELECT 1 FROM intel_premium_calls WHERE retry_of=?',parent.id))return {reason:'ponowienie-niedozwolone'};
    }
    const current=query("SELECT ts FROM intel_premium_calls WHERE status='pending' AND ts>? LIMIT 1",t-120_000);
    if(current)return {reason:'trwa-wywołanie',until:current.ts+120_000};
    if(kind==='test') {
      const previous=query("SELECT ts FROM intel_premium_calls WHERE kind='test' AND ts>? ORDER BY ts DESC LIMIT 1",t-120_000);
      if(previous)return {reason:'limit-testu',until:previous.ts+120_000};
    }
    const s=totals(t);
    if(amount>s.remaining)return {reason:'budżet-miesięczny',until:s.reset};
    if(s.attemptsMonth>=limits.month)return {reason:'limit-miesięczny',until:s.reset};
    if(s.day>=limits.day)return {reason:'limit-dzienny',until:s.dayStart+DAY};
    if(s.minute>=CAPS.rpm) {
      const first=query('SELECT min(ts) first FROM intel_premium_calls WHERE ts>?',t-60_000).first;
      return {reason:'limit-minutowy',until:first+60_000};
    }
    const rows=today(s);
    const todayProtected=rows.filter(row=>!row.quotaKind&&(row.kind==='brief'||row.kind==='analyst')).length;
    if((weeklyRetry||!['brief','analyst'].includes(kind))&&s.day+Math.max(0,CAPS.reserve-todayProtected)>=limits.day)
      return {reason:'rezerwa-dzienna-briefingów-i-analyst',until:s.dayStart+DAY};
    const chargedPool=weeklyRetry?'event':kind;
    const pacing=quota(t,rows,chargedPool,weeklyRetry?{...options,critical:true}:options);
    if(pacing.reason)return pacing;
    const protectedCount=protectedCalls(t,s.reset,rows,chargedPool);
    if(s.attemptsMonth+1+protectedCount>limits.month)return {reason:'rezerwa-miesięczna-prób',until:s.dayStart+DAY};
    const available=Math.min(s.remaining,options.accountRemaining??Infinity,options.accountBalance??Infinity);
    if(amount+protectedCount*protectedPrice>available)return {reason:'rezerwa-finansowa-briefingów-i-analyst',until:s.dayStart+DAY};
    return weeklyRetry?{...pacing,briefSlot:'weekly-retry'}:pacing;
  }
  function check(t,kind,amount,job,options) {
    const result=decision(t,kind,amount,job,options);
    return result.reason?result:null;
  }
  function atomic(fn) {
    db.exec('BEGIN IMMEDIATE');
    try{const result=fn();db.exec('COMMIT');return result;}
    catch(e){db.exec('ROLLBACK');throw e;}
  }
  function reserve(t,kind,amount,job,options={}) {
    return atomic(()=>{
      const allocation=decision(t,kind,amount,job,options);
      if(allocation.reason)return allocation;
      const {lastInsertRowid:id}=db.prepare('INSERT INTO intel_premium_calls(ts,kind,job,reserved,slot,brief_slot,groups_n,group_keys,retry_of) VALUES(?,?,?,?,?,?,?,?,?)')
        .run(t,kind,job||null,amount,allocation.slot??null,allocation.briefSlot??null,options.groups??null,options.keys?.length?JSON.stringify(options.keys):null,options.retryOf??null);
      results.add(id,options.targets??[]);
      return {id};
    });
  }
  const receive=(id,generation)=>db.prepare('UPDATE intel_premium_calls SET generation=? WHERE id=?').run(generation,id);
  function settle(id,{cost=null,usage={},status,stage,elapsed,diagnostic=null,acceptedGroups=null,quality=null,sectionsOk=null,sectionsTotal=null},t) {
    atomic(()=>{
      db.prepare(`UPDATE intel_premium_calls SET cost=?,elapsed=?,status=?,stage=?,input=?,output=?,
        reasoning=?,cached=?,diagnostic=?,settled_at=?,accepted_n=?,quality=?,sections_ok=?,sections_total=? WHERE id=?`).run(cost,elapsed,status,stage,
        usage.input??null,usage.output??null,usage.reasoning??null,usage.cached??null,diagnostic?JSON.stringify(diagnostic):null,cost===null?null:t,acceptedGroups,quality,sectionsOk,sectionsTotal,id);
      results.settle(id,status,diagnostic);
      guard(id,cost);
    });
  }
  function guard(id,cost) {
    if(cost!==null&&cost>query('SELECT reserved FROM intel_premium_calls WHERE id=?',id).reserved)
      set('stop',{reason:'koszt-przekroczył-rezerwację',id});
  }
  function reconcile(id,cost,t) {
    atomic(()=>{
      db.prepare('UPDATE intel_premium_calls SET cost=?,settled_at=? WHERE id=? AND cost IS NULL').run(cost,t,id);
      guard(id,cost);
    });
  }
  function publish(id,scope,document,title) {
    db.prepare("UPDATE intel_premium_calls SET published=1 WHERE id=? AND status IN ('ok','częściowa')").run(id);
    results.publish(id,scope,document,title);
  }
  const pending=t=>db.prepare(`SELECT id,generation FROM intel_premium_calls WHERE cost IS NULL AND generation IS NOT NULL
    AND ts<? AND coalesce(reconciled_at,0)<? ORDER BY ts LIMIT 2`).all(t-60_000,t-300_000);
  const touched=(id,t)=>db.prepare('UPDATE intel_premium_calls SET reconciled_at=? WHERE id=?').run(t,id);
  const prune=t=>{
    for(const key of ['lastError','backoff'])if(meta(key)?.at<t-14*DAY)set(key,null);
    return db.prepare('UPDATE intel_premium_calls SET diagnostic=NULL WHERE ts<? AND diagnostic IS NOT NULL').run(t-14*DAY);};

  function overview(t) {
    const s=totals(t);
    const rows=db.prepare(`SELECT quality,retry_of,sections_ok,sections_total,id,ts,kind,cost,reserved,elapsed,status,stage,published,input,output,reasoning,cached,generation,diagnostic,slot,brief_slot,groups_n,accepted_n
      FROM intel_premium_calls WHERE ts>=? ORDER BY ts`).all(s.monthStart);
    const delays=rows.filter(x=>x.elapsed!=null).map(x=>x.elapsed).sort((a,b)=>a-b);
    const stats={attempts:rows.length,http:0,technical:0,schema:0,evidence:0,accepted:0,published:0,apiErrors:0,rejected:0,partial:0,
      input:0,output:0,reasoning:0,cached:0,mean:0,median:0,p95:0,averageSuccess:0};
    const daily=new Map();
    const tasks={},errors={};
    const batching={calls:0,batches:0,groups:0,batchGroups:0,accepted:0,rejected:0,saved:0};
    let successCost=0, successSettled=0;
    for(const x of rows) {
      if(!['ok','pending'].includes(x.status)){
        const reasons=x.diagnostic&&JSON.parse(x.diagnostic).groups;
        if(reasons?.length)for(const item of reasons)errors[item.code]=(errors[item.code]||0)+1;
        else errors[x.status]=(errors[x.status]||0)+1;
      }
      if(x.groups_n!==null||x.kind==='event'&&x.stage>=3) {
        const n=x.groups_n??1, accepted=x.accepted_n??Number(x.status==='ok');
        batching.calls++;batching.groups+=n;batching.accepted+=accepted;
        if(n>1){batching.batches++;batching.batchGroups+=n;}
        if(x.status!=='pending')batching.rejected+=n-accepted;
        batching.saved+=Math.max(0,accepted-1);
      }
      const day=new Date(x.ts).toISOString().slice(0,10);
      let d=daily.get(day);
      if(!d){d={day,count:0,accepted:0,cost:0,tokens:0,elapsed:0,timed:0};daily.set(day,d);}
      d.count++;d.accepted+=Number(x.status==='ok');d.cost+=x.cost||0;d.tokens+=(x.input||0)+(x.output||0);
      if(x.elapsed!==null){d.elapsed+=x.elapsed;d.timed++;}
      const task=tasks[x.kind]??={count:0,cost:0,accepted:0};
      task.count++;task.cost+=x.cost||0;task.accepted+=Number(x.status==='ok');
      const [http,technical,schema,evidence]=[1,2,3,4].map(level=>Number(x.stage>=level));
      stats.http+=http;stats.technical+=technical;stats.schema+=schema;stats.evidence+=evidence;
      stats.published+=x.published;
      const apiError=['autoryzacja','brak-środków','limit-dostawcy','dostawca-niedostępny',
        'błąd-api','limit-kontekstu','błąd-połączenia','timeout'].includes(x.status);
      stats.apiErrors+=Number(apiError);
      stats.rejected+=Number(!apiError&&http&&!['ok','częściowa','pending'].includes(x.status));
      stats.partial+=Number(x.status==='częściowa');
      for(const field of ['input','output','reasoning','cached'])stats[field]+=x[field]||0;
      if(x.status==='ok'){stats.accepted++;if(x.cost!==null){successSettled++;successCost+=x.cost;}}
    }
    const last=db.prepare(`SELECT ts FROM intel_premium_calls WHERE status IN ('ok','częściowa') ORDER BY ts DESC LIMIT 1`).get()?.ts??null;
    stats.mean=delays.length?Math.round(delays.reduce((a,b)=>a+b,0)/delays.length):0;
    stats.median=delays.length?(delays[Math.floor((delays.length-1)/2)]+delays[Math.floor(delays.length/2)])/2:0;
    stats.p95=delays[Math.ceil(delays.length*.95)-1]??0;
    stats.averageSuccess=successSettled?Math.round(successCost/successSettled):null;
    const recent=rows.slice(-32).reverse();
    const documents=results.read(recent.map(row=>row.id));
    for(const child of recent.filter(x=>x.retry_of)){
      const retry=documents.get(child.id)?.find(x=>x.documentId);
      if(retry)for(const item of documents.get(child.retry_of)||[])if(!item.documentId)Object.assign(item,{documentId:retry.documentId,publication:retry.publication});
    }
    const history=recent.map(({diagnostic,...row})=>({...row,diagnostic:diagnostic?JSON.parse(diagnostic):null,results:documents.get(row.id)??[]}));
    const todayRows=today(s);
    const reserved=protectedCalls(t,s.reset,todayRows,'event');
    const scheduler={...scheduleView(t,todayRows),reserved,protectedCost:reserved*protectedPrice,
      globalLeft:Math.max(0,limits.day-s.day),monthLeft:Math.max(0,limits.month-s.attemptsMonth)};
    return {reliability:reliability(db,t),balance:s,stats,scheduler,batching,errors,daily:[...daily.values()],tasks,last,history,limits,
      projected:Math.round(s.spent*(s.reset-s.monthStart)/Math.max(DAY,t-s.monthStart))};
  }
  return {meta,set,totals,check,reserve,settle,receive,reconcile,publish,pending,touched,prune,overview,backfill:results.backfill};
}
