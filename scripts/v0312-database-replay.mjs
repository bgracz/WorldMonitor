import {DatabaseSync} from 'node:sqlite';
import {basename, dirname} from 'node:path';
import {realpathSync, statSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {historyReader} from '../server/statistics/history.mjs';
import {correctedCalibrationVersion, calibrationWindows} from '../server/statistics/calibrated-discovery.mjs';
import {calibrationPeriod, replayCalibration} from '../server/statistics/calibration-history.mjs';
import {DAY} from '../server/statistics/policy.mjs';

const path = realpathSync(process.argv[2]);
if (!['/tmp/', '/workspace/'].some(root => path.startsWith(root)) || basename(dirname(path)) !== 'restore')
  throw new Error('Provide an authorized and isolated restore under /tmp or /workspace');
const asOf = Date.parse(process.argv[3]), limit = Number(process.argv[4] ?? 100);
if (!Number.isFinite(asOf) || !Number.isSafeInteger(limit) || limit < 1 || limit > 1000)
  throw new Error('Provide an ISO cutoff and a pair limit between 1 and 1000');

const stat = statSync(path);
const started = performance.now(), cpu = process.cpuUsage(), db = new DatabaseSync(path, {readOnly: true});
try {
  db.exec('PRAGMA query_only=ON; PRAGMA cache_size=-8192; PRAGMA busy_timeout=1000');
  const read = historyReader(db,{strictEvidence:true});
  const statuses = {};
  const buckets = Object.fromEntries(Object.keys(calibrationWindows).map(frequency => [frequency, []]));
  const count = (object, key) => { object[key] = (object[key] ?? 0) + 1; };
  const registry = db.prepare(`SELECT c.series,c.configuration,s.profile FROM si_catalog c LEFT JOIN si_state s USING(series)
    ORDER BY c.series`);
  for (const row of registry.iterate()) {
    const def = JSON.parse(row.configuration), profile = row.profile && JSON.parse(row.profile);
    const policy = calibrationWindows[def.frequency];
    if (!profile) { count(statuses, 'unprofiled'); continue; }
    if (!policy || def.calendar !== def.frequency || def.semantic === false) { count(statuses, 'unsupported-calendar'); continue; }
    if (!['READY','LIMITED'].includes(profile.status) || !Number.isFinite(profile.lastEnd) || !Number.isFinite(profile.first)) {
      count(statuses, profile.status); continue;
    }
    if (asOf - profile.lastEnd > def.freshDays * DAY) { count(statuses, 'stale'); continue; }
    if (profile.count < policy.training + policy.validation) { count(statuses, 'insufficient-observations'); continue; }
    buckets[def.frequency].push({def, profile});
    count(statuses, 'awaiting-pair-qualification');
  }
  let ordinal = 0;
  const reasons = {}, covered = new Set(), examples = [];
  for (const [frequency, eligible] of Object.entries(buckets)) {
    const step = calibrationPeriod[frequency], policy = calibrationWindows[frequency];
    for (let distance = 1; distance < eligible.length && ordinal < limit; distance++) {
      for (let i = 0; i + distance < eligible.length && ordinal < limit; i++) {
        const a = eligible[i], b = eligible[i + distance];
        if (a.def.target === b.def.target) continue;
        ordinal++;
        covered.add(a.def.id);
        covered.add(b.def.id);
        const end = Math.min(a.profile.lastEnd, b.profile.lastEnd);
        const overlap = Math.floor((end - Math.max(a.profile.first, b.profile.first)) / step);
        const total = Math.min(overlap, policy.max);
        const training = Math.max(policy.training, Math.floor(total * .46));
        const validation = total - training - policy.gap;
        const from = end - total * step, split = from + training * step;
        if (validation < policy.validation) { count(reasons, 'insufficient-overlap'); continue; }
        const descriptors = [a.def, b.def];
        const validationStart = split + policy.gap * step;
        const result = replayCalibration({frequency, from, training, validation, split, asOf, ordinal,
          train: descriptors.map(def => read(def, split, from)),
          holdout: descriptors.map(def => read(def, asOf, validationStart))});
        count(reasons, result.reason);
        if (examples.length < 10 && result.confirmation) examples.push({a: a.def.id, b: b.def.id,
          ordinal, frequency, status: result.status, reason: result.reason, n: result.confirmation.n,
          cycles: result.discovery.model.cycles.map(f => 1 / f), effect: result.confirmation.r, p: result.confirmation.p});
      }
    }
  }
  const elapsedMs = performance.now() - started, usage = process.cpuUsage(cpu);
  const integrity = db.prepare('PRAGMA quick_check').get().quick_check;
  if (integrity !== 'ok') throw new Error('Isolated SQLite quick_check failed');
  console.log(JSON.stringify({version: correctedCalibrationVersion, mode:'offline-replay', asOf, statuses, pairs: ordinal,
    covered: covered.size, reasons, examples, elapsedMs, cpuMicros: usage.user + usage.system,
    maxRssMiB: process.resourceUsage().maxRSS / 1024, sqliteBytes: stat.size,
    sqliteBytesAdded: statSync(path).size - stat.size, integrity}, null, 2));
} finally {
  db.close();
}
