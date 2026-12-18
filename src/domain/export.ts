import { BODY_METRICS, type BodyMetric } from './body';
import { dayOf } from './dates';
import type { BodyMeasurementRow, SetRow, WorkoutExerciseRow, WorkoutRow } from './types';

type Cell = string | number | null;

function csvCell(value: Cell): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  // A name like "=1+1" must stay text when the file is opened in a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Starts with a byte order mark, so Excel reads letters like å correctly. */
export const toCsv = (rows: Cell[][]) => `\ufeff${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;

/** One line per completed set, oldest first. */
export function setsCsv(workouts: WorkoutRow[], entries: WorkoutExerciseRow[], sets: SetRow[], nameOf: (exerciseId: string) => string): string {
  const workoutOf = new Map(workouts.filter((w) => !w.deleted).map((w) => [w.id, w]));
  const entryOf = new Map(entries.filter((e) => !e.deleted && workoutOf.has(e.workout_id)).map((e) => [e.id, e]));
  const lines = sets
    .filter((s) => !s.deleted && s.completed_at && entryOf.has(s.workout_exercise_id))
    .map((set) => {
      const entry = entryOf.get(set.workout_exercise_id)!;
      return { set, entry, workout: workoutOf.get(entry.workout_id)! };
    })
    .sort((a, b) => Date.parse(a.workout.started_at) - Date.parse(b.workout.started_at)
      || a.workout.id.localeCompare(b.workout.id) || a.entry.position - b.entry.position || a.set.position - b.set.position);
  const numbers = new Map<string, number>();
  return toCsv([
    ['date', 'workout', 'exercise', 'set', 'kind', 'load', 'weight_kg', 'reps', 'seconds', 'completed_at'],
    ...lines.map(({ set, entry, workout }) => {
      const number = (numbers.get(entry.id) ?? 0) + 1;
      numbers.set(entry.id, number);
      return [dayOf(Date.parse(workout.started_at)), workout.name, nameOf(entry.exercise_id), number, set.kind, set.load_type,
        set.weight_kg, set.reps, set.duration_seconds, set.completed_at];
    }),
  ]);
}

export function measurementsCsv(rows: BodyMeasurementRow[]): string {
  return toCsv([
    ['date', 'measurement', 'value', 'unit'],
    ...rows.filter((r) => !r.deleted).sort((a, b) => a.measured_on.localeCompare(b.measured_on) || a.metric.localeCompare(b.metric))
      .map((r): Cell[] => {
        const metric = BODY_METRICS[r.metric as BodyMetric];
        return [r.measured_on, metric?.name ?? r.metric, r.value, metric?.unit ?? ''];
      }),
  ]);
}
