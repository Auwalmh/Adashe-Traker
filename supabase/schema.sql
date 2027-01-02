-- Adashe Tracker — database schema + Row Level Security
-- Run this once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run

-- ============================================================
-- 1. PROFILES
-- One row per authenticated user, linked to Supabase auth.
-- Supabase auth (phone OTP) already stores the verified phone
-- number on auth.users; we mirror it here so we can query/join
-- against it easily and store a display name.
-- ============================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  phone text not null,
  avatar_url text,
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists avatar_url text;

alter table public.profiles enable row level security;

create policy "profiles_select_own"
  on public.profiles for select
  using (auth.uid() = id);

create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id);

create policy "profiles_insert_own"
  on public.profiles for insert
  with check (auth.uid() = id);

-- ============================================================
-- 2. GROUPS
-- A rotating savings group. invite_code is what new members use
-- to join (short, shareable code rather than the raw UUID).
-- ============================================================
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contribution_amount numeric(12, 2) not null check (contribution_amount > 0),
  currency text not null default 'NGN',
  frequency text check (frequency in ('weekly', 'monthly')),
  invite_code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
  created_by uuid not null references public.profiles (id),
  bank_name text,
  bank_account_name text,
  bank_account_number text,
  created_at timestamptz not null default now()
);

-- "rotating" = classic esusu/adashe/ajo: one member collects per round,
-- on an order the group agrees on themselves (not auto-assigned).
-- "pooled" = a shared fund with no rotation — contributions just go
-- to the group's own account and everyone tracks the running total.
-- Existing groups default to 'rotating' (that's all that existed before).
alter table public.groups add column if not exists group_type text not null default 'rotating'
  check (group_type in ('rotating', 'pooled'));

-- Frequency is only meaningful when a group actually runs on a
-- schedule (rounds, due dates) — a pooled fund may just collect
-- toward a goal with no fixed cadence, so it's optional.
alter table public.groups alter column frequency drop not null;

alter table public.groups add column if not exists bank_name text;
alter table public.groups add column if not exists bank_account_name text;
alter table public.groups add column if not exists bank_account_number text;

alter table public.groups enable row level security;

-- ============================================================
-- 3. GROUP MEMBERS
-- Membership + rotation position + admin flag.
-- position determines payout order (0-indexed).
-- ============================================================
create table if not exists public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  position int not null,
  is_admin boolean not null default false,
  joined_at timestamptz not null default now(),
  unique (group_id, user_id),
  unique (group_id, position)
);

alter table public.group_members enable row level security;

-- Helper functions (security definer so they can read group_members
-- without recursive RLS checks) -------------------------------------

create or replace function public.is_group_member(p_group_id uuid, p_user_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = p_user_id
  );
$$;

create or replace function public.is_group_admin(p_group_id uuid, p_user_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = p_user_id and is_admin = true
  );
$$;

-- Groups policies (defined after helper functions exist) -------------

create policy "groups_select_members"
  on public.groups for select
  using (
    public.is_group_member(id, auth.uid())
    -- also let the creator read it back immediately after insert,
    -- before their group_members row exists yet
    or created_by = auth.uid()
  );

create policy "groups_insert_self"
  on public.groups for insert
  with check (created_by = auth.uid());

-- Joining by invite code needs to find a group the user isn't a
-- member of yet, which the select policy above won't allow. This
-- function runs with elevated privileges to do just that one
-- narrow, safe lookup (invite codes are meant to be shared).
create or replace function public.get_group_by_invite_code(p_invite_code text)
returns setof public.groups
language sql
security definer
set search_path = public
stable
as $$
  select * from public.groups where invite_code = p_invite_code limit 1;
$$;

grant execute on function public.get_group_by_invite_code(text) to authenticated;

-- Joining also needs to count existing members to assign the next
-- rotation position, which the select policy on group_members
-- blocks for a non-member. Doing the count + insert in one
-- security-definer function also avoids a race condition where two
-- people joining at the same moment could both land on position 0.
create or replace function public.join_group_by_invite_code(p_invite_code text, p_user_id uuid)
returns public.group_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group_id uuid;
  v_next_position int;
  v_member public.group_members;
begin
  select id into v_group_id from public.groups where invite_code = p_invite_code limit 1;
  if v_group_id is null then
    raise exception 'No group found with that invite code.';
  end if;

  if exists (
    select 1 from public.group_members
    where group_id = v_group_id and user_id = p_user_id
  ) then
    raise exception 'You are already a member of this group.';
  end if;

  select coalesce(max(position), -1) + 1 into v_next_position
  from public.group_members
  where group_id = v_group_id;

  insert into public.group_members (group_id, user_id, position, is_admin)
  values (v_group_id, p_user_id, v_next_position, false)
  returning * into v_member;

  -- If there's an open round/fund already running, give the new
  -- member a payment row too, so the group's total reflects them
  -- right away instead of only from the next round.
  insert into public.payments (cycle_id, member_id)
  select c.id, v_member.id
  from public.cycles c
  where c.group_id = v_group_id and c.status = 'open'
  on conflict (cycle_id, member_id) do nothing;

  return v_member;
end;
$$;

grant execute on function public.join_group_by_invite_code(text, uuid) to authenticated;

create policy "groups_update_admin"
  on public.groups for update
  using (public.is_group_admin(id, auth.uid()));

-- Group members policies ---------------------------------------------

create policy "group_members_select_fellow_members"
  on public.group_members for select
  using (public.is_group_member(group_id, auth.uid()));

-- Anyone authenticated can insert themselves as a member when joining
-- via invite code (application code looks up the group by code first).
create policy "group_members_insert_self"
  on public.group_members for insert
  with check (user_id = auth.uid());

create policy "group_members_admin_manage"
  on public.group_members for update
  using (public.is_group_admin(group_id, auth.uid()));

create policy "group_members_admin_delete"
  on public.group_members for delete
  using (public.is_group_admin(group_id, auth.uid()));

-- Now that group_members exists, also let you see the profile
-- (name/photo) of anyone who shares at least one group with you —
-- needed so member lists and payment rows can show real names/
-- photos instead of falling back to "Member" for everyone but
-- yourself.
create policy "profiles_select_fellow_members"
  on public.profiles for select
  using (
    exists (
      select 1 from public.group_members gm1
      join public.group_members gm2 on gm1.group_id = gm2.group_id
      where gm1.user_id = auth.uid() and gm2.user_id = profiles.id
    )
  );

-- Admin adding a member directly by phone number needs to look up a
-- profile that isn't visible under the policies above yet (no shared
-- group). This function does that one narrow lookup plus the insert
-- atomically, the same pattern as join_group_by_invite_code.
create or replace function public.admin_add_member_by_phone(p_group_id uuid, p_phone text)
returns public.group_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_next_position int;
  v_member public.group_members;
begin
  if not public.is_group_admin(p_group_id, auth.uid()) then
    raise exception 'Only the group admin can add members directly.';
  end if;

  select id into v_user_id from public.profiles where phone = p_phone limit 1;
  if v_user_id is null then
    raise exception 'No account found with that phone number yet.';
  end if;

  if exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = v_user_id
  ) then
    raise exception 'That person is already a member of this group.';
  end if;

  select coalesce(max(position), -1) + 1 into v_next_position
  from public.group_members
  where group_id = p_group_id;

  insert into public.group_members (group_id, user_id, position, is_admin)
  values (p_group_id, v_user_id, v_next_position, false)
  returning * into v_member;

  -- If there's an open round/fund already running, give the new
  -- member a payment row too, so the group's total reflects them
  -- right away instead of only from the next round.
  insert into public.payments (cycle_id, member_id)
  select c.id, v_member.id
  from public.cycles c
  where c.group_id = p_group_id and c.status = 'open'
  on conflict (cycle_id, member_id) do nothing;

  return v_member;
end;
$$;

grant execute on function public.admin_add_member_by_phone(uuid, text) to authenticated;

-- ============================================================
-- 4. CYCLES
-- One row per payout cycle for a group. collector_member_id
-- points at the group_members row whose turn it is.
-- ============================================================
create table if not exists public.cycles (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  cycle_number int not null,
  collector_member_id uuid not null references public.group_members (id),
  due_date date not null,
  status text not null default 'open' check (status in ('open', 'completed', 'disputed')),
  created_at timestamptz not null default now(),
  unique (group_id, cycle_number)
);

-- Pooled groups have no collector at all (contributions always go to
-- the group's own "Where to pay" account instead).
alter table public.cycles alter column collector_member_id drop not null;

-- Pooled groups don't run in dated rounds — it's one ongoing fund —
-- so there's no due date to attach to their single cycle row.
alter table public.cycles alter column due_date drop not null;

alter table public.cycles enable row level security;

create policy "cycles_select_members"
  on public.cycles for select
  using (public.is_group_member(group_id, auth.uid()));

create policy "cycles_admin_manage"
  on public.cycles for insert
  with check (public.is_group_admin(group_id, auth.uid()));

create policy "cycles_admin_update"
  on public.cycles for update
  using (public.is_group_admin(group_id, auth.uid()));

-- ============================================================
-- 5. PAYMENTS
-- One row per (cycle, paying member). Two independent booleans:
-- the payer self-reports, the collector confirms receipt.
-- A mismatch (one true, one explicitly marked false/disputed)
-- gets flagged for the admin via `disputed`.
-- ============================================================
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references public.cycles (id) on delete cascade,
  member_id uuid not null references public.group_members (id),
  self_reported_paid boolean not null default false,
  self_reported_at timestamptz,
  proof_path text,
  collector_confirmed boolean not null default false,
  collector_confirmed_at timestamptz,
  collector_rejected_at timestamptz,
  disputed boolean not null default false,
  created_at timestamptz not null default now(),
  unique (cycle_id, member_id)
);

-- Safe to re-run on a database that already has this table from an
-- earlier version of this file.
alter table public.payments add column if not exists proof_path text;
alter table public.payments add column if not exists collector_rejected_at timestamptz;

alter table public.payments enable row level security;

create policy "payments_select_members"
  on public.payments for select
  using (
    exists (
      select 1 from public.cycles c
      where c.id = cycle_id and public.is_group_member(c.group_id, auth.uid())
    )
  );

-- A member can only self-report on their own payment row.
create policy "payments_self_report"
  on public.payments for update
  using (
    exists (
      select 1 from public.group_members gm
      where gm.id = member_id and gm.user_id = auth.uid()
    )
    or
    -- the current cycle's collector can update collector_confirmed on anyone's row
    exists (
      select 1 from public.cycles c
      join public.group_members collector on collector.id = c.collector_member_id
      where c.id = cycle_id and collector.user_id = auth.uid()
    )
    or
    public.is_group_admin(
      (select group_id from public.cycles where id = cycle_id),
      auth.uid()
    )
  );

create policy "payments_admin_insert"
  on public.payments for insert
  with check (
    public.is_group_admin(
      (select group_id from public.cycles where id = cycle_id),
      auth.uid()
    )
  );

-- ============================================================
-- 6. PAYMENT PROOF PHOTOS
-- Private storage bucket for optional proof-of-payment photos.
-- Path convention: {group_id}/{cycle_id}/{uploader_user_id}/{filename}
-- so storage policies can reason about who uploaded what and
-- which group/cycle it belongs to, without a separate table.
-- ============================================================
insert into storage.buckets (id, name, public)
values ('payment-proofs', 'payment-proofs', false)
on conflict (id) do nothing;

create or replace function public.is_cycle_collector(p_cycle_id uuid, p_user_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.cycles c
    join public.group_members gm on gm.id = c.collector_member_id
    where c.id = p_cycle_id and gm.user_id = p_user_id
  );
$$;

create policy "payment_proofs_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'payment-proofs'
    and (storage.foldername(name))[3] = auth.uid()::text
    and public.is_group_member((storage.foldername(name))[1]::uuid, auth.uid())
  );

create policy "payment_proofs_select_authorized"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'payment-proofs'
    and (
      (storage.foldername(name))[3] = auth.uid()::text
      or public.is_group_admin((storage.foldername(name))[1]::uuid, auth.uid())
      or public.is_cycle_collector((storage.foldername(name))[2]::uuid, auth.uid())
    )
  );

-- ============================================================
-- 7. PROFILE AVATARS
-- Public bucket (low sensitivity — just a profile photo), but you
-- can only upload/replace your own. Path convention: {user_id}/filename
-- ============================================================
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

create policy "avatars_public_read"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'avatars');

create policy "avatars_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "avatars_update_own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ============================================================
-- Realtime: let the client subscribe to live changes on these
-- tables so the cycle dashboard updates for everyone instantly.
-- ============================================================
alter publication supabase_realtime add table public.cycles;
alter publication supabase_realtime add table public.payments;
alter publication supabase_realtime add table public.group_members;

-- ============================================================
-- 8. ANNOUNCEMENTS
-- Admin-posted notices visible to everyone in the group (e.g. where
-- to send payments, schedule changes).
-- ============================================================
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  author_id uuid not null references public.profiles (id),
  message text not null,
  created_at timestamptz not null default now()
);

alter table public.announcements enable row level security;

create policy "announcements_select_members"
  on public.announcements for select
  using (public.is_group_member(group_id, auth.uid()));

create policy "announcements_insert_admin"
  on public.announcements for insert
  with check (
    public.is_group_admin(group_id, auth.uid())
    and author_id = auth.uid()
  );

create policy "announcements_delete_admin"
  on public.announcements for delete
  using (public.is_group_admin(group_id, auth.uid()));

create policy "announcements_update_admin"
  on public.announcements for update
  using (public.is_group_admin(group_id, auth.uid()))
  with check (public.is_group_admin(group_id, auth.uid()));

alter publication supabase_realtime add table public.announcements;

-- ============================================================
-- 9. GROUP PROFILE (photo + description)
-- Public bucket, same pattern as avatars, but only a group admin
-- may upload/replace the photo. Path convention: {group_id}/filename
-- ============================================================
alter table public.groups add column if not exists photo_url text;
alter table public.groups add column if not exists description text;

insert into storage.buckets (id, name, public)
values ('group-photos', 'group-photos', true)
on conflict (id) do nothing;

create policy "group_photos_public_read"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'group-photos');

create policy "group_photos_admin_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'group-photos'
    and public.is_group_admin((storage.foldername(name))[1]::uuid, auth.uid())
  );

create policy "group_photos_admin_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'group-photos'
    and public.is_group_admin((storage.foldername(name))[1]::uuid, auth.uid())
  );

-- ============================================================
-- 10. CO-ADMIN PROMOTION
-- group_members.is_admin already supports more than one admin per
-- group; this adds a safe way to flip it, blocking removal of a
-- group's very last admin.
-- ============================================================
create or replace function public.set_member_admin(p_group_id uuid, p_member_id uuid, p_make_admin boolean)
returns public.group_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_count int;
  v_member public.group_members;
begin
  if not public.is_group_admin(p_group_id, auth.uid()) then
    raise exception 'Only a group admin can change admin status.';
  end if;

  if not p_make_admin then
    select count(*) into v_admin_count
    from public.group_members
    where group_id = p_group_id and is_admin = true;

    if v_admin_count <= 1 then
      raise exception 'A group must keep at least one admin. Promote someone else first.';
    end if;
  end if;

  update public.group_members
  set is_admin = p_make_admin
  where id = p_member_id and group_id = p_group_id
  returning * into v_member;

  if v_member is null then
    raise exception 'Member not found in this group.';
  end if;

  return v_member;
end;
$$;

grant execute on function public.set_member_admin(uuid, uuid, boolean) to authenticated;

-- ============================================================
-- 11. LEAVE GROUP
-- A member removes themselves. Blocked if they are the group's
-- only remaining admin (they must promote someone else first).
-- ============================================================
create or replace function public.leave_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_admin boolean;
  v_admin_count int;
begin
  select is_admin into v_is_admin
  from public.group_members
  where group_id = p_group_id and user_id = auth.uid();

  if v_is_admin is null then
    raise exception 'You are not a member of this group.';
  end if;

  if v_is_admin then
    select count(*) into v_admin_count
    from public.group_members
    where group_id = p_group_id and is_admin = true;

    if v_admin_count <= 1 then
      raise exception 'You are the only admin. Promote someone else to admin before leaving.';
    end if;
  end if;

  delete from public.group_members
  where group_id = p_group_id and user_id = auth.uid();
end;
$$;

grant execute on function public.leave_group(uuid) to authenticated;

-- ============================================================
-- 12. FEEDBACK
-- Any member can send a short note to the group's admins. Members
-- can only see their own submissions; only admins can read everyone's.
-- ============================================================
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  message text not null,
  created_at timestamptz not null default now()
);

alter table public.feedback enable row level security;

create policy "feedback_insert_own"
  on public.feedback for insert
  with check (
    user_id = auth.uid()
    and public.is_group_member(group_id, auth.uid())
  );

create policy "feedback_select_own_or_admin"
  on public.feedback for select
  using (
    user_id = auth.uid()
    or public.is_group_admin(group_id, auth.uid())
  );

-- ============================================================
-- Grants: RLS policies only matter once the role is allowed to
-- touch the table at all. Running this file through the SQL
-- Editor does NOT auto-grant privileges the way the Table
-- Editor UI does, so we grant them explicitly here.
-- ============================================================
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.profiles,
  public.groups,
  public.group_members,
  public.cycles,
  public.payments,
  public.announcements,
  public.feedback
to authenticated;
