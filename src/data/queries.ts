import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { useDb } from '../app/session';
import { CATALOG } from '../domain/catalog';
import type { MuscleId } from '../domain/muscles';
import { counts } from '../domain/records';
import { byPosition } from '../domain/rotation';
import { hasData } from '../sync/engine';
import { DEFAULT_SETTINGS, type CustomExerciseRow, type Exercise, type ExercisePrefRow, type UserSettings } from '../domain/types';
import type { TrainedSet } from '../domain/volume';

export const live = <T extends { deleted: boolean }>(rows: T[]) => rows.filter((r) => !r.deleted);

const fromCustom = (row: CustomExerciseRow): Exercise => ({
  id: row.id,
  name: row.name,
  equipment: row.equipment,
  primary: row.primary_muscles,
  secondary: row.secondary_muscles,
  instructions: row.instructions,
  tracking: row.tracking,
  loadType: row.load_type,
  custom: true,
});

export interface Library {
  /** Everything that can be picked, sorted by name. */
  list: Exercise[];
  /** Also finds deleted custom exercises, so old workouts keep their names. */
  get: (id: string) => Exercise;
  pref: (id: string) => ExercisePrefRow | undefined;
}

export function useLibrary(): Library | undefined {
  const db = useDb();
  const custom = useLiveQuery(() => db.rows('custom_exercises').toArray(), [db]);
  const prefs = useLiveQuery(() => db.rows('exercise_prefs').toArray(), [db]);
  return useMemo(() => {
    if (!custom || !prefs) return undefined;
    const all = new Map([...CATALOG, ...custom.map(fromCustom)].map((e) => [e.id, e]));
    const byId = new Map(live(prefs).map((p) => [p.id, p]));
    return {
      list: [...CATALOG, ...live(custom).map(fromCustom)].sort((a, b) => a.name.localeCompare(b.name)),
      get: (id) => all.get(id) ?? {
        id, name: 'Unknown exercise', equipment: 'other', primary: [], secondary: [],
        instructions: [], tracking: 'reps', loadType: 'external',
      },
      pref: (id) => byId.get(id),
    };
  }, [custom, prefs]);
}

export function useSettings(): UserSettings | undefined {
  const db = useDb();
  return useLiveQuery(async () => ({ ...DEFAULT_SETTINGS, ...(await db.rows('settings').get('main'))?.data }), [db]);
}

export function useHasData() {
  const db = useDb();
  return useLiveQuery(() => hasData(db), [db]);
}

export function useRoutines() {
  const db = useDb();
  return useLiveQuery(async () => live(await db.rows('routines').toArray()).sort(byPosition), [db]);
}

/** Every completed set with its exercise and workout, including the workout in progress. */
export function useTrainedSets(library: Library | undefined): TrainedSet[] | undefined {
  const db = useDb();
  return useLiveQuery(async () => {
    if (!library) return undefined;
    const workouts = new Set(live(await db.rows('workouts').toArray()).map((w) => w.id));
    const entries = new Map(live(await db.rows('workout_exercises').toArray())
      .filter((e) => workouts.has(e.workout_id)).map((e) => [e.id, e]));
    // Sets without a completion time aren't in this index, so they are never read.
    const sets = await db.rows('sets').where('completed_at').above('').toArray();
    return sets.filter(counts).flatMap((set) => {
      const entry = entries.get(set.workout_exercise_id);
      return entry ? [{ set, exercise: library.get(entry.exercise_id), workoutId: entry.workout_id }] : [];
    });
  }, [db, library]);
}

export function useActiveWorkout() {
  const db = useDb();
  return useLiveQuery(async () => {
    const open = live(await db.rows('workouts').toArray()).filter((w) => !w.finished_at);
    return open.sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))[0] ?? null;
  }, [db]);
}

const LEGS: MuscleId[] = ['quads', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors'];
export const weightStep = (exercise: Exercise, pref?: ExercisePrefRow) =>
  pref?.weight_step ?? (exercise.primary.some((m) => LEGS.includes(m)) ? 5 : 2.5);
