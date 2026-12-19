import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useDb } from '../app/session';
import { deleteExercise, exerciseHistory, restoreExercise, saveExercise, savePref } from '../data/actions';
import { newId } from '../data/db';
import { useLibrary, useSettings, weightStep, type Library } from '../data/queries';
import { tiktokAppSearchUrl, tiktokSearchUrl, webSearchUrl } from '../domain/catalog';
import { EQUIPMENT, MUSCLES, MUSCLE_IDS, type EquipmentId, type MuscleId } from '../domain/muscles';
import { bests, RECORD_NAMES, type RecordKind } from '../domain/records';
import type { Exercise } from '../domain/types';
import { cleanVideoUrl, tiktokPlayerUrl } from '../domain/video';
import { BodyMap } from '../ui/BodyMap';
import { ExerciseList, muscleNames } from '../ui/ExerciseList';
import { Icon } from '../ui/Icon';
import { NumberInput } from '../ui/NumberInput';
import { Confirm, Sheet } from '../ui/Sheet';
import { describeSet } from './Workout';

function FavoriteButton({ exercise, on }: { exercise: Exercise; on: boolean }) {
  const db = useDb();
  return (
    <button className="icon-btn" aria-pressed={on} aria-label={`Favorite: ${exercise.name}`}
      onClick={() => void savePref(db, exercise.id, { favorite: !on })}>
      <Icon name="star" filled={on} />
    </button>
  );
}

/** Phones and tablets can have the TikTok app. An iPad calls itself a Mac, but has a touch screen. */
const onPhone = /iPhone|iPad|Android/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export function Exercises() {
  const library = useLibrary();
  const [creating, setCreating] = useState(false);
  const [restoring, setRestoring] = useState(false);
  if (!library) return null;
  return (
    <div className="page">
      <div className="page-head">
        <h1>Exercises</h1>
        <button className="btn" onClick={() => setCreating(true)}><Icon name="plus" />New exercise</button>
      </div>
      <ExerciseList library={library} row={(e) => (
        <div className="row">
          <Link className="list-link grow" to={`/exercises/${e.id}`}>
            <span>
              <strong>{e.name}</strong>
              <span className="small muted">{muscleNames(e.primary)} · {EQUIPMENT[e.equipment]}{e.custom && ' · Yours'}</span>
            </span>
          </Link>
          <FavoriteButton exercise={e} on={!!library.pref(e.id)?.favorite} />
        </div>
      )} />
      {library.deleted.length > 0 && (
        <button className="btn quiet start" onClick={() => setRestoring(true)}>Deleted exercises ({library.deleted.length})</button>
      )}
      {restoring && <DeletedExercises library={library} onClose={() => setRestoring(false)} />}
      {creating && <ExerciseForm onClose={() => setCreating(false)} />}
    </div>
  );
}

function DeletedExercises({ library, onClose }: { library: Library; onClose: () => void }) {
  const db = useDb();
  return (
    <Sheet title="Deleted exercises" onClose={onClose}>
      {library.deleted.length ? (
        <ul className="list">
          {library.deleted.map((e) => (
            <li key={e.id} className="list-link">
              <span className="grow"><strong>{e.name}</strong><span className="small muted">{muscleNames(e.primary)} · {EQUIPMENT[e.equipment]}</span></span>
              <button className="btn" aria-label={`Restore ${e.name}`} onClick={() => void restoreExercise(db, e)}>Restore</button>
            </li>
          ))}
        </ul>
      ) : <p className="muted">Everything is back in your library.</p>}
    </Sheet>
  );
}

function MuscleChoice({ legend, chosen, onChange }: { legend: string; chosen: MuscleId[]; onChange: (m: MuscleId[]) => void }) {
  return (
    <fieldset>
      <legend className="small muted">{legend}</legend>
      <div className="filters tight">
        {MUSCLE_IDS.map((m) => (
          <label key={m} className="check">
            <input type="checkbox" checked={chosen.includes(m)}
              onChange={(e) => onChange(e.target.checked ? [...chosen, m] : chosen.filter((x) => x !== m))} />
            {MUSCLES[m].name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ExerciseForm({ exercise, onClose }: { exercise?: Exercise; onClose: () => void }) {
  const db = useDb();
  const navigate = useNavigate();
  const [primary, setPrimary] = useState<MuscleId[]>(exercise?.primary ?? []);
  const [secondary, setSecondary] = useState<MuscleId[]>(exercise?.secondary ?? []);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name')).trim();
    if (!name) return setError('Give the exercise a name.');
    if (!primary.length) return setError('Choose at least one main muscle, so it counts in your muscle map.');
    const id = exercise?.id ?? newId();
    await saveExercise(db, {
      id,
      name,
      equipment: form.get('equipment') as EquipmentId,
      primary,
      secondary: secondary.filter((m) => !primary.includes(m)),
      instructions: String(form.get('instructions')).split('\n').map((s) => s.trim()).filter(Boolean),
      tracking: form.get('tracking') as Exercise['tracking'],
      loadType: form.get('load') as Exercise['loadType'],
    }, exercise);
    onClose();
    if (!exercise) void navigate(`/exercises/${id}`);
  }

  return (
    <Sheet title={exercise ? 'Edit exercise' : 'New exercise'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <label className="field">Name<input name="name" required maxLength={120} defaultValue={exercise?.name} /></label>
        <label className="field">Equipment
          <select name="equipment" defaultValue={exercise?.equipment ?? 'machine'}>
            {Object.entries(EQUIPMENT).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="field">Weight
          <select name="load" defaultValue={exercise?.loadType ?? 'external'}>
            <option value="external">Log the weight used</option>
            <option value="bodyweight">Bodyweight only</option>
            <option value="added">Bodyweight, plus weight when you add it</option>
          </select>
        </label>
        <label className="field">What you count
          <select name="tracking" defaultValue={exercise?.tracking ?? 'reps'}>
            <option value="reps">Reps</option>
            <option value="time">Seconds</option>
          </select>
        </label>
        <MuscleChoice legend="Main muscles" chosen={primary} onChange={setPrimary} />
        <MuscleChoice legend="Also works" chosen={secondary} onChange={setSecondary} />
        <label className="field">Instructions, one step per line
          <textarea name="instructions" maxLength={8000} defaultValue={exercise?.instructions.join('\n')} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary">Save exercise</button>
      </form>
    </Sheet>
  );
}

export function ExerciseDetail() {
  const { id = '' } = useParams();
  const db = useDb();
  const navigate = useNavigate();
  const library = useLibrary();
  const settings = useSettings();
  const [dialog, setDialog] = useState<'edit' | 'delete' | 'video' | null>(null);
  const [playing, setPlaying] = useState(false);
  const records = useLiveQuery(async () => bests((await exerciseHistory(db, id)).map((h) => h.set)), [db, id]);
  if (!library || !settings) return null;

  const exercise = library.get(id);
  const pref = library.pref(id);
  const player = pref?.video_url ? tiktokPlayerUrl(pref.video_url) : null;

  return (
    <div className="page">
      <Link className="btn quiet back" to="/exercises"><Icon name="back" />Exercises</Link>
      <div className="page-head">
        <div><h1>{exercise.name}</h1><p className="muted">{EQUIPMENT[exercise.equipment]}</p></div>
        <FavoriteButton exercise={exercise} on={!!pref?.favorite} />
      </div>
      <section className="stack">
        <h2>How to do it</h2>
        {exercise.instructions.length
          ? <ol className="steps">{exercise.instructions.map((step, i) => <li key={i}>{step}</li>)}</ol>
          : <p className="muted">No instructions yet.</p>}
      </section>
      <section className="stack">
        <h2>Muscles</h2>
        {exercise.primary.length > 0 && (
          <BodyMap figure={settings.bodyFigure} label={`Muscles trained by ${exercise.name}`}
            shades={{ ...Object.fromEntries(exercise.secondary.map((m) => [m, 1])), ...Object.fromEntries(exercise.primary.map((m) => [m, 3])) }}
            legend={[[3, 'Main'], [1, 'Also works']]} />
        )}
        <p><span className="muted">Main: </span>{muscleNames(exercise.primary) || 'None chosen'}</p>
        {exercise.secondary.length > 0 && <p><span className="muted">Also works: </span>{muscleNames(exercise.secondary)}</p>}
      </section>
      <section className="stack">
        <h2>Your records</h2>
        {records && Object.keys(records).length > 0 ? (
          <dl className="facts">
            {(Object.keys(RECORD_NAMES) as RecordKind[]).filter((k) => records[k]).map((k) => (
              <div key={k}>
                <dt>{RECORD_NAMES[k]}</dt>
                <dd>
                  <strong>{records[k]!.value} {{ weight: 'kg', oneRepMax: 'kg', reps: 'reps', time: 's' }[k]}</strong>
                  <span className="small muted">{describeSet(records[k]!.set)}, {new Date(records[k]!.set.completed_at!).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                </dd>
              </div>
            ))}
          </dl>
        ) : <p className="muted">Complete a set of this exercise and your records appear here.</p>}
      </section>
      <section className="stack">
        <h2>Video</h2>
        {playing && player && (
          <iframe className="video" src={player} title={`${exercise.name} video on TikTok`}
            allow="fullscreen; encrypted-media" referrerPolicy="strict-origin-when-cross-origin" />
        )}
        <div className="row wrap">
          {player && !playing && <button className="btn" onClick={() => setPlaying(true)}>Play here</button>}
          {pref?.video_url ? (
            <a className="btn" target="_blank" rel="noopener noreferrer" href={pref.video_url}>Open video</a>
          ) : (
            <>
              {onPhone
                ? <a className="btn" href={tiktokAppSearchUrl(exercise.name)}>Search TikTok</a>
                : <a className="btn" target="_blank" rel="noopener noreferrer" href={tiktokSearchUrl(exercise.name)}>Search TikTok</a>}
              <a className="btn" target="_blank" rel="noopener noreferrer" href={webSearchUrl(exercise.name)}>Search on the web</a>
            </>
          )}
          <button className="btn" onClick={() => setDialog('video')}>{pref?.video_url ? 'Change video' : 'Add a video link'}</button>
        </div>
        <p className="small muted">Videos need a connection. {player && !playing && 'TikTok only loads if you play it.'}</p>
      </section>
      <section className="stack">
        <h2>When logging</h2>
        <div className="filters">
          <label className="field">Rest after a set (seconds)
            <NumberInput value={pref?.rest_seconds ?? settings.defaultRestSeconds} max={3600} commitOnBlur
              onValue={(v) => void savePref(db, id, { rest_seconds: v })} />
          </label>
          <label className="field">Weight step (kg)
            <NumberInput decimal min={0.25} max={100} value={weightStep(exercise, pref)} commitOnBlur
              onValue={(v) => void savePref(db, id, { weight_step: v })} />
          </label>
        </div>
      </section>
      {library.deleted.some((e) => e.id === id) && (
        <div className="row wrap">
          <span className="grow muted">You deleted this exercise.</span>
          <button className="btn" onClick={() => void restoreExercise(db, exercise)}>Restore exercise</button>
        </div>
      )}
      {library.list.some((e) => e.id === id) && (
        <div className="row wrap">
          <button className="btn" onClick={() => setDialog('edit')}>Edit exercise</button>
          <button className="btn danger" onClick={() => setDialog('delete')}>Delete exercise</button>
        </div>
      )}
      {dialog === 'edit' && <ExerciseForm exercise={exercise} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && (
        <Confirm title={`Delete ${exercise.name}?`} text="It disappears from your library. Routines and workouts that already have it keep it. You can restore it at the bottom of Exercises."
          action="Delete exercise" onClose={() => setDialog(null)}
          onConfirm={async () => { await deleteExercise(db, exercise); void navigate('/exercises'); }} />
      )}
      {dialog === 'video' && (
        <VideoForm id={id} current={pref?.video_url ?? ''} onClose={() => { setPlaying(false); setDialog(null); }} />
      )}
    </div>
  );
}

function VideoForm({ id, current, onClose }: { id: string; current: string; onClose: () => void }) {
  const db = useDb();
  const [error, setError] = useState('');
  return (
    <Sheet title="Video link" onClose={onClose}>
      <form className="stack" onSubmit={async (event) => {
        event.preventDefault();
        const raw = String(new FormData(event.currentTarget).get('url')).trim();
        const url = raw ? cleanVideoUrl(raw) : null;
        if (raw && !url) return setError('Paste a full link that starts with https://');
        await savePref(db, id, { video_url: url });
        onClose();
      }}>
        <label className="field">Link
          <input name="url" type="url" inputMode="url" placeholder="https://www.tiktok.com/@name/video/…" defaultValue={current} />
        </label>
        <p className="small muted">Full TikTok links can play inside the app. Short links open in TikTok. Leave it empty to go back to the search.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary">Save link</button>
      </form>
    </Sheet>
  );
}
