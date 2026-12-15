import {DAY} from './policy.mjs';
import {calibrationWindows, confirmCalibrated, exploreCalibrated} from './calibrated-discovery.mjs';

export const calibrationPeriod = Object.freeze({daily: DAY, weekly: 7 * DAY});

function independentSnapshots(series, first, count, step, cutoff) {
  const values = [], evidence = [], start = first + step * count;
  for (const rows of series) {
    const byPeriod = new Map();
    for (const row of rows) {
      const from = row.period_start;
      if (from < first || from >= start) continue;
      if (!Number.isSafeInteger(from) || (from - first) % step || row.period_end !== from + step ||
        row.period_end > cutoff || !Number.isFinite(row.value) || !row.evidence ||
        !Number.isSafeInteger(row.indexed_at) || [row.indexed_at, row.available_at, row.fetched_at, row.published_at]
          .some(time => time != null && (!Number.isSafeInteger(time) || time > cutoff)) || byPeriod.has(from)) return null;
      byPeriod.set(from, row);
    }
    const ordered = Array.from({length: count}, (_, i) => byPeriod.get(first + i * step));
    if (ordered.some(row => !row)) return null;
    values.push(ordered.map(row => row.value));
    evidence.push(ordered.map(row => row.evidence));
  }
  return {x: values[0], y: values[1], factors: values.slice(2), evidence};
}

/**
 * Replay only a declared, fixed calendar window. A late revision never fills an
 * earlier hole. Cutoffs are when rows were visible, not dates stamped by providers.
 */
export function replayCalibration({frequency, train, holdout, from, training, validation, split, asOf, ordinal}) {
  const policy = calibrationWindows[frequency], step = calibrationPeriod[frequency];
  if (!policy) return {status: 'INCOMPATIBLE', reason: 'unsupported-frequency'};
  if (!Array.isArray(train) || !Array.isArray(holdout) || train.length < 2 || train.length > 6 ||
    train.length !== holdout.length || ![...train,...holdout].every(Array.isArray) ||
    ![from, training, validation, split, asOf].every(Number.isSafeInteger) || from % DAY ||
    training < policy.training || validation < policy.validation || training + validation + policy.gap > policy.max)
    return {status: 'INSUFFICIENT_HISTORY', reason: 'invalid-window'};
  const trainEnd = from + training * step;
  const validationStart = trainEnd + policy.gap * step, validationEnd = validationStart + validation * step;
  if (trainEnd > split || split > validationStart || validationEnd > asOf)
    return {status: 'VALIDATION_PENDING', reason: 'cutoff-before-window-end'};
  const initial = independentSnapshots(train, from, training, step, split);
  if (!initial) return {status: 'INCONCLUSIVE', reason: 'training-period-gap-or-revision'};
  const discovery = exploreCalibrated({...initial, frequency, localGuard:'corrected'});
  const window = {from, trainEnd, split, validationStart, validationEnd, asOf, frequency};
  if (discovery.status !== 'DISCOVERED') return {...window, discovery, status: discovery.status, reason: discovery.reason};
  const future = independentSnapshots(holdout, validationStart, validation, step, asOf);
  if (!future) return {...window, discovery, status: 'INCONCLUSIVE', reason: 'validation-period-gap-or-revision'};
  const confirmation = confirmCalibrated(discovery, {...future, ordinal});
  return {...window, discovery, confirmation, evidence: {training: initial.evidence, validation: future.evidence},
    status: confirmation.status, reason: confirmation.reason};
}
