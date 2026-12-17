import {installMonitor} from './monitor.mjs';
export const VERSION='kg-3';
export const DAY=86_400_000;
export const types=['LOCATED_IN','PART_OF','MENTIONED_IN','OBSERVED_FOR','RELATED_TO','PRECEDES','SAME_TOPIC',
  'EXPOSED_TO','DEPENDS_ON','SUPPORTS','CONTRADICTS','REVISES','STATISTICAL_ASSOCIATION'];
export const futureTypes=['CORRELATES_WITH','POSSIBLY_INFLUENCES','PREDICTS','MEDIATES','CAUSAL_HYPOTHESIS'];

export function migrate(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS kg_state(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS kg_sources(id TEXT PRIMARY KEY,label TEXT NOT NULL,url TEXT,kind TEXT NOT NULL,last_seen INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS kg_entities(
      id TEXT PRIMARY KEY,type TEXT NOT NULL,name TEXT NOT NULL,norm TEXT NOT NULL,country TEXT,region TEXT,
      namespace TEXT,external_id TEXT,lat REAL,lon REAL,first_seen INTEGER NOT NULL,last_seen INTEGER NOT NULL,
      confidence INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'active',merged_into TEXT REFERENCES kg_entities(id));
    CREATE INDEX IF NOT EXISTS kg_entity_name ON kg_entities(norm);
    CREATE INDEX IF NOT EXISTS kg_entity_country ON kg_entities(country,type);
    CREATE UNIQUE INDEX IF NOT EXISTS kg_external ON kg_entities(type,namespace,external_id) WHERE external_id IS NOT NULL AND merged_into IS NULL;
    CREATE TABLE IF NOT EXISTS kg_aliases(
      norm TEXT NOT NULL,entity TEXT NOT NULL REFERENCES kg_entities(id) ON DELETE CASCADE,label TEXT NOT NULL,
      source TEXT NOT NULL,reliability INTEGER NOT NULL,PRIMARY KEY(norm,entity));
    CREATE TABLE IF NOT EXISTS kg_evidence(
      id TEXT PRIMARY KEY,source TEXT NOT NULL REFERENCES kg_sources(id),origin TEXT NOT NULL,fingerprint TEXT NOT NULL,
      title TEXT NOT NULL,url TEXT,excerpt TEXT NOT NULL,kind TEXT NOT NULL,quality INTEGER NOT NULL,
      event_at INTEGER,measured_at INTEGER,published_at INTEGER,fetched_at INTEGER,available_at INTEGER,
      indexed_at INTEGER NOT NULL,precision TEXT NOT NULL,version TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS kg_evidence_origin ON kg_evidence(origin,fingerprint);
    CREATE TABLE IF NOT EXISTS kg_mentions(
      entity TEXT NOT NULL REFERENCES kg_entities(id) ON DELETE CASCADE,
      subject TEXT NOT NULL REFERENCES kg_entities(id) ON DELETE CASCADE,
      evidence TEXT NOT NULL REFERENCES kg_evidence(id),seen INTEGER NOT NULL,PRIMARY KEY(entity,subject));
    CREATE INDEX IF NOT EXISTS kg_mentions_subject ON kg_mentions(subject,entity);
    CREATE INDEX IF NOT EXISTS kg_mentions_recent ON kg_mentions(entity,seen DESC);
    CREATE TABLE IF NOT EXISTS kg_unresolved(
      id TEXT PRIMARY KEY,label TEXT NOT NULL,kind TEXT NOT NULL,reason TEXT NOT NULL,
      evidence TEXT REFERENCES kg_evidence(id) ON DELETE SET NULL,seen INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS kg_observations(
      id TEXT PRIMARY KEY REFERENCES kg_entities(id) ON DELETE CASCADE,target TEXT NOT NULL REFERENCES kg_entities(id),
      source TEXT NOT NULL REFERENCES kg_sources(id),metric TEXT NOT NULL,value REAL NOT NULL,unit TEXT NOT NULL,currency TEXT,
      frequency TEXT NOT NULL,period_start INTEGER NOT NULL,period_end INTEGER NOT NULL,fetched_at INTEGER,available_at INTEGER,
      indexed_at INTEGER NOT NULL,evidence TEXT NOT NULL REFERENCES kg_evidence(id),
      quality TEXT NOT NULL,version TEXT NOT NULL,current INTEGER NOT NULL DEFAULT 1,
      supersedes TEXT REFERENCES kg_observations(id) ON DELETE SET NULL);
    CREATE INDEX IF NOT EXISTS kg_series ON kg_observations(target,metric,source,period_start DESC,indexed_at DESC);
    CREATE INDEX IF NOT EXISTS kg_observation_age ON kg_observations(period_start);
    CREATE TABLE IF NOT EXISTS kg_relations(
      id TEXT PRIMARY KEY,a TEXT NOT NULL REFERENCES kg_entities(id) ON DELETE CASCADE,
      b TEXT NOT NULL REFERENCES kg_entities(id) ON DELETE CASCADE,type TEXT NOT NULL,symmetric INTEGER NOT NULL,
      first_seen INTEGER NOT NULL,updated INTEGER NOT NULL,valid_from INTEGER,valid_to INTEGER,
      status TEXT NOT NULL,quality INTEGER NOT NULL,reason TEXT NOT NULL,components TEXT NOT NULL,version TEXT NOT NULL,
      origin TEXT NOT NULL, CHECK(a<>b), CHECK(symmetric=0 OR a<b), UNIQUE(type,a,b));
    CREATE INDEX IF NOT EXISTS kg_edge_a ON kg_relations(a,quality DESC,updated DESC);
    CREATE INDEX IF NOT EXISTS kg_edge_b ON kg_relations(b,quality DESC,updated DESC);
    CREATE INDEX IF NOT EXISTS kg_edge_recent ON kg_relations(updated DESC);
    CREATE INDEX IF NOT EXISTS kg_edge_valid ON kg_relations(valid_to,status);
    CREATE TABLE IF NOT EXISTS kg_relation_evidence(
      relation TEXT NOT NULL REFERENCES kg_relations(id) ON DELETE CASCADE,
      evidence TEXT NOT NULL REFERENCES kg_evidence(id),polarity TEXT NOT NULL,
      PRIMARY KEY(relation,evidence,polarity));
    CREATE INDEX IF NOT EXISTS kg_evidence_links ON kg_relation_evidence(evidence);
    CREATE TABLE IF NOT EXISTS kg_revisions(
      relation TEXT NOT NULL REFERENCES kg_relations(id) ON DELETE CASCADE,updated INTEGER NOT NULL,
      status TEXT NOT NULL,quality INTEGER NOT NULL,components TEXT NOT NULL,version TEXT NOT NULL,
      PRIMARY KEY(relation,updated));
    CREATE TABLE IF NOT EXISTS kg_hypotheses(
      id TEXT PRIMARY KEY,cause TEXT NOT NULL REFERENCES kg_entities(id),effect TEXT NOT NULL REFERENCES kg_entities(id),
      direction TEXT,mechanism TEXT,created INTEGER NOT NULL,knowledge_cutoff INTEGER NOT NULL,
      window_start INTEGER,window_end INTEGER,expected_change TEXT,
      confirms TEXT,refutes TEXT,confounders TEXT,alternatives TEXT,required_sources TEXT,status TEXT NOT NULL,version TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS kg_hypothesis_reviews(
      hypothesis TEXT NOT NULL REFERENCES kg_hypotheses(id),evaluated_at INTEGER NOT NULL,
      available_cutoff INTEGER NOT NULL,status TEXT NOT NULL,evidence_ids TEXT NOT NULL,version TEXT NOT NULL,
      PRIMARY KEY(hypothesis,evaluated_at));
    CREATE TABLE IF NOT EXISTS kg_inbox(kind TEXT NOT NULL,source_row INTEGER NOT NULL, queued INTEGER NOT NULL,
      PRIMARY KEY(kind,source_row));
    CREATE INDEX IF NOT EXISTS kg_queue_order ON kg_inbox(queued,kind,source_row);
    CREATE TABLE IF NOT EXISTS kg_daily_metrics(day INTEGER PRIMARY KEY,processed INTEGER DEFAULT 0,
      added INTEGER DEFAULT 0,updated INTEGER DEFAULT 0,rejected INTEGER DEFAULT 0,contested INTEGER DEFAULT 0,
      elapsed_ms INTEGER DEFAULT 0,batches INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS kg_resource_metrics(hour INTEGER PRIMARY KEY,info TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS kg_daily_resources(day INTEGER PRIMARY KEY,info TEXT NOT NULL);
  `);
  installMonitor(db);
}


export function registerInputs(db) {
  db.exec(`
    CREATE INDEX IF NOT EXISTS kg_input_groups ON intel_groups(last);
    CREATE INDEX IF NOT EXISTS kg_input_quotes ON quotes(ts);
    CREATE INDEX IF NOT EXISTS kg_input_snapshots ON snapshots(layer,ts);
    CREATE INDEX IF NOT EXISTS kg_input_pairs ON intel_connections(created);
    DROP TRIGGER IF EXISTS kg_event_insert;
    DROP TRIGGER IF EXISTS kg_event_update;
    DROP TRIGGER IF EXISTS kg_group_insert;
    DROP TRIGGER IF EXISTS kg_group_update;
    DROP TRIGGER IF EXISTS kg_quote_insert;
    DROP TRIGGER IF EXISTS kg_quote_update;
    DROP TRIGGER IF EXISTS kg_snapshot_insert;
    DROP TRIGGER IF EXISTS kg_pair_insert;
    CREATE TRIGGER IF NOT EXISTS kg_event_insert AFTER INSERT ON events BEGIN
      INSERT INTO kg_inbox VALUES('event',new.rowid,new.fetched) ON CONFLICT(kind,source_row) DO UPDATE SET queued=excluded.queued;
    END;
    CREATE TRIGGER IF NOT EXISTS kg_event_update AFTER UPDATE OF title,ts,detail,country ON events
      WHEN old.title<>new.title OR old.ts<>new.ts OR old.detail<>new.detail OR old.country<>new.country BEGIN
      INSERT INTO kg_inbox VALUES('event',new.rowid,new.fetched) ON CONFLICT(kind,source_row) DO UPDATE SET queued=excluded.queued;
    END;
    CREATE TRIGGER IF NOT EXISTS kg_group_insert AFTER INSERT ON intel_groups BEGIN
      INSERT INTO kg_inbox VALUES('group',new.rowid,new.updated) ON CONFLICT(kind,source_row) DO UPDATE SET queued=excluded.queued;
    END;
    CREATE TRIGGER IF NOT EXISTS kg_group_update AFTER UPDATE OF revision ON intel_groups WHEN old.revision<>new.revision BEGIN
      INSERT INTO kg_inbox VALUES('group',new.rowid,new.updated) ON CONFLICT(kind,source_row) DO UPDATE SET queued=excluded.queued;
    END;
    CREATE TABLE IF NOT EXISTS kg_quote_pending(symbol TEXT,source TEXT,ts INTEGER,value REAL,fetched INTEGER);
    CREATE TRIGGER IF NOT EXISTS kg_quote_previous BEFORE UPDATE OF value ON quotes
      WHEN old.value<>new.value AND EXISTS(SELECT 1 FROM kg_inbox WHERE kind='quote' AND source_row=old.rowid) BEGIN
      INSERT INTO kg_quote_pending VALUES(old.symbol,old.source,old.ts,old.value,old.fetched);
      INSERT INTO kg_inbox VALUES('prior',last_insert_rowid(),old.fetched);
    END;
    CREATE TRIGGER IF NOT EXISTS kg_quote_insert AFTER INSERT ON quotes BEGIN
      INSERT INTO kg_inbox VALUES('quote',new.rowid,new.fetched) ON CONFLICT(kind,source_row) DO UPDATE SET queued=excluded.queued;
    END;
    CREATE TRIGGER IF NOT EXISTS kg_quote_update AFTER UPDATE OF value ON quotes WHEN old.value<>new.value BEGIN
      INSERT INTO kg_inbox VALUES('quote',new.rowid,new.fetched) ON CONFLICT(kind,source_row) DO UPDATE SET queued=excluded.queued;
    END;
    CREATE TRIGGER IF NOT EXISTS kg_snapshot_insert AFTER INSERT ON snapshots
      WHEN new.layer IN ('port-activity','chokepoints','flightdensity','population','pm25','temp') BEGIN
      INSERT INTO kg_inbox VALUES('snapshot',new.rowid,CAST(unixepoch('subsec')*1000 AS INTEGER)) ON CONFLICT(kind,source_row) DO UPDATE SET queued=excluded.queued;
    END;
    CREATE TRIGGER IF NOT EXISTS kg_ais_sample_insert AFTER INSERT ON snapshots
      WHEN new.layer='ais-area-sample' BEGIN
      INSERT INTO kg_inbox VALUES('snapshot',new.rowid,CAST(unixepoch('subsec')*1000 AS INTEGER)) ON CONFLICT(kind,source_row) DO UPDATE SET queued=excluded.queued;
    END;
    CREATE TRIGGER IF NOT EXISTS kg_pair_insert AFTER INSERT ON intel_connections BEGIN
      INSERT INTO kg_inbox VALUES('pair',new.rowid,new.created) ON CONFLICT(kind,source_row) DO UPDATE SET queued=excluded.queued;
    END;
  `);
}

export function state(db) {
  const get=db.prepare('SELECT value FROM kg_state WHERE key=?');
  const put=db.prepare('INSERT INTO kg_state VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
  return {get:(key,fallback=null)=>{const row=get.get(key);return row?JSON.parse(row.value):fallback;},
    set:(key,value)=>put.run(key,JSON.stringify(value))};
}

export function transaction(db,fn) {
  db.exec('BEGIN IMMEDIATE');
  try{const result=fn();db.exec('COMMIT');return result;}
  catch(e){db.exec('ROLLBACK');throw e;}
}
