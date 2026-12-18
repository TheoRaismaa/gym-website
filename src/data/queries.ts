import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { useDb } from '../app/session';
import { CATALOG } from '../domain/catalog';
import type { MuscleId } from '../domain/muscles';
import { byPosition } from '../domain/rotation';
import { DEFAULT_SETTINGS, type CustomExerciseRow, type Exercise, type ExercisePrefRow, type UserSettings } from '../domain/types';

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

export function useRoutines() {
  const db = useDb();
  return useLiveQuery(async () => live(await db.rows('routines').toArray()).sort(byPosition), [db]);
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
