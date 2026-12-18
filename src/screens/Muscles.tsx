import { useState } from 'react';
import { Link } from 'react-router';
import { useDb } from '../app/session';
import { saveSettings } from '../data/actions';
import { useLibrary, useSettings, useTrainedSets } from '../data/queries';
import { MUSCLES, MUSCLE_IDS } from '../domain/muscles';
import type { UserSettings } from '../domain/types';
import { DAY, recovery, setsPerMuscle, type TrainedSet } from '../domain/volume';
import { BodyMap, sharedNote, type Shade } from '../ui/BodyMap';
import { Choice } from '../ui/Choice';
import { Coverage } from '../ui/Coverage';

const NONE = new Set<string>();
const dayText = (time: number) => {
  const d = new Date(time);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** Midnight in local time, some days later if asked. Goes through the calendar, so clock changes don't matter. */
const midnight = (day: string, plus = 0) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d + plus).getTime();
};

export function Muscles() {
  const db = useDb();
  const library = useLibrary();
  const settings = useSettings();
  const trained = useTrainedSets(library);
  const [view, setView] = useState<'sets' | 'recovery'>('sets');
  const [period, setPeriod] = useState<'7' | '30' | 'custom'>('7');
  const [from, setFrom] = useState(() => dayText(Date.now() - 13 * DAY));
  const [to, setTo] = useState(() => dayText(Date.now()));
  if (!library || !settings || !trained) return null;

  const now = Date.now();
  const custom = period === 'custom';
  const valid = !custom || (!!from && !!to && from <= to);
  const start = custom ? midnight(from) : now - Number(period) * DAY;
  const end = custom ? midnight(to, 1) : Infinity;
  // Less than a week is still compared with the weekly target, not scaled up from one good day.
  const days = custom ? Math.max(7, Math.round((end - start) / DAY)) : Number(period);
  const sets = valid ? setsPerMuscle(trained, settings, start, end) : null;

  return (
    <div className="page">
      <h1>Muscles</h1>
      <div className="stack">
        <Choice legend="Show" value={view} onChange={setView} options={[['sets', 'Sets'], ['recovery', 'Recovery']]} />
        {view === 'sets' && <Choice legend="Period" value={period} onChange={setPeriod} options={[['7', '7 days'], ['30', '30 days'], ['custom', 'Custom']]} />}
        {view === 'sets' && custom && (
          <div className="filters">
            <label className="field">From<input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="field">To<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
          </div>
        )}
        <Choice legend="Figure" value={settings.bodyFigure} onChange={(bodyFigure) => void saveSettings(db, { bodyFigure })}
          options={[['male', 'Man'], ['female', 'Woman']]} />
      </div>
      {trained.length === 0 && <p className="empty muted">No sets logged yet. Complete a set and the muscles it trains light up here.</p>}
      {view === 'recovery' ? <RecoveryView trained={trained} settings={settings} now={now} />
        : !sets ? <p className="error" role="alert">Choose a start date that is before the end date.</p> : (
          <>
            <p className="muted">
              Completed working sets. A set counts {settings.primaryValue} for a main muscle and {settings.secondaryValue} for a helping one.
              The target is {settings.weeklySetTarget} sets a week. <Link to="/settings">Change this</Link>
            </p>
            <Coverage sets={sets} days={days} settings={settings} library={library} planned={NONE} label="Sets per muscle" />
          </>
        )}
    </div>
  );
}

function RecoveryView({ trained, settings, now }: { trained: TrainedSet[]; settings: UserSettings; now: number }) {
  const state = recovery(trained, settings, now);
  const shade = (percent: number): Shade => (percent >= 100 ? 0 : percent >= 67 ? 1 : percent >= 34 ? 2 : 3);
  const ordered = [...MUSCLE_IDS].sort((a, b) => state[a].percent - state[b].percent);
  const when = (time: number) => new Date(time).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const ago = (time: number) => {
    const days = Math.round((midnight(dayText(now)) - midnight(dayText(time))) / DAY);
    return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
  };
  return (
    <div className="stack">
      <p className="muted">
        <strong>This is an estimate.</strong> It only looks at how recently and with how many sets you trained a muscle: 24 hours plus 6 per set, 72 at most.
        Sleep, food and how you feel matter too.
      </p>
      <BodyMap figure={settings.bodyFigure} label="Estimated recovery"
        shades={Object.fromEntries(MUSCLE_IDS.map((m) => [m, shade(state[m].percent)]))}
        legend={[[0, 'Recovered'], [1, '67–99%'], [2, '34–66%'], [3, '0–33%']]} />
      <p className="small muted">{sharedNote('less recovered')}</p>
      <ul className="list">
        {ordered.map((m) => (
          <li key={m} className="muscle row">
            <span className="grow">
              <strong>{MUSCLES[m].name}</strong>
              <span className="small muted block">{state[m].lastTrained === null ? 'Not trained yet' : `Last trained ${ago(state[m].lastTrained!)}`}</span>
            </span>
            <span className="right">
              {state[m].readyAt === null ? 'Recovered' : `About ${state[m].percent}%`}
              {state[m].readyAt !== null && <span className="small muted block">Ready around {when(state[m].readyAt!)}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
