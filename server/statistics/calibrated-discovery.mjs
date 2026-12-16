import {pearson} from './dependence.mjs';

export const calibrationVersion = 'frozen-harmonics-conditional-t-v0312';
export const correctedCalibrationVersion = calibrationVersion + '-corrected-local-spectrum';
export const calibrationWindows = Object.freeze({
  daily: Object.freeze({training: 76, validation: 56, gap: 8, max: 420}),
  weekly: Object.freeze({training: 44, validation: 32, gap: 4, max: 104})
});

const sumSquares = values => values.reduce((sum, value) => sum + value * value, 0);
const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
const lags = [0, -1, 1];

// Modified Gram–Schmidt with reorthogonalization. The same nuisance subspace
// is removed from the response and predictor (Frisch–Waugh–Lovell).
function nuisance(columns) {
  function remove(values, basis) {
    const residual = values.slice();
    for (const q of basis) {
      const projection = dot(residual, q);
      for (let i = 0; i < residual.length; i++) residual[i] -= projection * q[i];
    }
    return residual;
  }
  const basis = [];
  for (const column of columns) {
    const residual = remove(remove(column, basis), basis);
    const length = Math.sqrt(sumSquares(residual));
    if (length > 1e-8 * Math.sqrt(sumSquares(column))) basis.push(residual.map(x => x / length));
  }
  return {rank: basis.length, residual: values => remove(values, basis)};
}

function logGamma(z) {
  const coefficients = [676.5203681218851, -1259.1392167224028, 771.3234287776531,
    -176.6150291621406, 12.507343278686905, -.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7];
  const x = coefficients.reduce((sum, value, i) => sum + value / (z + i), .9999999999998099);
  return .5 * Math.log(2 * Math.PI) + (z - .5) * Math.log(z + 6.5) - (z + 6.5) + Math.log(x);
}

function betaFraction(a, b, x) {
  const protect = value => Math.abs(value) < 1e-280 ? 1e-280 : value;
  let c = 1, d = 1 / protect(1 - (a + b) * x / (a + 1)), fraction = d;
  for (let m = 1; m <= 200; m++) {
    for (const term of [m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m)),
      -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1))]) {
      c = protect(1 + term / c);
      d = 1 / protect(1 + term * d);
      fraction *= c * d;
    }
    if (Math.abs(c * d - 1) < 1e-13) return fraction;
  }
  return NaN;
}

export function twoSidedCorrelationP(r, df) {
  if (!Number.isFinite(r) || Math.abs(r) > 1 || !Number.isInteger(df) || df <= 0) return null;
  const x = (1 - Math.abs(r)) * (1 + Math.abs(r)), a = df / 2, b = .5;
  return regularizedBeta(x, a, b);
}

export function fSurvival(value, numerator, denominator) {
  if (!Number.isFinite(value) || value < 0 ||
      !Number.isInteger(numerator) || numerator <= 0 ||
      !Number.isInteger(denominator) || denominator <= 0) return null;
  return regularizedBeta(1 / (1 + value * (numerator / denominator)), denominator / 2, numerator / 2);
}

function regularizedBeta(x, a, b) {
  if (x === 0 || x === 1) return x;
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log1p(-x));
  const result = x < (a + 1) / (a + b + 2) ?
    front * betaFraction(a, b, x) / a : 1 - front * betaFraction(b, a, 1 - x) / b;
  return Number.isFinite(result) ? Math.min(1, Math.max(0, result)) : null;
}

export function lifetimeAlpha(ordinal) {
  if (!Number.isSafeInteger(ordinal) || ordinal < 1) return 0;
  let block = Math.floor(Math.log2(ordinal));
  if (2 ** block > ordinal) block--;
  return .05 / (2 ** block * (block + 1) * (block + 2));
}

const lagCorrelation = values => pearson(values.slice(0, -1), values.slice(1));
const difference = values => values.slice(1).map((value, i) => value - values[i]);

function design(slots, cycles, scale) {
  const trend = slots.map(slot => (slot - slots[0]) / scale);
  const columns = [slots.map(() => 1), trend];
  for (const frequency of cycles) {
    const sine = slots.map(slot => Math.sin(2 * Math.PI * frequency * slot));
    const cosine = slots.map(slot => Math.cos(2 * Math.PI * frequency * slot));
    columns.push(sine, cosine, sine.map((value, i) => value * trend[i]), cosine.map((value, i) => value * trend[i]));
  }
  return columns;
}

function peak(values, slots, excluded = []) {
  const n = values.length, variance = sumSquares(values);
  if (!(variance > 0) || n < 20) return {frequency: null, explained: 0};
  const spacing = .5 / n;
  const power = frequency => {
    let re = 0, im = 0;
    for (let i = 0; i < n; i++) {
      const angle = 2 * Math.PI * frequency * slots[i];
      re += values[i] * Math.cos(angle);
      im += values[i] * Math.sin(angle);
    }
    return 2 * (re * re + im * im) / (n * variance);
  };
  let frequency = null, explained = 0;
  for (let f = 3 / n; f <= .49; f += spacing) {
    if (excluded.some(other => Math.abs(other - f) < 1.5 / n)) continue;
    const value = power(f);
    if (value > explained) { frequency = f; explained = value; }
  }
  if (frequency === null) return {frequency, explained};
  let left = Math.max(2.5 / n, frequency - spacing), right = Math.min(.49, frequency + spacing);
  for (let step = 0; step < 15; step++) {
    const a = (2 * left + right) / 3, b = (left + 2 * right) / 3;
    if (power(a) < power(b)) left = a;
    else right = b;
  }
  frequency = (left + right) / 2;
  return {frequency, explained: power(frequency)};
}

function fitStructure(values, controls, slots) {
  const scale = values.length;
  const scaleY = Math.max(...values.map(Math.abs)) || 1;
  let y = values.map(value => value / scaleY);
  const base = nuisance([...design(slots, [], scale), ...controls]);
  const levels = base.residual(y);
  const order = (lagCorrelation(levels) ?? 0) > .85 ? 1 : 0;
  if (order) {
    y = difference(y);
    slots = slots.slice(1);
    controls = controls.map(difference);
  }
  const cycles = [];
  let residual = nuisance([...design(slots, cycles, scale), ...controls]).residual(y);
  for (let i = 0; i < 3; i++) {
    const candidate = peak(residual, slots, cycles);
    if (candidate.frequency === null || candidate.explained < Math.max(.12, 6 * Math.log(y.length) / y.length)) break;
    cycles.push(candidate.frequency);
    residual = nuisance([...design(slots, cycles, scale), ...controls]).residual(y);
  }
  const phi = Math.max(-.94, Math.min(.94, lagCorrelation(residual) ?? 0));
  return {order, cycles, phi: Math.abs(phi) < .15 ? 0 : phi, scaleY};
}

function filter(values, model) {
  return values.map((value, i) => {
    if (i <= model.order) return null;
    const first = model.order ? value - values[i - 1] : value;
    const previous = model.order ? values[i - 1] - values[i - 2] : values[i - 1];
    return first - model.phi * previous;
  });
}

function partial({x, y, factors, slots}, model, lag) {
  const xs = filter(x.map(v => v / model.x.scaleY), model.x);
  const ys = filter(y.map(v => v / model.y.scaleY), model.y);
  const ax = [], ay = [], ix = [], iy = [];
  for (let i = 2; i < xs.length; i++) {
    const j = i + lag;
    if (j < 2 || j >= ys.length) continue;
    ax.push(xs[i]);
    ay.push(ys[j]);
    ix.push(i);
    iy.push(j);
  }
  const at = iy.map(j => slots[j]);
  const factorColumns = factors.flatMap(factor => {
    const first = filter(factor, model.x), second = filter(factor, model.y);
    return [ix.map(i => first[i]), iy.map(j => second[j])];
  });
  const control = nuisance([...design(at, model.cycles, model.training), ...factorColumns]);
  const a = control.residual(ax), b = control.residual(ay);
  const df = ax.length - control.rank - 1;
  const variable = (raw, residual) => sumSquares(residual) > 1e-12 * sumSquares(raw);
  const r = variable(ax, a) && variable(ay, b) ? pearson(a, b) : null;
  const residual = r === null ? b : nuisance([a]).residual(b);
  return {r, df, n: a.length, a, b, residual, slots: at, predictorSlots:ix.map(i=>slots[i])};
}

function diagnostics(values, slots) {
  const n = values.length, energy = sumSquares(values);
  if (!(energy > 0)) return ['zero-variance'];
  const sd = Math.sqrt(energy / n);
  const chunks = [values.slice(0, n / 3), values.slice(n / 3, 2 * n / 3), values.slice(2 * n / 3)];
  const sequential = chunks.map(chunk => sumSquares(chunk) / chunk.length);
  const flags = [];
  if (Math.max(...sequential) > 4 * Math.min(...sequential) || chunks.some(chunk => Math.abs(mean(chunk)) > .65 * sd))
    flags.push('regime-or-variance');
  if (Math.max(...values.map(Math.abs)) > 6 * sd) flags.push('outlier');
  if ([1, 2, 3].some(lag => Math.abs(pearson(values.slice(0, -lag), values.slice(lag)) ?? 1) > 3.5 / Math.sqrt(n)))
    flags.push('residual-autocorrelation');
  if (peak(values, slots).explained > Math.max(.18, 8 * Math.log(n) / n)) flags.push('residual-cycle');
  return flags;
}

function localSpectrum(values, slots) {
  for (const width of [36, 72]) {
    const stride = width / 2;
    for (let at = 0; at + width <= values.length; at += stride) {
      const window = slots.slice(at, at + width);
      const slice = values.slice(at, at + width);
      const residual = nuisance(design(window, [], width)).residual(slice);
      if (Math.abs(lagCorrelation(residual) ?? 0) > .70 ||
        peak(residual, window).explained > Math.max(.39, 3.9 * Math.log(width) / width)) return true;
    }
  }
  return false;
}

const diagnosticBases = new Map([36, 72].map(width => {
  const slots = Array.from({length: width}, (_, i) => i);
  const base = nuisance(design(slots, [], width));
  const models = [];
  for (let bin = 2; bin < width; bin++) {
    const [, , sine, cosine] = design(slots, [bin / (2 * width)], width);
    models.push(nuisance([base.residual(sine), base.residual(cosine)]));
  }
  return [width, {base, models}];
}));

function correctedLocalSpectrum(series) {
  const inspected = series[0].length;
  const windows = [...diagnosticBases].flatMap(([width, basis]) =>
    Array.from({length: Math.max(0, Math.floor((inspected - width) / (width / 2)) + 1)}, (_, i) =>
      ({width, at: i * (width / 2), ...basis})));
  const tests = series.length * windows.reduce((sum, window) => sum + window.models.length, 0);
  const alpha = .10 / Math.max(1, tests);
  return series.some(values => windows.some(({width, at, base, models}) => {
    const residual = base.residual(values.slice(at, at + width));
    const energy = sumSquares(residual);
    if (!(energy > 0)) return false;
    return models.some(model => model.rank === 2 &&
      Math.pow(sumSquares(model.residual(residual)) / energy, (width - 4) / 2) <= alpha);
  }));
}

export function exploreCalibrated({x, y, factors = [], frequency = 'daily', localGuard = false}) {
  const policy = calibrationWindows[frequency];
  const valid = Array.isArray(x) && Array.isArray(y) && x.length === y.length && factors.length <= 4 &&
    [x, y, ...factors].every(values => Array.isArray(values) && values.length === x.length && values.every(Number.isFinite));
  if (!policy) return {status: 'INCOMPATIBLE', reason: 'unsupported-frequency'};
  if (!valid) return {status: 'INCONCLUSIVE', reason: 'irregular-or-missing-period'};
  if (x.length < policy.training || x.length > policy.max)
    return {status: 'INSUFFICIENT_HISTORY', reason: 'training-window'};
  const slots = x.map((_, i) => i);
  const a = fitStructure(x, factors, slots), b = fitStructure(y, factors, slots);
  const cycles = a.cycles.slice();
  for (const frequency of b.cycles) {
    const match = cycles.findIndex(old => Math.abs(old - frequency) < .85 / x.length);
    if (match < 0) cycles.push(frequency);
    else cycles[match] = (cycles[match] + frequency) / 2;
  }
  const model = {version: localGuard === 'corrected' ? correctedCalibrationVersion :
      localGuard ? calibrationVersion + '-local-spectrum' : calibrationVersion,
    x: a, y: b, cycles, frequency, training: x.length, factorCount: factors.length, localGuard};
  const candidates = lags.map(lag => {
    const {r, n, df} = partial({x, y, slots, factors}, model, lag);
    return {lag, r, n, df};
  });
  const best = candidates.filter(t => t.r !== null && t.df >= 24).sort((a, b) => Math.abs(b.r) - Math.abs(a.r))[0];
  if (!best) return {status: 'INCONCLUSIVE', reason: 'zero-variance-or-degrees-of-freedom', model, candidates};
  if (Math.abs(best.r) < .30) return {status: 'REJECTED', reason: 'weak-exploratory-effect', model, candidates};
  return {status: 'DISCOVERED', model, candidates, selected: best};
}

/** Confirm one training-selected hypothesis, at a pre-reserved lifetime index. */
export function confirmCalibrated(exploration, {x, y, factors = [], ordinal,allocatedAlpha}) {
  if (exploration.status !== 'DISCOVERED') return exploration;
  const {model, selected} = exploration, policy = calibrationWindows[model.frequency];
  if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length || factors.length !== model.factorCount ||
    ![x, y, ...factors].every(v => Array.isArray(v) && v.length === x.length && v.every(Number.isFinite)))
    return {status: 'INCONCLUSIVE', reason: 'irregular-or-missing-period'};
  if (x.length < policy.validation || model.training + x.length + policy.gap > policy.max)
    return {status: 'INSUFFICIENT_HISTORY', reason: 'validation-window'};
  const slots = x.map((_, i) => model.training + policy.gap + i);
  const {r, df, n, a, b, residual, slots: aligned} = partial({x, y, slots, factors}, model, selected.lag);
  const base = {r, df, n, lag: selected.lag, alpha: allocatedAlpha??lifetimeAlpha(ordinal)};
  if (r === null || df < 24) return {...base, status: 'INCONCLUSIVE', reason: 'zero-variance-or-degrees-of-freedom'};
  const flags = [...new Set([a, b, residual].flatMap(values => diagnostics(values, aligned)))];
  if (flags.length) return {...base, status: 'INCONCLUSIVE', reason: 'model-assumptions', flags};
  if (model.localGuard === 'corrected' ? correctedLocalSpectrum([a, b, residual]) :
    model.localGuard && [a, b, residual].some(values => localSpectrum(values, aligned)))
    return {...base, status: 'INCONCLUSIVE', reason: 'local-spectral-structure'};
  const p = twoSidedCorrelationP(r, df);
  const half = Math.floor(n / 2);
  const stable = [pearson(a.slice(0, half), b.slice(0, half)), pearson(a.slice(half), b.slice(half))]
    .every(value => value !== null && Math.sign(value) === Math.sign(selected.r) && Math.abs(value) >= .15);
  if (!stable || Math.abs(r) < .30 || Math.sign(r) !== Math.sign(selected.r))
    return {...base, p, status: 'REJECTED', reason: 'effect-not-replicated'};
  if (!(base.alpha > 0 && base.alpha<=.05) || p === null) return {...base, p, status: 'INCONCLUSIVE', reason: 'invalid-test-reservation'};
  return {...base, p, status: p <= base.alpha ? 'VALIDATED' : 'REJECTED',
    reason: p <= base.alpha ? 'passed' : 'lifetime-correction'};
}


// Rebuild diagnostic traces on demand from exactly the frozen PIT windows.
export function calibrationTrace(exploration,input,offset=0){
  const slots=input.x.map((_,i)=>offset+i);
  const {a,b,predictorSlots,slots:responseSlots}=partial({...input,slots},exploration.model,exploration.selected.lag);
  return [a.map((value,i)=>({slot:predictorSlots[i]-offset,value})),
    b.map((value,i)=>({slot:responseSlots[i]-offset,value}))];
}
