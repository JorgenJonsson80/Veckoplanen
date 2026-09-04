-- Veckoplanen: complete schema bootstrap.
-- Safe to run in a Supabase project that's SHARED with another app: every
-- object owned by this app is prefixed `veckoplanen_` to avoid colliding
-- with tables/functions the other project may already have in `public`.
-- Note: auth.users (and therefore login sessions) is shared at the
-- Supabase-project level regardless of this prefix — there's no way to
-- namespace that part when two apps share one project.
--
-- This consolidates what previously only existed as incremental patches
-- (rls.sql, push_subscriptions.sql) plus the base tables that were only
-- ever created by hand in the dashboard and never checked in. Keep this
-- file as the source of truth going forward — if you change the schema
-- in the dashboard, update this file too.

-- ── veckoplanen_rooms ─────────────────────────────────────────────────
-- One row per shared "room" (household). `state` holds the entire app
-- state (meal plan, shopping list, recipes, history, ...) as a single
-- JSON blob that the client reads/writes wholesale.
create table public.veckoplanen_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text,
  state jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ── veckoplanen_room_members ─────────────────────────────────────────
create table public.veckoplanen_room_members (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.veckoplanen_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  constraint veckoplanen_room_members_room_id_user_id_key unique (room_id, user_id)
);

-- ── veckoplanen_push_subscriptions ───────────────────────────────────
-- Written/read by server-side API routes using the service role key
-- (bypasses RLS), so the client policy here is a light safety net only.
create table public.veckoplanen_push_subscriptions (
  id uuid default gen_random_uuid() primary key,
  room_code text not null,
  endpoint text not null unique,
  subscription jsonb not null,
  created_at timestamptz default now()
);

create index veckoplanen_push_subscriptions_room_code_idx
  on public.veckoplanen_push_subscriptions (room_code);

-- ── Row Level Security ────────────────────────────────────────────────
alter table public.veckoplanen_rooms enable row level security;
alter table public.veckoplanen_room_members enable row level security;
alter table public.veckoplanen_push_subscriptions enable row level security;

-- Room/member count limits (enforced server-side via triggers)
create or replace function public.veckoplanen_check_room_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.veckoplanen_rooms where created_by = new.created_by) >= 5 then
    raise exception 'Max 5 rum per användare';
  end if;
  return new;
end;
$$;

create trigger veckoplanen_rooms_limit_trigger
before insert on public.veckoplanen_rooms
for each row execute function public.veckoplanen_check_room_limit();

create or replace function public.veckoplanen_check_member_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.veckoplanen_room_members where room_id = new.room_id) >= 20 then
    raise exception 'Rummet är fullt (max 20 medlemmar)';
  end if;
  return new;
end;
$$;

create trigger veckoplanen_room_members_limit_trigger
before insert on public.veckoplanen_room_members
for each row execute function public.veckoplanen_check_member_limit();

-- Helper predicates used by policies below
create or replace function public.veckoplanen_is_room_member(check_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.veckoplanen_room_members rm
    where rm.room_id = check_room_id
      and rm.user_id = auth.uid()
  );
$$;

create or replace function public.veckoplanen_is_room_creator(check_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.veckoplanen_rooms r
    where r.id = check_room_id
      and r.created_by = auth.uid()
  );
$$;

grant execute on function public.veckoplanen_is_room_member(uuid) to authenticated;
grant execute on function public.veckoplanen_is_room_creator(uuid) to authenticated;

-- Lets a client join a room by its share code without needing direct
-- SELECT access to veckoplanen_rooms before membership exists.
create or replace function public.veckoplanen_join_room_by_code(join_code text, display_name text)
returns table(joined_room_id uuid, room_state jsonb, room_name text)
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_code text := upper(trim(join_code));
  clean_name text := left(coalesce(nullif(trim(display_name), ''), 'Användare'), 100);
  found_room record;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select r.id, r.state, r.name
  into found_room
  from public.veckoplanen_rooms r
  where r.code = clean_code
  limit 1;

  if found_room.id is null then
    return;
  end if;

  insert into public.veckoplanen_room_members(room_id, user_id, display_name)
  values(found_room.id, auth.uid(), clean_name)
  on conflict on constraint veckoplanen_room_members_room_id_user_id_key
  do update set display_name = excluded.display_name;

  return query select found_room.id, found_room.state::jsonb, found_room.name;
end;
$$;

grant execute on function public.veckoplanen_join_room_by_code(text, text) to authenticated;

-- veckoplanen_rooms policies
create policy "veckoplanen_rooms_select_for_members"
on public.veckoplanen_rooms
for select
to authenticated
using (
  created_by = auth.uid()
  or public.veckoplanen_is_room_member(veckoplanen_rooms.id)
);

create policy "veckoplanen_rooms_insert_own_room"
on public.veckoplanen_rooms
for insert
to authenticated
with check (created_by = auth.uid());

create policy "veckoplanen_rooms_update_for_members"
on public.veckoplanen_rooms
for update
to authenticated
using (
  created_by = auth.uid()
  or public.veckoplanen_is_room_member(veckoplanen_rooms.id)
)
with check (
  created_by = auth.uid()
  or public.veckoplanen_is_room_member(veckoplanen_rooms.id)
);

create policy "veckoplanen_rooms_delete_for_creator"
on public.veckoplanen_rooms
for delete
to authenticated
using (created_by = auth.uid());

-- veckoplanen_room_members policies
create policy "veckoplanen_room_members_select_own_rooms"
on public.veckoplanen_room_members
for select
to authenticated
using (
  user_id = auth.uid()
  or public.veckoplanen_is_room_creator(veckoplanen_room_members.room_id)
);

create policy "veckoplanen_room_members_insert_self"
on public.veckoplanen_room_members
for insert
to authenticated
with check (user_id = auth.uid());

create policy "veckoplanen_room_members_update_self"
on public.veckoplanen_room_members
for update
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy "veckoplanen_room_members_delete_self_or_creator"
on public.veckoplanen_room_members
for delete
to authenticated
using (
  user_id = auth.uid()
  or public.veckoplanen_is_room_creator(veckoplanen_room_members.room_id)
);

-- veckoplanen_push_subscriptions policies
create policy "veckoplanen_push_sub_insert"
on public.veckoplanen_push_subscriptions
for insert
to authenticated
with check (true);

-- ── Realtime ───────────────────────────────────────────────────────────
-- Required for the client's `postgres_changes` subscription on UPDATE to
-- veckoplanen_rooms (live sync between devices in the same room) to fire.
alter publication supabase_realtime add table public.veckoplanen_rooms;
