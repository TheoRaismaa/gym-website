import type { LoadType, SetRow, Tracking } from './types';

export interface Target {
  /** How many sets to suggest numbers for today. */
  sets: number;
  /** How many sets last time had to have before weight is added. */
  required: number;
  repMin: number;
  repMax: number;
  /** kg to add when moving up. */
  step: number;
  loadType: LoadType;
  tracking: Tracking;
}

export interface Suggestion {
  kind: 'increase' | 'repeat';
  /** One entry per planned set. `amount` is reps, or seconds for timed exercises. */
  sets: { weight: number | null; amount: number }[];
  reason: string;
}

const SECONDS_STEP = 5;
const round = (n: number) => Math.round(n * 100) / 100;
const amountOf = (set: SetRow, tracking: Tracking) => (tracking === 'time' ? set.duration_seconds : set.reps) ?? 0;

/**
 * Double progression: first add reps up to the top of the range, then add weight and start
 * again at the bottom. `last` is the completed working sets of the previous session, in order.
 * Returns null when there is nothing to build on.
 */
export function suggest(last: SetRow[], target: Target): Suggestion | null {
  const { required, repMin, repMax, step, loadType, tracking } = target;
  if (!last.length || target.sets < 1) return null;
  // Logged before the exercise was changed from reps to seconds, or back.
  if (last.some((set) => (tracking === 'time' ? set.duration_seconds : set.reps) === null)) return null;
  const unit = tracking === 'time' ? 'seconds' : 'reps';
  const planned = Array.from({ length: target.sets }, (_, i) => last[i] ?? last[last.length - 1]);
  const reachedTop = last.every((set) => amountOf(set, tracking) >= repMax);
  const didAll = last.length >= required;
  // Extra weight on a bodyweight exercise is optional, so sets without any don't have to count as 0 kg.
  const weighted = loadType === 'added'
    ? last.some((set) => !!set.weight_kg)
    : loadType !== 'bodyweight' && last.every((set) => set.weight_kg !== null);

  if (reachedTop && didAll && weighted) {
    // With assistance, less help is the harder version.
    const assisted = loadType === 'assisted';
    const change = assisted ? -step : step;
    const atZero = assisted && planned.every((set) => set.weight_kg === 0);
    if (!atZero) {
      return {
        kind: 'increase',
        sets: planned.map((set) => ({ weight: round(Math.max(0, (set.weight_kg ?? 0) + change)), amount: repMin })),
        reason: `You reached ${repMax} ${unit} on every set last time, so ${assisted ? `use ${step} kg less help` : `add ${step} kg`}.`,
      };
    }
  }

  const more = tracking === 'time' ? SECONDS_STEP : 1;
  const sets = planned.map((set) => {
    const amount = amountOf(set, tracking);
    // Without weight to add, reps keep climbing past the top of the range.
    const ceiling = weighted ? repMax : Infinity;
    return { weight: weighted ? set.weight_kg : null, amount: amount >= ceiling ? amount : Math.min(amount + more, ceiling) };
  });

  let reason: string;
  if (reachedTop && !weighted) reason = `You reached ${repMax} ${unit} on every set. Keep adding ${unit}, or ${loadType === 'added' ? 'add some weight' : 'switch to a harder exercise'}.`;
  else if (reachedTop && !didAll) reason = `You did ${last.length} of ${required} sets last time. Do all ${required} at ${repMax} ${unit} before adding weight.`;
  else reason = `Not every set reached ${repMax} ${unit} last time, so ${weighted ? 'keep the weight and ' : ''}aim for ${tracking === 'time' ? `${more} seconds` : 'one rep'} more.`;
  return { kind: 'repeat', sets, reason };
}
