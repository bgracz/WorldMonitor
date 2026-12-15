import {performance} from 'node:perf_hooks';
import {calibrationWindows, confirmCalibrated, exploreCalibrated} from '../server/statistics/calibrated-discovery.mjs';

function random(seed) {
  function uniform() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return ((seed >>> 0) + .5) / 2 ** 32;
  }
  return {uniform, normal: () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform())};
}

const modes = {
  white: {}, ar: {ar: .55}, strongAR: {ar: .89}, walks: {ar: 1}, trend: {trend: true},
  mixedSeason: {cycles: 3}, fractionalSeason: {cycles: 1}, varyingSeason: {cycles: 2, drift: true},
  regimeSeason: {cycles: 2, regime: true}, trendSeason: {cycles: 2, trend: true},
  knownFactor: {factor: true, adjust: true}, hiddenFactor: {factor: true},
  positive: {rho: .82}, negative: {rho: -.82}, lagged: {rho: .82, lag: 1},
  moderate: {rho: .50}, weak: {rho: .25}, phasedOut: {rho: .82, vanishes: true},
  changeSign: {rho: .82, flip: true}, heteroskedastic: {variance: true},
  outliers: {outliers: true}, missing: {missing: true, rho: .82}, duplicates: {invalid: true, rho: .82},
  dailyShort: {rho: .82, short: true}, weeklyStrong: {rho: .82, weekly: true},
  strongAfterSeasons: {rho: .82, cycles: 2}
};

function create(seed, mode) {
  const {uniform, normal} = random(seed), n = mode.weekly ? 104 : mode.short ? 128 : 420;
  const frequency = mode.weekly ? 'weekly' : 'daily';
  const policy = calibrationWindows[frequency], training = mode.weekly ? 54 : mode.short ? 72 : 190;
  const start = training + policy.gap;
  const factor = [], x = [], y = [];
  const frequencies = [4.1 + 6 * uniform(), 12 + 14 * uniform(), 29 + 16 * uniform()];
  const shifts = frequencies.map(() => uniform() * 1.5);
  for (let i = 0; i < n; i++) {
    factor.push(normal());
    const blend = mode.rho && (i < start || !mode.vanishes) ? mode.rho * (mode.flip && i >= start ? -1 : 1) : 0;
    const innovation = normal();
    const adjusted = blend * (mode.lag ? x[i - mode.lag] ?? 0 : innovation) + Math.sqrt(1 - blend ** 2) * normal();
    x.push(innovation + (mode.ar ?? 0) * (x[i - 1] ?? 0));
    y.push(adjusted + (mode.ar ?? 0) * (y[i - 1] ?? 0));
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < (mode.cycles ?? 0); j++) {
      const t = i / n, amp = (5 - j) * (mode.drift ? 1 + .6 * Math.sin(2 * Math.PI * t) : 1);
      const phase = 2 * Math.PI * i / frequencies[j] + (mode.drift ? 3 * t * t : 0) +
        (mode.regime && i >= start ? 1.6 : 0);
      x[i] += amp * Math.sin(phase);
      y[i] += amp * Math.sin(phase + shifts[j]);
    }
    if (mode.trend) { x[i] += .2 * i; y[i] += .35 * i; }
    if (mode.factor) { x[i] += 2.5 * factor[i]; y[i] += 2.5 * factor[i]; }
    if (mode.variance && i >= .75 * n) { x[i] *= 3; y[i] *= 3; }
    if (mode.outliers && i % 97 === 21) { x[i] += 12; y[i] += 12; }
  }
  if (mode.missing) y[start + 3] = null;
  if (mode.invalid) x.push(x.at(-1));
  const packet = (from, to) => ({x: x.slice(from, to), y: y.slice(from, to), frequency,
    factors: mode.adjust ? [factor.slice(from, to)] : []});
  return {train: packet(0, training), validation: packet(start)};
}

function run(seed, mode, ordinal) {
  const {train, validation} = create(seed, mode);
  const exploration = exploreCalibrated({...train, localGuard: suite === 'holdout-3' ? 'corrected' : suite === 'holdout-2'});
  const confirmation = confirmCalibrated(exploration, {...validation, ordinal});
  return {confirmation, lag: exploration.selected?.lag, sign: Math.sign(exploration.selected?.r ?? 0)};
}

function wilson(success, n) {
  const p = success / n, z = 1.959963984540054, scale = 1 + z * z / n;
  const center = (p + z * z / (2 * n)) / scale;
  const radius = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / scale;
  return [Math.max(0, center - radius), Math.min(1, center + radius)];
}

const suite = process.argv[2] ?? 'design';
if (!['design', 'holdout', 'holdout-2', 'holdout-3'].includes(suite)) throw new Error('Unknown calibration suite');
const repetitions = Number(process.argv[3] ?? (suite === 'design' ? 32 : 256));
if (!Number.isSafeInteger(repetitions) || repetitions < 1 || repetitions > 1024) throw new RangeError('1..1024 replications');
const seedBase = {design: 0x251a7b3d, holdout: 0x74eb10f1, 'holdout-2': 0x3da1c59b, 'holdout-3': 0xbbf306c9}[suite];
const seed = (i, j) => (seedBase + Math.imul(i + 1, 0x9e3779b9) + Math.imul(j + 1, 0x85ebca6b)) >>> 0;
const started = performance.now(), cpu = process.cpuUsage();
const scenarios = {};
for (const [j, [name, mode]] of Object.entries(modes).entries()) {
  let accepted = 0, correctLag = 0, correctDirection = 0;
  const diagnosis = {};
  for (let i = 0; i < repetitions; i++) {
    const {confirmation, lag, sign} = run(seed(i, j), mode, mode.rho ? 2049 : 1);
    diagnosis[confirmation.reason] = (diagnosis[confirmation.reason] ?? 0) + 1;
    if (confirmation.status !== 'VALIDATED') continue;
    accepted++;
    correctLag += Number(lag === (mode.lag ?? 0));
    correctDirection += Number(sign === Math.sign(mode.rho ?? 0));
  }
  scenarios[name] = {accepted, wilson95: wilson(accepted, repetitions), correctLag, correctDirection, diagnosis};
}
// Complete streams, including cheap screening of every pair. A block of true
// and null cases is interspersed with the early tests and again after test 2048.
const streams = [];
const streamRuns = suite === 'design' ? 2 : suite === 'holdout' ? 64 : 0;
for (let i = 0; i < streamRuns; i++) {
  let falseNull = 0, falseMixed = 0, trueMixed = 0, lateTrue = 0;
  for (let k = 1; k <= 2056; k++) {
    const common = {weekly: true, ...(k % 3 === 0 ? {ar: .62} : k % 3 === 1 ? {cycles: 1} : {})};
    const {confirmation} = run(seed(i + 167, k + 41), common, 2 * k - 1);
    if (confirmation.status === 'VALIDATED') { falseNull++; falseMixed++; }
    if (k % 64 === 0 || k >= 2049) {
      // Assign mixed positives their own slot. Null runs legitimately leave it unused.
      const positive = run(seed(i + 407, k + 13), modes.positive, 2 * k);
      trueMixed += Number(positive.confirmation.status === 'VALIDATED');
      lateTrue += Number(k >= 2049 && positive.confirmation.status === 'VALIDATED');
    }
  }
  streams.push({falseNull, falseMixed, trueMixed, lateTrue});
}
const fwer = streams.filter(r => r.falseNull > 0).length;
const mixedFdr = streamRuns ? streams.reduce((sum, r) => sum + r.falseMixed / Math.max(1, r.falseMixed + r.trueMixed), 0) / streamRuns : null;
const elapsed = (performance.now() - started) / 1000, usage = process.cpuUsage(cpu);
console.log(JSON.stringify({suite, repetitions, scenarios, streams: {count: streamRuns, nulls: 2056, effects: 40,
  fwer, fwerWilson95: streamRuns ? wilson(fwer, streamRuns) : null, mixedFdr, lateTrue: streams.reduce((sum, r) => sum + r.lateTrue, 0)},
  elapsed, cpuSeconds: (usage.user + usage.system) / 1e6, maxRssMiB: process.resourceUsage().maxRSS / 1024}, null, 2));
