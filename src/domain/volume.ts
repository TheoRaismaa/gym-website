import { groupOf, MUSCLE_IDS, type MuscleId } from './muscles';
import { counts } from './records';
import type { Exercise, SetRow } from './types';

export type MuscleSets = Record<MuscleId, number>;

/** How much one set counts for a main muscle and for a muscle that only helps. */
export interface Values {
  primaryValue: number;
  secondaryValue: number;
}

/** A completed set together with what the totals need to know about it. */
export interface TrainedSet {
  set: SetRow;
  exercise: Exercise;
  workoutId: string;
}

const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

const empty = () => Object.fromEntries(MUSCLE_IDS.map((m) => [m, 0])) as MuscleSets;

function add(total: MuscleSets, exercise: Exercise, sets: number, values: Values) {
  for (const m of exercise.primary) if (m in total) total[m] += sets * values.primaryValue;
  // A muscle listed twice counts once, as a main muscle.
  for (const m of exercise.secondary) if (m in total && !exercise.primary.includes(m)) total[m] += sets * values.secondaryValue;
}

/** Counts completed working sets per muscle, from `from` up to but not including `to`. */
export function setsPerMuscle(trained: TrainedSet[], values: Values, from = -Infinity, to = Infinity): MuscleSets {
  const total = empty();
  for (const { set, exercise } of trained) {
    if (!counts(set)) continue;
    const at = Date.parse(set.completed_at!);
    if (at >= from && at < to) add(total, exercise, 1, values);
  }
  return total;
}

/** The same count for a plan, before any of it has been trained. */
export function plannedSetsPerMuscle(lines: { exercise: Exercise; sets: number }[], values: Values): MuscleSets {
  const total = empty();
  for (const { exercise, sets } of lines) add(total, exercise, sets, values);
  return total;
}

export interface ExerciseSets {
  exercise: Exercise;
  sets: number;
}

/** Completed working sets of each exercise in a period. */
export const setsPerExercise = (trained: TrainedSet[], from = -Infinity, to = Infinity): ExerciseSets[] =>
  trained
    .filter(({ set }) => counts(set) && Date.parse(set.completed_at!) >= from && Date.parse(set.completed_at!) < to)
    .map(({ exercise }) => ({ exercise, sets: 1 }));

/** Adds up the sets of each exercise and sorts them under their muscle group, most sets first. */
export function groupExercises(items: ExerciseSets[]): Map<string, ExerciseSets[]> {
  const total = new Map<string, ExerciseSets>();
  for (const { exercise, sets } of items) total.set(exercise.id, { exercise, sets: (total.get(exercise.id)?.sets ?? 0) + sets });
  const groups = new Map<string, ExerciseSets[]>();
  for (const item of [...total.values()].sort((a, b) => b.sets - a.sets || a.exercise.name.localeCompare(b.exercise.name))) {
    const name = groupOf(item.exercise.primary);
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  return groups;
}

export type Level = 'none' | 'low' | 'enough';

/** Compares a period of any length with a weekly target. */
export function level(sets: number, days: number, weeklyTarget: number): Level {
  if (sets <= 0) return 'none';
  return (sets / days) * 7 + 1e-9 < weeklyTarget ? 'low' : 'enough';
}

export interface Recovery {
  /** 0 to 100. */
  percent: number;
  /** When the muscle reaches 100, or null if it already has. */
  readyAt: number | null;
  lastTrained: number | null;
}

/** 24 hours plus 6 for every set, up to 72. A rule of thumb, which is why the app calls it an estimate. */
export const recoveryHours = (sets: number) => Math.min(72, 24 + 6 * sets);

/** Estimated from how recently and with how many sets each muscle was trained. The slowest workout decides. */
export function recovery(trained: TrainedSet[], values: Values, now: number): Record<MuscleId, Recovery> {
  const workouts = new Map<string, TrainedSet[]>();
  const last = Object.fromEntries(MUSCLE_IDS.map((m) => [m, null])) as Record<MuscleId, number | null>;
  for (const item of trained) {
    if (!counts(item.set)) continue;
    const at = Date.parse(item.set.completed_at!);
    for (const m of [...item.exercise.primary, ...item.exercise.secondary]) if (m in last) last[m] = Math.max(last[m] ?? 0, at);
    // Nothing older than the longest recovery can still matter.
    if (now - at < 72 * HOUR) workouts.set(item.workoutId, [...(workouts.get(item.workoutId) ?? []), item]);
  }

  const result = Object.fromEntries(
    MUSCLE_IDS.map((m) => [m, { percent: 100, readyAt: null, lastTrained: last[m] }]),
  ) as Record<MuscleId, Recovery>;
  for (const items of workouts.values()) {
    const ended = Math.max(...items.map(({ set }) => Date.parse(set.completed_at!)));
    const sets = setsPerMuscle(items, values);
    for (const m of MUSCLE_IDS) {
      if (!sets[m]) continue;
      const needed = recoveryHours(sets[m]) * HOUR;
      const percent = Math.max(0, Math.min(100, Math.floor(((now - ended) / needed) * 100)));
      if (percent < result[m].percent) result[m].percent = percent;
      if (percent < 100) result[m].readyAt = Math.max(result[m].readyAt ?? 0, ended + needed);
    }
  }
  return result;
}

/** Exercises that mainly train a muscle: favorites first, and nothing that is already planned. */
export function exercisesFor(muscle: MuscleId, library: Exercise[], isFavorite: (id: string) => boolean, planned: Set<string>, limit = 3) {
  return library
    .filter((e) => e.primary.includes(muscle) && !planned.has(e.id))
    .sort((a, b) => Number(isFavorite(b.id)) - Number(isFavorite(a.id)) || a.primary.length - b.primary.length || a.name.localeCompare(b.name))
    .slice(0, limit);
}
