import type { RoutineRow, WorkoutRow } from './types';

export const byPosition = (a: { position: number; id: string }, b: { position: number; id: string }) =>
  a.position - b.position || a.id.localeCompare(b.id);

/**
 * The routine after the one you finished last, wrapping around at the end.
 * Weekdays play no part, so a missed day never skips a workout.
 */
export function nextRoutine(routines: RoutineRow[], workouts: WorkoutRow[]): RoutineRow | null {
  const rotation = routines.filter((r) => !r.deleted && r.in_rotation).sort(byPosition);
  if (!rotation.length) return null;

  const ids = new Set(rotation.map((r) => r.id));
  const last = workouts
    .filter((w) => !w.deleted && w.finished_at && w.routine_id && ids.has(w.routine_id))
    .reduce<WorkoutRow | null>(
      (latest, w) => (!latest || Date.parse(w.finished_at!) > Date.parse(latest.finished_at!) ? w : latest),
      null,
    );
  if (!last) return rotation[0];
  const index = rotation.findIndex((r) => r.id === last.routine_id);
  return rotation[(index + 1) % rotation.length];
}
