import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { useDb, useSession } from '../app/session';
import { saveSettings } from '../data/actions';
import { useSettings } from '../data/queries';
import { supabase } from '../sync/supabase';
import { NumberInput } from '../ui/NumberInput';
import { Confirm } from '../ui/Sheet';
import { SyncBadge } from '../ui/SyncBadge';

export function Settings() {
  const db = useDb();
  const { user, signOut, signedIn } = useSession();
  const settings = useSettings();
  const waiting = useLiveQuery(() => db.outbox.count(), [db]) ?? 0;
  const [leaving, setLeaving] = useState(false);
  const [message, setMessage] = useState('');
  if (!settings) return null;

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
      <form className="stack" onSubmit={changePassword}>
        <h2>Change password</h2>
        <input type="text" name="username" autoComplete="username" value={user.email} readOnly hidden />
        <label className="field">New password (at least 8 characters)
          <input name="password" type="password" minLength={8} required autoComplete="new-password" />
        </label>
        {message && <p role="status">{message}</p>}
        <button className="btn start">Change password</button>
      </form>
      {leaving && (
        <Confirm title={signedIn ? 'Log out?' : 'Log in again?'} action={signedIn ? 'Log out' : 'Continue to login'}
          text={waiting
            ? `${waiting} changes haven’t synced yet. They stay on this device and sync when you log in here again.`
            : 'Everything is synced. Your data is removed from this device and comes back when you log in.'}
          onClose={() => setLeaving(false)} onConfirm={() => void signOut()} />
      )}
    </div>
  );
}
