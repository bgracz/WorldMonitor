export function migrateStatistics(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS si_state(
      series TEXT PRIMARY KEY, target TEXT NOT NULL, stamp INTEGER NOT NULL,
      revision TEXT, configuration TEXT NOT NULL, profile TEXT NOT NULL, result TEXT);
    CREATE TABLE IF NOT EXISTS si_signals(
      id TEXT PRIMARY KEY, series TEXT NOT NULL REFERENCES si_state(series),
      evidence TEXT NOT NULL REFERENCES kg_evidence(id) ON DELETE CASCADE,
      period INTEGER NOT NULL, observed INTEGER NOT NULL, expires INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('active','expired','superseded')),
      method TEXT NOT NULL, detail TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS si_signal_recent ON si_signals(observed DESC,id);
    CREATE INDEX IF NOT EXISTS si_signal_period ON si_signals(series,period,status);
  `);
}
