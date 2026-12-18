import { FIRST_PULL, outboxKey, patch, type GymDb, type OutboxEntry } from '../data/db';
import { TABLES, type SyncedRow, type TableName } from '../domain/types';

/** The server as the engine sees it. Tests replace it with an in-memory one. */
export interface Remote {
  push(table: TableName, rows: SyncedRow[]): Promise<void>;
  /** Rows with seq greater than `after`, lowest first. */
  pull(table: TableName, after: number, limit: number): Promise<SyncedRow[]>;
}

/** The server understood the request and refused it, so retrying unchanged will not help. */
export class RejectedError extends Error {}

export interface SyncResult {
  pushed: number;
  pulled: number;
  rejected: number;
}

const PUSH_SIZE = 200;
const PULL_SIZE = 500;

/**
 * Push first, then pull. The order matters: if our edit loses to a newer one, the server
 * gives the winning row a new seq, and the pull that follows brings it back here.
 * Any network error stops the run. Nothing is lost, because entries only leave the
 * outbox after the server has confirmed them.
 */
export async function syncOnce(db: GymDb, remote: Remote): Promise<SyncResult> {
  const result: SyncResult = { pushed: 0, pulled: 0, rejected: 0 };
  if (!(await hasData(db))) await db.meta.put({ key: FIRST_PULL, value: 'started' });
  for (const table of TABLES) await pushTable(db, remote, table, result);
  for (const table of TABLES) result.pulled += await pullTable(db, remote, table);
  await restoreWorkouts(db);
  await db.meta.put({ key: FIRST_PULL, value: 'done' });
  return result;
}

/**
 * False on a device that hasn't received the account's data yet. Until then the app must not
 * offer starter plans or settings: they would replace the real ones, because the newest edit wins.
 */
export async function hasData(db: GymDb): Promise<boolean> {
  const state = (await db.meta.get(FIRST_PULL))?.value;
  if (state) return state === 'done';
  // Devices from before this was recorded.
  return (await db.meta.count()) > 0 || (await db.outbox.count()) > 0;
}

/**
 * A workout can only be discarded while it has no completed sets. If it has some after all, they
 * were logged on a device that was offline at the time, so the workout comes back.
 */
async function restoreWorkouts(db: GymDb) {
  const discarded = await db.rows('workouts').filter((w) => w.deleted && !w.finished_at).toArray();
  for (const workout of discarded) {
    const entries = await db.rows('workout_exercises').where('workout_id').equals(workout.id).filter((e) => !e.deleted).primaryKeys();
    const done = await db.rows('sets').where('workout_exercise_id').anyOf(entries).filter((s) => !s.deleted && !!s.completed_at).count();
    if (done) await patch(db, 'workouts', workout.id, { deleted: false });
  }
}

async function pushTable(db: GymDb, remote: Remote, table: TableName, result: SyncResult) {
  const entries = await db.outbox.where('table').equals(table).toArray();
  for (let i = 0; i < entries.length; i += PUSH_SIZE) {
    const batch = entries.slice(i, i + PUSH_SIZE);
    try {
      result.pushed += await pushBatch(db, remote, table, batch);
    } catch (error) {
      if (!(error instanceof RejectedError)) throw error;
      // One bad row must not block the rest, so find it by sending them one at a time.
      for (const entry of batch) {
        try {
          result.pushed += await pushBatch(db, remote, table, [entry]);
        } catch (single) {
          if (!(single instanceof RejectedError)) throw single;
          result.rejected += 1;
          await db.outbox.update(entry.key, { error: single.message });
        }
      }
    }
  }
}

async function pushBatch(db: GymDb, remote: Remote, table: TableName, batch: OutboxEntry[]) {
  const rows = (await db.table(table).bulkGet(batch.map((e) => e.id))) as (SyncedRow | undefined)[];
  const found = rows.filter((row): row is SyncedRow => row !== undefined);
  if (found.length) await remote.push(table, found);
  const sent = new Map(found.map((row) => [row.id, row.updated_at]));

  await db.transaction('rw', db.outbox, async () => {
    for (const entry of batch) {
      const current = await db.outbox.get(entry.key);
      // Edited again while we were sending? Then it stays queued.
      if (current && current.stamp === (sent.get(entry.id) ?? entry.stamp)) {
        await db.outbox.delete(entry.key);
      }
    }
  });
  return found.length;
}

async function pullTable(db: GymDb, remote: Remote, table: TableName): Promise<number> {
  const cursorKey = `cursor:${table}`;
  let applied = 0;
  for (;;) {
    const cursor = ((await db.meta.get(cursorKey))?.value as number | undefined) ?? 0;
    const rows = await remote.pull(table, cursor, PULL_SIZE);
    if (!rows.length) return applied;

    // Rows and cursor are stored together, so an interrupted pull simply resumes.
    await db.transaction('rw', [db.table(table), db.outbox, db.meta], async () => {
      for (const row of rows) {
        // An unsent local edit is kept. It is pushed on the next run and settled there.
        if (await db.outbox.get(outboxKey(table, row.id))) continue;
        await db.table(table).put(row);
        applied += 1;
      }
      await db.meta.put({ key: cursorKey, value: rows[rows.length - 1].seq! });
    });
    if (rows.length < PULL_SIZE) return applied;
  }
}
