import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeSet, deleteExercise, finishWorkout, lastSession, restoreExercise, saveExercise, savePref, saveSettings } from '../src/data/actions';
import { GymDb, patch, remove, save } from '../src/data/db';
import { CATALOG } from '../src/domain/catalog';
import type { SyncedRow, TableName, WorkoutRow } from '../src/domain/types';
import { hasData, RejectedError, syncOnce, type Remote } from '../src/sync/engine';

const isDiscard = (row: SyncedRow) => row.deleted && !(row as WorkoutRow).finished_at;
const isFinished = (row: SyncedRow) => !row.deleted && !!(row as WorkoutRow).finished_at;

/** Follows the same rules as the sync_row trigger in the migrations. */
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
      let winner = old && Date.parse(row.updated_at) < Date.parse(old.updated_at) ? old : row;
      if (old && table === 'workouts') {
        if (isDiscard(old) && isFinished(row)) winner = { ...row, updated_at: new Date().toISOString() };
        if (isFinished(old) && isDiscard(row)) winner = old;
      }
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

describe('changing built-in exercises', () => {
  const pullUp = CATALOG.find((e) => e.id === 'pull-up')!;
  const entry = (id: string, workout_id: string) => save(phone, 'workout_exercises', { id, workout_id, exercise_id: 'pull-up', position: 1, rep_min: 8, rep_max: 12 });
  const planned = { ...set('open', 8), load_type: 'bodyweight' as const, weight_kg: null, completed_at: null };

  it('syncs an edit, a deletion and a restore under the same id', async () => {
    await saveExercise(phone, { ...pullUp, name: 'Chin-up' }, pullUp);
    await syncOnce(phone, server);
    await syncOnce(computer, server);
    expect(await computer.rows('custom_exercises').get('pull-up')).toMatchObject({ name: 'Chin-up', deleted: false });
    await deleteExercise(computer, { ...pullUp, name: 'Chin-up' });
    expect(await computer.rows('custom_exercises').get('pull-up')).toMatchObject({ name: 'Chin-up', deleted: true });
    await restoreExercise(computer, { ...pullUp, name: 'Chin-up' });
    expect((await computer.rows('custom_exercises').get('pull-up'))?.deleted).toBe(false);
  });

  it('lets the workout in progress use weight, and leaves finished work alone', async () => {
    const workout = { routine_id: null, name: 'W', notes: '', started_at: '2026-01-01T10:00:00Z' };
    await save(phone, 'workouts', { ...workout, id: 'now', finished_at: null });
    await save(phone, 'workouts', { ...workout, id: 'old', finished_at: '2026-01-01T11:00:00Z' });
    await entry('we1', 'now');
    await entry('we2', 'old');
    await save(phone, 'sets', planned);
    await save(phone, 'sets', { ...planned, id: 'done', completed_at: '2026-01-01T10:05:00Z' });
    await save(phone, 'sets', { ...planned, id: 'old', workout_exercise_id: 'we2' });
    await saveExercise(phone, { ...pullUp, loadType: 'added' }, pullUp);
    const types = await phone.rows('sets').toArray();
    expect(Object.fromEntries(types.map((s) => [s.id, s.load_type]))).toEqual({ open: 'added', done: 'bodyweight', old: 'bodyweight' });
  });

  it('gives routines a fitting range when reps become seconds', async () => {
    await save(phone, 'routine_exercises', { id: 'l', routine_id: 'r', exercise_id: 'pull-up', position: 1, target_sets: 3, rep_min: 8, rep_max: 12, suggested: false });
    await saveExercise(phone, { ...pullUp, tracking: 'time' }, pullUp);
    expect(await phone.rows('routine_exercises').get('l')).toMatchObject({ rep_min: 30, rep_max: 60 });
  });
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

  describe('a workout open on two devices', () => {
    const at = (time: string) => vi.setSystemTime(`2026-01-01T${time}:00Z`);
    const open = (db: GymDb) => db.rows('workouts').get('w1') as Promise<WorkoutRow>;
    beforeEach(async () => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-01-01T10:00:00Z') });
      await save(phone, 'workouts', { id: 'w1', routine_id: null, name: 'Push', notes: '', started_at: '2026-01-01T10:00:00Z', finished_at: null });
      await save(phone, 'workout_exercises', { id: 'we1', workout_id: 'w1', exercise_id: 'bench-press', position: 1, rep_min: 8, rep_max: 12 });
      for (const id of ['s1', 's2']) await save(phone, 'sets', { ...set(id, 8), completed_at: null });
      await syncOnce(phone, server);
      await syncOnce(computer, server);
      // From here the phone is offline, and completes both sets.
      at('10:30');
      for (const id of ['s1', 's2']) await patch(phone, 'sets', id, { completed_at: new Date().toISOString() });
    });
    const settle = async () => {
      for (const db of [computer, phone, computer, phone, computer]) await syncOnce(db, server);
    };
    const expectBothComplete = async (finished: boolean) => {
      for (const db of [phone, computer]) {
        expect(await db.rows('sets').filter((s) => !s.deleted && !!s.completed_at).count()).toBe(2);
        expect(await open(db)).toMatchObject({ deleted: false, finished_at: finished ? expect.any(String) : null });
      }
    };

    it('keeps sets done offline when the other device finishes it', async () => {
      at('11:00');
      await finishWorkout(phone, await open(phone));
      at('11:30');
      await finishWorkout(computer, await open(computer));
      await settle();
      await expectBothComplete(true);
    });
    it('keeps it when the other device discards it after it was finished', async () => {
      at('11:00');
      await finishWorkout(phone, await open(phone));
      at('11:30');
      await remove(computer, 'workouts', 'w1');
      await settle();
      await expectBothComplete(true);
    });
    it('keeps it when the discard reaches the server last', async () => {
      at('11:00');
      await finishWorkout(phone, await open(phone));
      at('11:30');
      await remove(computer, 'workouts', 'w1');
      await syncOnce(phone, server);
      await settle();
      await expectBothComplete(true);
    });
    it('brings it back, still open, when the other device discards it halfway', async () => {
      at('11:30');
      await remove(computer, 'workouts', 'w1');
      await settle();
      await expectBothComplete(false);
    });
    it('still deletes a finished workout from the history', async () => {
      at('11:00');
      await finishWorkout(phone, await open(phone));
      await settle();
      at('12:00');
      await remove(phone, 'workouts', 'w1');
      await settle();
      expect((await open(computer)).deleted).toBe(true);
      expect((await open(phone)).deleted).toBe(true);
    });
    it('remembers how many sets were planned', async () => {
      await patch(phone, 'sets', 's2', { completed_at: null });
      await finishWorkout(phone, await open(phone));
      expect(await lastSession(phone, 'bench-press')).toMatchObject({ sets: [{ id: 's1' }], planned: 2 });
    });
  });

  it('knows when the account has arrived on a device, also if the first sync is cut off', async () => {
    expect(await hasData(phone)).toBe(false);
    server.online = false;
    await expect(syncOnce(phone, server)).rejects.toThrow('offline');
    expect(await hasData(phone)).toBe(false);
    server.online = true;
    const pull = server.pull.bind(server);
    await server.push('settings', [{ id: 'main', data: {}, updated_at: new Date().toISOString(), deleted: false } as SyncedRow]);
    server.pull = async (table, after, limit) => {
      if (table === 'sets') throw new Error('cut off');
      return pull(table, after, limit);
    };
    await expect(syncOnce(phone, server)).rejects.toThrow('cut off');
    expect(await hasData(phone)).toBe(false);
    server.pull = pull;
    await syncOnce(phone, server);
    expect(await hasData(phone)).toBe(true);
    // A device that was in use before this was recorded, opened offline after the update.
    await phone.meta.delete('first-pull');
    expect(await hasData(phone)).toBe(true);
  });

  it('counts every quick tap, and carries the weight to the sets after it', async () => {
    await save(phone, 'sets', { ...set('s1', 8), completed_at: null });
    await save(phone, 'sets', { ...set('s2', 8), position: 1, completed_at: null });
    await Promise.all([1, 2, 3].map(() => changeSet(phone, 's1', (s) => ({ weight_kg: s.weight_kg! + 2.5 }))));
    expect((await phone.rows('sets').toArray()).map((s) => s.weight_kg)).toEqual([67.5, 67.5]);
  });

  it('keeps two settings changed at the same moment', async () => {
    await Promise.all([saveSettings(phone, { weeklySetTarget: 14 }), saveSettings(phone, { bodyFigure: 'female' })]);
    expect((await phone.rows('settings').get('main'))?.data).toEqual({ weeklySetTarget: 14, bodyFigure: 'female' });
    await Promise.all([savePref(phone, 'bench-press', { rest_seconds: 90 }), savePref(phone, 'bench-press', { favorite: true })]);
    expect(await phone.rows('exercise_prefs').get('bench-press')).toMatchObject({ rest_seconds: 90, favorite: true });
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
