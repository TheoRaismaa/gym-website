import 'fake-indexeddb/auto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';
import { GymDb, patch, save } from '../src/data/db';
import { TABLES } from '../src/domain/types';
import { syncOnce } from '../src/sync/engine';
import { supabaseRemote } from '../src/sync/supabase';

/**
 * Runs against a real Supabase (local or a test project), as two signed-in users.
 * Needs TEST_SUPABASE_URL, TEST_SUPABASE_KEY (publishable) and TEST_INVITES (two unused codes, comma separated).
 * Skipped when they are missing.
 */
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const { TEST_SUPABASE_URL: url, TEST_SUPABASE_KEY: key, TEST_INVITES: invites } = env;

const connect = () => createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });
const now = () => new Date().toISOString();

describe.skipIf(!url || !key || !invites)('privacy and sync against a real database', () => {
  const [codeA, codeB] = (invites ?? '').split(',');
  const run = crypto.randomUUID().slice(0, 8);
  const password = crypto.randomUUID();
  let alice: SupabaseClient;
  let bob: SupabaseClient;
  let aliceId: string;
  let bobId: string;

  const signUp = async (client: SupabaseClient, name: string, code?: string) =>
    client.auth.signUp({ email: `${name}-${run}@example.test`, password, options: { data: { invite_code: code } } });

  beforeAll(async () => {
    alice = connect();
    bob = connect();
    const a = await signUp(alice, 'alice', codeA);
    const b = await signUp(bob, 'bob', codeB);
    if (a.error || b.error) throw a.error ?? b.error;
    aliceId = a.data.user!.id;
    bobId = b.data.user!.id;

    // One row of Alice's in every table, so every table's rules are exercised.
    const db = new GymDb(aliceId);
    const at = now();
    await save(db, 'settings', { id: 'main', data: { bodyFigure: 'female' } });
    await save(db, 'custom_exercises', {
      id: 'cx', name: 'Secret lift', equipment: 'other', primary_muscles: ['lats'], secondary_muscles: [], instructions: [],
      tracking: 'reps', load_type: 'external', progression_group: null, progression_level: null,
    });
    await save(db, 'exercise_prefs', { id: 'hip-thrust', favorite: true, rest_seconds: 90, weight_step: 2.5, video_url: null });
    await save(db, 'routines', { id: 'r', name: 'Push', notes: '', position: 1, in_rotation: true });
    await save(db, 'routine_exercises', {
      id: 're', routine_id: 'r', exercise_id: 'bench-press', position: 1, target_sets: 3, rep_min: 6, rep_max: 10, suggested: false,
    });
    await save(db, 'workouts', { id: 'w', routine_id: 'r', name: 'Push', notes: '', started_at: at, finished_at: at });
    await save(db, 'workout_exercises', { id: 'we', workout_id: 'w', exercise_id: 'bench-press', position: 1, rep_min: 6, rep_max: 10 });
    await save(db, 'sets', {
      id: 's', workout_exercise_id: 'we', position: 1, kind: 'working', load_type: 'external',
      weight_kg: 62.5, reps: 8, duration_seconds: null, completed_at: at,
    });
    await save(db, 'body_measurements', { id: 'm', metric: 'weight', value: 80.4, measured_on: '2026-01-01' });
    expect(await syncOnce(db, supabaseRemote(alice, aliceId))).toMatchObject({ pushed: TABLES.length, rejected: 0 });
  });

  it('refuses sign-up without a code, with a wrong code and with a used code', async () => {
    for (const [name, code] of [['none', undefined], ['wrong', 'AAAA-BBBB-CCCC'], ['used', codeA]] as const) {
      const { data, error } = await signUp(connect(), name, code);
      expect(error, name).not.toBeNull();
      expect(data.user, name).toBeNull();
    }
  });

  it.each(TABLES)('keeps %s private', async (table) => {
    expect((await alice.from(table).select('*')).data).toHaveLength(1);

    const read = await bob.from(table).select('*');
    expect(read.error).toBeNull();
    expect(read.data).toEqual([]);

    const update = await bob.from(table).update({ deleted: true, updated_at: now() }).eq('user_id', aliceId).select();
    expect(update.data ?? []).toEqual([]);

    const { data: mine } = await alice.from(table).select('*').single();
    expect(mine!.deleted).toBe(false);
    // Bob sends Alice's own row back as hers, then as a new row in her name.
    expect((await bob.from(table).upsert({ ...mine, updated_at: now() }, { onConflict: 'user_id,id' })).error).not.toBeNull();
    expect((await bob.from(table).insert({ ...mine, id: table === 'settings' ? 'main' : 'forged' })).error).not.toBeNull();
    // Nor can Alice give a row away.
    await alice.from(table).update({ user_id: bobId, updated_at: now() }).eq('user_id', aliceId);
    expect((await bob.from(table).select('*')).data).toEqual([]);

    expect((await bob.from(table).delete().eq('user_id', aliceId)).error).not.toBeNull();
    const anonymous = await connect().from(table).select('*');
    expect(anonymous.data ?? []).toEqual([]);
    expect(anonymous.error).not.toBeNull();
    expect((await alice.from(table).select('*')).data).toHaveLength(1);
  });

  it('brings everything to a second device unchanged, and syncs edits back once', async () => {
    const computer = new GymDb(`${aliceId}-computer`);
    const remote = supabaseRemote(alice, aliceId);
    await syncOnce(computer, remote);
    for (const table of TABLES) expect(await computer.table(table).count(), table).toBe(1);
    expect(await computer.rows('sets').get('s')).toMatchObject({ weight_kg: 62.5, reps: 8 });

    await patch(computer, 'sets', 's', { reps: 9 });
    await syncOnce(computer, remote);
    await syncOnce(computer, remote);
    const { data } = await alice.from('sets').select('reps');
    expect(data).toEqual([{ reps: 9 }]);
  });

  it('stores nothing when the login belongs to someone else by now', async () => {
    const db = new GymDb(`${aliceId}-frozen-tab`);
    await bob.from('routines').insert({ id: 'bobs', name: 'Bob', updated_at: now() });
    await syncOnce(db, supabaseRemote(bob, aliceId));
    expect(await db.rows('routines').count()).toBe(0);
    await syncOnce(db, supabaseRemote(alice, aliceId));
    expect((await db.rows('routines').toArray()).map((r) => r.id)).toEqual(['r']);
    await bob.from('routines').update({ deleted: true, updated_at: now() }).eq('id', 'bobs');
  });

  it('lets a finished workout win over a discard, in either order', async () => {
    const workout = { id: 'both', name: 'Both', started_at: now() };
    const early = new Date(Date.now() - 60_000).toISOString();
    const send = (row: object) => alice.from('workouts').upsert({ ...workout, finished_at: null, deleted: false, ...row }, { onConflict: 'user_id,id' });
    const stored = async () => (await alice.from('workouts').select('deleted, finished_at').eq('id', 'both').single()).data!;
    await send({ updated_at: early });
    await send({ deleted: true, updated_at: now() });
    expect((await stored()).deleted).toBe(true);
    await send({ finished_at: early, updated_at: early });
    expect(await stored()).toMatchObject({ deleted: false, finished_at: expect.any(String) });
    await send({ deleted: true, updated_at: now() });
    expect((await stored()).deleted).toBe(false);
    await send({ deleted: true, finished_at: early, updated_at: now() });
    expect((await stored()).deleted).toBe(true);
  });

  it('keeps a row the database refuses, without blocking the rest', async () => {
    const db = new GymDb(`${bobId}-phone`);
    await save(db, 'routines', { id: 'bad', name: 'x'.repeat(500), notes: '', position: 1, in_rotation: true });
    await save(db, 'routines', { id: 'good', name: 'Good', notes: '', position: 2, in_rotation: true });
    expect(await syncOnce(db, supabaseRemote(bob, bobId))).toMatchObject({ pushed: 1, rejected: 1 });
    expect((await bob.from('routines').select('id').eq('deleted', false)).data).toEqual([{ id: 'good' }]);
  });
});
