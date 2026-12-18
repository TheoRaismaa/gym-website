import { useLiveQuery } from 'dexie-react-hooks';
import { useDb, useSession, useSyncState } from '../app/session';

export function SyncBadge() {
  const db = useDb();
  const { sync } = useSession();
  const state = useSyncState();
  const waiting = useLiveQuery(() => db.outbox.count(), [db]) ?? 0;
  const changes = `${waiting} ${waiting === 1 ? 'change' : 'changes'}`;
  const text = {
    synced: waiting ? `Saved here, ${changes} to send` : 'Synced',
    syncing: 'Syncing…',
    offline: waiting ? `Offline, ${changes} saved here` : 'Offline',
    error: waiting ? `Can’t sync, ${changes} saved here` : 'Can’t sync, will retry',
    'signed-out': 'Log in again to sync',
  }[state];
  return (
    <span className="row">
      <span className={`sync ${state}`} role="status">{text}</span>
      {state === 'error' && <button className="btn quiet" onClick={() => void sync?.run()}>Retry</button>}
    </span>
  );
}
