import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useDb } from '../app/session';
import { exerciseHistory } from '../data/actions';
import { patch, remove } from '../data/db';
import { live, useLibrary } from '../data/queries';
import { dayOf, showDay } from '../domain/dates';
import { BROKEN_NAMES, recordsBroken } from '../domain/records';
import { byPosition } from '../domain/rotation';
import type { SetRow } from '../domain/types';
import { Icon } from '../ui/Icon';
import { NumberInput } from '../ui/NumberInput';
import { Confirm, Sheet } from '../ui/Sheet';
import { describeSet } from './Workout';

/** A finished workout. Sets can be corrected, and records and charts follow, as they are calculated from the sets. */
export function WorkoutDetail() {
  const { id = '' } = useParams();
  const db = useDb();
  const navigate = useNavigate();
  const library = useLibrary();
  const [editing, setEditing] = useState<{ set: SetRow; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const workout = useLiveQuery(async () => (await db.rows('workouts').get(id)) ?? null, [db, id]);
  const all = useLiveQuery(async () => {
    const rows = live(await db.rows('workout_exercises').where('workout_id').equals(id).toArray()).sort(byPosition);
    return Promise.all(rows.map(async (row) => {
      const history = await exerciseHistory(db, row.exercise_id);
      const workoutOf = new Map(history.map((h) => [h.set.id, h.workoutId]));
      const sets = live(await db.rows('sets').where('workout_exercise_id').equals(row.id).toArray());
      return {
        row,
        sets: sets.filter((s) => s.completed_at).sort(byPosition),
        records: recordsBroken(history.map((h) => h.set), (set) => workoutOf.get(set.id)!),
      };
    }));
  }, [db, id]);

  const entries = all?.filter(({ sets }) => sets.length);
  if (!library || workout === undefined || !entries) return null;
  if (!workout || workout.deleted || !workout.finished_at) {
    return <div className="page"><h1>Workout not found</h1><Link className="btn" to="/progress">Go to Progress</Link></div>;
  }
  const minutes = Math.round((Date.parse(workout.finished_at) - Date.parse(workout.started_at)) / 60_000);
  const day = dayOf(Date.parse(workout.started_at));

  return (
    <div className="page">
      <Link className="btn quiet back" to={`/progress?view=calendar&month=${day.slice(0, 7)}`}><Icon name="back" />Progress</Link>
      <div>
        <h1>{workout.name}</h1>
        <p className="muted">{showDay(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, {Math.max(1, minutes)} min</p>
      </div>
      {entries.map(({ row, sets, records }) => {
        const exercise = library.get(row.exercise_id);
        return (
          <section key={row.id} className="stack" aria-label={exercise.name}>
            <h2><Link to={`/exercises/${exercise.id}`}>{exercise.name}</Link></h2>
            <ul className="list">
              {sets.map((set, i) => (
                <li key={set.id}>
                  <button className="list-link" aria-label={`Edit set ${i + 1}, ${describeSet(set)}`}
                    onClick={() => setEditing({ set, name: `${exercise.name}, set ${i + 1}` })}>
                    <span className="muted">{i + 1}</span>
                    <span className="grow">
                      <strong>{describeSet(set)}</strong>
                      {records.has(set.id) && <span className="record">Record: {records.get(set.id)!.map((k) => BROKEN_NAMES[k]).join(', ')}</span>}
                    </span>
                    <span className="small muted">Edit</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <button className="btn danger start" onClick={() => setDeleting(true)}>Delete workout</button>
      {editing && <SetForm key={editing.set.id} {...editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <Confirm title={`Delete ${workout.name}?`} text="Its sets no longer count in your records, charts and muscle map." action="Delete workout"
          onClose={() => setDeleting(false)} onConfirm={async () => { await remove(db, 'workouts', id); void navigate('/progress'); }} />
      )}
    </div>
  );
}

function SetForm({ set, name, onClose }: { set: SetRow; name: string; onClose: () => void }) {
  const db = useDb();
  const timed = set.duration_seconds !== null;
  const weighted = set.load_type !== 'bodyweight';
  const [weight, setWeight] = useState(set.weight_kg);
  const [amount, setAmount] = useState(timed ? set.duration_seconds : set.reps);
  const ready = !!amount && (set.load_type === 'external' ? weight !== null : true);
  return (
    <Sheet title={name} onClose={onClose}>
      <form className="stack" onSubmit={async (event) => {
        event.preventDefault();
        if (!ready) return;
        await patch(db, 'sets', set.id, { ...(weighted && { weight_kg: weight }), ...(timed ? { duration_seconds: amount } : { reps: amount }) });
        onClose();
      }}>
        <div className="filters">
          {weighted && <label className="field">{set.load_type === 'added' ? 'Added weight (kg)' : 'Weight (kg)'}<NumberInput decimal max={2000} value={weight} onValue={setWeight} /></label>}
          <label className="field">{timed ? 'Seconds' : 'Reps'}<NumberInput max={timed ? 3600 : 1000} value={amount} onValue={setAmount} /></label>
        </div>
        <button className="btn primary" disabled={!ready}>Save changes</button>
        <button type="button" className="btn danger" onClick={async () => { await remove(db, 'sets', set.id); onClose(); }}>Delete set</button>
      </form>
    </Sheet>
  );
}
