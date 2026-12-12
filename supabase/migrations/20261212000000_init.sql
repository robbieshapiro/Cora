-- Cora: initial schema
-- Volumes are stored in ml. Times are timestamptz (UTC); the app displays local time.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Households and membership
-- ---------------------------------------------------------------------------

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Home',
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'parent' check (role in ('parent', 'device')),
  created_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create table public.household_invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  email text not null,
  invited_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  unique (household_id, email)
);

-- ---------------------------------------------------------------------------
-- Baby, weights, settings
-- ---------------------------------------------------------------------------

create table public.babies (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null,
  birth_date date not null,
  created_at timestamptz not null default now()
);

create table public.weights (
  id uuid primary key default gen_random_uuid(),
  baby_id uuid not null references public.babies(id) on delete cascade,
  date date not null,
  weight_oz numeric(6,2) not null check (weight_oz > 0),
  created_at timestamptz not null default now()
);
create index weights_baby_date on public.weights (baby_id, date desc);

create table public.settings (
  baby_id uuid primary key references public.babies(id) on delete cascade,
  interval_min int not null default 180 check (interval_min between 30 and 720),
  max_interval_min int not null default 240 check (max_interval_min between 30 and 720),
  target_amount_ml numeric(7,2) not null default 59.15,
  daily_target_ml numeric(8,2),
  night_start time not null default '21:00',
  night_end time not null default '07:00',
  units text not null default 'oz' check (units in ('oz', 'ml')),
  topup_window_min int not null default 20,
  -- Expiration rules (CDC-based defaults, editable)
  fridge_days numeric(5,2) not null default 4,
  freezer_best_days int not null default 183,
  freezer_max_days int not null default 365,
  thawed_hours int not null default 24,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------------

create table public.events (
  id uuid primary key default gen_random_uuid(),
  baby_id uuid not null references public.babies(id) on delete cascade,
  type text not null check (type in ('feed', 'pump', 'diaper', 'sleep')),
  start_at timestamptz not null,
  end_at timestamptz,
  amount_ml numeric(7,2),
  feed_source text check (feed_source in ('breast_milk', 'formula', 'breast', 'mixed')),
  breast_side_minutes jsonb,
  details jsonb not null default '{}'::jsonb,
  logged_by uuid references auth.users(id) on delete set null,
  device text,
  import_key text,
  created_at timestamptz not null default now()
);
create index events_baby_start on public.events (baby_id, start_at desc);
create index events_baby_type_start on public.events (baby_id, type, start_at desc);
-- NULLs are distinct, so app-logged rows (no import_key) never collide.
alter table public.events add constraint events_import_key unique (baby_id, import_key);

-- ---------------------------------------------------------------------------
-- Milk stash
-- ---------------------------------------------------------------------------

create table public.milk_batches (
  id uuid primary key default gen_random_uuid(),
  baby_id uuid not null references public.babies(id) on delete cascade,
  pump_event_id uuid references public.events(id) on delete set null,
  volume_ml numeric(7,2) not null check (volume_ml > 0),
  remaining_ml numeric(7,2) not null check (remaining_ml >= 0),
  pumped_at timestamptz not null,
  location text not null check (location in ('fridge', 'freezer', 'thawed')),
  frozen_at timestamptz,
  thawed_at timestamptz,
  expires_at timestamptz not null,
  status text not null default 'available' check (status in ('available', 'used', 'expired', 'discarded')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index milk_batches_baby_status on public.milk_batches (baby_id, status, expires_at);

create table public.milk_consumption (
  id uuid primary key default gen_random_uuid(),
  baby_id uuid not null references public.babies(id) on delete cascade,
  feed_event_id uuid not null references public.events(id) on delete cascade,
  batch_id uuid not null references public.milk_batches(id) on delete cascade,
  amount_ml numeric(7,2) not null check (amount_ml > 0),
  created_at timestamptz not null default now()
);
create index milk_consumption_feed on public.milk_consumption (feed_event_id);
create index milk_consumption_batch on public.milk_consumption (batch_id);

-- remaining_ml is always volume_ml minus what milk_consumption says was drunk.
-- Deriving it (instead of letting clients overwrite it) keeps two phones
-- logging at once from clobbering each other, and makes Undo exact.
create or replace function public.recompute_batch_remaining(p_batch uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_used numeric;
begin
  select coalesce(sum(amount_ml), 0) into v_used from milk_consumption where batch_id = p_batch;
  update milk_batches b
     set remaining_ml = greatest(b.volume_ml - v_used, 0),
         status = case
           when b.status in ('discarded') then b.status
           when b.volume_ml - v_used <= 0.01 then 'used'
           when b.expires_at <= now() then 'expired'
           else 'available'
         end,
         updated_at = now()
   where b.id = p_batch;
end $$;

create or replace function public.milk_consumption_changed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    perform recompute_batch_remaining(old.batch_id);
    return old;
  end if;
  perform recompute_batch_remaining(new.batch_id);
  if tg_op = 'UPDATE' and old.batch_id <> new.batch_id then
    perform recompute_batch_remaining(old.batch_id);
  end if;
  return new;
end $$;

create trigger milk_consumption_recompute
after insert or update or delete on public.milk_consumption
for each row execute function public.milk_consumption_changed();

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger milk_batches_touch before update on public.milk_batches
for each row execute function public.touch_updated_at();
create trigger settings_touch before update on public.settings
for each row execute function public.touch_updated_at();

-- Background expiry check. The app also treats anything past expires_at as
-- expired at render time, so this job only keeps the stored status honest.
create or replace function public.expire_milk_batches()
returns int language sql security definer set search_path = public as $$
  with x as (
    update milk_batches set status = 'expired'
     where status = 'available' and expires_at <= now()
    returning 1
  ) select count(*)::int from x;
$$;

do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('cora-expire-milk', '*/10 * * * *', 'select public.expire_milk_batches()');
exception when others then
  raise notice 'pg_cron not available (%). Enable it under Database > Extensions and re-run the cron.schedule line.', sqlerrm;
end $$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

create or replace function public.is_household_member(p_household uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from household_members
     where household_id = p_household and user_id = auth.uid()
  );
$$;

create or replace function public.can_access_baby(p_baby uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from babies b
      join household_members m on m.household_id = b.household_id
     where b.id = p_baby and m.user_id = auth.uid()
  );
$$;

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;
alter table public.babies enable row level security;
alter table public.weights enable row level security;
alter table public.settings enable row level security;
alter table public.events enable row level security;
alter table public.milk_batches enable row level security;
alter table public.milk_consumption enable row level security;

create policy households_select on public.households
  for select using (public.is_household_member(id));
create policy households_update on public.households
  for update using (public.is_household_member(id));

create policy members_select on public.household_members
  for select using (public.is_household_member(household_id));

create policy invites_all on public.household_invites
  for all using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

create policy babies_select on public.babies
  for select using (public.is_household_member(household_id));
create policy babies_update on public.babies
  for update using (public.is_household_member(household_id));

create policy weights_all on public.weights
  for all using (public.can_access_baby(baby_id)) with check (public.can_access_baby(baby_id));
create policy settings_all on public.settings
  for all using (public.can_access_baby(baby_id)) with check (public.can_access_baby(baby_id));
create policy events_all on public.events
  for all using (public.can_access_baby(baby_id)) with check (public.can_access_baby(baby_id));
create policy batches_all on public.milk_batches
  for all using (public.can_access_baby(baby_id)) with check (public.can_access_baby(baby_id));
create policy consumption_all on public.milk_consumption
  for all using (public.can_access_baby(baby_id)) with check (public.can_access_baby(baby_id));

-- ---------------------------------------------------------------------------
-- RPCs for onboarding and invites
-- ---------------------------------------------------------------------------

-- First-run: creates the household, makes the caller a member, and adds the baby + default settings.
create or replace function public.create_household(p_name text, p_baby_name text, p_birth_date date)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_household uuid;
  v_baby uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into households (name) values (coalesce(nullif(p_name, ''), 'Home')) returning id into v_household;
  insert into household_members (household_id, user_id) values (v_household, auth.uid());
  insert into babies (household_id, name, birth_date) values (v_household, p_baby_name, p_birth_date) returning id into v_baby;
  insert into settings (baby_id) values (v_baby);
  return v_baby;
end $$;

-- Called on every sign-in: joins any household that invited this email.
create or replace function public.claim_invites()
returns int language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_count int := 0;
  r record;
begin
  if auth.uid() is null or v_email = '' then return 0; end if;
  for r in select * from household_invites where lower(email) = v_email and claimed_at is null loop
    insert into household_members (household_id, user_id) values (r.household_id, auth.uid())
      on conflict do nothing;
    update household_invites set claimed_at = now() where id = r.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- Marks this login as the always-on kitchen device (cosmetic, used for the events.device label).
create or replace function public.set_member_role(p_household uuid, p_role text)
returns void language sql security definer set search_path = public as $$
  update household_members set role = p_role
   where household_id = p_household and user_id = auth.uid() and p_role in ('parent', 'device');
$$;

grant execute on function public.create_household(text, text, date) to authenticated;
grant execute on function public.claim_invites() to authenticated;
grant execute on function public.set_member_role(uuid, text) to authenticated;
revoke execute on function public.expire_milk_batches() from public, anon, authenticated;
revoke execute on function public.recompute_batch_remaining(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

alter table public.events replica identity full;
alter table public.milk_batches replica identity full;
alter table public.milk_consumption replica identity full;
alter table public.settings replica identity full;
alter table public.weights replica identity full;

alter publication supabase_realtime add table
  public.events, public.milk_batches, public.milk_consumption, public.settings, public.weights;
