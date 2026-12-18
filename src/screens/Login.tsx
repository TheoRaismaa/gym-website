import { useState, type FormEvent } from 'react';
import { APP_NAME } from '../config';
import { supabase } from '../sync/supabase';

export function Login() {
  const [joining, setJoining] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email')).trim();
    const password = String(form.get('password'));
    setBusy(true);
    setError('');
    try {
      if (joining) {
        const { data, error } = await supabase.auth.signUp({
          email, password, options: { data: { invite_code: String(form.get('code')) } },
        });
        if (error) setError(explain(error.message));
        else if (!data.session) setError('Your account was created, but it still needs email confirmation. Ask the owner to turn that off.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) setError(explain(error.message));
      }
    } catch {
      setError(explain('fetch'));
    }
    setBusy(false);
  }

  return (
    <main className="page login">
      <div className="stack">
        <h1>{APP_NAME}</h1>
        <p className="muted">{joining ? 'Create your account with the invite code you were given.' : 'Log in to your training log.'}</p>
      </div>
      {!supabase ? (
        <p className="error">This copy isn’t connected to a database yet. Add the Supabase address and publishable key to .env.local.</p>
      ) : (
        <form className="stack" onSubmit={submit}>
          {joining && <label className="field">Invite code<input name="code" required autoCapitalize="characters" autoComplete="off" /></label>}
          <label className="field">Email<input name="email" type="email" required autoComplete="username" /></label>
          <label className="field">Password{joining && ' (at least 8 characters)'}
            <input name="password" type="password" required minLength={joining ? 8 : undefined} autoComplete={joining ? 'new-password' : 'current-password'} />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn primary big" disabled={busy}>{busy ? 'One moment…' : joining ? 'Create account' : 'Log in'}</button>
        </form>
      )}
      <button className="btn quiet" onClick={() => { setJoining(!joining); setError(''); }}>
        {joining ? 'I already have an account' : 'I have an invite code'}
      </button>
    </main>
  );
}

function explain(message: string) {
  if (/invalid login/i.test(message)) return 'That email and password don’t match. Check both, or ask the owner for a password reset.';
  if (/database error|invite/i.test(message)) return 'That invite code isn’t valid. It may have been used already or expired.';
  if (/already registered/i.test(message)) return 'There is already an account with that email. Log in instead.';
  if (/fetch|network/i.test(message)) return 'Can’t reach the server. You need a connection the first time you log in.';
  return message;
}
