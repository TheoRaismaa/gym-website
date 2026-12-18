-- Gym tracker schema.
--
-- Sync rules (the client half lives in src/sync):
--   * Rows are created on the device with their own id, so re-sending one can never duplicate it.
--   * The primary key is (user_id, id), so one user's ids can never collide with another's.
--   * Deletes are soft (deleted = true), so other devices learn about them.
--   * `updated_at` is when the edit was made. The latest edit wins, enforced by a trigger.
--   * `seq` grows with every accepted write. Devices pull "everything after the last seq I saw".

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create sequence private.sync_seq;

-- ---------------------------------------------------------------- tables

create table public.settings (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (id = 'main'),
  data jsonb not null default '{}' check (pg_column_size(data) < 20000),
  updated_at timestamptz not null,
  deleted boolean not null default false,
  seq bigint not null default 0,
  primary key (user_id, id)
);

create table public.custom_exercises (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (length(id) between 1 and 80),
  name text not null check (length(name) between 1 and 120),
  equipment text not null default 'other',
  primary_muscles text[] not null default '{}',
  secondary_muscles text[] not null default '{}',
  instructions text[] not null default '{}',
  -- Calisthenics-ready: what is measured, how load works, and where it sits in a skill progression.
  tracking text not null default 'reps' check (tracking in ('reps', 'time')),
  load_type text not null default 'external' check (load_type in ('external', 'bodyweight', 'added', 'assisted')),
  progression_group text,
  progression_level integer,
  updated_at timestamptz not null,
  deleted boolean not null default false,
  seq bigint not null default 0,
  primary key (user_id, id)
);

-- id is the exercise id, so two devices can never create two preference rows for one exercise.
create table public.exercise_prefs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (length(id) between 1 and 80),
  favorite boolean not null default false,
  rest_seconds integer check (rest_seconds between 0 and 3600),
  weight_step numeric(6, 2) check (weight_step > 0),
  video_url text check (length(video_url) <= 500 and video_url like 'https://%'),
  updated_at timestamptz not null,
  deleted boolean not null default false,
  seq bigint not null default 0,
  primary key (user_id, id)
);

create table public.routines (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (length(id) between 1 and 80),
  name text not null check (length(name) between 1 and 120),
  notes text not null default '' check (length(notes) <= 4000),
  position double precision not null default 0,
  in_rotation boolean not null default true,
  updated_at timestamptz not null,
  deleted boolean not null default false,
  seq bigint not null default 0,
  primary key (user_id, id)
);

create table public.routine_exercises (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (length(id) between 1 and 80),
  routine_id text not null,
  exercise_id text not null,
  position double precision not null default 0,
  target_sets integer not null default 3 check (target_sets between 1 and 20),
  rep_min integer not null default 8 check (rep_min between 1 and 3600),
  rep_max integer not null default 12 check (rep_max between 1 and 3600),
  suggested boolean not null default false,
  updated_at timestamptz not null,
  deleted boolean not null default false,
  seq bigint not null default 0,
  primary key (user_id, id),
  foreign key (user_id, routine_id) references public.routines (user_id, id) on delete cascade,
  check (rep_max >= rep_min)
);

create table public.workouts (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (length(id) between 1 and 80),
  routine_id text,
  name text not null check (length(name) between 1 and 120),
  notes text not null default '' check (length(notes) <= 4000),
  started_at timestamptz not null,
  finished_at timestamptz,
  updated_at timestamptz not null,
  deleted boolean not null default false,
  seq bigint not null default 0,
  primary key (user_id, id)
);

create table public.workout_exercises (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (length(id) between 1 and 80),
  workout_id text not null,
  exercise_id text not null,
  position double precision not null default 0,
  rep_min integer not null default 8,
  rep_max integer not null default 12,
  updated_at timestamptz not null,
  deleted boolean not null default false,
  seq bigint not null default 0,
  primary key (user_id, id),
  foreign key (user_id, workout_id) references public.workouts (user_id, id) on delete cascade
);

create table public.sets (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (length(id) between 1 and 80),
  workout_exercise_id text not null,
  position double precision not null default 0,
  kind text not null default 'working' check (kind in ('working', 'warmup')),
  load_type text not null default 'external' check (load_type in ('external', 'bodyweight', 'added', 'assisted')),
  weight_kg numeric(7, 2) check (weight_kg between 0 and 2000),
  reps integer check (reps between 0 and 1000),
  duration_seconds integer check (duration_seconds between 0 and 86400),
  completed_at timestamptz,
  updated_at timestamptz not null,
  deleted boolean not null default false,
  seq bigint not null default 0,
  primary key (user_id, id),
  foreign key (user_id, workout_exercise_id) references public.workout_exercises (user_id, id) on delete cascade
);

create table public.body_measurements (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (length(id) between 1 and 80),
  metric text not null check (length(metric) between 1 and 40),
  value numeric(7, 2) not null check (value > 0),
  measured_on date not null,
  updated_at timestamptz not null,
  deleted boolean not null default false,
  seq bigint not null default 0,
  primary key (user_id, id)
);

-- ---------------------------------------------------------------- sync trigger

create function private.sync_row() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- One writer at a time per user, so seq order always matches commit order
  -- and a device can never skip a row that committed late.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));

  -- A device whose clock runs ahead must not win every future conflict.
  new.updated_at := least(new.updated_at, now());

  -- A stale edit loses. The winning row is kept but gets a new seq,
  -- which sends it back to the device that lost.
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    new := old;
  end if;

  new.seq := nextval('private.sync_seq');
  return new;
end $$;

-- ---------------------------------------------------------------- privacy: same rules on every table

do $$
declare t text;
begin
  foreach t in array array[
    'settings', 'custom_exercises', 'exercise_prefs', 'routines', 'routine_exercises',
    'workouts', 'workout_exercises', 'sets', 'body_measurements'
  ] loop
    execute format('create trigger sync_row before insert or update on public.%I
                    for each row execute function private.sync_row()', t);
    execute format('create index on public.%I (user_id, seq)', t);

    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    -- No delete grant: the app only soft-deletes.
    execute format('grant select, insert, update on public.%I to authenticated', t);

    execute format('create policy "read own" on public.%I for select to authenticated
                    using ((select auth.uid()) = user_id)', t);
    execute format('create policy "insert own" on public.%I for insert to authenticated
                    with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "update own" on public.%I for update to authenticated
                    using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

create index on public.routine_exercises (user_id, routine_id);
create index on public.workout_exercises (user_id, workout_id);
create index on public.sets (user_id, workout_exercise_id);

-- ---------------------------------------------------------------- invite-only sign-up

create table private.invites (
  code_hash bytea primary key,
  note text not null default '',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid
);

create function private.hash_invite(code text) returns bytea
language sql immutable set search_path = '' as $$
  select sha256(convert_to(upper(regexp_replace(coalesce(code, ''), '[^0-9A-Za-z]', '', 'g')), 'UTF8'))
$$;

-- Owner only, from the Supabase SQL editor: select private.create_invite('Anna');
-- The code is shown once; only its hash is stored.
create function private.create_invite(note text default '', valid_days integer default 14) returns text
language plpgsql set search_path = '' as $$
declare raw text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
begin
  insert into private.invites (code_hash, note, expires_at)
  values (private.hash_invite(raw), note, now() + make_interval(days => valid_days));
  return substr(raw, 1, 4) || '-' || substr(raw, 5, 4) || '-' || substr(raw, 9, 4);
end $$;

-- Runs inside the sign-up transaction: no valid code, no account. A failed sign-up does not use up the code.
create function private.require_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.invites
     set used_at = now(), used_by = new.id
   where code_hash = private.hash_invite(new.raw_user_meta_data ->> 'invite_code')
     and used_at is null
     and expires_at > now();
  if not found then
    raise exception 'A valid invite code is required' using errcode = 'P0001';
  end if;
  new.raw_user_meta_data := new.raw_user_meta_data - 'invite_code';
  return new;
end $$;

create trigger require_invite before insert on auth.users
  for each row execute function private.require_invite();

-- Owner only: sets a temporary password and signs the person out everywhere.
create function private.reset_password(user_email text) returns text
language plpgsql set search_path = '' as $$
declare
  temp text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  uid uuid;
begin
  update auth.users
     set encrypted_password = extensions.crypt(temp, extensions.gen_salt('bf')), updated_at = now()
   where lower(email) = lower(user_email)
  returning id into uid;
  if uid is null then raise exception 'No account with that email'; end if;
  delete from auth.sessions where user_id = uid;
  return temp;
end $$;

-- Functions are executable by everyone by default; close that for all of the above.
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all sequences in schema private from public, anon, authenticated;
