import {performance} from 'node:perf_hooks';
import {confirmCalibrated, exploreCalibrated} from '../server/statistics/calibrated-discovery.mjs';

const third = process.argv[2] === 'third';
const alternate = third || process.argv[2] === 'second';
let seed = third ? 0xce02a9f6 : alternate ? 0x7f4a1f23 : 0x14ac780b;
function uniform() {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return ((seed >>> 0) + .5) / 2 ** 32;
}
const draw = () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
const started = performance.now(), cpu = process.cpuUsage(), repetitions = 256;
const scenarios = {};
for (const name of ['chirp', 'frequency-switches', 'amplitude-bursts', 'external-proxy']) {
  let explored = 0, accepted = 0;
  const reasons = {};
  for (let run = 0; run < repetitions; run++) {
    const n = 420, split = 190, at = split + 8;
    const latent = [], x = [], y = [], proxy = [];
    const lower = .035 + .04 * uniform(), upper = .22 + .18 * uniform();
    let phase = uniform() * 2 * Math.PI;
    const regimeDuration = alternate ? 29 + Math.floor(20 * uniform()) : 36;
    const amplitudeDuration = alternate ? 17 + Math.floor(21 * uniform()) : 24;
    for (let t = 0; t < n; t++) {
      const rate = name === 'chirp' ? lower + (upper - lower) * t / n :
        name === 'frequency-switches' ? [lower, upper, .17, .12][Math.floor(t / regimeDuration) % 4] : .063;
      phase += 2 * Math.PI * rate;
      const amp = name === 'amplitude-bursts' ? [1, 4, .25, 3][Math.floor(t / amplitudeDuration) % 4] : 3;
      latent.push(name === 'external-proxy' ? 3 * draw() : amp * Math.sin(phase));
      proxy.push(latent[t] + 1.8 * draw());
      x.push(latent[t] + draw());
      y.push(latent[t] + draw());
    }
    const pack = (lo, hi) => ({x: x.slice(lo, hi), y: y.slice(lo, hi),
      factors: name === 'external-proxy' ? [proxy.slice(lo, hi)] : []});
    const train = exploreCalibrated({...pack(0, split), localGuard: third ? 'corrected' : alternate});
    explored += Number(train.status === 'DISCOVERED');
    const test = confirmCalibrated(train, {...pack(at), ordinal: 1});
    accepted += Number(test.status === 'VALIDATED');
    reasons[test.reason] = (reasons[test.reason] ?? 0) + 1;
  }
  scenarios[name] = {explored, accepted, reasons};
}
const usage = process.cpuUsage(cpu);
console.log(JSON.stringify({alternate, third, repetitions, scenarios, elapsed: (performance.now() - started) / 1000,
  cpuSeconds: (usage.user + usage.system) / 1e6, maxRssMiB: process.resourceUsage().maxRSS / 1024}, null, 2));
