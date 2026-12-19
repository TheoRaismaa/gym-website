import { describe, expect, it } from 'vitest';
import { CATALOG } from '../src/domain/catalog';
import { suggest, type Target } from '../src/domain/progression';
import { bests, oneRepMax, recordsBroken } from '../src/domain/records';
import { MUSCLE_GROUPS, MUSCLE_IDS } from '../src/domain/muscles';
import type { SetRow } from '../src/domain/types';
import { DAY, exercisesFor, groupExercises, level, plannedSetsPerMuscle, recovery, setsPerMuscle, type TrainedSet } from '../src/domain/volume';

const NOON = Date.parse('2026-03-10T12:00:00Z');
let n = 0;
const set = (weight_kg: number | null, reps: number | null, extra: Partial<SetRow> = {}): SetRow => ({
  id: `s${++n}`, workout_exercise_id: 'we', position: n, kind: 'working', load_type: 'external', weight_kg, reps,
  duration_seconds: null, completed_at: new Date(NOON).toISOString(), updated_at: '', deleted: false, ...extra,
});
const at = (time: number) => ({ completed_at: new Date(time).toISOString() });
const exercise = (id: string) => CATALOG.find((e) => e.id === id)!;

describe('weight suggestions', () => {
  const target: Target = { sets: 3, required: 3, repMin: 8, repMax: 12, step: 2.5, loadType: 'external', tracking: 'reps' };

  it('adds weight and returns to the lowest reps when every set reached the top', () => {
    const result = suggest([set(60, 12), set(60, 12), set(60, 13)], target)!;
    expect(result.kind).toBe('increase');
    expect(result.sets).toEqual(Array(3).fill({ weight: 62.5, amount: 8 }));
    expect(result.reason).toContain('add 2.5 kg');
  });
  it('keeps the weight and adds a rep when one set fell short', () => {
    const result = suggest([set(60, 12), set(60, 12), set(60, 10)], target)!;
    expect(result.kind).toBe('repeat');
    expect(result.sets).toEqual([{ weight: 60, amount: 12 }, { weight: 60, amount: 12 }, { weight: 60, amount: 11 }]);
  });
  it('does not add weight when planned sets were skipped', () => {
    const result = suggest([set(60, 12), set(60, 12)], target)!;
    expect(result.kind).toBe('repeat');
    expect(result.reason).toContain('2 of 3 sets');
  });
  it('judges last time by its own plan, not by how many sets are listed today', () => {
    expect(suggest([set(60, 12), set(60, 12), set(60, 12)], { ...target, sets: 4 })).toMatchObject({ kind: 'increase', sets: Array(4).fill({ weight: 62.5, amount: 8 }) });
    expect(suggest([set(60, 12), set(60, 12)], { ...target, sets: 2 })!.kind).toBe('repeat');
  });
  it('raises each set from its own weight', () =>
    expect(suggest([set(80, 12), set(70, 12), set(60, 12)], target)!.sets.map((s) => s.weight)).toEqual([82.5, 72.5, 62.5]));
  it('avoids rounding noise', () =>
    expect(suggest([set(10.1, 12)], { ...target, sets: 1, required: 1, step: 0.2 })!.sets[0].weight).toBe(10.3));
  it('has nothing to suggest the first time', () => expect(suggest([], target)).toBeNull());
  it('adds reps, never weight, to bodyweight exercises', () => {
    const result = suggest([set(null, 12, { load_type: 'bodyweight' })], { ...target, sets: 1, required: 1, loadType: 'bodyweight' })!;
    expect(result).toMatchObject({ kind: 'repeat', sets: [{ weight: null, amount: 13 }] });
  });
  it('treats weight added to a bodyweight exercise as optional', () => {
    const added = { ...target, sets: 1, required: 1, loadType: 'added' as const };
    expect(suggest([set(null, 12, { load_type: 'added' })], added)).toMatchObject({ kind: 'repeat', sets: [{ weight: null, amount: 13 }] });
    expect(suggest([set(10, 12, { load_type: 'added' })], added)).toMatchObject({ kind: 'increase', sets: [{ weight: 12.5, amount: 8 }] });
  });
  it('suggests nothing from sets that were counted differently', () =>
    expect(suggest([set(null, 12)], { ...target, tracking: 'time' })).toBeNull());
  it('lowers assistance, but not below zero', () => {
    const assisted = { ...target, sets: 1, required: 1, step: 5, loadType: 'assisted' as const };
    expect(suggest([set(20, 12, { load_type: 'assisted' })], assisted)!.sets[0].weight).toBe(15);
    expect(suggest([set(2, 12, { load_type: 'assisted' })], assisted)!.sets[0].weight).toBe(0);
    expect(suggest([set(0, 12, { load_type: 'assisted' })], assisted)!.kind).toBe('repeat');
  });
  it('adds seconds to timed holds', () => {
    const hold = set(null, null, { load_type: 'bodyweight', duration_seconds: 40 });
    expect(suggest([hold], { ...target, sets: 1, required: 1, repMin: 30, repMax: 60, loadType: 'bodyweight', tracking: 'time' })!.sets[0].amount).toBe(45);
  });
});

describe('personal records', () => {
  const day = (d: number, weight: number, reps: number, extra = {}) => set(weight, reps, { ...at(NOON + d * DAY), workout_exercise_id: `day${d}`, ...extra });
  const broken = (sets: SetRow[]) => sets.map((s) => recordsBroken(sets, (x) => x.workout_exercise_id).get(s.id) ?? []);

  it('estimates a one-rep max', () => {
    expect(oneRepMax(set(100, 1))).toBe(100);
    expect(oneRepMax(set(100, 10))).toBe(133.3);
    expect(oneRepMax(set(100, 20))).toBeNull();
    expect(oneRepMax(set(20, 5, { load_type: 'assisted' }))).toBeNull();
  });
  it('finds the best of each kind and ignores warm-ups, unfinished and deleted sets', () => {
    const result = bests([
      set(100, 5), set(80, 12), set(200, 5, { kind: 'warmup' }), set(200, 5, { completed_at: null }), set(200, 5, { deleted: true }),
    ]);
    expect(result.weight?.value).toBe(100);
    expect(result.reps?.value).toBe(12);
    expect(result.oneRepMax?.value).toBe(116.7);
  });
  it('does not celebrate the first workout, only improvements on it', () =>
    expect(broken([day(0, 60, 8), day(0, 70, 8), day(1, 72.5, 8)])).toEqual([[], [], ['weight', 'reps', 'oneRepMax'].filter((k) => k !== 'reps')]));
  it('counts more reps with the same weight', () => expect(broken([day(0, 60, 8), day(1, 60, 9)])[1]).toEqual(['reps', 'oneRepMax']));
  it('does not call more reps with less weight an estimated max', () => expect(broken([day(0, 60, 8), day(1, 40, 12)])[1]).toEqual(['reps']));
  it('does not count ties', () => expect(broken([day(0, 60, 8), day(1, 60, 8)])[1]).toEqual([]));
  it('follows the time sets were done, not the order they synced in', () => {
    const [older, newer] = [day(0, 60, 8), day(5, 65, 8)];
    expect([...recordsBroken([newer, older], (s) => s.workout_exercise_id).keys()]).toEqual([newer.id]);
  });
});

describe('muscle sets', () => {
  const values = { primaryValue: 1, secondaryValue: 0.5 };
  const trained = (id: string, time = NOON, workoutId = 'w', extra: Partial<SetRow> = {}): TrainedSet => ({
    set: set(60, 10, { ...at(time), ...extra }), exercise: exercise(id), workoutId,
  });

  it('counts main muscles as 1 and helping muscles as 0.5', () => {
    const total = setsPerMuscle([trained('bench-press'), trained('bench-press'), trained('rope-pushdown')], values);
    expect(total).toMatchObject({ chest: 2, frontDelts: 1, triceps: 2, forearms: 0.5, quads: 0 });
  });
  it('uses the values from settings', () =>
    expect(setsPerMuscle([trained('bench-press')], { primaryValue: 2, secondaryValue: 0 })).toMatchObject({ chest: 2, triceps: 0 }));
  it('leaves out warm-ups, unfinished sets and sets outside the period', () => {
    const total = setsPerMuscle([
      trained('pec-fly', NOON - DAY), trained('pec-fly', NOON), trained('pec-fly', NOON - 3 * DAY),
      trained('pec-fly', NOON - DAY, 'w', { kind: 'warmup' }), trained('pec-fly', NOON - DAY, 'w', { completed_at: null }),
    ], values, NOON - 2 * DAY, NOON);
    expect(total.chest).toBe(1);
  });
  it('counts a plan the same way', () =>
    expect(plannedSetsPerMuscle([{ exercise: exercise('bench-press'), sets: 4 }], values)).toMatchObject({ chest: 4, triceps: 2 }));
  it('compares any period with the weekly target', () => {
    expect(level(0, 7, 10)).toBe('none');
    expect(level(9.5, 7, 10)).toBe('low');
    expect(level(10, 7, 10)).toBe('enough');
    expect(level(10, 30, 10)).toBe('low');
    expect(level(43, 30, 10)).toBe('enough');
  });
  it('puts every muscle in one group, and lists an exercise once, under its first main muscle', () => {
    expect(MUSCLE_GROUPS.flatMap((g) => g.muscles).sort()).toEqual([...MUSCLE_IDS].sort());
    const groups = groupExercises([
      { exercise: exercise('pec-fly'), sets: 3 }, { exercise: exercise('bench-press'), sets: 3 }, { exercise: exercise('hip-thrust'), sets: 3 },
      { exercise: exercise('bench-press'), sets: 2 }, { exercise: { ...exercise('pec-fly'), id: 'odd', primary: [] }, sets: 1 },
    ]);
    expect([...groups].map(([name, items]) => [name, items.map((i) => [i.exercise.id, i.sets])])).toEqual([
      ['Chest', [['bench-press', 5], ['pec-fly', 3]]], ['Legs', [['hip-thrust', 3]]], ['Other', [['odd', 1]]],
    ]);
  });
  it('suggests favorites first and skips exercises already planned', () => {
    const found = exercisesFor('chest', CATALOG, (id) => id === 'pec-fly', new Set(['bench-press']));
    expect(found[0].id).toBe('pec-fly');
    expect(found.map((e) => e.id)).not.toContain('bench-press');
  });
});

describe('recovery estimate', () => {
  const values = { primaryValue: 1, secondaryValue: 0.5 };
  const sets = (count: number, time: number, workoutId = 'w') =>
    Array.from({ length: count }, (): TrainedSet => ({ set: set(60, 10, at(time)), exercise: exercise('leg-extension'), workoutId }));

  it('is complete for muscles that were not trained', () =>
    expect(recovery([], values, NOON).quads).toEqual({ percent: 100, readyAt: null, lastTrained: null }));
  it('takes longer after more sets', () => {
    const now = NOON + DAY;
    expect(recovery(sets(4, NOON), values, now).quads.percent).toBe(50); // 48 hours
    expect(recovery(sets(8, NOON), values, now).quads.percent).toBe(33); // 72 hours
  });
  it('starts at 0, finishes at 100 and says when', () => {
    expect(recovery(sets(4, NOON), values, NOON).quads).toMatchObject({ percent: 0, readyAt: NOON + 2 * DAY });
    expect(recovery(sets(4, NOON), values, NOON + 2 * DAY).quads).toMatchObject({ percent: 100, readyAt: null, lastTrained: NOON });
  });
  it('lets the slowest workout decide', () => {
    const both = [...sets(8, NOON, 'hard'), ...sets(1, NOON + DAY, 'easy')];
    expect(recovery(both, values, NOON + 1.5 * DAY).quads).toMatchObject({ percent: 40, readyAt: NOON + 3 * DAY });
  });
});
