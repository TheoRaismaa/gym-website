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

export const EQUIPMENT = {
  barbell: 'Barbell',
  dumbbell: 'Dumbbell',
  cable: 'Cable',
  machine: 'Machine',
  bodyweight: 'Bodyweight',
  other: 'Other',
} as const;

export type EquipmentId = keyof typeof EQUIPMENT;
