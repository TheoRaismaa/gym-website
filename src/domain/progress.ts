import { addDays, dayOf, mondayOf } from './dates';
import { counts, oneRepMax } from './records';
import type { Exercise } from './types';
import type { TrainedSet } from './volume';

/**
 * Weeks in a row, Monday to Sunday, with at least one workout. Rest days never matter, and the
 * current week can't break the streak before it is over.
 */
export function weeklyStreak(workoutTimes: number[], now: number): number {
  const weeks = new Set(workoutTimes.map((t) => mondayOf(dayOf(t))));
  let week = mondayOf(dayOf(now));
  if (!weeks.has(week)) week = addDays(week, -7);
  let streak = 0;
  for (; weeks.has(week); week = addDays(week, -7)) streak++;
  return streak;
}

export interface Point {
  day: string;
  value: number;
}

/** Weight and reps where possible. Otherwise what the exercise does have: reps, or seconds. */
export type StrengthMeasure = 'oneRepMax' | 'weight' | 'reps' | 'time';
export const measuresFor = (exercise: Exercise): StrengthMeasure[] =>
  exercise.tracking === 'time' ? ['time']
    : exercise.loadType === 'external' ? ['oneRepMax', 'weight', 'reps']
    : exercise.loadType === 'added' ? ['reps', 'weight'] : ['reps'];

/** The best completed set of each workout, oldest first. */
export function strengthOverTime(trained: TrainedSet[], measure: StrengthMeasure): Point[] {
  const workouts = new Map<string, { time: number; value: number }>();
  for (const { set, workoutId } of trained) {
    if (!counts(set)) continue;
    const value = { oneRepMax: oneRepMax(set), weight: set.weight_kg, reps: set.reps, time: set.duration_seconds }[measure];
    if (!value) continue;
    const time = Date.parse(set.completed_at!);
    const before = workouts.get(workoutId);
    workouts.set(workoutId, { time: Math.min(time, before?.time ?? Infinity), value: Math.max(value, before?.value ?? 0) });
  }
  return [...workouts.values()].sort((a, b) => a.time - b.time).map(({ time, value }) => ({ day: dayOf(time), value }));
}

/** Totals per week up to the current one. Weeks without training count as 0, so breaks stay visible. */
export function volumePerWeek(trained: TrainedSet[], measure: 'sets' | 'kg', now: number, from?: string): Point[] {
  const done = trained.filter(({ set }) => counts(set));
  if (!done.length) return [];
  const totals = new Map<string, number>();
  for (const { set } of done) {
    const week = mondayOf(dayOf(Date.parse(set.completed_at!)));
    // Assistance is help, not lifted weight.
    const kg = set.load_type === 'assisted' ? 0 : (set.weight_kg ?? 0) * (set.reps ?? 0);
    totals.set(week, (totals.get(week) ?? 0) + (measure === 'sets' ? 1 : kg));
  }
  const weeks = [...totals.keys()].sort();
  const first = weeks[0];
  // A set can lie ahead if the device's clock was wrong.
  const end = [mondayOf(dayOf(now)), weeks.at(-1)!].sort()[1];
  const start = from && mondayOf(from) > first ? mondayOf(from) : first;
  const result: Point[] = [];
  for (let week = start; week <= end; week = addDays(week, 7)) {
    result.push({ day: week, value: Math.round((totals.get(week) ?? 0) * 10) / 10 });
  }
  return result;
}

/** Round axis values that cover everything from `min` to `max`. */
export function axisTicks(min: number, max: number): number[] {
  if (min === max) {
    const room = Math.max(1, Math.abs(max) * 0.05);
    return axisTicks(Math.max(0, min - room), max + room);
  }
  const rough = (max - min) / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * power).find((s) => s >= rough)!;
  const ticks: number[] = [];
  for (let i = Math.floor(min / step + 1e-9); ; i++) {
    ticks.push(Number((i * step).toPrecision(10)));
    if (i * step >= max - 1e-9) return ticks;
  }
}
