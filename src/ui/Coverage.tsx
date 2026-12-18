import { Link } from 'react-router';
import type { Library } from '../data/queries';
import { MUSCLES, MUSCLE_GROUPS, MUSCLE_IDS, type MuscleId } from '../domain/muscles';
import type { UserSettings } from '../domain/types';
import { exercisesFor, groupExercises, level, type ExerciseSets, type MuscleSets } from '../domain/volume';
import { BodyMap, sharedNote, type Shade } from './BodyMap';

const setCount = (n: number) => `${Math.round(n * 10) / 10}`;
const setText = (n: number) => `${setCount(n)} ${n === 1 ? 'set' : 'sets'}`;

export function targetShade(sets: number, days: number, target: number): Shade {
  if (sets <= 0) return 0;
  if (level(sets, days, target) === 'enough') return 3;
  return (sets / days) * 7 >= target / 2 ? 2 : 1;
}

/** One muscle on one line: name, bar and number. */
function Meter({ muscle, share, shade, text }: { muscle: MuscleId; share: number; shade: Shade; text: string }) {
  return (
    <li className="meter">
      <span>{MUSCLES[muscle].name}</span>
      <span className="bar" aria-hidden="true"><i className={`shade-${shade}`} style={{ width: `${Math.min(100, share * 100)}%` }} /></span>
      <span className="right">{text}</span>
    </li>
  );
}

/**
 * Sets per muscle against the weekly target. First the drawing, then one block per muscle group:
 * its muscles, the exercises that train it, and ideas for what is still short.
 */
export function Coverage({ sets, exercises, days, settings, library, label }: {
  sets: MuscleSets; exercises: ExerciseSets[]; days: number; settings: UserSettings; library: Library; label: string;
}) {
  const target = settings.weeklySetTarget;
  const weekly = (m: MuscleId) => (sets[m] / days) * 7;
  const enough = (m: MuscleId) => level(sets[m], days, target) === 'enough';
  const favorite = (id: string) => !!library.pref(id)?.favorite;
  const listed = groupExercises(exercises);
  const used = new Set(exercises.map((e) => e.exercise.id));

  /** One idea for each muscle that is short, weakest first. */
  const ideasFor = (muscles: readonly MuscleId[]) => {
    const taken = new Set(used);
    return muscles.filter((m) => !enough(m)).sort((a, b) => sets[a] - sets[b]).flatMap((muscle) => {
      const [exercise] = exercisesFor(muscle, library.list, favorite, taken, 1);
      if (!exercise) return [];
      taken.add(exercise.id);
      return [{ muscle, exercise }];
    }).slice(0, 3);
  };

  return (
    <div className="stack">
      <BodyMap figure={settings.bodyFigure} label={label}
        shades={Object.fromEntries(MUSCLE_IDS.map((m) => [m, targetShade(sets[m], days, target)]))}
        legend={[[0, 'None'], [1, 'Under half of target'], [2, 'Below target'], [3, 'Target reached']]} />
      <p className="small muted">{sharedNote('higher')}</p>
      {MUSCLE_GROUPS.map(({ name, muscles }) => {
        const reached = muscles.filter(enough).length;
        const own = listed.get(name) ?? [];
        const ideas = ideasFor(muscles);
        return (
          <section key={name} className="group" aria-label={name}>
            <div className="group-head">
              <h3>{name}</h3>
              <span className="small muted">
                {reached === muscles.length ? 'On target' : muscles.length === 1 ? 'Below target' : `${reached} of ${muscles.length} on target`}
              </span>
            </div>
            <ul className="meters">
              {muscles.map((m) => (
                <Meter key={m} muscle={m} share={weekly(m) / target} shade={targetShade(sets[m], days, target)}
                  text={days === 7 ? setText(sets[m]) : `${setCount(weekly(m))} a week`} />
              ))}
            </ul>
            <ul className="list">
              {own.map(({ exercise, sets: n }) => (
                <li key={exercise.id}>
                  <Link className="list-link slim" to={`/exercises/${exercise.id}`}><strong className="grow">{exercise.name}</strong><span>{setText(n)}</span></Link>
                </li>
              ))}
              {ideas.map(({ muscle, exercise }) => (
                <li key={exercise.id}>
                  <Link className="list-link slim idea" to={`/exercises/${exercise.id}`}>
                    <span className="grow">{exercise.name}</span><span className="small">Try for {MUSCLES[muscle].name.toLowerCase()}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {listed.has('Other') && (
        <section className="group" aria-label="Other">
          <div className="group-head"><h3>Other</h3></div>
          <ul className="list">
            {listed.get('Other')!.map(({ exercise, sets: n }) => (
              <li key={exercise.id} className="list-link slim"><strong className="grow">{exercise.name}</strong><span>{setText(n)}</span></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** One workout isn't expected to train everything, so this only shows what it does train. */
export function RoutineMuscles({ sets, settings, label }: { sets: MuscleSets; settings: UserSettings; label: string }) {
  const trained = MUSCLE_IDS.filter((m) => sets[m] > 0).sort((a, b) => sets[b] - sets[a]);
  const most = Math.max(...trained.map((m) => sets[m]));
  const shade = (m: MuscleId) => Math.ceil((sets[m] / most) * 3) as Shade;
  return (
    <div className="stack">
      <BodyMap figure={settings.bodyFigure} label={label}
        shades={Object.fromEntries(trained.map((m) => [m, shade(m)]))}
        legend={[[0, 'None'], [1, 'Fewest sets'], [2, 'Some'], [3, 'Most sets']]} />
      <p className="small muted">{sharedNote('higher')}</p>
      <ul className="meters">
        {trained.map((m) => <Meter key={m} muscle={m} share={sets[m] / most} shade={shade(m)} text={setText(sets[m])} />)}
      </ul>
    </div>
  );
}
