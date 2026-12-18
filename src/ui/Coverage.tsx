import { Link } from 'react-router';
import type { Library } from '../data/queries';
import { MUSCLES, MUSCLE_IDS, type MuscleId } from '../domain/muscles';
import type { UserSettings } from '../domain/types';
import { exercisesFor, level, type MuscleSets } from '../domain/volume';
import { BodyMap, sharedNote, type Shade } from './BodyMap';

export const setCount = (n: number) => `${Math.round(n * 10) / 10}`;

export function targetShade(sets: number, days: number, target: number): Shade {
  if (sets <= 0) return 0;
  if (level(sets, days, target) === 'enough') return 3;
  return (sets / days) * 7 >= target / 2 ? 2 : 1;
}

/** Sets per muscle against the weekly target: the drawing, then every muscle as text, gaps first. */
export function Coverage({ sets, days, settings, library, planned, label }: {
  sets: MuscleSets; days: number; settings: UserSettings; library: Library; planned: Set<string>; label: string;
}) {
  const target = settings.weeklySetTarget;
  const weekly = (m: MuscleId) => (sets[m] / days) * 7;
  const shade = (m: MuscleId) => targetShade(sets[m], days, target);
  const group = (wanted: string) =>
    MUSCLE_IDS.filter((m) => level(sets[m], days, target) === wanted).sort((a, b) => sets[a] - sets[b]);
  const favorite = (id: string) => !!library.pref(id)?.favorite;

  return (
    <div className="stack">
      <BodyMap figure={settings.bodyFigure} label={label}
        shades={Object.fromEntries(MUSCLE_IDS.map((m) => [m, shade(m)]))}
        legend={[[0, 'None'], [1, 'Under half of target'], [2, 'Below target'], [3, 'Target reached']]} />
      <p className="small muted">{sharedNote('higher')}</p>
      {([['none', 'Not trained'], ['low', 'Below target'], ['enough', 'Target reached']] as const).map(([id, title]) => {
        const muscles = group(id);
        return muscles.length > 0 && (
          <section key={id} aria-label={title}>
            <h3>{title} ({muscles.length})</h3>
            <ul className="list">
              {muscles.map((m) => {
                const ideas = id === 'enough' ? [] : exercisesFor(m, library.list, favorite, planned, 2);
                return (
                  <li key={m} className="muscle">
                    <div className="row">
                      <strong className="grow">{MUSCLES[m].name}</strong>
                      <span>{setCount(sets[m])} {sets[m] === 1 ? 'set' : 'sets'}{days !== 7 && sets[m] > 0 && <span className="muted small"> · {setCount(weekly(m))} a week</span>}</span>
                    </div>
                    <div className="bar" aria-hidden="true"><i className={`shade-${shade(m)}`} style={{ width: `${Math.min(100, (weekly(m) / target) * 100)}%` }} /></div>
                    {id !== 'enough' && !ideas.length && <p className="small muted">Add sets to the exercises you already do for it.</p>}
                    {ideas.length > 0 && (
                      <p className="small try"><span className="muted">Try</span>{ideas.map((e) => <Link key={e.id} to={`/exercises/${e.id}`}>{e.name}</Link>)}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** One workout isn't expected to train everything, so this only shows what it does train. */
export function RoutineMuscles({ sets, settings, label }: { sets: MuscleSets; settings: UserSettings; label: string }) {
  const trained = MUSCLE_IDS.filter((m) => sets[m] > 0).sort((a, b) => sets[b] - sets[a]);
  const most = Math.max(...trained.map((m) => sets[m]));
  return (
    <div className="stack">
      <BodyMap figure={settings.bodyFigure} label={label}
        shades={Object.fromEntries(trained.map((m) => [m, Math.ceil((sets[m] / most) * 3) as Shade]))}
        legend={[[0, 'None'], [1, 'Fewest sets'], [2, 'Some'], [3, 'Most sets']]} />
      <p className="small muted">{sharedNote('higher')}</p>
      <ul className="list">
        {trained.map((m) => (
          <li key={m} className="muscle row"><strong className="grow">{MUSCLES[m].name}</strong><span>{setCount(sets[m])} {sets[m] === 1 ? 'set' : 'sets'}</span></li>
        ))}
      </ul>
    </div>
  );
}
