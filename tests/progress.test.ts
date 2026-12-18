import { describe, expect, it } from 'vitest';
import { CATALOG } from '../src/domain/catalog';
import { addDays, dayOf, mondayOf } from '../src/domain/dates';
import { measurementsCsv, setsCsv, toCsv } from '../src/domain/export';
import { axisTicks, measuresFor, strengthOverTime, volumePerWeek, weeklyStreak } from '../src/domain/progress';
import type { SetRow, WorkoutExerciseRow, WorkoutRow } from '../src/domain/types';
import type { TrainedSet } from '../src/domain/volume';

// Local times, as the app uses the calendar of the person's own device. 9 March 2026 is a Monday.
const at = (day: number, hour = 12) => new Date(2026, 2, day, hour).getTime();
const base = { updated_at: '', deleted: false };
let n = 0;
const set = (time: number | null, weight_kg: number | null, reps: number | null, extra: Partial<SetRow> = {}): SetRow => ({
  ...base, id: `s${++n}`, workout_exercise_id: 'e', position: n, kind: 'working', load_type: 'external', weight_kg, reps,
  duration_seconds: null, completed_at: time === null ? null : new Date(time).toISOString(), ...extra,
});
const bench = CATALOG.find((e) => e.id === 'bench-press')!;
const trained = (workoutId: string, s: SetRow): TrainedSet => ({ set: s, exercise: bench, workoutId });

describe('calendar days', () => {
  it('starts weeks on Monday', () => {
    expect(mondayOf('2026-03-09')).toBe('2026-03-09');
    expect(mondayOf('2026-03-15')).toBe('2026-03-09');
    expect(mondayOf('2026-01-01')).toBe('2025-12-29');
  });
  it('steps over month ends and clock changes', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-03-28', 7)).toBe('2026-04-04');
    expect(dayOf(at(9, 23))).toBe('2026-03-09');
  });
});

describe('weekly streak', () => {
  it('is 0 without workouts', () => expect(weeklyStreak([], at(11))).toBe(0));
  it('counts weeks, however many rest days are between', () => expect(weeklyStreak([at(2, 1), at(15, 23)], at(15, 23))).toBe(2));
  it('counts a week once', () => expect(weeklyStreak([at(9), at(10), at(11)], at(11))).toBe(1));
  it('survives a new week without a workout so far', () => expect(weeklyStreak([at(3), at(10)], at(16))).toBe(2));
  it('ends after a full week without one', () => {
    expect(weeklyStreak([at(3)], at(16))).toBe(0);
    expect(weeklyStreak([at(3), at(17)], at(18))).toBe(1);
  });
});

describe('charts', () => {
  it('takes the best set of each workout, in order of time', () => {
    const sets = [trained('b', set(at(12), 70, 5)), trained('a', set(at(9), 60, 10)), trained('a', set(at(9, 13), 65, 8)), trained('a', set(at(9), 200, 5, { kind: 'warmup' }))];
    expect(strengthOverTime(sets, 'weight')).toEqual([{ day: '2026-03-09', value: 65 }, { day: '2026-03-12', value: 70 }]);
    expect(strengthOverTime(sets, 'reps').map((p) => p.value)).toEqual([10, 5]);
    expect(strengthOverTime(sets, 'oneRepMax').map((p) => p.value)).toEqual([82.3, 81.7]);
  });
  it('measures what the exercise has', () => {
    expect(measuresFor({ ...bench, loadType: 'bodyweight' })).toEqual(['reps']);
    expect(measuresFor({ ...bench, tracking: 'time' })).toEqual(['time']);
  });
  it('adds up weeks and keeps empty ones', () => {
    const sets = [trained('a', set(at(2), 50, 10)), trained('a', set(at(2), 50, 10)), trained('b', set(at(17), 100, 5)), trained('b', set(null, 100, 5))];
    expect(volumePerWeek(sets, 'sets', at(24))).toEqual([
      { day: '2026-03-02', value: 2 }, { day: '2026-03-09', value: 0 }, { day: '2026-03-16', value: 1 }, { day: '2026-03-23', value: 0 },
    ]);
    expect(volumePerWeek(sets, 'kg', at(17)).map((p) => p.value)).toEqual([1000, 0, 500]);
    expect(volumePerWeek(sets, 'sets', at(17), '2026-03-11').map((p) => p.day)).toEqual(['2026-03-09', '2026-03-16']);
  });
  it('does not count assistance as lifted weight', () =>
    expect(volumePerWeek([trained('a', set(at(9), 20, 10, { load_type: 'assisted' }))], 'kg', at(9))[0].value).toBe(0));
  it('uses round axis values that cover the data', () => {
    expect(axisTicks(0, 23)).toEqual([0, 10, 20, 30]);
    expect(axisTicks(81.7, 84.2)).toEqual([81, 82, 83, 84, 85]);
    const same = axisTicks(80, 80);
    expect(same[0]).toBeLessThan(80);
    expect(same.at(-1)).toBeGreaterThan(80);
  });
});

describe('export', () => {
  it('quotes text and keeps formulas harmless', () =>
    expect(toCsv([['a,b', 'say "hi"', '=1+1', null, -2.5]])).toBe('\ufeff"a,b","say ""hi""",\'=1+1,,-2.5\r\n'));
  it('writes one line per completed set with readable names', () => {
    const workout = (id: string, day: number, extra = {}): WorkoutRow => ({ ...base, id, name: `Day ${id}`, notes: '', routine_id: null, started_at: new Date(at(day)).toISOString(), finished_at: null, ...extra });
    const entry = (id: string, workout_id: string): WorkoutExerciseRow => ({ ...base, id, workout_id, exercise_id: 'bench-press', position: 1, rep_min: 8, rep_max: 12 });
    const lines = setsCsv(
      [workout('2', 10), workout('1', 9), workout('3', 11, { deleted: true })],
      [entry('e2', '2'), entry('e1', '1'), entry('e3', '3')],
      [set(at(10), 62.5, 8, { workout_exercise_id: 'e2' }), set(at(9), 60, 8, { workout_exercise_id: 'e1' }), set(at(9), 60, 7, { workout_exercise_id: 'e1' }),
        set(null, 60, 7, { workout_exercise_id: 'e1' }), set(at(11), 1, 1, { workout_exercise_id: 'e3' })],
      () => 'Bench press',
    ).trim().split('\r\n');
    expect(lines).toHaveLength(4);
    expect(lines[1]).toMatch(/^2026-03-09,Day 1,Bench press,1,working,external,60,8,,/);
    expect(lines[2]).toMatch(/^2026-03-09,Day 1,Bench press,2,/);
    expect(lines[3]).toMatch(/^2026-03-10,Day 2,Bench press,1,working,external,62.5,/);
  });
  it('writes measurements with their units', () =>
    expect(measurementsCsv([{ ...base, id: 'm', metric: 'waist', value: 81.5, measured_on: '2026-03-09' }])).toContain('2026-03-09,Waist,81.5,cm'));
});
