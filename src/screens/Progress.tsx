import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useDb } from '../app/session';
import { remove, save } from '../data/db';
import { live, useLibrary, useTrainedSets } from '../data/queries';
import { BODY_METRICS, BODY_METRIC_IDS, type BodyMetric } from '../domain/body';
import { addDays, dayOf, mondayOf, showDay } from '../domain/dates';
import { measuresFor, strengthOverTime, volumePerWeek, weeklyStreak, type StrengthMeasure } from '../domain/progress';
import { Chart } from '../ui/Chart';
import { Choice } from '../ui/Choice';
import { Icon } from '../ui/Icon';
import { NumberInput } from '../ui/NumberInput';

type View = 'calendar' | 'charts' | 'body';

export function Progress() {
  // In the address, so going back from a workout returns to the same view.
  const [params, setParams] = useSearchParams();
  const view: View = (['charts', 'body'] as const).find((v) => v === params.get('view')) ?? 'calendar';
  return (
    <div className="page">
      <h1>Progress</h1>
      <Choice legend="Show" value={view} onChange={(v) => setParams({ view: v }, { replace: true })}
        options={[['calendar', 'Calendar'], ['charts', 'Charts'], ['body', 'Body']]} />
      {view === 'calendar' ? <CalendarView /> : view === 'charts' ? <ChartsView /> : <BodyView />}
    </div>
  );
}

function CalendarView() {
  const db = useDb();
  const [params, setParams] = useSearchParams();
  const workouts = useLiveQuery(async () => live(await db.rows('workouts').toArray()).filter((w) => w.finished_at), [db]);
  if (!workouts) return null;

  const now = Date.now();
  const today = dayOf(now);
  const wanted = params.get('month') ?? '';
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(wanted) ? wanted : today.slice(0, 7);
  const go = (next: string) => setParams({ view: 'calendar', month: next }, { replace: true });
  const streak = weeklyStreak(workouts.map((w) => Date.parse(w.started_at)), now);
  const inMonth = workouts
    .filter((w) => dayOf(Date.parse(w.started_at)).startsWith(month))
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
  const perDay = new Map<string, number>();
  for (const w of inMonth) {
    const day = dayOf(Date.parse(w.started_at));
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
  }
  const weeks: string[][] = [];
  for (let monday = mondayOf(`${month}-01`); monday.slice(0, 7) <= month; monday = addDays(monday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(monday, i)));
  }
  const title = showDay(`${month}-01`, { month: 'long', year: 'numeric' });

  return (
    <>
      <section aria-label="Weekly streak">
        <p><strong className="big-number">{streak}</strong> {streak === 1 ? 'week' : 'weeks'} in a row</p>
        <p className="small muted">Weeks run Monday to Sunday and need one workout. Rest days never break your streak.</p>
      </section>
      <section className="stack">
        <div className="row">
          <h2 className="grow" aria-live="polite">{title}</h2>
          <button className="icon-btn" aria-label="Previous month" onClick={() => go(addDays(`${month}-01`, -1).slice(0, 7))}><Icon name="back" /></button>
          <button className="icon-btn" aria-label="Next month" disabled={month >= today.slice(0, 7)}
            onClick={() => go(addDays(`${month}-28`, 7).slice(0, 7))}><Icon name="next" /></button>
        </div>
        <table className="calendar">
          <caption className="sr">Workouts in {title}</caption>
          <thead><tr>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <th key={d} scope="col">{d}</th>)}</tr></thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week[0]}>
                {week.map((day) => {
                  const count = perDay.get(day) ?? 0;
                  return (
                    <td key={day} aria-current={day === today ? 'date' : undefined}>
                      {day.startsWith(month) && (
                        <span className={count ? 'trained' : undefined}>
                          {Number(day.slice(8))}{count > 0 && <span className="sr">, {count} {count === 1 ? 'workout' : 'workouts'}</span>}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {inMonth.length ? (
          <ul className="list">
            {inMonth.map((w) => (
              <li key={w.id}>
                <Link className="list-link" to={`/workouts/${w.id}`}>
                  <strong className="grow">{w.name}</strong>
                  <span className="muted small">{showDay(dayOf(Date.parse(w.started_at)), { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                  <Icon name="next" />
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="empty muted">No workouts in {title}.</p>}
      </section>
    </>
  );
}

const MEASURES: Record<StrengthMeasure, { name: string; unit: string }> = {
  oneRepMax: { name: 'Est. max', unit: 'kg' },
  weight: { name: 'Weight', unit: 'kg' },
  reps: { name: 'Reps', unit: 'reps' },
  time: { name: 'Time', unit: 'seconds' },
};
const weekLabel = (day: string) => `week of ${showDay(day)}`;

function ChartsView() {
  const library = useLibrary();
  const trained = useTrainedSets(library);
  const [range, setRange] = useState<'90' | '365' | 'all'>('90');
  const [volume, setVolume] = useState<'sets' | 'kg'>('sets');
  const [exerciseId, setExerciseId] = useState('');
  const [wanted, setWanted] = useState<StrengthMeasure>('oneRepMax');
  if (!library || !trained) return null;
  if (!trained.length) return <p className="empty muted">No sets logged yet. Your charts start with your first completed set.</p>;

  const now = Date.now();
  const from = range === 'all' ? undefined : addDays(dayOf(now), -Number(range));
  // The exercise trained most is shown first, as it has the most to show.
  const often = new Map<string, number>();
  for (const { exercise } of trained) often.set(exercise.id, (often.get(exercise.id) ?? 0) + 1);
  const done = [...often.keys()].map(library.get).sort((a, b) => a.name.localeCompare(b.name));
  const exercise = library.get(often.has(exerciseId) ? exerciseId : [...often].reduce((a, b) => (b[1] > a[1] ? b : a))[0]);
  const measures = measuresFor(exercise);
  const measure = measures.includes(wanted) ? wanted : measures[0];
  const own = trained.filter((t) => t.exercise.id === exercise.id);
  const strength = strengthOverTime(own, measure).filter((p) => !from || p.day >= from);
  const unit = volume === 'sets' ? 'sets' : 'kg';

  return (
    <>
      <div className="stack">
        <Choice legend="Period" value={range} onChange={setRange} options={[['90', '3 months'], ['365', '1 year'], ['all', 'All']]} />
        <Choice legend="Measure volume in" value={volume} onChange={setVolume} options={[['sets', 'Sets'], ['kg', 'Kilograms lifted']]} />
      </div>
      <section className="stack">
        <h2>All training, per week</h2>
        <Chart kind="columns" points={volumePerWeek(trained, volume, now, from)} unit={unit} label="Training volume per week" dayLabel={weekLabel} />
      </section>
      <section className="stack">
        <h2>One exercise</h2>
        <select aria-label="Exercise" value={exercise.id} onChange={(e) => setExerciseId(e.target.value)}>
          {done.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
        {measures.length > 1 && <Choice legend="Strength" value={measure} onChange={setWanted} options={measures.map((m) => [m, MEASURES[m].name])} />}
        <h3>Best set per workout</h3>
        {strength.length
          ? <Chart key={`${exercise.id}${measure}`} kind="line" points={strength} unit={MEASURES[measure].unit} label={`${exercise.name}, best set per workout`} />
          : <p className="muted">Nothing to show for this period.{measure === 'oneRepMax' && ' The estimate needs a set of 12 reps or fewer.'}</p>}
        <h3>Volume per week</h3>
        <Chart key={exercise.id} kind="columns" points={volumePerWeek(own, volume, now, from)} unit={unit}
          label={`${exercise.name}, volume per week`} dayLabel={weekLabel} />
      </section>
    </>
  );
}

function BodyView() {
  const db = useDb();
  const [metric, setMetric] = useState<BodyMetric>('weight');
  const [value, setValue] = useState<number | null>(null);
  const [day, setDay] = useState(() => dayOf(Date.now()));
  const [message, setMessage] = useState('');
  const rows = useLiveQuery(async () => live(await db.rows('body_measurements').toArray()), [db]);
  if (!rows) return null;

  const { name, unit } = BODY_METRICS[metric];
  const own = rows.filter((r) => r.metric === metric).sort((a, b) => a.measured_on.localeCompare(b.measured_on));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!value || !day) return setMessage(`Enter ${value ? 'a date' : 'a number'} first.`);
    // One entry per day: measuring again on the same day corrects the first one, on any device.
    await save(db, 'body_measurements', { id: `${metric}-${day}`, metric, value: Math.round(value * 10) / 10, measured_on: day });
    setValue(null);
    setMessage('Saved.');
  }

  return (
    <>
      <form className="stack" onSubmit={submit}>
        <label className="field">Measurement
          <select value={metric} onChange={(e) => { setMetric(e.target.value as BodyMetric); setMessage(''); }}>
            {BODY_METRIC_IDS.map((m) => <option key={m} value={m}>{BODY_METRICS[m].name}</option>)}
          </select>
        </label>
        <div className="filters">
          <label className="field">{name} ({unit})
            <NumberInput decimal min={0.1} max={999} value={value} onValue={setValue} />
          </label>
          <label className="field">Date<input type="date" value={day} max={dayOf(Date.now())} onChange={(e) => setDay(e.target.value)} /></label>
        </div>
        <button className="btn primary">Save</button>
        {message && <p role="status">{message}</p>}
      </form>
      {own.length ? (
        <section className="stack">
          <h2>{name}</h2>
          <Chart key={metric} kind="line" points={own.map((r) => ({ day: r.measured_on, value: r.value }))} unit={unit} label={`${name} over time`} />
          <ul className="list">
            {own.slice(-20).reverse().map((r) => (
              <li key={r.id} className="row">
                <span className="grow">{r.value} {unit}</span>
                <span className="muted small">{showDay(r.measured_on)}</span>
                <button className="icon-btn" aria-label={`Delete ${r.value} ${unit} from ${showDay(r.measured_on)}`}
                  onClick={() => void remove(db, 'body_measurements', r.id)}><Icon name="close" /></button>
              </li>
            ))}
          </ul>
        </section>
      ) : <p className="empty muted">No {name.toLowerCase()} saved yet. Add the first one above.</p>}
    </>
  );
}
