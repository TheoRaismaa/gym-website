import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { GymDb } from '../data/db';
import { stopRest } from './restTimer';
import { SyncManager, type SyncState } from '../sync/manager';
import { AUTH_KEY, supabase, supabaseRemote } from '../sync/supabase';

interface User {
  id: string;
  email: string;
}

interface Session {
  user: User;
  db: GymDb;
  sync: SyncManager | null;
  /** false when the server has ended the login. Local data stays usable; only syncing stops. */
  signedIn: boolean;
  /** Unsent changes keep the data on this device, unless `erase` is set. */
  signOut: (erase?: boolean) => Promise<void>;
}

/**
 * Who uses this device is remembered separately from the login token. The token expires after
 * an hour and can't be renewed offline, but that must never lock anyone out of their workout.
 */
const USER_KEY = 'gym-user';

function storedUser(): User | null {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) ?? 'null');
  } catch {
    return null;
  }
}

const Context = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(Context);
  if (!session) throw new Error('useSession needs a signed-in user');
  return session;
}
export const useDb = () => useSession().db;

export function useSyncState(): SyncState | 'signed-out' {
  const { sync, signedIn } = useSession();
  const state = useSyncExternalStore(
    (fn) => sync?.subscribe(fn) ?? (() => {}),
    () => sync?.getState() ?? 'syncing',
  );
  return signedIn ? state : 'signed-out';
}

export function SessionProvider({ login, children }: { login: ReactNode; children: ReactNode }) {
  const [user, setUser] = useState(storedUser);
  const [signedIn, setSignedIn] = useState(() => localStorage.getItem(AUTH_KEY) !== null);

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        const next = { id: session.user.id, email: session.user.email ?? '' };
        localStorage.setItem(USER_KEY, JSON.stringify(next));
        setUser((current) => (current?.id === next.id && current.email === next.email ? current : next));
      }
      // Offline there is no valid session, but the stored login is still there.
      setSignedIn(session !== null || localStorage.getItem(AUTH_KEY) !== null);
    });
    // Logging out in one tab closes the account in the others too.
    const storage = (event: StorageEvent) => {
      if (event.key === USER_KEY && event.newValue === null) setUser(null);
    };
    window.addEventListener('storage', storage);
    return () => {
      data.subscription.unsubscribe();
      window.removeEventListener('storage', storage);
    };
  }, []);

  const db = useMemo(() => (user ? new GymDb(user.id) : null), [user?.id]);
  const [sync, setSync] = useState<SyncManager | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!db || !supabase || !signedIn) return;
    const manager = new SyncManager(db, supabaseRemote(supabase, db.userId));
    manager.start();
    setSync(manager);
    // Asks the browser not to clear the data when storage runs low.
    void navigator.storage?.persist?.();
    return () => {
      manager.stop();
      setSync(null);
    };
  }, [db, signedIn]);

  if (leaving) return <div className="page"><p role="status">Logging out…</p></div>;
  if (!user || !db) return <>{login}</>;

  const signOut = async (erase = false) => {
    // Nothing can be logged from here on, so nothing can be missed by the count below.
    setLeaving(true);
    stopRest();
    sync?.stop();
    await supabase?.auth.signOut({ scope: 'local' }).catch(() => {});
    localStorage.removeItem(AUTH_KEY);
    localStorage.removeItem(USER_KEY);
    try {
      // Unsent changes stay on this device and sync after the next login.
      if (erase || (await db.outbox.count()) === 0) await db.delete();
    } finally {
      setSignedIn(false);
      setUser(null);
      setLeaving(false);
    }
  };

  return <Context.Provider value={{ user, db, sync, signedIn, signOut }}>{children}</Context.Provider>;
}
