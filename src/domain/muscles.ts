/** The app's own muscle list. Finer than free-exercise-db, which has a single "shoulders" entry. */
export const MUSCLES = {
  chest: { name: 'Chest', side: 'front' },
  frontDelts: { name: 'Front delts', side: 'front' },
  sideDelts: { name: 'Side delts', side: 'front' },
  rearDelts: { name: 'Rear delts', side: 'back' },
  lats: { name: 'Lats', side: 'back' },
  upperBack: { name: 'Upper back', side: 'back' },
  traps: { name: 'Traps', side: 'back' },
  lowerBack: { name: 'Lower back', side: 'back' },
  biceps: { name: 'Biceps', side: 'front' },
  triceps: { name: 'Triceps', side: 'back' },
  forearms: { name: 'Forearms', side: 'front' },
  abs: { name: 'Abs', side: 'front' },
  obliques: { name: 'Obliques', side: 'front' },
  glutes: { name: 'Glutes', side: 'back' },
  quads: { name: 'Quads', side: 'front' },
  hamstrings: { name: 'Hamstrings', side: 'back' },
  adductors: { name: 'Inner thighs', side: 'front' },
  abductors: { name: 'Outer hips', side: 'back' },
  calves: { name: 'Calves', side: 'back' },
} as const satisfies Record<string, { name: string; side: 'front' | 'back' }>;

export type MuscleId = keyof typeof MUSCLES;
export const MUSCLE_IDS = Object.keys(MUSCLES) as MuscleId[];

/** The titles exercises are listed under. Every muscle is in exactly one group. */
export const MUSCLE_GROUPS: { name: string; muscles: readonly MuscleId[] }[] = [
  { name: 'Chest', muscles: ['chest'] },
  { name: 'Back', muscles: ['lats', 'upperBack', 'traps', 'lowerBack'] },
  { name: 'Shoulders', muscles: ['frontDelts', 'sideDelts', 'rearDelts'] },
  { name: 'Arms', muscles: ['biceps', 'triceps', 'forearms'] },
  { name: 'Legs', muscles: ['quads', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors'] },
  { name: 'Core', muscles: ['abs', 'obliques'] },
];

/** The group of the first main muscle, so an exercise is only ever listed once. */
export const groupOf = (primary: readonly MuscleId[]) =>
  MUSCLE_GROUPS.find((g) => g.muscles.includes(primary[0]))?.name ?? 'Other';

export const EQUIPMENT = {
  barbell: 'Barbell',
  dumbbell: 'Dumbbell',
  cable: 'Cable',
  machine: 'Machine',
  bodyweight: 'Bodyweight',
  other: 'Other',
} as const;

export type EquipmentId = keyof typeof EQUIPMENT;
