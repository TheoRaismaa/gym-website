import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useDb } from '../app/session';
import { addStarterPlan, duplicateRoutine, move, removeAllRoutines } from '../data/actions';
import { newId, patch, remove, save } from '../data/db';
import { live, useLibrary, useRoutines, useSettings } from '../data/queries';
import { groupOf } from '../domain/muscles';
import { byPosition } from '../domain/rotation';
import { STARTER_PLANS } from '../domain/starters';
import type { Exercise, RoutineExerciseRow } from '../domain/types';
import { plannedSetsPerMuscle } from '../domain/volume';
import { Coverage, RoutineMuscles } from '../ui/Coverage';
import { ExercisePicker, muscleNames } from '../ui/ExerciseList';
import { Icon } from '../ui/Icon';
import { NumberInput } from '../ui/NumberInput';
import { Confirm, Sheet } from '../ui/Sheet';

export function Routines() {
  const db = useDb();
  const navigate = useNavigate();
  const routines = useRoutines();
  const [starters, setStarters] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const library = useLibrary();
  const settings = useSettings();
  const lines = useLiveQuery(async () => live(await db.rows('routine_exercises').toArray()), [db]);
  if (!routines || !library || !settings || !lines) return null;

  const rotation = new Set(routines.filter((r) => r.in_rotation).map((r) => r.id));
  const planned = lines.filter((l) => rotation.has(l.routine_id));

  const create = async () => {
    const id = newId();
    const position = Math.max(0, ...routines.map((r) => r.position)) + 1;
    await save(db, 'routines', { id, name: 'New routine', notes: '', position, in_rotation: true });
    void navigate(`/routines/${id}`);
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>Routines</h1>
        <button className="btn" onClick={() => void create()}><Icon name="plus" />New routine</button>
      </div>
      {routines.length ? (
        <>
          <p className="muted">The rotation runs from top to bottom, then starts again.</p>
          <ul className="list">
            {routines.map((r, i) => (
              <li key={r.id} className="row">
                <Link className="list-link grow" to={`/routines/${r.id}`}>
                  <span>
                    <strong>{r.name}</strong>
                    <span className="small muted">{lines.filter((l) => l.routine_id === r.id).length} exercises{!r.in_rotation && ' · Not in rotation'}</span>
                  </span>
                </Link>
                <button className="icon-btn" aria-label={`Move ${r.name} up`} disabled={i === 0}
                  onClick={() => void move(db, 'routines', routines, i, -1)}><Icon name="up" /></button>
                <button className="icon-btn" aria-label={`Move ${r.name} down`} disabled={i === routines.length - 1}
                  onClick={() => void move(db, 'routines', routines, i, 1)}><Icon name="down" /></button>
              </li>
            ))}
          </ul>
          <div className="row wrap">
            <button className="btn" onClick={() => setStarters(true)}>Add another plan</button>
            <button className="btn danger" onClick={() => setRestarting(true)}>Start over</button>
          </div>
          {planned.length > 0 && (
            <section className="stack">
              <h2>Muscles in the full rotation</h2>
              <p className="muted">Planned sets if you finish the whole rotation once a week, against your target of {settings.weeklySetTarget}. Finish it twice and the sets double.</p>
              <Coverage days={7} settings={settings} library={library} label="Planned sets per muscle"
                sets={plannedSetsPerMuscle(planned.map((l) => ({ exercise: library.get(l.exercise_id), sets: l.target_sets })), settings)}
                exercises={planned.map((l) => ({ exercise: library.get(l.exercise_id), sets: l.target_sets }))} />
            </section>
          )}
        </>
      ) : (
        <section className="stack">
          <h2>Choose a plan</h2>
          <p className="muted">The app suggests the next workout in order, whichever day you train. You can edit everything later, or start over with another plan.</p>
          <PlanList />
        </section>
      )}
      {starters && <Sheet title="Add another plan" onClose={() => setStarters(false)}><PlanList onAdded={() => setStarters(false)} /></Sheet>}
      {restarting && (
        <Confirm title="Start over?" action="Remove routines"
          text={`This removes ${routines.length === 1 ? 'your routine' : `all ${routines.length} routines`}, including any changes you made to them. Then you can choose a plan again. Workouts you already logged are kept.`}
          onClose={() => setRestarting(false)} onConfirm={() => void removeAllRoutines(db)} />
      )}
    </div>
  );
}

function PlanList({ onAdded }: { onAdded?: () => void }) {
  const db = useDb();
  const [busy, setBusy] = useState(false);
  return (
    <ul className="list">
      {STARTER_PLANS.map((plan) => (
        <li key={plan.id} className="list-link">
          <span className="grow"><strong>{plan.name}</strong><span className="small muted">{plan.days} · {plan.routines.map((r) => r.name).join(', ')}</span></span>
          <button className="btn" disabled={busy} aria-label={`Add ${plan.name}`} onClick={async () => {
            setBusy(true);
            await addStarterPlan(db, plan);
            setBusy(false);
            onAdded?.();
          }}>Add</button>
        </li>
      ))}
    </ul>
  );
}

export function RoutineEdit() {
  const { id = '' } = useParams();
  const db = useDb();
  const navigate = useNavigate();
  const library = useLibrary();
  const settings = useSettings();
  const routine = useLiveQuery(async () => (await db.rows('routines').get(id)) ?? null, [db, id]);
  const lines = useLiveQuery(
    async () => live(await db.rows('routine_exercises').where('routine_id').equals(id).toArray()).sort(byPosition),
    [db, id],
  );
  const [picking, setPicking] = useState<RoutineExerciseRow | 'new' | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [name, setName] = useState<string | null>(null);
  if (!library || !settings || routine === undefined || !lines) return null;
  if (!routine || routine.deleted) {
    return <div className="page"><h1>This routine was deleted</h1><Link className="btn" to="/routines">Go to Routines</Link></div>;
  }

  const edit = (line: RoutineExerciseRow, fields: Partial<RoutineExerciseRow>) => void patch(db, 'routine_exercises', line.id, fields);
  // The group you start with comes first.
  const groups = [...new Set(lines.map((l) => groupOf(library.get(l.exercise_id).primary)))];
  const opened = lines.findIndex((l) => l.id === open);

  return (
    <div className="page">
      <Link className="btn quiet back" to="/routines"><Icon name="back" />Routines</Link>
      <h1 className="sr">Edit {routine.name}</h1>
      <div className="stack">
        <label className="field">Name
          <input maxLength={120} value={name ?? routine.name} onBlur={() => setName(null)}
            onChange={(e) => {
              setName(e.target.value);
              if (e.target.value.trim()) void patch(db, 'routines', id, { name: e.target.value.trim() });
            }} />
        </label>
        <label className="check">
          <input type="checkbox" checked={routine.in_rotation} onChange={(e) => void patch(db, 'routines', id, { in_rotation: e.target.checked })} />
          Include in rotation
        </label>
      </div>
      <section className="stack">
        <h2>Exercises</h2>
        {lines.length ? (
          <>
            <p className="small muted">The numbers show the order in your workout. Tap an exercise to change it.</p>
            {groups.map((group) => (
              <section key={group} className="group" aria-label={group}>
                <h3>{group}</h3>
                <ul className="list">
                  {lines.map((line, i) => {
                    const exercise = library.get(line.exercise_id);
                    return groupOf(exercise.primary) === group && (
                      <li key={line.id}>
                        <button className="list-link" aria-label={`Change ${exercise.name}`} aria-describedby={`line-${line.id}`} onClick={() => setOpen(line.id)}>
                          <span className="order">{i + 1}</span>
                          <span className="grow">
                            <strong>{exercise.name}</strong>
                            <span className="small muted" id={`line-${line.id}`}>{describeLine(line, exercise)}</span>
                          </span>
                          {line.suggested && <span className="tag">Suggestion</span>}
                          <Icon name="next" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </>
        ) : (
          <p className="empty muted">No exercises yet. Add the first one.</p>
        )}
        <button className="btn" onClick={() => setPicking('new')}><Icon name="plus" />Add exercise</button>
      </section>
      {lines.length > 0 && (
        <section className="stack">
          <h2>Muscles in this routine</h2>
          <RoutineMuscles settings={settings} label="Planned sets per muscle"
            sets={plannedSetsPerMuscle(lines.map((l) => ({ exercise: library.get(l.exercise_id), sets: l.target_sets })), settings)} />
        </section>
      )}
      <div className="row wrap">
        <button className="btn" onClick={async () => void navigate(`/routines/${await duplicateRoutine(db, routine)}`)}>Duplicate routine</button>
        <button className="btn danger" onClick={() => setDeleting(true)}>Delete routine</button>
      </div>
      {opened >= 0 && (
        <LineSheet line={lines[opened]} exercise={library.get(lines[opened].exercise_id)} index={opened} count={lines.length}
          onEdit={(fields) => edit(lines[opened], fields)} onMove={(by) => void move(db, 'routine_exercises', lines, opened, by)}
          onSwap={() => { setPicking(lines[opened]); setOpen(null); }} onClose={() => setOpen(null)}
          onRemove={() => { void remove(db, 'routine_exercises', lines[opened].id); setOpen(null); }} />
      )}
      {picking && (
        <ExercisePicker title={picking === 'new' ? 'Add exercise' : 'Swap exercise'} library={library} onClose={() => setPicking(null)}
          onPick={(exercise) => {
            const timed = exercise.tracking === 'time';
            const range = timed ? { rep_min: 30, rep_max: 60 } : { rep_min: 8, rep_max: 12 };
            if (picking !== 'new') {
              const sameKind = library.get(picking.exercise_id).tracking === exercise.tracking;
              return edit(picking, { exercise_id: exercise.id, suggested: false, ...(!sameKind && range) });
            }
            void save(db, 'routine_exercises', {
              id: newId(), routine_id: id, exercise_id: exercise.id, position: (lines.at(-1)?.position ?? 0) + 1,
              target_sets: 3, ...range, suggested: false,
            });
          }} />
      )}
      {deleting && (
        <Confirm title={`Delete ${routine.name}?`} text="Workouts you already logged are kept." action="Delete routine"
          onClose={() => setDeleting(false)} onConfirm={async () => { await remove(db, 'routines', id); void navigate('/routines'); }} />
      )}
    </div>
  );
}

const describeLine = (line: RoutineExerciseRow, exercise: Exercise) => {
  const range = line.rep_min === line.rep_max ? `${line.rep_min}` : `${line.rep_min}–${line.rep_max}`;
  return `${line.target_sets} ${line.target_sets === 1 ? 'set' : 'sets'} of ${range} ${exercise.tracking === 'time' ? 'seconds' : 'reps'}`;
};

/** Everything that can be changed about one exercise in a routine. Changes are saved right away. */
function LineSheet({ line, exercise, index, count, onEdit, onMove, onSwap, onRemove, onClose }: {
  line: RoutineExerciseRow; exercise: Exercise; index: number; count: number;
  onEdit: (fields: Partial<RoutineExerciseRow>) => void; onMove: (by: -1 | 1) => void;
  onSwap: () => void; onRemove: () => void; onClose: () => void;
}) {
  const unit = exercise.tracking === 'time' ? 'seconds' : 'reps';
  return (
    <Sheet title={exercise.name} onClose={onClose}>
      <p className="small muted">{muscleNames(exercise.primary)}</p>
      {/* Moving one end of the range past the other takes the other along, so it is always valid. */}
      <div className="targets">
        <label className="field">Sets
          <NumberInput min={1} max={20} value={line.target_sets} onValue={(v) => v && onEdit({ target_sets: v })} />
        </label>
        <label className="field">Lowest {unit}
          <NumberInput min={1} max={3600} value={line.rep_min} commitOnBlur
            onValue={(v) => v && onEdit({ rep_min: v, rep_max: Math.max(v, line.rep_max) })} />
        </label>
        <label className="field">Highest {unit}
          <NumberInput min={1} max={3600} value={line.rep_max} commitOnBlur
            onValue={(v) => v && onEdit({ rep_max: v, rep_min: Math.min(v, line.rep_min) })} />
        </label>
      </div>
      <div className="row">
        <span className="grow" role="status">Number {index + 1} of {count} in the workout</span>
        <button className="icon-btn" aria-label={`Move ${exercise.name} up`} disabled={index === 0} onClick={() => onMove(-1)}><Icon name="up" /></button>
        <button className="icon-btn" aria-label={`Move ${exercise.name} down`} disabled={index === count - 1} onClick={() => onMove(1)}><Icon name="down" /></button>
      </div>
      {line.suggested && (
        <div className="row">
          <span className="grow small muted">Suggested to fill a gap in the plan.</span>
          <button className="btn" onClick={() => onEdit({ suggested: false })}>Keep it</button>
        </div>
      )}
      <div className="stack">
        <button className="btn" onClick={onSwap}>Swap for another exercise</button>
        <Link className="btn" to={`/exercises/${exercise.id}`}>Instructions and video</Link>
        <button className="btn danger" onClick={onRemove}>Remove from routine</button>
      </div>
    </Sheet>
  );
}
