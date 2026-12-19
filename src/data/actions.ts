import type { Suggestion } from '../domain/progression';
import { counts } from '../domain/records';
import { byPosition } from '../domain/rotation';
import { isSuggestion, type StarterPlan } from '../domain/starters';
import type { Exercise, ExercisePrefRow, RoutineRow, SetRow, UserSettings, WorkoutRow } from '../domain/types';
import { TABLES } from '../domain/types';
import { newId, patch, save, saveAll, type GymDb } from './db';
import { live } from './queries';

type Changes = Parameters<typeof saveAll>[1];

/** Reading and writing in one transaction, so two changes at the same moment can't undo each other. */
const together = (db: GymDb, work: () => Promise<void>) =>
  db.transaction('rw', [...TABLES.map((t) => db.table(t)), db.outbox], work);

export const saveSettings = (db: GymDb, fields: Partial<UserSettings>) => together(db, async () => {
  const current = await db.rows('settings').get('main');
  await save(db, 'settings', { id: 'main', data: { ...current?.data, ...fields } });
});

export const savePref = (db: GymDb, exerciseId: string, fields: Partial<Omit<ExercisePrefRow, 'id'>>) => together(db, async () => {
  const current = await db.rows('exercise_prefs').get(exerciseId);
  await save(db, 'exercise_prefs', {
    id: exerciseId,
    favorite: current?.favorite ?? false,
    rest_seconds: current?.rest_seconds ?? null,
    weight_step: current?.weight_step ?? null,
    video_url: current?.video_url ?? null,
    ...fields,
  });
});

export const defaultRange = (tracking: Exercise['tracking']) =>
  (tracking === 'time' ? { rep_min: 30, rep_max: 60 } : { rep_min: 8, rep_max: 12 });

/** A built-in exercise that is changed or deleted is stored like an own one, under its built-in id. */
async function storeExercise(db: GymDb, exercise: Exercise, deleted: boolean) {
  const stored = await db.rows('custom_exercises').get(exercise.id);
  await save(db, 'custom_exercises', {
    id: exercise.id, name: exercise.name, equipment: exercise.equipment,
    primary_muscles: exercise.primary, secondary_muscles: exercise.secondary, instructions: exercise.instructions,
    tracking: exercise.tracking, load_type: exercise.loadType,
    progression_group: stored?.progression_group ?? null, progression_level: stored?.progression_level ?? null,
    deleted,
  });
}

export const deleteExercise = (db: GymDb, exercise: Exercise) => together(db, () => storeExercise(db, exercise, true));
export const restoreExercise = (db: GymDb, exercise: Exercise) => together(db, () => storeExercise(db, exercise, false));

/** Also updates what is still planned with the exercise. Completed sets stay as they were logged. */
export const saveExercise = (db: GymDb, exercise: Exercise, previous?: Exercise) => together(db, async () => {
  await storeExercise(db, exercise, false);
  const recount = !!previous && previous.tracking !== exercise.tracking;
  if (!previous || (!recount && previous.loadType === exercise.loadType)) return;
  // 8 to 12 reps makes no sense as 8 to 12 seconds.
  const range = defaultRange(exercise.tracking);
  if (recount) {
    const lines = await db.rows('routine_exercises').filter((l) => !l.deleted && l.exercise_id === exercise.id).toArray();
    for (const line of lines) await patch(db, 'routine_exercises', line.id, range);
  }
  const open = new Set(live(await db.rows('workouts').toArray()).filter((w) => !w.finished_at).map((w) => w.id));
  const entries = live(await db.rows('workout_exercises').where('exercise_id').equals(exercise.id).toArray());
  for (const entry of entries.filter((e) => open.has(e.workout_id))) {
    if (recount) await patch(db, 'workout_exercises', entry.id, range);
    const sets = live(await db.rows('sets').where('workout_exercise_id').equals(entry.id).toArray());
    for (const set of sets.filter((s) => !s.completed_at)) {
      await patch(db, 'sets', set.id, {
        load_type: exercise.loadType,
        weight_kg: exercise.loadType === 'bodyweight' ? null : set.weight_kg,
        ...(recount && {
          reps: exercise.tracking === 'reps' ? range.rep_min : null,
          duration_seconds: exercise.tracking === 'time' ? range.rep_min : null,
        }),
      });
    }
  }
});

export async function addStarterPlan(db: GymDb, plan: StarterPlan) {
  const existing = await db.rows('routines').toArray();
  let position = Math.max(0, ...live(existing).map((r) => r.position));
  const changes: Changes = [];
  for (const routine of plan.routines) {
    // A fixed id means adding the plan on two devices gives one copy, not two.
    const fixed = `starter-${routine.id}`;
    const id = existing.some((r) => r.id === fixed) ? newId() : fixed;
    changes.push({ table: 'routines', row: { id, name: routine.name, notes: '', position: ++position, in_rotation: true } });
    routine.exercises.forEach(([exercise_id, target_sets, rep_min, rep_max], i) =>
      changes.push({ table: 'routine_exercises', row: {
        id: `${id}-${i}`, routine_id: id, exercise_id, position: i + 1,
        target_sets, rep_min, rep_max, suggested: isSuggestion(exercise_id),
      } }));
  }
  await saveAll(db, changes);
}

/** Back to choosing a plan. Workouts keep their own copy of the name and exercises, so they aren't affected. */
export const removeAllRoutines = (db: GymDb) => together(db, async () => {
  for (const routine of live(await db.rows('routines').toArray())) await patch(db, 'routines', routine.id, { deleted: true });
});

export async function duplicateRoutine(db: GymDb, routine: RoutineRow): Promise<string> {
  const id = newId();
  const lines = live(await db.rows('routine_exercises').where('routine_id').equals(routine.id).toArray());
  const { updated_at: _u, seq: _s, ...copy } = routine;
  await saveAll(db, [
    { table: 'routines', row: { ...copy, id, name: `${routine.name} copy`.slice(0, 120), position: routine.position + 0.001 } },
    ...lines.map(({ updated_at: _a, seq: _b, ...line }) => (
      { table: 'routine_exercises' as const, row: { ...line, id: newId(), routine_id: id } })),
  ]);
  return id;
}

/** Swaps a row with its neighbour. */
export async function move(
  db: GymDb,
  table: 'routines' | 'routine_exercises' | 'workout_exercises',
  ordered: { id: string; position: number }[],
  index: number,
  direction: -1 | 1,
) {
  const next = [...ordered];
  const target = index + direction;
  if (target < 0 || target >= next.length) return;
  [next[index], next[target]] = [next[target], next[index]];
  for (const [i, row] of next.entries()) {
    if (row.position !== i + 1) await patch(db, table, row.id, { position: i + 1 });
  }
}

/**
 * Completed working sets from the latest finished workout that had this exercise, and how many
 * sets were planned there.
 */
export async function lastSession(db: GymDb, exerciseId: string, exceptWorkout?: string): Promise<{ sets: SetRow[]; planned: number }> {
  const entries = live(await db.rows('workout_exercises').where('exercise_id').equals(exerciseId).toArray());
  const workouts = await db.rows('workouts').bulkGet(entries.map((e) => e.workout_id));
  const history = entries
    .map((entry, i) => ({ entry, workout: workouts[i] }))
    .filter(({ workout }) => workout && !workout.deleted && workout.finished_at && workout.id !== exceptWorkout)
    .sort((a, b) => Date.parse(b.workout!.started_at) - Date.parse(a.workout!.started_at));
  for (const { entry } of history) {
    const planned = live(await db.rows('sets').where('workout_exercise_id').equals(entry.id).toArray()).filter((s) => s.kind === 'working');
    const sets = planned.filter((s) => s.completed_at).sort(byPosition);
    if (sets.length) return { sets, planned: planned.length };
  }
  return { sets: [], planned: 0 };
}

/** Every completed working set of an exercise, with the workout it belongs to. */
export async function exerciseHistory(db: GymDb, exerciseId: string, exceptWorkout?: string): Promise<{ set: SetRow; workoutId: string }[]> {
  const entries = live(await db.rows('workout_exercises').where('exercise_id').equals(exerciseId).toArray())
    .filter((e) => e.workout_id !== exceptWorkout);
  const workouts = await db.rows('workouts').bulkGet(entries.map((e) => e.workout_id));
  const workoutOf = new Map(entries.filter((_, i) => workouts[i] && !workouts[i]!.deleted).map((e) => [e.id, e.workout_id]));
  const sets = await db.rows('sets').where('workout_exercise_id').anyOf([...workoutOf.keys()]).toArray();
  return sets.filter(counts).map((set) => ({ set, workoutId: workoutOf.get(set.workout_exercise_id)! }));
}

async function exerciseRows(
  db: GymDb,
  workoutId: string,
  exercise: Exercise,
  position: number,
  target: { target_sets: number; rep_min: number; rep_max: number },
): Promise<Changes> {
  const entryId = newId();
  const { sets: last } = await lastSession(db, exercise.id);
  const { target_sets, rep_min, rep_max } = target;
  return [
    { table: 'workout_exercises', row: { id: entryId, workout_id: workoutId, exercise_id: exercise.id, position, rep_min, rep_max } },
    ...Array.from({ length: target_sets }, (_, i) => {
      const before = last[i] ?? last.at(-1);
      return { table: 'sets' as const, row: {
        id: newId(), workout_exercise_id: entryId, position: i + 1, kind: 'working' as const,
        load_type: exercise.loadType, weight_kg: exercise.loadType === 'bodyweight' ? null : before?.weight_kg ?? null,
        reps: exercise.tracking === 'reps' ? before?.reps ?? rep_min : null,
        duration_seconds: exercise.tracking === 'time' ? before?.duration_seconds ?? 30 : null,
        completed_at: null,
      } };
    }),
  ];
}

export async function startWorkout(db: GymDb, routine: RoutineRow | null, getExercise: (id: string) => Exercise) {
  const id = newId();
  const changes: Changes = [{ table: 'workouts', row: {
    id, routine_id: routine?.id ?? null, name: routine?.name ?? 'Workout', notes: '',
    started_at: new Date().toISOString(), finished_at: null,
  } }];
  if (routine) {
    const lines = live(await db.rows('routine_exercises').where('routine_id').equals(routine.id).toArray()).sort(byPosition);
    for (const [i, line] of lines.entries()) {
      changes.push(...(await exerciseRows(db, id, getExercise(line.exercise_id), i + 1, line)));
    }
  }
  await saveAll(db, changes);
}

export async function addToWorkout(db: GymDb, workoutId: string, exercise: Exercise, position: number) {
  await saveAll(db, await exerciseRows(db, workoutId, exercise, position, {
    target_sets: 3, ...defaultRange(exercise.tracking),
  }));
}

export async function addSet(db: GymDb, sets: SetRow[], entryId: string, exercise: Exercise) {
  const last = sets.at(-1);
  await save(db, 'sets', {
    id: newId(), workout_exercise_id: entryId, position: (last?.position ?? 0) + 1, kind: 'working',
    load_type: exercise.loadType, weight_kg: exercise.loadType === 'bodyweight' ? null : last?.weight_kg ?? null,
    reps: exercise.tracking === 'reps' ? last?.reps ?? 8 : null,
    duration_seconds: exercise.tracking === 'time' ? last?.duration_seconds ?? 30 : null,
    completed_at: null,
  });
}

export type SetValues = Pick<SetRow, 'weight_kg' | 'reps' | 'duration_seconds'>;

/**
 * Changes a set. `change` gets the set as it is stored now, not as it was last drawn, so quick
 * taps on + all count. A new weight carries over to the later unfinished sets that still had
 * the old one, so going heavier is a single edit.
 */
export const changeSet = (db: GymDb, id: string, change: (set: SetRow) => Partial<SetValues>) => together(db, async () => {
  const set = await db.rows('sets').get(id);
  if (!set || set.deleted) return;
  const fields = change(set);
  await patch(db, 'sets', id, fields);
  if (!('weight_kg' in fields) || set.completed_at) return;
  for (const later of live(await db.rows('sets').where('workout_exercise_id').equals(set.workout_exercise_id).toArray())) {
    if (later.position > set.position && !later.completed_at && later.weight_kg === set.weight_kg) {
      await patch(db, 'sets', later.id, { weight_kg: fields.weight_kg });
    }
  }
});

/** Fills a suggestion into the sets that aren't done yet. Every number can still be changed afterwards. */
export async function applySuggestion(db: GymDb, sets: SetRow[], suggestion: Suggestion, exercise: Exercise) {
  for (const [i, set] of sets.entries()) {
    const planned = suggestion.sets[i];
    if (set.completed_at || !planned) continue;
    await patch(db, 'sets', set.id, {
      weight_kg: planned.weight,
      ...(exercise.tracking === 'time' ? { duration_seconds: planned.amount } : { reps: planned.amount }),
    });
  }
}

/**
 * Planned sets that weren't done stay stored without a completion time, and nothing counts them.
 * They must not be deleted: they may have been completed on another device that is still offline,
 * and a deletion made later would win over that.
 */
export const finishWorkout = (db: GymDb, workout: WorkoutRow) =>
  patch(db, 'workouts', workout.id, { finished_at: new Date().toISOString() });
