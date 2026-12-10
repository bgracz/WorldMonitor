const parse=(value,fallback)=>{try{return JSON.parse(value)??fallback;}catch{return fallback;}};
const kindFor={event:'analysis',country:'country',pair:'connection',brief:'brief',analyst:'answer'};
const groupKey=/^[a-z0-9_-]{1,48}$/i;

export function makeCallResults(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS intel_call_results(
    call_id INTEGER NOT NULL, position INTEGER NOT NULL, scope TEXT NOT NULL, title TEXT NOT NULL,
    status TEXT NOT NULL, reason TEXT, document_id TEXT,
    PRIMARY KEY (call_id,position),
    FOREIGN KEY (call_id) REFERENCES intel_premium_calls(id) ON DELETE CASCADE
  );
  CREATE UNIQUE INDEX IF NOT EXISTS intel_call_document ON intel_call_results(document_id) WHERE document_id IS NOT NULL;`);
  const insert=db.prepare('INSERT OR IGNORE INTO intel_call_results VALUES(?,?,?,?,?,?,?)');
  const update=db.prepare('UPDATE intel_call_results SET status=?,reason=? WHERE call_id=? AND scope=?');
  const targets=db.prepare('SELECT scope,position FROM intel_call_results WHERE call_id=? ORDER BY position');
  const add=(id,items)=>items.forEach(({scope='',title},position)=>insert.run(id,position,scope,title,'pending',null,null));
  function settle(id,status,diagnostic) {
    const rejected=new Map((diagnostic?.groups||[]).map(x=>[x.group,x.code]));
    for(const entry of targets.all(id)) {
      const why=rejected.get(entry.scope);
      const accepted=!why&&['ok','częściowa'].includes(status);
      update.run(accepted?'accepted':'rejected',accepted?null:why||status,id,entry.scope);
    }
  }
  function publish(id,scope,document,title) {
    db.prepare(`UPDATE intel_call_results SET document_id=?,title=?,status='accepted',reason=NULL
      WHERE call_id=? AND scope=?`).run(document,title,id,scope);
  }
  function read(ids) {
    const result=new Map();
    if(!ids.length)return result;
    const documents=db.prepare("SELECT 1 FROM sqlite_master WHERE name='intel_document'").get();
    const available=documents?'d.id':'NULL';
    const join=documents?'LEFT JOIN intel_document d ON d.id=r.document_id':'';
    const rows=db.prepare(`SELECT r.*, ${available} available_document FROM intel_call_results r
      ${join} WHERE r.call_id IN (${ids.map(()=>'?').join(',')}) ORDER BY r.call_id,r.position`).all(...ids);
    for(const row of rows) {
      const entries=result.get(row.call_id)??[];
      entries.push({title:row.title,scope:row.scope,status:row.status,reason:row.reason,documentId:row.document_id,
        publication:row.available_document?'available':row.document_id?'expired':row.status==='unavailable'?'unknown':'none'});
      result.set(row.call_id,entries);
    }
    return result;
  }

  function backfill(model) {
    // Run after both the document store and the ledger have been initialized. Preserve exact IDs across retention.
    db.exec('BEGIN IMMEDIATE');
    try {
      const checkpoint=db.prepare("SELECT value FROM intel_premium_meta WHERE key='results-backfill-v023'").get();
      const last=Number(checkpoint?.value)||0;
      const end=db.prepare('SELECT coalesce(max(id),0) last FROM intel_premium_calls').get().last;
      if(last>=end){db.exec('COMMIT');return;}
      const linked=db.prepare('SELECT id,kind,scope,title,created,model,body FROM intel_document WHERE id=?');
      const group=db.prepare('SELECT title FROM intel_groups WHERE id=?');
      const job=db.prepare('SELECT kind,scope FROM intel_jobs WHERE id=?');
      const message=db.prepare('SELECT question FROM intel_messages WHERE id=?');
      const pair=db.prepare('SELECT basis FROM intel_connections WHERE id=?');
      const calls=db.prepare(`SELECT c.* FROM intel_premium_calls c WHERE c.id>? AND NOT EXISTS
        (SELECT 1 FROM intel_call_results r WHERE r.call_id=c.id) ORDER BY c.id`);
      for(const call of calls.iterate(last)) {
        const batch=call.groups_n>1;
        const keys=parse(call.group_keys,[]).filter(key=>typeof key==='string'&&groupKey.test(key)).slice(0,3);
        const info=call.job?job.get(call.job):null;
        const diagnostics=parse(call.diagnostic,{});
        const rejected=new Map((diagnostics.groups||[]).map(item=>[item.group,item.code]));
        const historicalGroup=/^event:[a-f0-9]{32}:([a-f0-9]{32})$/.exec(call.job||'')?.[1];
        const scopes=batch?keys:[info?.scope||keys[0]||historicalGroup||''];
        for(const [position,scope] of scopes.entries()) {
          const id=call.job?(batch?call.job+':'+scope:call.job):null;
          let possible=id&&call.published?linked.get(id):null;
          if(!possible&&!batch&&call.published&&call.kind==='event'&&keys.length===1&&call.job){
            const candidate=linked.get(call.job+':'+keys[0]);
            if(candidate?.scope===keys[0])possible=candidate;
          }
          const proven=possible&&possible.kind===kindFor[call.kind]&&possible.model===model&&possible.created>=call.ts&&
            (!batch||possible.scope===scope)&&!parse(possible.body,{}).cached?possible:null;
          const name=proven?.title||(call.kind==='event'&&scope?group.get(scope)?.title:null)||
            (call.kind==='pair'&&scope?pair.get(scope)?.basis:null)||
            (call.kind==='analyst'&&scope?message.get(scope)?.question:null)||
            (call.kind==='test'?'Test Connection':null);
          const why=rejected.get(scope);
          const status=proven?'accepted':why?'rejected':call.kind==='test'&&call.status==='ok'?'accepted':
            ['ok','częściowa'].includes(call.status)?(call.published?'unavailable':call.status==='ok'?'accepted':'unknown'):
            call.status==='pending'?'pending':'rejected';
          insert.run(call.id,position,scope,name??(scope&&call.kind==='country'?scope:''),status,
            why??(status==='rejected'?call.status:null),proven?.id??null);
        }
      }
      db.prepare(`INSERT INTO intel_premium_meta VALUES('results-backfill-v023',?)
        ON CONFLICT(key) DO UPDATE SET value=excluded.value`).run(String(end));
      db.exec('COMMIT');
    } catch(e){db.exec('ROLLBACK');throw e;}
  }
  return {add,settle,publish,read,backfill};
}
