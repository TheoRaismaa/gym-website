import type { MuscleId } from '../domain/muscles';
import { BODY_SHAPES } from './bodyShapes';

/** 0 is an unused muscle, 3 the strongest color. */
export type Shade = 0 | 1 | 2 | 3;
export type Shades = Partial<Record<MuscleId, Shade>>;

const VIEW = {
  male: { front: '0 95 727 1280', back: '718 95 727 1280' },
  female: { front: '0 0 650 1450', back: '823 0 650 1450' },
} as const;

/** Which of the app's muscles each drawn part stands for. Parts that aren't listed are plain body. */
const PARTS: Record<'front' | 'back', Record<string, MuscleId[]>> = {
  front: {
    chest: ['chest'], deltoids: ['frontDelts', 'sideDelts'], biceps: ['biceps'], triceps: ['triceps'],
    forearm: ['forearms'], abs: ['abs'], obliques: ['obliques'], quadriceps: ['quads'], adductors: ['adductors'],
    calves: ['calves'], trapezius: ['traps'],
  },
  back: {
    trapezius: ['traps'], deltoids: ['rearDelts'], 'upper-back': ['lats', 'upperBack'], 'lower-back': ['lowerBack'],
    triceps: ['triceps'], forearm: ['forearms'], gluteal: ['glutes'], adductors: ['adductors'],
    hamstring: ['hamstrings'], calves: ['calves'],
  },
};

export const sharedNote = (shown: string) =>
  `Front and side delts share one area in the drawing, and so do lats and upper back. It shows the ${shown} of the two. Outer hips are only in the list.`;

/**
 * The drawing is only an overview. Wherever it is used, the same information is also given as text,
 * so nothing depends on seeing the colors.
 */
export function BodyMap({ shades, figure, label, legend }: {
  shades: Shades; figure: 'male' | 'female'; label: string; legend?: [shade: Shade, text: string][];
}) {
  return (
    <figure className="body-map">
      <div className="bodies">
        {(['front', 'back'] as const).map((side) => (
          <div key={side}>
            <svg viewBox={VIEW[figure][side]} role="img" aria-label={`${label}, ${side}`}>
              {BODY_SHAPES[figure][side].map(([part, paths]) => {
                const muscles = PARTS[side][part];
                const shade = muscles && Math.max(...muscles.map((m) => shades[m] ?? 0));
                return (
                  <g key={part} className={shade === undefined ? 'plain' : `shade-${shade}`}>
                    {paths.map((d, i) => <path key={i} d={d} />)}
                  </g>
                );
              })}
            </svg>
            <span className="small muted" aria-hidden="true">{side === 'front' ? 'Front' : 'Back'}</span>
          </div>
        ))}
      </div>
      {legend && (
        <figcaption className="legend small">
          {legend.map(([shade, text]) => <span key={shade}><i className={`shade-${shade}`} />{text}</span>)}
        </figcaption>
      )}
    </figure>
  );
}
