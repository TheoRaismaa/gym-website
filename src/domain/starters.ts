import { FAVORITE_IDS } from './catalog';

/** [exercise id, sets, lowest reps, highest reps] */
type Line = [string, number, number, number];

export interface StarterPlan {
  id: string;
  name: string;
  days: string;
  routines: { id: string; name: string; exercises: Line[] }[];
}

export const STARTER_PLANS: StarterPlan[] = [
  {
    id: 'full-body',
    name: 'Full body A/B',
    days: '2 to 3 days a week',
    routines: [
      { id: 'fb-a', name: 'Full body A', exercises: [
        ['linear-leg-press', 3, 8, 12], ['bench-press', 3, 6, 10], ['seated-cable-row', 3, 8, 12],
        ['prone-leg-curl', 3, 10, 15], ['cable-lateral-raise', 3, 12, 20], ['preacher-curl', 2, 8, 12],
        ['rope-pushdown', 2, 10, 15], ['standing-calf-raise', 3, 10, 15],
      ] },
      { id: 'fb-b', name: 'Full body B', exercises: [
        ['hip-thrust', 3, 8, 12], ['lat-pulldown', 3, 8, 12], ['shoulder-press', 3, 8, 12],
        ['leg-extension', 3, 10, 15], ['pec-fly', 3, 10, 15], ['reverse-pec-fly', 3, 12, 20],
        ['skull-crusher', 2, 8, 12], ['cable-crunch', 3, 10, 15],
      ] },
    ],
  },
  {
    id: 'upper-lower',
    name: 'Upper / lower',
    days: '3 to 4 days a week',
    routines: [
      { id: 'ul-u1', name: 'Upper 1', exercises: [
        ['bench-press', 4, 6, 10], ['lat-pulldown', 4, 8, 12], ['shoulder-press', 3, 8, 12],
        ['straight-arm-pulldown', 3, 10, 15], ['reverse-pec-fly', 3, 12, 20],
        ['preacher-curl', 3, 8, 12], ['skull-crusher', 3, 8, 12],
      ] },
      { id: 'ul-l1', name: 'Lower 1', exercises: [
        ['linear-leg-press', 4, 8, 12], ['romanian-deadlift', 3, 8, 12], ['leg-extension', 3, 10, 15],
        ['prone-leg-curl', 3, 10, 15], ['standing-calf-raise', 4, 10, 15], ['cable-crunch', 3, 10, 15],
      ] },
      { id: 'ul-u2', name: 'Upper 2', exercises: [
        ['chest-press', 4, 8, 12], ['seated-cable-row', 4, 8, 12], ['pec-fly', 3, 10, 15],
        ['cable-lateral-raise', 4, 12, 20], ['standing-dumbbell-curl', 3, 8, 12], ['rope-pushdown', 3, 10, 15],
      ] },
      { id: 'ul-l2', name: 'Lower 2', exercises: [
        ['hip-thrust', 4, 8, 12], ['leg-extension', 3, 10, 15], ['prone-leg-curl', 4, 8, 12],
        ['hip-adduction', 3, 10, 15], ['hip-abduction', 3, 12, 20], ['standing-calf-raise', 4, 10, 15],
      ] },
    ],
  },
  {
    id: 'push-pull-legs',
    name: 'Push / pull / legs',
    days: '3 to 6 days a week',
    routines: [
      { id: 'ppl-push', name: 'Push', exercises: [
        ['bench-press', 4, 6, 10], ['shoulder-press', 3, 8, 12], ['pec-fly', 3, 10, 15],
        ['cable-lateral-raise', 4, 12, 20], ['skull-crusher', 3, 8, 12], ['rope-pushdown', 3, 10, 15],
      ] },
      { id: 'ppl-pull', name: 'Pull', exercises: [
        ['lat-pulldown', 4, 8, 12], ['seated-cable-row', 4, 8, 12], ['straight-arm-pulldown', 3, 10, 15],
        ['reverse-pec-fly', 3, 12, 20], ['preacher-curl', 3, 8, 12], ['hammer-curl', 3, 10, 15],
      ] },
      { id: 'ppl-legs', name: 'Legs', exercises: [
        ['linear-leg-press', 4, 8, 12], ['hip-thrust', 3, 8, 12], ['prone-leg-curl', 4, 10, 15],
        ['leg-extension', 3, 10, 15], ['standing-calf-raise', 4, 10, 15], ['cable-crunch', 3, 10, 15],
      ] },
    ],
  },
];

/** Anything the owner did not list is a gap-filler and is marked as a suggestion. */
export const isSuggestion = (exerciseId: string) => !FAVORITE_IDS.includes(exerciseId);
