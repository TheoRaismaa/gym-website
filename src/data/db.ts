import Dexie, { type Table } from 'dexie';
import { TABLES, type TableName, type TableRows } from '../domain/types';

/** One entry per row that still has to reach the server. */
export interface OutboxEntry {
  key: string;
  table: TableName;
  id: string;
  /** The row's updated_at when queued, so an edit made during a push is not marked as sent. */
  stamp: string;
  error?: string;
}

export interface MetaEntry {
  key: string;
  value: unknown;
}

/** Key in `meta`: whether the account's data has arrived on this device. */
export const FIRST_PULL = 'first-pull';

export const outboxKey = (table: TableName, id: string) => `${table}:${id}`;

/** Each account gets its own database, so people sharing a device never see each other's data. */
export class GymDb extends Dexie {
  outbox!: Table<OutboxEntry, string>;
  meta!: Table<MetaEntry, string>;

  constructor(public readonly userId: string) {
    super(`gym-${userId}`);
    this.version(1).stores({
      settings: 'id',
      custom_exercises: 'id',
      exercise_prefs: 'id',
      routines: 'id, position',
      routine_exercises: 'id, routine_id',
      workouts: 'id, started_at, finished_at',
      workout_exercises: 'id, workout_id, exercise_id',
      sets: 'id, workout_exercise_id, completed_at',
      body_measurements: 'id, measured_on',
      outbox: 'key, table',
      meta: 'key',
    });
  }

  rows<T extends TableName>(table: T): Table<TableRows[T], string> {
    return this.table(table);
  }
}

type NewRow<T extends TableName> = Omit<TableRows[T], 'updated_at' | 'deleted' | 'seq'> &
  Partial<Pick<TableRows[T], 'deleted'>>;

/** Later than both now and the previous edit, even if the device clock was moved back. */
export function nextStamp(previous?: string): string {
  const last = previous ? Date.parse(previous) : 0;
  return new Date(Math.max(Date.now(), last + 1)).toISOString();
}

type Listener = () => void;
const listeners = new Set<Listener>();
/** Called after every local change, so sync can start. */
export const onLocalChange = (fn: Listener) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

/**
 * The only way app code writes data. The row and its outbox entry are stored in one
 * transaction, so a closed tab can never leave a change that is saved but not queued.
 */
export async function saveAll(
  db: GymDb,
  changes: { [T in TableName]: { table: T; row: NewRow<T> } }[TableName][],
): Promise<void> {
  if (!changes.length) return;
  await db.transaction('rw', [...TABLES.map((t) => db.table(t)), db.outbox], async () => {
    for (const { table, row } of changes) {
      const previous = await db.table(table).get(row.id);
      const stamp = nextStamp(previous?.updated_at);
      await db.table(table).put({ deleted: false, ...row, updated_at: stamp });
      await db.outbox.put({ key: outboxKey(table, row.id), table, id: row.id, stamp });
    }
  });
  listeners.forEach((fn) => fn());
}

export const save = <T extends TableName>(db: GymDb, table: T, row: NewRow<T>) =>
  saveAll(db, [{ table, row } as never]);

/** Changes some fields of an existing row. Reads and writes in one transaction. */
export async function patch<T extends TableName>(
  db: GymDb,
  table: T,
  id: string,
  fields: Partial<Omit<TableRows[T], 'id' | 'updated_at' | 'seq'>>,
): Promise<void> {
  await db.transaction('rw', [db.table(table), db.outbox], async () => {
    const row = await db.table(table).get(id);
    if (!row) throw new Error(`${table} ${id} does not exist`);
    const stamp = nextStamp(row.updated_at);
    await db.table(table).put({ ...row, ...fields, updated_at: stamp });
    await db.outbox.put({ key: outboxKey(table, id), table, id, stamp });
  });
  listeners.forEach((fn) => fn());
}

export const remove = (db: GymDb, table: TableName, id: string) =>
  patch(db, table, id, { deleted: true } as never);

export const newId = () => crypto.randomUUID();
