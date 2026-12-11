import { retention as dataRetention } from '../knowledge/resources.mjs';
import { createHash } from 'node:crypto';
import { redact } from './router.mjs';

export const DAY=86_400_000, HOUR=3_600_000;
export const hash=(s)=>createHash('sha256').update(s).digest('hex').slice(0,32);
export const encode=JSON.stringify;
export const decode=(s,fallback=null)=>{try{return JSON.parse(s);}catch{return fallback;}};
export const defaultSettings={active:true,profile:'BALANCED',
  watches:[],regions:[],muted:[],alertLevel:3,interval:0};
const sets=(x,check,max)=>Array.isArray(x)?[...new Set(x.filter(v=>typeof v==='string'&&check(v)))].slice(0,max):[];
export function cleanSettings(x) {
  return {active:x.active!==false,profile:['ECO','BALANCED','INTENSIVE'].includes(x.profile)?x.profile:'BALANCED',
    watches:sets(x.watches,v=>/^[A-Z]{2}$/.test(v),12),regions:sets(x.regions,v=>['Africa','Americas','Asia','Europe','Oceania'].includes(v),5),
    muted:sets(x.muted,v=>/^[a-z]{2,20}$/.test(v),24),
    alertLevel:[2,3,4].includes(x.alertLevel)?x.alertLevel:3,interval:[15,30,60,120].includes(x.interval)?x.interval:0};
}
export function initIntelligence(db) {
  db.exec(`BEGIN;
    CREATE TABLE IF NOT EXISTS intel_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS intel_groups(id TEXT PRIMARY KEY, title TEXT NOT NULL,cat TEXT NOT NULL,country TEXT NOT NULL,region TEXT NOT NULL,
      first INTEGER NOT NULL,last INTEGER NOT NULL,updated INTEGER NOT NULL,score INTEGER NOT NULL,level INTEGER NOT NULL,
      rationale TEXT NOT NULL,verification TEXT NOT NULL,evidence TEXT NOT NULL,revision TEXT NOT NULL,
      articles INTEGER NOT NULL,independent INTEGER NOT NULL,event_key TEXT NOT NULL,lat REAL,lon REAL);
    CREATE INDEX IF NOT EXISTS intel_group_category_time ON intel_groups(cat,last DESC);
    CREATE INDEX IF NOT EXISTS intel_group_rank ON intel_groups(level DESC,last DESC);
    CREATE INDEX IF NOT EXISTS intel_group_country ON intel_groups(country,last DESC);
    CREATE INDEX IF NOT EXISTS intel_group_region ON intel_groups(region,last DESC);
    CREATE TABLE IF NOT EXISTS intel_members(event_key TEXT PRIMARY KEY,group_id TEXT NOT NULL,stamp INTEGER NOT NULL,
      FOREIGN KEY(group_id) REFERENCES intel_groups(id) ON DELETE CASCADE);
    CREATE INDEX IF NOT EXISTS intel_members_group ON intel_members(group_id,event_key);
    CREATE TABLE IF NOT EXISTS intel_terms(term TEXT,group_id TEXT,PRIMARY KEY(term,group_id),
      FOREIGN KEY(group_id) REFERENCES intel_groups(id) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS intel_changes(group_id TEXT,revision TEXT,ts INTEGER,body TEXT NOT NULL,PRIMARY KEY(group_id,revision),
      FOREIGN KEY(group_id) REFERENCES intel_groups(id) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS intel_document(id TEXT PRIMARY KEY,kind TEXT NOT NULL,scope TEXT NOT NULL,title TEXT NOT NULL,
      cat TEXT NOT NULL,country TEXT NOT NULL,created INTEGER NOT NULL,period_start INTEGER NOT NULL,period_end INTEGER NOT NULL,
      model TEXT NOT NULL,body TEXT NOT NULL,search TEXT NOT NULL,elapsed INTEGER NOT NULL,cache_key TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS intel_document_scope ON intel_document(kind,scope,created DESC);
    CREATE INDEX IF NOT EXISTS intel_document_created ON intel_document(created DESC);
    CREATE INDEX IF NOT EXISTS intel_document_feed ON intel_document(model,created DESC,id DESC);
    CREATE INDEX IF NOT EXISTS intel_document_kind_created ON intel_document(kind,created DESC,id DESC);
    CREATE INDEX IF NOT EXISTS intel_document_cache ON intel_document(cache_key,created DESC);
    CREATE VIRTUAL TABLE IF NOT EXISTS intel_fts USING fts5(title,search,content='intel_document',content_rowid='rowid',tokenize='unicode61 remove_diacritics 2');
    CREATE TRIGGER IF NOT EXISTS intel_fts_insert AFTER INSERT ON intel_document BEGIN
      INSERT INTO intel_fts(rowid,title,search) VALUES(new.rowid,new.title,new.search); END;
    CREATE TRIGGER IF NOT EXISTS intel_fts_delete AFTER DELETE ON intel_document BEGIN
      INSERT INTO intel_fts(intel_fts,rowid,title,search) VALUES('delete',old.rowid,old.title,old.search); END;
    CREATE TABLE IF NOT EXISTS intel_connections(id TEXT PRIMARY KEY,a TEXT NOT NULL,b TEXT NOT NULL,created INTEGER NOT NULL,
      basis TEXT NOT NULL,body TEXT NOT NULL,certainty TEXT NOT NULL,
      FOREIGN KEY(a) REFERENCES intel_groups(id) ON DELETE CASCADE,FOREIGN KEY(b) REFERENCES intel_groups(id) ON DELETE CASCADE);
    CREATE INDEX IF NOT EXISTS intel_connections_created ON intel_connections(created DESC);
    CREATE TABLE IF NOT EXISTS intel_alerts(id TEXT PRIMARY KEY,group_id TEXT,cat TEXT NOT NULL,country TEXT NOT NULL,
      created INTEGER NOT NULL,updated INTEGER NOT NULL,seen INTEGER NOT NULL,archived INTEGER NOT NULL DEFAULT 0,
      level INTEGER NOT NULL,body TEXT NOT NULL,revision TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS intel_alerts_updated ON intel_alerts(updated DESC);
    CREATE TABLE IF NOT EXISTS intel_jobs(id TEXT PRIMARY KEY,kind TEXT NOT NULL,scope TEXT NOT NULL,priority INTEGER NOT NULL,
      created INTEGER NOT NULL,due INTEGER NOT NULL,state TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,
      started INTEGER,finished INTEGER,error TEXT,payload TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS intel_jobs_pick ON intel_jobs(state,priority DESC,due);
    CREATE TABLE IF NOT EXISTS intel_usage(provider TEXT,model TEXT,day TEXT,calls INTEGER,input INTEGER,output INTEGER,errors INTEGER,
      PRIMARY KEY(provider,model,day));
    CREATE TABLE IF NOT EXISTS intel_calls(provider TEXT,ts INTEGER,model TEXT,result TEXT,elapsed INTEGER,PRIMARY KEY(provider,ts));
    CREATE TABLE IF NOT EXISTS intel_daily(day INTEGER PRIMARY KEY,processed INTEGER DEFAULT 0,merged INTEGER DEFAULT 0,
      analyses INTEGER DEFAULT 0,briefs INTEGER DEFAULT 0,alerts INTEGER DEFAULT 0,connections INTEGER DEFAULT 0,
      failures INTEGER DEFAULT 0,deferred INTEGER DEFAULT 0,cache INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS intel_threads(id TEXT PRIMARY KEY,created INTEGER NOT NULL,title TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS intel_messages(id TEXT PRIMARY KEY,thread TEXT NOT NULL,created INTEGER NOT NULL,
      question TEXT NOT NULL,doc TEXT,FOREIGN KEY(thread) REFERENCES intel_threads(id) ON DELETE CASCADE);
    CREATE INDEX IF NOT EXISTS intel_messages_thread ON intel_messages(thread,created);
    CREATE TABLE IF NOT EXISTS intel_feedback(doc TEXT PRIMARY KEY, value TEXT NOT NULL,updated INTEGER NOT NULL,model TEXT NOT NULL,kind TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS intel_selection(scope TEXT PRIMARY KEY,touched INTEGER NOT NULL,
      reason TEXT NOT NULL,score INTEGER NOT NULL,factors TEXT NOT NULL,accepted TEXT,attempted TEXT,attempted_at INTEGER);
    CREATE INDEX IF NOT EXISTS intel_selection_recent ON intel_selection(touched DESC);
    CREATE TABLE IF NOT EXISTS intel_screen_daily(day INTEGER PRIMARY KEY,candidates INTEGER NOT NULL,unchanged INTEGER NOT NULL);
    COMMIT;`);
  const meta=db.prepare('SELECT value FROM intel_meta WHERE key=?');
  const putMeta=db.prepare('INSERT OR REPLACE INTO intel_meta VALUES(?,?)');
  const metadata=(key,fallback)=>decode(meta.get(key)?.value,fallback);
  const setMeta=(key,value)=>putMeta.run(key,encode(value));
  const stats=(key,amount=1,t=Date.now())=>{
    if (!['processed','merged','analyses','briefs','alerts','connections','failures','deferred','cache'].includes(key)) throw Error('metric');
    db.prepare(`INSERT INTO intel_daily(day,${key}) VALUES(?,?) ON CONFLICT(day) DO UPDATE SET ${key}=${key}+excluded.${key}`).run(Math.floor(t/DAY),amount);
  };
  const transaction=(fn)=>{
    db.exec('BEGIN IMMEDIATE');
    try {const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}
  };
  const settings=()=>cleanSettings({...defaultSettings,...metadata('settings',{})});
  const groupRow=(row)=>row?{...row,evidence:decode(row.evidence,[])}:null;
  const group=(id)=>groupRow(db.prepare('SELECT * FROM intel_groups WHERE id=?').get(id));
  const groups=({since=Date.now()-3*DAY,until=Date.now(),limit=30,country='',region='',cat='',priority=0}={})=>
    db.prepare(`SELECT * FROM intel_groups WHERE last>=? AND first<=? AND level>=?
     AND (?='' OR country=?) AND (?='' OR region=?) AND (?='' OR cat=?)
     ORDER BY score DESC,last DESC LIMIT ?`).all(since,until,priority,country,country,region,region,cat,cat,limit).map(groupRow);
  function documents({kind='',scope='',country='',cat='',query='',limit=35,before=Date.now()+1}={}) {
    const terms=String(query).normalize('NFKC').match(/[\p{L}\p{N}]+/gu)?.slice(0,8)||[];
    const fts=terms.map(t=>'"'+t+'"*').join(' OR ');
    return db.prepare(`SELECT * FROM intel_document WHERE created<?
      AND (?='' OR kind=?) AND (?='' OR scope=?) AND (?='' OR country=?) AND (?='' OR cat=?)
      ${fts?' AND rowid IN (SELECT rowid FROM intel_fts WHERE intel_fts MATCH ?)':''}
      ORDER BY created DESC LIMIT ?`).all(before,kind,kind,scope,scope,country,country,cat,cat,...(fts?[fts]:[]),limit)
      .map(row=>({...row,body:decode(row.body,{})}));
  }
  function putDocument({id,kind,scope,title,cat='',country='',created=Date.now(),start,end,model='rules',body,elapsed=0,cacheKey=''}) {
    const search=redact([body.summary,...(body.evidence||[]).map(x=>x.title),...(body.interpretation||[]).map(x=>x.text)].join(' ')).slice(0,4500);
    db.prepare('INSERT OR IGNORE INTO intel_document VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(id,kind,scope,title,cat,country,created,start,end,model,encode(body),search,elapsed,cacheKey);
  }
  function enqueue({id,kind,scope='',priority=10,due=Date.now(),payload={},now=Date.now()}) {
    if (db.prepare("SELECT count(*) n FROM intel_jobs WHERE state IN ('waiting','running')").get().n>=160) return false;
    return db.prepare("INSERT OR IGNORE INTO intel_jobs(id,kind,scope,priority,created,due,state,payload) VALUES(?,?,?,?,?,?,'waiting',?)")
      .run(id,kind,scope,priority,now,due,encode(payload)).changes>0;
  }
  const claim=(now,active)=>transaction(()=>{
    const j=db.prepare(`SELECT * FROM intel_jobs WHERE state='waiting' AND due<=? AND (?=1 OR json_extract(payload,'$.manual')=1)
      ORDER BY priority DESC,due,created LIMIT 1`).get(now,active?1:0);
    if (!j) return null;
    db.prepare("UPDATE intel_jobs SET state='running',started=?,attempts=attempts+1 WHERE id=?").run(now,j.id);
    return {...j,payload:decode(j.payload,{})};
  });
  const complete=(id,error,now)=>db.prepare("UPDATE intel_jobs SET state=?,finished=?,error=? WHERE id=?")
    .run(error?'failed':'done',now,error||null,id);
  const defer=(id,reason,due)=>db.prepare("UPDATE intel_jobs SET state='waiting',due=?,started=NULL,error=?,attempts=max(0,attempts-1) WHERE id=?")
    .run(due,reason,id);
  const skip=(id,reason,now)=>db.prepare("UPDATE intel_jobs SET state='skipped',finished=?,error=? WHERE id=?").run(now,reason,id);
  function prune(now,retention) {
    transaction(()=>{
      db.prepare("DELETE FROM intel_jobs WHERE state IN ('done','failed','skipped') AND finished<?").run(now-dataRetention.diagnostics*DAY);
      db.prepare("UPDATE intel_jobs SET state='skipped',finished=?,error='zadanie przeterminowane' WHERE state='waiting' AND created<?").run(now,now-DAY);
      db.prepare('DELETE FROM intel_selection WHERE touched<?').run(now-dataRetention.events*DAY);
      db.prepare('DELETE FROM intel_screen_daily WHERE day<?').run(Math.floor((now-400*DAY)/DAY));
      db.prepare("DELETE FROM intel_document WHERE (kind='brief' AND created<?) OR (kind!='brief' AND created<?)").run(now-dataRetention.briefings*DAY,now-retention*DAY);
      db.prepare('DELETE FROM intel_groups WHERE last<?').run(now-dataRetention.events*DAY);
      db.prepare('DELETE FROM intel_changes WHERE ts<?').run(now-dataRetention.events*DAY);
      db.prepare('DELETE FROM intel_alerts WHERE updated<?').run(now-dataRetention.events*DAY);
      db.prepare(`DELETE FROM intel_threads WHERE created<? AND NOT EXISTS
        (SELECT 1 FROM intel_messages m WHERE m.thread=intel_threads.id AND m.created>=?)`)
        .run(now-retention*DAY,now-retention*DAY);
      db.prepare('DELETE FROM intel_calls WHERE ts<?').run(now-dataRetention.diagnostics*DAY);
      db.prepare('DELETE FROM intel_usage WHERE day<?').run(new Date(now-400*DAY).toISOString().slice(0,10));
      db.prepare('DELETE FROM intel_daily WHERE day<?').run(Math.floor((now-400*DAY)/DAY));
      db.exec(`DELETE FROM intel_connections WHERE id IN (SELECT id FROM intel_connections ORDER BY created DESC LIMIT -1 OFFSET ${dataRetention.legacyRelations});
        DELETE FROM intel_groups WHERE id IN (SELECT id FROM intel_groups ORDER BY last DESC LIMIT -1 OFFSET ${dataRetention.groups});
        DELETE FROM intel_document WHERE kind!='brief' AND id IN (SELECT id FROM intel_document WHERE kind!='brief' ORDER BY created DESC LIMIT -1 OFFSET ${dataRetention.documentLimit})`);
    });
  }
  return {db,metadata,setMeta,stats,transaction,settings,group,groups,documents,putDocument,enqueue,claim,complete,defer,skip,prune};
}
