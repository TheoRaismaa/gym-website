import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useDb } from '../app/session';
import { addStarterPlan, startWorkout } from '../data/actions';
import { live, useActiveWorkout, useLibrary, useRoutines } from '../data/queries';
import { byPosition, nextRoutine } from '../domain/rotation';
import { STARTER_PLANS } from '../domain/starters';
import { Icon } from '../ui/Icon';
import { SyncBadge } from '../ui/SyncBadge';

export function Today() {
  const db = useDb();
  const navigate = useNavigate();
  const library = useLibrary();
  const routines = useRoutines();
  const active = useActiveWorkout();
  const workouts = useLiveQuery(async () => live(await db.rows('workouts').toArray()), [db]);
  const next = routines && workouts ? nextRoutine(routines, workouts) : null;
  const lines = useLiveQuery(
    async () => (next ? live(await db.rows('routine_exercises').where('routine_id').equals(next.id).toArray()).sort(byPosition) : []),
    [db, next?.id],
  );
  const [busy, setBusy] = useState(false);
  if (!library || !routines || !workouts || active === undefined) return null;

  const start = async (empty: boolean) => {
    if (busy) return;
    setBusy(true);
    if (!active) await startWorkout(db, empty ? null : next, library.get);
    void navigate('/workout');
  };
  const recent = workouts.filter((w) => w.finished_at).sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at)).slice(0, 5);

  return (
    <div className="page">
      <div className="page-head">
        <h1>Today</h1>
        <div className="row">
          <SyncBadge />
          <Link className="icon-btn phone-only" to="/settings" aria-label="Settings"><Icon name="settings" /></Link>
        </div>
      </div>
      {next ? (
        <section className="next" aria-label="Next workout">
          <p className="muted">Next in your rotation</p>
          <h2 className="next-name">{next.name}</h2>
          <p className="muted">{lines?.map((l) => library.get(l.exercise_id).name).join(', ') || 'No exercises yet. Add some in Routines.'}</p>
          {!active && <button className="btn primary big" disabled={busy} onClick={() => void start(false)}>Start {next.name}</button>}
          <p className="rotation">
            {routines.filter((r) => r.in_rotation).map((r) => <span key={r.id} aria-current={r.id === next.id ? 'step' : undefined}>{r.name}</span>)}
          </p>
        </section>
      ) : (
        <StarterPicker />
      )}
      {!active && <button className="btn" disabled={busy} onClick={() => void start(true)}>Start an empty workout</button>}
      {recent.length > 0 && (
        <section className="stack">
          <h2>Recent workouts</h2>
          <ul className="list">
            {recent.map((w) => (
              <li key={w.id}>
                <Link className="list-link" to={`/workouts/${w.id}`}>
                  <strong className="grow">{w.name}</strong>
                  <span className="muted small">{new Date(w.started_at).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                  <Icon name="next" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function StarterPicker() {
  const db = useDb();
  const [favorites, setFavorites] = useState(true);
  const [busy, setBusy] = useState(false);
  return (
    <section className="stack">
      <h2>Choose a starting rotation</h2>
      <p className="muted">The app suggests the next workout in order, whichever day you train. You can edit everything later.</p>
      <label className="check"><input type="checkbox" checked={favorites} onChange={(e) => setFavorites(e.target.checked)} />Mark the 16 core exercises as favorites</label>
      <ul className="list">
        {STARTER_PLANS.map((plan) => (
          <li key={plan.id} className="list-link">
            <span className="grow"><strong>{plan.name}</strong><span className="small muted">{plan.days} · {plan.routines.map((r) => r.name).join(', ')}</span></span>
            <button className="btn" disabled={busy} aria-label={`Add ${plan.name}`} onClick={async () => {
              setBusy(true);
              await addStarterPlan(db, plan, favorites);
              setBusy(false);
            }}>Add</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
