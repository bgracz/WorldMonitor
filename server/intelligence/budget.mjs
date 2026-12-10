const DAY=86_400_000;
export const NANO=1_000_000_000;
export const CAPS={rpm:3,day:24,month:600,reserve:6,budget:NANO,output:2048,inputPrice:100,outputPrice:400};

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
  function check(t,kind,amount,job) {
    const stop=meta('stop');
    if(stop)return {reason:'naruszenie-budżetu'};
    const backoff=meta('backoff');
    if(backoff?.until>t)return {reason:'przerwa-dostawcy',until:backoff.until};
    if(job&&query('SELECT 1 FROM intel_premium_calls WHERE job=?',job))return {reason:'próba-już-zapisana'};
    const current=query("SELECT ts FROM intel_premium_calls WHERE status='pending' AND ts>? LIMIT 1",t-120_000);
    if(current)return {reason:'trwa-wywołanie',until:current.ts+120_000};
    if(kind==='test') {
      const previous=query("SELECT ts FROM intel_premium_calls WHERE kind='test' AND ts>? ORDER BY ts DESC LIMIT 1",t-120_000);
      if(previous)return {reason:'limit-testu',until:previous.ts+120_000};
    }
    const s=totals(t);
    if(amount>s.remaining)return {reason:'budżet-miesięczny',until:s.reset};
    if(s.attemptsMonth>=limits.month)return {reason:'limit-miesięczny',until:s.reset};
    if(s.day>=limits.day-(['analyst','brief'].includes(kind)?0:CAPS.reserve))return {reason:'limit-dzienny',until:s.dayStart+DAY};
    if(s.minute>=CAPS.rpm) {
      const first=query('SELECT min(ts) first FROM intel_premium_calls WHERE ts>?',t-60_000).first;
      return {reason:'limit-minutowy',until:first+60_000};
    }
    return null;
  }
  function atomic(fn) {
    db.exec('BEGIN IMMEDIATE');
    try{const result=fn();db.exec('COMMIT');return result;}
    catch(e){db.exec('ROLLBACK');throw e;}
  }
  function reserve(t,kind,amount,job) {
    return atomic(()=>{
      const blocked=check(t,kind,amount,job);
      if(blocked)return blocked;
      const {lastInsertRowid:id}=db.prepare('INSERT INTO intel_premium_calls(ts,kind,job,reserved) VALUES(?,?,?,?)')
        .run(t,kind,job||null,amount);
      return {id};
    });
  }
  const receive=(id,generation)=>db.prepare('UPDATE intel_premium_calls SET generation=? WHERE id=?').run(generation,id);
  function settle(id,{cost=null,usage={},status,stage,elapsed,diagnostic=null},t) {
    atomic(()=>{
      db.prepare(`UPDATE intel_premium_calls SET cost=?,elapsed=?,status=?,stage=?,input=?,output=?,
        reasoning=?,cached=?,diagnostic=?,settled_at=? WHERE id=?`).run(cost,elapsed,status,stage,
        usage.input??null,usage.output??null,usage.reasoning??null,usage.cached??null,diagnostic?JSON.stringify(diagnostic):null,cost===null?null:t,id);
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
  const publish=id=>db.prepare("UPDATE intel_premium_calls SET published=1 WHERE id=? AND status='ok'").run(id);
  const pending=t=>db.prepare(`SELECT id,generation FROM intel_premium_calls WHERE cost IS NULL AND generation IS NOT NULL
    AND ts<? AND coalesce(reconciled_at,0)<? ORDER BY ts LIMIT 2`).all(t-60_000,t-300_000);
  const touched=(id,t)=>db.prepare('UPDATE intel_premium_calls SET reconciled_at=? WHERE id=?').run(t,id);
  const prune=t=>db.prepare('UPDATE intel_premium_calls SET diagnostic=NULL WHERE ts<? AND diagnostic IS NOT NULL').run(t-14*DAY);

  function overview(t) {
    const s=totals(t);
    const rows=db.prepare(`SELECT id,ts,kind,cost,reserved,elapsed,status,stage,published,input,output,reasoning,cached,generation,diagnostic
      FROM intel_premium_calls WHERE ts>=? ORDER BY ts`).all(s.monthStart);
    const delays=rows.filter(x=>x.elapsed!=null).map(x=>x.elapsed).sort((a,b)=>a-b);
    const stats={attempts:rows.length,http:0,technical:0,schema:0,evidence:0,accepted:0,published:0,apiErrors:0,rejected:0,
      input:0,output:0,reasoning:0,cached:0,mean:0,median:0,p95:0,averageSuccess:0};
    const daily=new Map();
    const tasks={};
    let successCost=0, successSettled=0;
    for(const x of rows) {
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
      stats.rejected+=Number(!apiError&&http&&x.status!=='ok');
      for(const field of ['input','output','reasoning','cached'])stats[field]+=x[field]||0;
      if(x.status==='ok'){stats.accepted++;if(x.cost!==null){successSettled++;successCost+=x.cost;}}
    }
    const last=db.prepare(`SELECT ts FROM intel_premium_calls WHERE status='ok' ORDER BY ts DESC LIMIT 1`).get()?.ts??null;
    stats.mean=delays.length?Math.round(delays.reduce((a,b)=>a+b,0)/delays.length):0;
    stats.median=delays.length?(delays[Math.floor((delays.length-1)/2)]+delays[Math.floor(delays.length/2)])/2:0;
    stats.p95=delays[Math.ceil(delays.length*.95)-1]??0;
    stats.averageSuccess=successSettled?Math.round(successCost/successSettled):null;
    const history=rows.slice(-32).reverse().map(({diagnostic,...row})=>({...row,diagnostic:diagnostic?JSON.parse(diagnostic):null}));
    return {balance:s,stats,daily:[...daily.values()],tasks,last,history,limits,
      projected:Math.round(s.spent*(s.reset-s.monthStart)/Math.max(DAY,t-s.monthStart))};
  }
  return {meta,set,totals,check,reserve,settle,receive,reconcile,publish,pending,touched,prune,overview};
}
