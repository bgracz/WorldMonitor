import {performance} from 'node:perf_hooks';
import {confirmCalibrated, exploreCalibrated} from '../server/statistics/calibrated-discovery.mjs';

// Stress continuous tails when every earlier candidate was already selected.
// An independent null holdout is generated even when training had a real effect.
let seed = 0x327aed58;
function uniform() {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return ((seed >>> 0) + .5) / 2 ** 32;
}
const draw = () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
const values = (n, rho = 0) => {
  const x = Array.from({length: n}, draw);
  return {x, y: x.map(value => rho * value + Math.sqrt(1 - rho * rho) * draw())};
};
const started = performance.now(), cpu = process.cpuUsage();
const repetitions = 64, nullsPerRun = 2048;
let computed = 0, accepted = 0, runsWithFalsePositive = 0, lateStrong = 0;
for (let run = 0; run < repetitions; run++) {
  const frozen = exploreCalibrated({...values(52, .9), frequency: 'weekly'});
  if (frozen.status !== 'DISCOVERED') throw new Error('Expected training-selected effect');
  let falsePositive = false;
  for (let ordinal = 1; ordinal <= nullsPerRun; ordinal++) {
    const test = confirmCalibrated(frozen, {...values(48), ordinal});
    computed += Number(Number.isFinite(test.p));
    if (test.status === 'VALIDATED') {
      falsePositive = true;
      accepted++;
    }
  }
  runsWithFalsePositive += Number(falsePositive);
  const test = confirmCalibrated(frozen, {...values(48, .9), ordinal: nullsPerRun + 1});
  lateStrong += Number(test.status === 'VALIDATED');
}
const usage = process.cpuUsage(cpu);
console.log(JSON.stringify({repetitions, nullsPerRun, computed, accepted, runsWithFalsePositive, lateStrong,
  elapsed: (performance.now() - started) / 1000, cpuSeconds: (usage.user + usage.system) / 1e6,
  maxRssMiB: process.resourceUsage().maxRSS / 1024}, null, 2));
