-- Run once in the Supabase SQL editor, after 20261218000000_init.sql. It changes no workout data.
--
--   1. Sync numbers are counted per person. With one shared counter, the gaps in your own numbers
--      showed when other people were training.
--   2. Limits on size and number of rows, so one account can't fill the free database for everyone.
--   3. New tables start out closed to the API, and reset passwords are hashed more strongly.
--   4. Discarding an unfinished workout on one device can't delete it if another device finished it.

begin;

-- No writes while the counters are set up, so no number can be missed or reused.
lock table public.settings, public.custom_exercises, public.exercise_prefs, public.routines, public.routine_exercises,
  public.workouts, public.workout_exercises, public.sets, public.body_measurements in share row exclusive mode;

-- ---------------------------------------------------------------- 1. sync numbers per person

create table private.sync_counters (
  user_id uuid primary key references auth.users (id) on delete cascade,
  last bigint not null
);
alter table private.sync_counters enable row level security;
revoke all on private.sync_counters from public, anon, authenticated;

-- Continue from everyone's highest number, because devices only ask for higher ones.
insert into private.sync_counters (user_id, last)
select user_id, max(seq) from (
  select user_id, seq from public.settings
  union all select user_id, seq from public.custom_exercises
  union all select user_id, seq from public.exercise_prefs
  union all select user_id, seq from public.routines
  union all select user_id, seq from public.routine_exercises
  union all select user_id, seq from public.workouts
  union all select user_id, seq from public.workout_exercises
  union all select user_id, seq from public.sets
  union all select user_id, seq from public.body_measurements
) as everything
group by user_id;

-- A workout deleted from the history has a finish time. One that was discarded has none.
create function private.is_discard(workout jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select (workout ->> 'deleted')::boolean and workout ->> 'finished_at' is null
$$;
create function private.is_finished(workout jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select not (workout ->> 'deleted')::boolean and workout ->> 'finished_at' is not null
$$;

create or replace function private.sync_row() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- One writer at a time per user, so seq order always matches commit order
  -- and a device can never skip a row that committed late.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));

  -- A device whose clock runs ahead must not win every future conflict.
  new.updated_at := least(new.updated_at, now());

  -- A stale edit loses. The winning row is kept but gets a new seq,
  -- which sends it back to the device that lost.
  if tg_op = 'UPDATE' then
    if tg_table_name = 'workouts' and private.is_discard(to_jsonb(old)) and private.is_finished(to_jsonb(new)) then
      -- Finished on a device that was offline while another one discarded it. Finished wins.
      new.updated_at := now();
    elsif new.updated_at < old.updated_at
       or (tg_table_name = 'workouts' and private.is_finished(to_jsonb(old)) and private.is_discard(to_jsonb(new))) then
      new := old;
    end if;
  end if;

  insert into private.sync_counters as c (user_id, last) values (new.user_id, 1)
  on conflict (user_id) do update set last = c.last + 1
  returning c.last into new.seq;
  return new;
end $$;

drop sequence private.sync_seq;

-- ---------------------------------------------------------------- 2. limits

-- "not valid" checks every new or changed row, but leaves existing ones alone.
alter table public.custom_exercises
  add constraint equipment_size check (length(equipment) <= 40) not valid,
  add constraint primary_muscles_size check (pg_column_size(primary_muscles) <= 4000) not valid,
  add constraint secondary_muscles_size check (pg_column_size(secondary_muscles) <= 4000) not valid,
  add constraint instructions_size check (pg_column_size(instructions) <= 40000) not valid,
  add constraint progression_group_size check (length(progression_group) <= 80) not valid;
alter table public.routine_exercises add constraint exercise_id_size check (length(exercise_id) <= 80) not valid;
alter table public.workouts add constraint routine_id_size check (length(routine_id) <= 80) not valid;
alter table public.workout_exercises add constraint exercise_id_size check (length(exercise_id) <= 80) not valid;

-- Far above what a lifetime of training needs. The error code tells the app that these rows were
-- refused, so they stay on the device and everything else keeps syncing.
create function private.limit_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  person uuid;
  total bigint;
begin
  for person in select distinct user_id from added loop
    execute format('select count(*) from public.%I where user_id = $1', tg_table_name) into total using person;
    if total > tg_argv[0]::bigint then
      raise exception 'This account has reached the limit of % rows in %', tg_argv[0], tg_table_name using errcode = '23514';
    end if;
  end loop;
  return null;
end $$;

do $$
declare
  t text;
  most integer;
begin
  for t, most in values
    ('custom_exercises', 500), ('exercise_prefs', 2000), ('routines', 1000), ('routine_exercises', 10000),
    ('workouts', 20000), ('workout_exercises', 100000), ('sets', 300000), ('body_measurements', 30000)
  loop
    execute format('create trigger limit_rows after insert on public.%I referencing new table as added
                    for each statement execute function private.limit_rows(%L)', t, most);
  end loop;
end $$;

-- ---------------------------------------------------------------- 3. safer defaults

alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

create or replace function private.reset_password(user_email text) returns text
language plpgsql set search_path = '' as $$
declare
  temp text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  uid uuid;
begin
  update auth.users
     set encrypted_password = extensions.crypt(temp, extensions.gen_salt('bf', 10)), updated_at = now()
   where lower(email) = lower(user_email)
  returning id into uid;
  if uid is null then raise exception 'No account with that email'; end if;
  -- Devices that are logged in lose access within an hour, when their current pass runs out.
  delete from auth.sessions where user_id = uid;
  return temp;
end $$;

revoke all on all functions in schema private from public, anon, authenticated;

commit;
