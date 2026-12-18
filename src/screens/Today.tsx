import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useDb } from '../app/session';
import { startWorkout } from '../data/actions';
import { live, useActiveWorkout, useLibrary, useRoutines, useSettings, useTrainedSets, type Library } from '../data/queries';
import { addDays, dayOf, mondayOf, showDay } from '../domain/dates';
import { MUSCLE_IDS } from '../domain/muscles';
import { weeklyStreak } from '../domain/progress';
import { recordsBroken } from '../domain/records';
import { nextRoutine } from '../domain/rotation';
import type { UserSettings, WorkoutRow } from '../domain/types';
import { DAY, level, setsPerMuscle, type TrainedSet } from '../domain/volume';
import { BodyMap } from '../ui/BodyMap';
import { targetShade } from '../ui/Coverage';
import { Icon } from '../ui/Icon';
import { SyncBadge } from '../ui/SyncBadge';

const count = (n: number, one: string) => `${n.toLocaleString('en-GB')} ${one}${n === 1 ? '' : 's'}`;

/** The start screen: what to do now, and how it's going. Everything here links to the screen with the details. */
export function Today() {
  const db = useDb();
  const navigate = useNavigate();
  const library = useLibrary();
  const settings = useSettings();
  const trained = useTrainedSets(library);
  const routines = useRoutines();
  const active = useActiveWorkout();
  const workouts = useLiveQuery(async () => live(await db.rows('workouts').toArray()), [db]);
  const next = routines && workouts ? nextRoutine(routines, workouts) : null;
  const lines = useLiveQuery(
    async () => (next ? live(await db.rows('routine_exercises').where('routine_id').equals(next.id).toArray()) : []),
    [db, next?.id],
  );
  const [busy, setBusy] = useState(false);
  if (!library || !settings || !trained || !routines || !workouts || active === undefined) return null;

  const start = async (empty: boolean) => {
    if (busy) return;
    setBusy(true);
    if (!active) await startWorkout(db, empty ? null : next, library.get);
    void navigate('/workout');
  };
  const now = Date.now();
  const finished = workouts.filter((w) => w.finished_at).sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Today</h1>
          <p className="muted">{showDay(dayOf(now), { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </div>
        <div className="row">
          <SyncBadge />
          <Link className="icon-btn phone-only" to="/settings" aria-label="Settings"><Icon name="settings" /></Link>
        </div>
      </div>

      <Week finished={finished} now={now} />

      <section className="next" aria-label={active ? 'Workout in progress' : 'Next workout'}>
        {active ? (
          <>
            <p className="muted">In progress</p>
            <h2 className="next-name">{active.name}</h2>
          </>
        ) : next ? (
          <>
            <p className="muted">Next workout</p>
            <h2 className="next-name">{next.name}</h2>
            <p className="muted">
              {lines?.length ? `${count(lines.length, 'exercise')}, ${count(lines.reduce((sum, l) => sum + l.target_sets, 0), 'set')}` : 'No exercises yet. Add some in Routines.'}
            </p>
            <button className="btn primary big" disabled={busy} onClick={() => void start(false)}>Start {next.name}</button>
          </>
        ) : (
          <>
            <h2 className="next-name">{routines.length ? 'What’s next?' : 'Ready to start?'}</h2>
            <p className="muted">
              {routines.length
                ? 'None of your routines is in the rotation. Add one, and your next workout shows up here.'
                : 'Pick a ready-made plan or build your own. After that, your next workout always waits here.'}
            </p>
            <Link className="btn primary big" to="/routines">{routines.length ? 'Go to Routines' : 'Choose a plan'}</Link>
          </>
        )}
        {!active && <button className="btn" disabled={busy} onClick={() => void start(true)}>Start an empty workout</button>}
      </section>

      {trained.length > 0 && <MuscleSummary trained={trained} settings={settings} now={now} />}
      {finished.length > 0 && <LastWorkout workout={finished[0]} trained={trained} library={library} />}
    </div>
  );
}

function Week({ finished, now }: { finished: WorkoutRow[]; now: number }) {
  const today = dayOf(now);
  const monday = mondayOf(today);
  const perDay = new Map<string, number>();
  for (const w of finished) {
    const day = dayOf(Date.parse(w.started_at));
    if (day >= monday) perDay.set(day, (perDay.get(day) ?? 0) + 1);
  }
  const total = [...perDay.values()].reduce((a, b) => a + b, 0);
  const streak = weeklyStreak(finished.map((w) => Date.parse(w.started_at)), now);
  return (
    <section className="stack" aria-label="This week">
      <ul className="week">
        {Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((day) => {
          const done = perDay.get(day) ?? 0;
          return (
            <li key={day} aria-current={day === today ? 'date' : undefined} className={done ? 'trained' : undefined}>
              <span aria-hidden="true">{showDay(day, { weekday: 'short' })}</span>
              <span className="day">{done ? <Icon name="check" /> : Number(day.slice(8))}</span>
              <span className="sr">{showDay(day, { weekday: 'long', day: 'numeric', month: 'long' })}{done > 0 && `, ${count(done, 'workout')}`}</span>
            </li>
          );
        })}
      </ul>
      <p>
        <strong>{count(total, 'workout')} this week</strong>
        {streak > 0 && <span className="muted">{total ? `, ${count(streak, 'week')} in a row` : `. One before Monday keeps your streak of ${count(streak, 'week')}.`}</span>}
      </p>
    </section>
  );
}

function MuscleSummary({ trained, settings, now }: { trained: TrainedSet[]; settings: UserSettings; now: number }) {
  const sets = setsPerMuscle(trained, settings, now - 7 * DAY);
  const target = settings.weeklySetTarget;
  const amount = (wanted: string) => MUSCLE_IDS.filter((m) => level(sets[m], 7, target) === wanted).length;
  return (
    <section className="stack">
      <h2>Muscles, last 7 days</h2>
      <Link className="summary" to="/muscles">
        <BodyMap figure={settings.bodyFigure} label="Sets per muscle in the last 7 days"
          shades={Object.fromEntries(MUSCLE_IDS.map((m) => [m, targetShade(sets[m], 7, target)]))} />
        <span className="stack grow">
          {([['enough', 'on target', '3'], ['low', 'below target', 'below'], ['none', 'not trained', '0']] as const).map(([id, text, shade]) => (
            <span key={id} className="row"><i className={`swatch shade-${shade}`} /><span><strong>{amount(id)}</strong> {text}</span></span>
          ))}
        </span>
        <Icon name="next" />
      </Link>
    </section>
  );
}

function LastWorkout({ workout, trained, library }: { workout: WorkoutRow; trained: TrainedSet[]; library: Library }) {
  const own = trained.filter((t) => t.workoutId === workout.id);
  const kg = Math.round(own.reduce((sum, { set }) => sum + (set.load_type === 'assisted' ? 0 : (set.weight_kg ?? 0) * (set.reps ?? 0)), 0));
  const ids = new Set(own.map((t) => t.exercise.id));
  const records = [...ids].flatMap((id) => {
    const history = trained.filter((t) => t.exercise.id === id);
    const workoutOf = new Map(history.map((t) => [t.set.id, t.workoutId]));
    const broken = recordsBroken(history.map((t) => t.set), (set) => workoutOf.get(set.id)!);
    return own.some((t) => broken.has(t.set.id)) ? [library.get(id).name] : [];
  });
  return (
    <section className="stack">
      <h2>Last workout</h2>
      <ul className="list">
        <li>
          <Link className="list-link" to={`/workouts/${workout.id}`}>
            <span className="grow">
              <strong>{workout.name}</strong>
              <span className="small muted">
                {showDay(dayOf(Date.parse(workout.started_at)), { weekday: 'short', day: 'numeric', month: 'short' })}, {count(own.length, 'set')}{kg > 0 && `, ${kg.toLocaleString('en-GB')} kg lifted`}
              </span>
              {records.length > 0 && <span className="record">New records: {records.join(', ')}</span>}
            </span>
            <Icon name="next" />
          </Link>
        </li>
      </ul>
      <Link className="small muted start" to="/progress">All workouts</Link>
    </section>
  );
}
