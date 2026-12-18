import type { EquipmentId, MuscleId } from './muscles';

export type LoadType = 'external' | 'bodyweight' | 'added' | 'assisted';
export type Tracking = 'reps' | 'time';

export interface Exercise {
  id: string;
  name: string;
  equipment: EquipmentId;
  primary: MuscleId[];
  secondary: MuscleId[];
  instructions: string[];
  tracking: Tracking;
  loadType: LoadType;
  custom?: boolean;
}

/** Every synced row. `updated_at` is when the edit was made on the device. */
export interface SyncedRow {
  id: string;
  updated_at: string;
  deleted: boolean;
  seq?: number;
}

export interface SettingsRow extends SyncedRow {
  id: 'main';
  data: Partial<UserSettings>;
}

export interface UserSettings {
  bodyFigure: 'male' | 'female';
  primaryValue: number;
  secondaryValue: number;
  weeklySetTarget: number;
  defaultRestSeconds: number;
  lastRoutineId: string | null;
  startersAdded: boolean;
}

export const DEFAULT_SETTINGS: UserSettings = {
  bodyFigure: 'male',
  primaryValue: 1,
  secondaryValue: 0.5,
  weeklySetTarget: 10,
  defaultRestSeconds: 120,
  lastRoutineId: null,
  startersAdded: false,
};

export interface CustomExerciseRow extends SyncedRow {
  name: string;
  equipment: EquipmentId;
  primary_muscles: MuscleId[];
  secondary_muscles: MuscleId[];
  instructions: string[];
  tracking: Tracking;
  load_type: LoadType;
  progression_group: string | null;
  progression_level: number | null;
}

export interface ExercisePrefRow extends SyncedRow {
  favorite: boolean;
  rest_seconds: number | null;
  weight_step: number | null;
  video_url: string | null;
}

export interface RoutineRow extends SyncedRow {
  name: string;
  notes: string;
  position: number;
  in_rotation: boolean;
}

export interface RoutineExerciseRow extends SyncedRow {
  routine_id: string;
  exercise_id: string;
  position: number;
  target_sets: number;
  rep_min: number;
  rep_max: number;
  suggested: boolean;
}

export interface WorkoutRow extends SyncedRow {
  routine_id: string | null;
  name: string;
  notes: string;
  started_at: string;
  finished_at: string | null;
}

export interface WorkoutExerciseRow extends SyncedRow {
  workout_id: string;
  exercise_id: string;
  position: number;
  rep_min: number;
  rep_max: number;
}

export interface SetRow extends SyncedRow {
  workout_exercise_id: string;
  position: number;
  kind: 'working' | 'warmup';
  load_type: LoadType;
  weight_kg: number | null;
  reps: number | null;
  duration_seconds: number | null;
  completed_at: string | null;
}

export interface BodyMeasurementRow extends SyncedRow {
  metric: string;
  value: number;
  measured_on: string;
}

export interface TableRows {
  settings: SettingsRow;
  custom_exercises: CustomExerciseRow;
  exercise_prefs: ExercisePrefRow;
  routines: RoutineRow;
  routine_exercises: RoutineExerciseRow;
  workouts: WorkoutRow;
  workout_exercises: WorkoutExerciseRow;
  sets: SetRow;
  body_measurements: BodyMeasurementRow;
}

export type TableName = keyof TableRows;

/** Parents before children: the server's foreign keys need this order when pushing. */
export const TABLES: TableName[] = [
  'settings',
  'custom_exercises',
  'exercise_prefs',
  'routines',
  'routine_exercises',
  'workouts',
  'workout_exercises',
  'sets',
  'body_measurements',
];
