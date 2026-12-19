import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { adjustRest, clock, startRest, stopRest, togglePause, useRest } from '../app/restTimer';
import { useDb } from '../app/session';
import { addSet, addToWorkout, applySuggestion, changeSet, exerciseHistory, finishWorkout, lastSession, move, savePref, type SetValues } from '../data/actions';
import { patch, remove } from '../data/db';
import { live, useActiveWorkout, useLibrary, useSettings, weightStep } from '../data/queries';
import { suggest, type Suggestion } from '../domain/progression';
import { BROKEN_NAMES, recordsBroken, type RecordKind } from '../domain/records';
import { byPosition } from '../domain/rotation';
import type { Exercise, SetRow, WorkoutExerciseRow } from '../domain/types';
import { ExercisePicker } from '../ui/ExerciseList';
import { Icon } from '../ui/Icon';
import { NumberInput } from '../ui/NumberInput';
import { Confirm, Sheet } from '../ui/Sheet';

interface Entry {
  row: WorkoutExerciseRow;
  exercise: Exercise;
  sets: SetRow[];
  last: SetRow[];
  /** Sets that had to be done last time before adding weight. */
  required: number;
  records: Map<string, RecordKind[]>;
}

export function describeSet(set: SetRow) {
  const timed = set.duration_seconds !== null;
  const amount = timed ? `${set.duration_seconds} s` : `${set.reps ?? '–'}`;
  if (set.load_type === 'bodyweight') return timed ? amount : `${amount} reps`;
  if (set.load_type === 'added') return set.weight_kg ? `+${set.weight_kg} kg × ${amount}` : timed ? amount : `${amount} reps`;
  return `${set.weight_kg ?? '–'} kg × ${amount}`;
}

/** Keeps the screen on while logging. The browser drops the lock when the app is hidden, so ask again on return. */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let gone = false;
    const request = async () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      try {
        lock = await navigator.wakeLock.request('screen');
        if (gone) void lock.release();
      } catch {
        // Low Power Mode can refuse. Logging works without it.
      }
    };
    void request();
    document.addEventListener('visibilitychange', request);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release();
    };
  }, []);
}

export function Workout() {
  const db = useDb();
  const navigate = useNavigate();
  const library = useLibrary();
  const settings = useSettings();
  const workout = useActiveWorkout();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [menu, setMenu] = useState<Entry | null>(null);
  const [dialog, setDialog] = useState<'add' | 'finish' | 'discard' | null>(null);
  const lastCompletion = useRef(0);
  useWakeLock();

  const today = useLiveQuery(async () => {
    if (!workout) return undefined;
    const rows = live(await db.rows('workout_exercises').where('workout_id').equals(workout.id).toArray()).sort(byPosition);
    return Promise.all(rows.map(async (row) => (
      { row, sets: live(await db.rows('sets').where('workout_exercise_id').equals(row.id).toArray()).sort(byPosition) })));
  }, [db, workout?.id]);

  // Earlier workouts are read separately, so years of history aren't read again after every tap.
  const exerciseIds = today && [...new Set(today.map(({ row }) => row.exercise_id))].sort().join(' ');
  const earlier = useLiveQuery(async () => {
    if (!workout || exerciseIds === undefined) return undefined;
    const lines = workout.routine_id ? live(await db.rows('routine_exercises').where('routine_id').equals(workout.routine_id).toArray()) : [];
    return new Map(await Promise.all(exerciseIds.split(' ').filter(Boolean).map(async (id) => {
      const last = await lastSession(db, id, workout.id);
      const required = lines.find((line) => line.exercise_id === id)?.target_sets ?? last.planned;
      return [id, { history: await exerciseHistory(db, id, workout.id), last: last.sets, required }] as const;
    })));
  }, [db, workout?.id, workout?.routine_id, exerciseIds]);

  const entries = useMemo((): Entry[] | undefined => {
    if (!today || !earlier || !library) return undefined;
    return today.map(({ row, sets }) => {
      const { history, last, required } = earlier.get(row.exercise_id) ?? { history: [], last: [], required: 0 };
      const workoutOf = new Map(history.map((h) => [h.set.id, h.workoutId]));
      const now = today.filter((t) => t.row.exercise_id === row.exercise_id).flatMap((t) => t.sets);
      return {
        row, sets, last, required,
        exercise: library.get(row.exercise_id),
        records: recordsBroken([...history.map((h) => h.set), ...now], (set) => workoutOf.get(set.id) ?? row.workout_id),
      };
    });
  }, [today, earlier, library]);

  if (workout === null) {
    return (
      <div className="page">
        <h1>No workout in progress</h1>
        <Link className="btn primary" to="/">Go to Today</Link>
      </div>
    );
  }
  if (!workout || !library || !settings || !entries) return null;

  const all = entries.flatMap((entry) => entry.sets.map((set) => ({ entry, set })));
  const records = all.flatMap(({ entry, set }) => {
    const kinds = entry.records.get(set.id);
    return kinds ? [{ id: set.id, name: entry.exercise.name, set, kinds }] : [];
  });
  const done = all.filter(({ set }) => set.completed_at).length;
  // By default, carry on from the set completed last, not from the top of the list.
  const lastDone = all.reduce((latest, { set }, i) => {
    if (!set.completed_at) return latest;
    return latest < 0 || Date.parse(set.completed_at) > Date.parse(all[latest].set.completed_at!) ? i : latest;
  }, -1);
  const current =
    all.find(({ set }) => set.id === selectedId) ??
    all.slice(lastDone + 1).find(({ set }) => !set.completed_at) ??
    all.find(({ set }) => !set.completed_at);

  const complete = async ({ entry, set }: { entry: Entry; set: SetRow }) => {
    // After a set is done, the same button belongs to the next one. A double tap must not complete both.
    if (!set.completed_at && Date.now() - lastCompletion.current < 600) return;
    setSelectedId(null);
    if (set.completed_at) return;
    lastCompletion.current = Date.now();
    startRest(entry.exercise.name, library.pref(entry.exercise.id)?.rest_seconds ?? settings.defaultRestSeconds);
    await patch(db, 'sets', set.id, { completed_at: new Date().toISOString() });
  };

  const leave = async (action: () => Promise<void>) => {
    stopRest();
    await action();
    void navigate('/');
  };

  return (
    <div className="page workout">
      <div className="page-head">
        <div>
          <h1>{workout.name}</h1>
          <p className="muted">{done} of {all.length} sets done</p>
        </div>
        <div className="row">
          <Link className="icon-btn" to="/" aria-label="Back to Today, keep workout open"><Icon name="down" /></Link>
          <button className="btn" onClick={() => setDialog(done ? 'finish' : 'discard')}>Finish</button>
        </div>
      </div>

      {entries.length === 0 && <p className="empty muted">Add your first exercise to start logging.</p>}
      {entries.map((entry) => (
        <section key={entry.row.id} className="we" aria-label={entry.exercise.name}>
          <div className="we-head">
            <div>
              <h2>{entry.exercise.name}</h2>
              <p className="small muted">{entry.row.rep_min}–{entry.row.rep_max} {entry.exercise.tracking === 'time' ? 'seconds' : 'reps'}</p>
            </div>
            <button className="icon-btn" aria-label={`Options for ${entry.exercise.name}`} onClick={() => setMenu(entry)}><Icon name="more" /></button>
          </div>
          <SuggestionNote entry={entry} step={weightStep(entry.exercise, library.pref(entry.exercise.id))} />
          {entry.sets.map((set, i) => {
            const broken = entry.records.get(set.id);
            const before = entry.last[i];
            const isCurrent = current?.set.id === set.id;
            return (
              <button key={set.id} className={`set${set.completed_at ? ' done' : ''}${isCurrent ? ' current' : ''}`}
                aria-current={isCurrent ? 'step' : undefined} onClick={() => setSelectedId(set.id)}>
                <span className="muted"><span className="sr">Set </span>{i + 1}</span>
                <span className="small muted">{before ? `Last ${describeSet(before)}` : 'First time'}</span>
                <span className="now">
                  {describeSet(set)}
                  {broken && <span className="record">Record: {broken.map((k) => BROKEN_NAMES[k]).join(', ')}</span>}
                </span>
                {set.completed_at ? <span className="now"><Icon name="check" /><span className="sr">Done</span></span> : <span />}
              </button>
            );
          })}
          <button className="btn quiet" onClick={() => void addSet(db, entry.sets, entry.row.id, entry.exercise)}><Icon name="plus" />Add set</button>
        </section>
      ))}
      <button className="btn" onClick={() => setDialog('add')}><Icon name="plus" />Add exercise</button>

      <aside className="dock" aria-label="Current set">
        <RestBar />
        {current ? (
          <Controls {...current} step={weightStep(current.entry.exercise, library.pref(current.entry.exercise.id))}
            onComplete={() => void complete(current)} />
        ) : all.length > 0 ? (
          <button className="btn primary big" onClick={() => setDialog('finish')}>Finish workout</button>
        ) : (
          <button className="btn primary big" onClick={() => setDialog('add')}>Add exercise</button>
        )}
      </aside>

      {dialog === 'add' && (
        <ExercisePicker title="Add exercise" library={library} onClose={() => setDialog(null)}
          onPick={(e) => void addToWorkout(db, workout.id, e, (entries.at(-1)?.row.position ?? 0) + 1)} />
      )}
      {dialog === 'finish' && (
        <Sheet title="Finish workout?" onClose={() => setDialog(null)}>
          <p className="muted">{done} sets will be saved.{done < all.length && ` The ${all.length - done} you didn’t do are left out.`}</p>
          {records.length > 0 && (
            <div className="stack">
              <h3>New records</h3>
              <ul className="list">
                {records.map((r) => (
                  <li key={r.id} className="list-link"><span>
                    <strong>{r.name}, {describeSet(r.set)}</strong>
                    <span className="small muted">{r.kinds.map((k) => BROKEN_NAMES[k]).join(', ')}</span>
                  </span></li>
                ))}
              </ul>
            </div>
          )}
          <button className="btn primary big" onClick={() => void leave(() => finishWorkout(db, workout))}>Finish workout</button>
          <button className="btn" onClick={() => setDialog(null)}>Keep going</button>
        </Sheet>
      )}
      {dialog === 'discard' && (
        <Confirm title="Discard this workout?" text="You haven’t completed any sets, so there is nothing to save." action="Discard workout"
          onClose={() => setDialog(null)} onConfirm={() => void leave(() => remove(db, 'workouts', workout.id))} />
      )}
      {menu && (
        <EntryMenu entry={menu} index={entries.findIndex((e) => e.row.id === menu.row.id)} rows={entries.map((e) => e.row)}
          rest={library.pref(menu.exercise.id)?.rest_seconds ?? settings.defaultRestSeconds} onClose={() => setMenu(null)} />
      )}
    </div>
  );
}

function describePlan({ sets }: Suggestion, exercise: Exercise) {
  const unit = exercise.tracking === 'time' ? ' s' : '';
  const texts = sets.map((s) => `${s.weight === null ? '' : `${s.weight} kg × `}${s.amount}${unit}`);
  const same = texts.every((t) => t === texts[0]);
  if (same) return `${texts.length} ${texts.length === 1 ? 'set' : 'sets'} of ${texts[0]}`;
  if (sets.every((s) => s.weight === sets[0].weight)) return `${sets[0].weight === null ? '' : `${sets[0].weight} kg × `}${sets.map((s) => s.amount).join(', ')}${unit}`;
  return texts.join(', ');
}

/** What to aim for today and why. It only changes the numbers when tapped. */
function SuggestionNote({ entry, step }: { entry: Entry; step: number }) {
  const db = useDb();
  const { exercise, row, sets, last, required } = entry;
  if (sets.every((s) => s.completed_at)) return null;
  const suggestion = suggest(last, {
    sets: sets.length, required, repMin: row.rep_min, repMax: row.rep_max, step, loadType: exercise.loadType, tracking: exercise.tracking,
  });
  if (!suggestion) return null;
  const filledIn = sets.every((set, i) => set.completed_at || (
    set.weight_kg === suggestion.sets[i].weight
    && (exercise.tracking === 'time' ? set.duration_seconds : set.reps) === suggestion.sets[i].amount));
  return (
    <div className="suggestion">
      <div className="grow">
        <p><strong>{suggestion.kind === 'increase' ? 'Go heavier' : 'Aim for'}: {describePlan(suggestion, exercise)}</strong></p>
        <p className="small muted">{suggestion.reason}</p>
      </div>
      {filledIn ? <span className="small muted">Filled in</span> : (
        <button className="btn" aria-label={`Use suggestion for ${exercise.name}`}
          onClick={() => void applySuggestion(db, sets, suggestion, exercise)}>Use</button>
      )}
    </div>
  );
}

function Controls({ entry, set, step, onComplete }: { entry: Entry; set: SetRow; step: number; onComplete: () => void }) {
  const db = useDb();
  const change = (next: (stored: SetRow) => Partial<SetValues>) => void changeSet(db, set.id, next);
  const timed = set.duration_seconds !== null;
  const weighted = set.load_type !== 'bodyweight';
  const amount = (timed ? set.duration_seconds : set.reps) ?? 0;
  const amountStep = timed ? 5 : 1;
  const setAmount = (value: number) => change(() => (timed ? { duration_seconds: value } : { reps: value }));
  const addAmount = (by: number) => change((stored) => {
    const value = Math.min(timed ? 3600 : 1000, Math.max(0, ((timed ? stored.duration_seconds : stored.reps) ?? 0) + by));
    return timed ? { duration_seconds: value } : { reps: value };
  });
  const addWeight = (by: number) => change((stored) => (
    { weight_kg: Math.min(2000, Math.round(Math.max(0, (stored.weight_kg ?? 0) + by) * 100) / 100) }));
  const added = set.load_type === 'added';
  const missing = weighted && !added && set.weight_kg === null ? 'Enter the weight' : amount < 1 ? `Enter the ${timed ? 'seconds' : 'reps'}` : null;

  return (
    <>
      <div className="dock-title">
        <strong>{entry.exercise.name}</strong>
        <span className="muted small nowrap">Set {entry.sets.findIndex((s) => s.id === set.id) + 1} of {entry.sets.length}</span>
      </div>
      {/* New fields for every set. The button below stays the same one, so it keeps the keyboard focus. */}
      <div className="steppers" key={set.id}>
        {weighted && (
          <Stepper label={added ? 'Added weight (kg)' : 'Weight (kg)'} less={() => addWeight(-step)} more={() => addWeight(step)}>
            <NumberInput decimal max={2000} aria-label="Weight in kg" placeholder="0" value={set.weight_kg} onValue={(v) => change(() => ({ weight_kg: v }))} />
          </Stepper>
        )}
        <Stepper label={timed ? 'Seconds' : 'Reps'} less={() => addAmount(-amountStep)} more={() => addAmount(amountStep)}>
          <NumberInput max={timed ? 3600 : 1000} aria-label={timed ? 'Seconds' : 'Reps'} value={amount} onValue={(v) => setAmount(v ?? 0)} />
        </Stepper>
      </div>
      {set.completed_at ? (
        <div className="row">
          <button className="btn grow" onClick={() => void patch(db, 'sets', set.id, { completed_at: null })}>Mark as not done</button>
          <button className="btn primary grow" onClick={onComplete}>Back to next set</button>
        </div>
      ) : (
        <button className="btn primary big" disabled={!!missing} onClick={onComplete}>{missing ?? 'Complete set'}</button>
      )}
    </>
  );
}

function Stepper({ label, less, more, children }: { label: string; less: () => void; more: () => void; children: ReactNode }) {
  return (
    <div className="stepper">
      <span className="small muted" aria-hidden="true">{label}</span>
      <div>
        <button aria-label={`Less: ${label}`} onClick={less}><Icon name="minus" /></button>
        {children}
        <button aria-label={`More: ${label}`} onClick={more}><Icon name="plus" /></button>
      </div>
    </div>
  );
}

function RestBar() {
  const rest = useRest();
  if (!rest) return null;
  return (
    <div className="rest" role="group" aria-label="Rest timer">
      <div className="row">
        <span className="grow">
          <span className="small muted">{rest.paused ? 'Paused' : 'Rest'}</span>
          <span className="rest-time">{clock(rest.left)}</span>
        </span>
        <button className="btn" aria-label="15 seconds less" onClick={() => adjustRest(-15)}>−15</button>
        <button className="btn" aria-label="15 seconds more" onClick={() => adjustRest(15)}>+15</button>
        <button className="btn" onClick={togglePause}>{rest.paused ? 'Resume' : 'Pause'}</button>
        <button className="btn" onClick={stopRest}>Skip</button>
      </div>
      <progress max={rest.total} value={rest.total - rest.left} aria-label="Rest progress" />
    </div>
  );
}

function EntryMenu({ entry, index, rows, rest, onClose }: {
  entry: Entry; index: number; rows: WorkoutExerciseRow[]; rest: number; onClose: () => void;
}) {
  const db = useDb();
  const act = (fn: () => Promise<void>) => () => { onClose(); void fn(); };
  const lastOpen = entry.sets.filter((s) => !s.completed_at).at(-1);
  return (
    <Sheet title={entry.exercise.name} onClose={onClose}>
      <label className="field">Rest after a set (seconds)
        <NumberInput value={rest} max={3600} onValue={(v) => v !== null && void savePref(db, entry.exercise.id, { rest_seconds: v })} />
      </label>
      <div className="stack">
        <Link className="btn" to={`/exercises/${entry.exercise.id}`}>Instructions and video</Link>
        <button className="btn" disabled={index === 0} onClick={act(() => move(db, 'workout_exercises', rows, index, -1))}>Move up</button>
        <button className="btn" disabled={index === rows.length - 1} onClick={act(() => move(db, 'workout_exercises', rows, index, 1))}>Move down</button>
        <button className="btn" disabled={!lastOpen} onClick={act(() => remove(db, 'sets', lastOpen!.id))}>Remove last unfinished set</button>
        <button className="btn danger" onClick={act(() => remove(db, 'workout_exercises', entry.row.id))}>Remove exercise</button>
      </div>
    </Sheet>
  );
}
