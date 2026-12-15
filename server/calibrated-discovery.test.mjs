import {test} from 'node:test';
import assert from 'node:assert/strict';
import {twoSidedCorrelationP, lifetimeAlpha, exploreCalibrated, confirmCalibrated} from './statistics/calibrated-discovery.mjs';

// scipy.stats.t.sf(abs(r)*sqrt(df/((1-r)*(1+r))), df)*2
const reference = [
  [0, 24, 1], [.2, 24, .327286881279785], [-.5, 28, .004899933667068085],
  [.8, 48, 3.180289855010639e-12], [.9, 140, 2.431619216921058e-52], [.98, 180, 3.757880337141532e-128],
  [.2, 60, .1191040085356449], [.7, 30, 8.22301025837388e-6], [.3, 40, .05357344566943396]
];

test('continuous tails agree with independent SciPy Student distribution', () => {
  for (const [r, df, want] of reference) assert.ok(Math.abs(twoSidedCorrelationP(r, df) / want - 1) < 1e-10);
  assert.equal(twoSidedCorrelationP(Infinity, 24), null);
  assert.equal(twoSidedCorrelationP(.5, 0), null);
});

test('dyadic lifetime allocation telescopes and retains attainable thresholds', () => {
  for (let j = 0; j < 52; j++) {
    assert.equal(lifetimeAlpha(2 ** j), lifetimeAlpha(2 ** (j + 1) - 1));
    assert.ok(Math.abs(2 ** j * lifetimeAlpha(2 ** j) - .05 * (1 / (j + 1) - 1 / (j + 2))) < 1e-16);
  }
  assert.ok(twoSidedCorrelationP(.8, 48) < lifetimeAlpha(2049));
  assert.equal(lifetimeAlpha(0), 0);
});

function generator(seed) {
  function uniform() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return ((seed >>> 0) + .5) / 2 ** 32;
  }
  return () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
}

test('training selects a fractional cycle and freezes the lag before confirmation', () => {
  const rand = generator(0x12d51bd3);
  const x = Array.from({length: 400}, rand), y = x.map((_, i) => -.86 * (x[i - 1] ?? 0) + .5 * rand());
  for (let i = 0; i < x.length; i++) {
    const phase = i * 2 * Math.PI / 11.6;
    x[i] += 4 * Math.sin(phase);
    y[i] += 5 * Math.cos(phase);
  }
  const fitted = exploreCalibrated({x:x.slice(0, 180), y:y.slice(0, 180)});
  assert.equal(fitted.status, 'DISCOVERED');
  assert.equal(fitted.selected.lag, 1);
  assert.ok(fitted.model.cycles.some(f => Math.abs(1 / f - 11.6) < .15));
  const saved = JSON.stringify(fitted);
  const holdout = {x:x.slice(188), y:y.slice(188), ordinal: 8192};
  assert.equal(confirmCalibrated(fitted, holdout).status, 'VALIDATED');
  assert.notEqual(confirmCalibrated(fitted, {...holdout, y:holdout.y.map(() => rand())}).status, 'VALIDATED');
  assert.equal(JSON.stringify(fitted), saved);
  holdout.y[3] = null;
  assert.equal(confirmCalibrated(fitted, holdout).reason, 'irregular-or-missing-period');
});

test('a known common factor is not published as a residual effect', () => {
  const rand = generator(87), factor = Array.from({length: 190}, rand);
  const x = factor.map(f => 6 * f + rand()), y = factor.map(f => -6 * f + rand());
  assert.equal(exploreCalibrated({x,y,factors:[factor]}).reason, 'weak-exploratory-effect');
  assert.equal(exploreCalibrated({x,y,frequency:'monthly'}).reason, 'unsupported-frequency');
});

test('point-in-time replay refuses gaps, overlap and late revisions rather than filling them', async () => {
  const {replayCalibration} = await import('./statistics/calibration-history.mjs');
  const day = 86_400_000, from = 20_000 * day, split = from + 90 * day, start = split + 8 * day, end = start + 80 * day;
  const rand = generator(333);
  const batch = (at, count) => {
    const x = Array.from({length: count}, rand);
    return [x, x.map(v => v + .25 * rand())].map((values, series) => values.map((value, i) => ({
      period_start: at + i * day, period_end: at + (i + 1) * day, indexed_at: at + (i + 1) * day,
      evidence: 'e:' + series + ':' + (at + i * day), value
    })));
  };
  const train = batch(from, 90), holdout = batch(start, 80);
  const args = {frequency:'daily', train, holdout, from, split, asOf:end, training:90, validation:80, ordinal: 2049};
  const result = replayCalibration(args);
  assert.equal(result.status, 'VALIDATED');
  assert.equal(result.evidence.training[0].length, 90);
  assert.equal(result.evidence.validation[0].length, 80);
  assert.equal(replayCalibration({...args,asOf:end - 1}).status, 'VALIDATION_PENDING');
  holdout[0][31].indexed_at = end + 1;
  assert.equal(replayCalibration(args).reason, 'validation-period-gap-or-revision');
  train[0].push(train[0][0]);
  assert.equal(replayCalibration(args).reason, 'training-period-gap-or-revision');
});

test('fixed local spectral windows veto a co-movement across changing shared frequencies', () => {
  const rand = generator(1820851810), x = [], y = [];
  const frequencies = [.05452132647391409, .37872040168615057, .17, .12];
  let phase = .2513471772759603;
  for (let i = 0; i < 420; i++) {
    phase += 2 * Math.PI * frequencies[Math.floor(i / 37) % frequencies.length];
    const cycle = 3 * Math.sin(phase);
    x.push(cycle + rand());
    y.push(cycle + rand());
  }
  const train = {x:x.slice(0, 190), y:y.slice(0, 190)};
  const frozen = exploreCalibrated({...train, localGuard:true});
  const validation = {x:x.slice(198), y:y.slice(198), ordinal:1};
  assert.equal(confirmCalibrated(exploreCalibrated(train), validation).status, 'VALIDATED');
  assert.equal(confirmCalibrated(frozen, validation).reason, 'local-spectral-structure');
});
