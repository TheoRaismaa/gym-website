import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GymDb, patch, remove, save } from '../src/data/db';
import type { SyncedRow, TableName } from '../src/domain/types';
import { RejectedError, syncOnce, type Remote } from '../src/sync/engine';

/** Follows the same rules as the sync_row trigger in the migration. */
class FakeServer implements Remote {
  tables = new Map<TableName, Map<string, SyncedRow>>();
  seq = 0;
  online = true;
  /** Accepts the write but loses the reply, like a connection dropped at the worst moment. */
  loseNextReply = false;
  rejectId?: string;
  beforePush?: () => Promise<void>;

  rows = (table: TableName) => [...(this.tables.get(table)?.values() ?? [])];

  async push(table: TableName, rows: SyncedRow[]) {
    if (!this.online) throw new Error('offline');
    const hook = this.beforePush;
    this.beforePush = undefined;
    await hook?.();
    if (rows.some((r) => r.id === this.rejectId)) throw new RejectedError('bad row');
    const stored = this.tables.get(table) ?? new Map<string, SyncedRow>();
    this.tables.set(table, stored);
    for (const row of rows) {
      const old = stored.get(row.id);
      const winner = old && Date.parse(row.updated_at) < Date.parse(old.updated_at) ? old : row;
      stored.set(row.id, { ...winner, seq: ++this.seq });
    }
    if (this.loseNextReply) {
      this.loseNextReply = false;
      throw new Error('connection lost');
    }
  }

  async pull(table: TableName, after: number, limit: number) {
    if (!this.online) throw new Error('offline');
    return this.rows(table).filter((r) => r.seq! > after).sort((a, b) => a.seq! - b.seq!).slice(0, limit);
  }
}

const routine = (id: string, name = id) => ({ id, name, notes: '', position: 0, in_rotation: true });
const set = (id: string, reps: number) => ({
  id, workout_exercise_id: 'we1', position: 0, kind: 'working' as const, load_type: 'external' as const,
  weight_kg: 60, reps, duration_seconds: null, completed_at: new Date().toISOString(),
});

let server: FakeServer;
let phone: GymDb;
let computer: GymDb;

beforeEach(() => {
  server = new FakeServer();
  phone = new GymDb(`phone-${crypto.randomUUID()}`);
  computer = new GymDb(`computer-${crypto.randomUUID()}`);
});
afterEach(async () => {
  vi.useRealTimers();
  await phone.delete();
  await computer.delete();
});

describe('offline sync', () => {
  it('brings a workout logged offline to another device', async () => {
    server.online = false;
    await save(phone, 'workouts', { id: 'w1', routine_id: null, name: 'Push', notes: '', started_at: '2026-01-01T10:00:00Z', finished_at: null });
    await save(phone, 'sets', set('s1', 8));
    await expect(syncOnce(phone, server)).rejects.toThrow('offline');
    expect(await phone.outbox.count()).toBe(2);

    server.online = true;
    await syncOnce(phone, server);
    await syncOnce(computer, server);
    expect(await phone.outbox.count()).toBe(0);
    expect(await computer.rows('workouts').count()).toBe(1);
    expect((await computer.rows('sets').get('s1'))?.reps).toBe(8);
  });

  it('does not duplicate a set when the server saved it but the reply was lost', async () => {
    await save(phone, 'sets', set('s1', 8));
    server.loseNextReply = true;
    await expect(syncOnce(phone, server)).rejects.toThrow('connection lost');
    expect(await phone.outbox.count()).toBe(1);

    await syncOnce(phone, server);
    await syncOnce(phone, server);
    expect(server.rows('sets')).toHaveLength(1);
    expect(await phone.rows('sets').count()).toBe(1);
  });

  it('keeps an edit made while the same row was being sent', async () => {
    await save(phone, 'sets', set('s1', 8));
    server.beforePush = () => patch(phone, 'sets', 's1', { reps: 9 });
    await syncOnce(phone, server);
    expect((await phone.rows('sets').get('s1'))?.reps).toBe(9);

    await syncOnce(phone, server);
    expect(server.rows('sets')[0]).toMatchObject({ reps: 9 });
  });

  it('settles on the latest edit on both devices, whichever syncs last', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-01-01T10:00:00Z') });
    await save(phone, 'routines', routine('r1', 'Original'));
    await syncOnce(phone, server);
    await syncOnce(computer, server);

    vi.setSystemTime('2026-01-01T11:00:00Z');
    await patch(phone, 'routines', 'r1', { name: 'Older edit' });
    vi.setSystemTime('2026-01-01T12:00:00Z');
    await patch(computer, 'routines', 'r1', { name: 'Newer edit' });

    await syncOnce(computer, server);
    await syncOnce(phone, server);
    await syncOnce(computer, server);
    expect((await phone.rows('routines').get('r1'))?.name).toBe('Newer edit');
    expect((await computer.rows('routines').get('r1'))?.name).toBe('Newer edit');
  });

  it('carries deletions to other devices', async () => {
    await save(phone, 'routines', routine('r1'));
    await syncOnce(phone, server);
    await syncOnce(computer, server);
    await remove(phone, 'routines', 'r1');
    await syncOnce(phone, server);
    await syncOnce(computer, server);
    expect((await computer.rows('routines').get('r1'))?.deleted).toBe(true);
  });

  it('does not let one refused row block the others, and keeps it queued', async () => {
    await save(phone, 'routines', routine('bad'));
    await save(phone, 'routines', routine('good'));
    server.rejectId = 'bad';
    expect(await syncOnce(phone, server)).toMatchObject({ pushed: 1, rejected: 1 });
    expect(server.rows('routines').map((r) => r.id)).toEqual(['good']);
    expect((await phone.outbox.toArray()).map((e) => e.id)).toEqual(['bad']);
  });

  it('pulls more rows than fit in one page', async () => {
    const stamp = new Date().toISOString();
    await server.push('sets', Array.from({ length: 1201 }, (_, i) => ({ ...set(`s${i}`, 8), updated_at: stamp, deleted: false })));
    await syncOnce(computer, server);
    expect(await computer.rows('sets').count()).toBe(1201);
  });
});
