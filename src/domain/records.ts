import type { SetRow } from './types';

export type RecordKind = 'weight' | 'reps' | 'oneRepMax' | 'time';

export const RECORD_NAMES: Record<RecordKind, string> = {
  weight: 'Heaviest weight',
  reps: 'Most reps',
  oneRepMax: 'Best estimated one-rep max',
  time: 'Longest time',
};

/** Shown beside the set that broke the record. */
export const BROKEN_NAMES: Record<RecordKind, string> = {
  weight: 'heaviest weight',
  reps: 'most reps at this weight',
  oneRepMax: 'best estimated max',
  time: 'longest time',
};

export interface Best {
  value: number;
  set: SetRow;
}

/** Above this, one-rep max formulas drift too far to be useful. */
const MAX_REPS_FOR_ESTIMATE = 12;

/** Epley's formula. Only for external weight: added or assisted weight would also need body weight. */
export function oneRepMax(set: Pick<SetRow, 'weight_kg' | 'reps' | 'load_type'>): number | null {
  const { weight_kg: weight, reps } = set;
  if (set.load_type !== 'external' || !weight || !reps || reps > MAX_REPS_FOR_ESTIMATE) return null;
  return Math.round((reps === 1 ? weight : weight * (1 + reps / 30)) * 10) / 10;
}

export const counts = (set: SetRow) => !set.deleted && set.kind === 'working' && set.completed_at !== null;

const byTime = (a: SetRow, b: SetRow) => Date.parse(a.completed_at!) - Date.parse(b.completed_at!) || a.position - b.position;

/** The current records for one exercise, worked out from its sets. Earlier sets win ties. */
export function bests(sets: SetRow[]): Partial<Record<RecordKind, Best>> {
  const result: Partial<Record<RecordKind, Best>> = {};
  const offer = (kind: RecordKind, value: number | null, set: SetRow) => {
    if (value && value > (result[kind]?.value ?? 0)) result[kind] = { value, set };
  };
  for (const set of sets.filter(counts).sort(byTime)) {
    // Less assistance is better, so assisted weight can't be a "heaviest" record.
    if (set.reps && set.load_type !== 'assisted') offer('weight', set.weight_kg, set);
    offer('reps', set.reps, set);
    offer('oneRepMax', oneRepMax(set), set);
    offer('time', set.duration_seconds, set);
  }
  return result;
}

/**
 * Which records each set broke at the moment it was done, by set id.
 * `sessionOf` groups sets into workouts: the first workout with an exercise only sets the
 * starting point, otherwise every set in it would count as a record.
 */
export function recordsBroken(sets: SetRow[], sessionOf: (set: SetRow) => string): Map<string, RecordKind[]> {
  const broken = new Map<string, RecordKind[]>();
  const ordered = sets.filter(counts).sort(byTime);
  const first = ordered.length ? sessionOf(ordered[0]) : null;
  const best: Partial<Record<RecordKind, number>> = {};
  /** The most reps done so far, by load type and weight. */
  const mostReps = new Map<string, { type: SetRow['load_type']; weight: number; reps: number }>();

  for (const set of ordered) {
    const weight = set.weight_kg ?? 0;
    const reps = set.reps ?? 0;
    // Bodyweight only is the same as nothing added.
    const type = set.load_type === 'bodyweight' ? 'added' : set.load_type;
    const values = {
      weight: reps && set.load_type !== 'assisted' ? weight : 0,
      oneRepMax: oneRepMax(set) ?? 0,
      time: set.duration_seconds ?? 0,
    };
    if (sessionOf(set) !== first) {
      const kinds: RecordKind[] = [];
      const beats = (kind: keyof typeof values) => best[kind] && values[kind] > best[kind]! && kinds.push(kind);
      beats('weight');
      // A rep record is more reps than ever with this weight or a harder one.
      const comparable = [...mostReps.values()].filter((d) => d.type === type
        && (set.load_type === 'assisted' ? d.weight <= weight : d.weight >= weight));
      if (reps && comparable.length && reps > Math.max(...comparable.map((d) => d.reps))) kinds.push('reps');
      beats('oneRepMax');
      beats('time');
      if (kinds.length) broken.set(set.id, kinds);
    }
    for (const kind of ['weight', 'oneRepMax', 'time'] as const) best[kind] = Math.max(best[kind] ?? 0, values[kind]);
    const key = `${type} ${weight}`;
    if (reps > (mostReps.get(key)?.reps ?? 0)) mostReps.set(key, { type, weight, reps });
  }
  return broken;
}
