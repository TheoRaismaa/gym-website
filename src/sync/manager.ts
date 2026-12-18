import { onLocalChange, type GymDb } from '../data/db';
import { syncOnce, type Remote } from './engine';

export type SyncState = 'synced' | 'syncing' | 'offline' | 'error';

/** Decides when to sync: after edits, when the connection returns, when the app is reopened, and every minute. */
export class SyncManager {
  state: SyncState = navigator.onLine ? 'syncing' : 'offline';
  private listeners = new Set<() => void>();
  private cleanups: (() => void)[] = [];
  private timer?: ReturnType<typeof setTimeout>;
  private running = false;
  private again = false;
  private stopped = false;

  constructor(
    private db: GymDb,
    private remote: Remote,
  ) {}

  start() {
    const now = () => void this.run();
    const visible = () => document.visibilityState === 'visible' && now();
    const offline = () => this.set('offline');
    window.addEventListener('online', now);
    window.addEventListener('offline', offline);
    document.addEventListener('visibilitychange', visible);
    const interval = setInterval(visible, 60_000);
    this.cleanups = [
      () => window.removeEventListener('online', now),
      () => window.removeEventListener('offline', offline),
      () => document.removeEventListener('visibilitychange', visible),
      () => clearInterval(interval),
      onLocalChange(() => {
        clearTimeout(this.timer);
        this.timer = setTimeout(now, 1500);
      }),
    ];
    now();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.cleanups.forEach((fn) => fn());
    this.listeners.clear();
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  getState = () => this.state;

  async run(): Promise<void> {
    if (this.stopped) return;
    if (!navigator.onLine) return this.set('offline');
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    this.set('syncing');
    try {
      // The lock keeps two open tabs from syncing the same database at once.
      const work = () => syncOnce(this.db, this.remote);
      const result = navigator.locks
        ? await navigator.locks.request(`sync-${this.db.userId}`, work)
        : await work();
      this.set(result.rejected ? 'error' : 'synced');
    } catch (error) {
      console.warn('Sync will retry:', error);
      this.set(navigator.onLine ? 'error' : 'offline');
    } finally {
      this.running = false;
    }
    if (this.again) {
      this.again = false;
      await this.run();
    }
  }

  private set(state: SyncState) {
    if (this.state === state) return;
    this.state = state;
    this.listeners.forEach((fn) => fn());
  }
}
