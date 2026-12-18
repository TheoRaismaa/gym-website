import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { useDb, useSession } from '../app/session';
import { saveSettings } from '../data/actions';
import { deliver, exportFile, type ExportKind } from '../data/export';
import { useLibrary, useSettings } from '../data/queries';
import { supabase } from '../sync/supabase';
import { NumberInput } from '../ui/NumberInput';
import { Choice } from '../ui/Choice';
import { Confirm, Sheet } from '../ui/Sheet';
import { SyncBadge } from '../ui/SyncBadge';

export function Settings() {
  const db = useDb();
  const { user, signOut, signedIn } = useSession();
  const settings = useSettings();
  const library = useLibrary();
  const waiting = useLiveQuery(() => db.outbox.count(), [db]) ?? 0;
  const [leaving, setLeaving] = useState(false);
  const [message, setMessage] = useState('');
  const [exportError, setExportError] = useState('');
  if (!settings || !library) return null;

  const download = async (kind: ExportKind) => {
    setExportError('');
    try {
      await deliver(await exportFile(db, kind, library));
    } catch {
      setExportError('The file couldn’t be made. Try again.');
    }
  };

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const password = String(new FormData(form).get('password'));
    try {
      const { error } = await supabase!.auth.updateUser({ password });
      setMessage(error ? error.message : 'Password changed.');
      if (!error) form.reset();
    } catch {
      setMessage('Can’t reach the server. Try again when you’re online.');
    }
  }

  return (
    <div className="page">
      <h1>Settings</h1>
      <section className="stack">
        <h2>Account</h2>
        <p>{user.email}</p>
        <SyncBadge />
        <button className="btn start" onClick={() => setLeaving(true)}>{signedIn ? 'Log out' : 'Log in again'}</button>
      </section>
      <section className="stack">
        <h2>Logging</h2>
        <label className="field">Default rest after a set (seconds)
          <NumberInput value={settings.defaultRestSeconds} max={3600}
            onValue={(v) => v !== null && void saveSettings(db, { defaultRestSeconds: v })} />
        </label>
      </section>
      <section className="stack">
        <h2>Muscle map</h2>
        <Choice legend="Figure" value={settings.bodyFigure} onChange={(bodyFigure) => void saveSettings(db, { bodyFigure })}
          options={[['male', 'Man'], ['female', 'Woman']]} />
        <label className="field">Target sets per muscle each week
          <NumberInput min={1} max={50} value={settings.weeklySetTarget} commitOnBlur
            onValue={(v) => v !== null && void saveSettings(db, { weeklySetTarget: v })} />
        </label>
        <div className="filters">
          <label className="field">A set counts this much for a main muscle
            <NumberInput decimal max={5} value={settings.primaryValue} commitOnBlur
              onValue={(v) => v !== null && void saveSettings(db, { primaryValue: v })} />
          </label>
          <label className="field">And this much for a helping muscle
            <NumberInput decimal max={5} value={settings.secondaryValue} commitOnBlur
              onValue={(v) => v !== null && void saveSettings(db, { secondaryValue: v })} />
          </label>
        </div>
      </section>
      <section className="stack">
        <h2>Your data</h2>
        <p className="muted">Save a copy now and then. It’s your backup, because the free database has none. It includes everything on this device, also what hasn’t synced.</p>
        <div className="row wrap">
          <button className="btn" onClick={() => void download('json')}>Everything (JSON)</button>
          <button className="btn" onClick={() => void download('sets')}>Sets (CSV)</button>
          <button className="btn" onClick={() => void download('measurements')}>Measurements (CSV)</button>
        </div>
        {exportError && <p className="error" role="alert">{exportError}</p>}
      </section>
      <form className="stack" onSubmit={changePassword}>
        <h2>Change password</h2>
        <input type="text" name="username" autoComplete="username" value={user.email} readOnly hidden />
        <label className="field">New password (at least 8 characters)
          <input name="password" type="password" minLength={8} required autoComplete="new-password" />
        </label>
        {message && <p role="status">{message}</p>}
        <button className="btn start">Change password</button>
      </form>
      <p className="small muted">Body drawings adapted from MuscleMap by Melih Çolpan. <a href="./licenses.txt" target="_blank" rel="noopener">Licenses</a></p>
      {leaving && (waiting && signedIn ? (
        <Sheet title="Log out?" onClose={() => setLeaving(false)}>
          <p className="muted">{waiting} {waiting === 1 ? 'change hasn’t' : 'changes haven’t'} synced yet. If you keep your data here, they sync when you log in on this device again. Until then, someone else using this device could find all your workouts and measurements.</p>
          <p className="muted">If you erase it, what hasn’t synced is lost for good.</p>
          <div className="stack">
            <button className="btn" onClick={() => void signOut()}>Log out and keep my data here</button>
            <button className="btn danger" onClick={() => void signOut(true)}>Log out and erase this device</button>
            <button className="btn" onClick={() => setLeaving(false)}>Cancel</button>
          </div>
        </Sheet>
      ) : (
        <Confirm title={signedIn ? 'Log out?' : 'Log in again?'} action={signedIn ? 'Log out' : 'Continue to login'}
          text={waiting
            ? 'What hasn’t synced stays on this device and syncs when you log in here again.'
            : 'Everything is synced. Your data is removed from this device and comes back when you log in.'}
          onClose={() => setLeaving(false)} onConfirm={() => void signOut()} />
      ))}
    </div>
  );
}
