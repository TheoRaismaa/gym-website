export const BODY_METRICS = {
  weight: { name: 'Body weight', unit: 'kg' },
  waist: { name: 'Waist', unit: 'cm' },
  chest: { name: 'Chest', unit: 'cm' },
  hips: { name: 'Hips', unit: 'cm' },
  arm: { name: 'Upper arm', unit: 'cm' },
  thigh: { name: 'Thigh', unit: 'cm' },
  calf: { name: 'Calf', unit: 'cm' },
  neck: { name: 'Neck', unit: 'cm' },
} as const;

export type BodyMetric = keyof typeof BODY_METRICS;
export const BODY_METRIC_IDS = Object.keys(BODY_METRICS) as BodyMetric[];
