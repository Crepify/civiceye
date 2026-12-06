-- =====================================================================
-- CivicEye — Phase 2 security fixes + QoL feature schema (Dec 2026)
-- Applied to project vlflugqgcquwuytvgxjd via the Supabase connector.
-- Idempotent: safe to re-run.
--
-- Fixes from CivicEye_Full_Security_Audit.md:
--   * profiles readable by anon (emails)         -> own/admin only
--   * reports readable by anon with user_id +
--     precise GPS                                -> public_reports view
--   * any signed-in user could UPDATE any report -> owner (pending only) / admin
--   * any signed-in user could DELETE any flag   -> admin only
--   * admin = "@amrita.edu and not .students."   -> admin_users allowlist only
--   * vote RPC returned the full private row     -> returns public row
--   * no audit trail                             -> audit_logs + triggers
-- Feature schema for CivicEye_Security_Fixes_and_QoL_Features.md.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Admin allowlist (D1). No domain rules — explicit emails only.
-- ---------------------------------------------------------------------
create table if not exists public.admin_users (
  email    text primary key,
  brand    text not null default 'both',
  added_at timestamptz not null default now(),
  added_by text
);
alter table public.admin_users add column if not exists added_by text;
alter table public.admin_users enable row level security;

-- Existing admins (previously hard-coded in the public JS bundle).
insert into public.admin_users (email, brand, added_by) values
  ('architrenjeev@gmail.com', 'civiceye', 'migration'),
  ('xetawaw@gmail.com', 'civiceye', 'migration'),
  ('bl.ai.u4aid26006@bl.students.amrita.edu', 'amrita', 'migration'),
  ('bl.ai.u4aid26007@bl.students.amrita.edu', 'amrita', 'migration')
on conflict (email) do nothing;

-- Admin only if the *confirmed* auth email is on the allowlist.
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public, auth
as $$
  select exists (
    select 1
    from auth.users u
    join public.admin_users a on lower(a.email) = lower(u.email)
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
  );
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

drop policy if exists "admin_users admin read" on public.admin_users;
drop policy if exists "admin_users admin insert" on public.admin_users;
drop policy if exists "admin_users admin delete" on public.admin_users;
create policy "admin_users admin read" on public.admin_users
  for select to authenticated using (public.is_admin());
create policy "admin_users admin insert" on public.admin_users
  for insert to authenticated with check (public.is_admin());
create policy "admin_users admin delete" on public.admin_users
  for delete to authenticated using (public.is_admin());
revoke all on public.admin_users from anon;

create or replace function public.admin_users_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.email := lower(trim(new.email));
    if new.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      raise exception 'INVALID_EMAIL';
    end if;
    new.added_by := coalesce(auth.jwt()->>'email', new.added_by, 'system');
    new.added_at := now();
    return new;
  end if;
  if tg_op = 'DELETE' and (select count(*) from public.admin_users) <= 1 then
    raise exception 'LAST_ADMIN: cannot remove the last administrator';
  end if;
  return old;
end $$;
drop trigger if exists admin_users_guard on public.admin_users;
create trigger admin_users_guard before insert or delete on public.admin_users
  for each row execute function public.admin_users_guard();

-- ---------------------------------------------------------------------
-- 1. Profiles: no anon access, own-or-admin read, protected columns.
-- ---------------------------------------------------------------------
alter table public.profiles
  add column if not exists phone text,
  add column if not exists whatsapp_opt_in boolean not null default false,
  add column if not exists email_updates boolean not null default true,
  add column if not exists preferred_lang text not null default 'en',
  add column if not exists show_on_leaderboard boolean not null default true,
  add column if not exists hero_slug text,
  add column if not exists hero_bio text;

update public.profiles set hero_slug = encode(gen_random_bytes(6), 'hex') where hero_slug is null;
alter table public.profiles alter column hero_slug set default encode(gen_random_bytes(6), 'hex');
create unique index if not exists profiles_hero_slug_key on public.profiles(hero_slug);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_lang_check') then
    alter table public.profiles add constraint profiles_lang_check
      check (preferred_lang in ('en','kn','hi','ta','te'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_phone_check') then
    alter table public.profiles add constraint profiles_phone_check
      check (phone is null or phone ~ '^\+?[0-9]{10,15}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_bio_len') then
    alter table public.profiles add constraint profiles_bio_len
      check (hero_bio is null or char_length(hero_bio) <= 280);
  end if;
end $$;

drop policy if exists "profiles public read" on public.profiles;
drop policy if exists "profiles own or admin read" on public.profiles;
drop policy if exists "profiles own update" on public.profiles;
create policy "profiles own or admin read" on public.profiles
  for select to authenticated using (auth.uid() = id or public.is_admin());
create policy "profiles own update" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
revoke all on public.profiles from anon;
revoke insert, delete, truncate on public.profiles from authenticated;

create or replace function public.protect_profile_columns()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('anon', 'authenticated') and not public.is_admin() then
    new.id := old.id;
    new.email := old.email;
    new.is_amrita := old.is_amrita;
    new.created_at := old.created_at;
    new.hero_slug := old.hero_slug;
  end if;
  return new;
end $$;
drop trigger if exists protect_profile_columns on public.profiles;
create trigger protect_profile_columns before update on public.profiles
  for each row execute function public.protect_profile_columns();

-- ---------------------------------------------------------------------
-- 2. Reports: new columns for features
-- ---------------------------------------------------------------------
alter table public.reports
  add column if not exists is_anonymous boolean not null default false,
  add column if not exists proof jsonb,
  add column if not exists escalation jsonb,
  add column if not exists sla jsonb,
  add column if not exists sla_deadline timestamptz,
  add column if not exists after_photo_url text,
  add column if not exists resolved_at timestamptz,
  add column if not exists rejection_reason text,
  add column if not exists reopen_reason text,
  add column if not exists reopened_count integer not null default 0,
  add column if not exists ward text,
  add column if not exists assigned_at timestamptz,
  add column if not exists low_data boolean not null default false,
  add column if not exists authority_verification_status text not null default 'none',
  add column if not exists authority_replied_at timestamptz,
  add column if not exists authority_reply_from text,
  add column if not exists authority_reply_subject text,
  add column if not exists authority_reply_reference text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'reports_text_len') then
    alter table public.reports add constraint reports_text_len check (
      char_length(title) between 1 and 200
      and char_length(description) <= 5000
      and (rejection_reason is null or char_length(rejection_reason) <= 500)
      and (reopen_reason is null or char_length(reopen_reason) <= 500)
    ) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reports_coords_check') then
    alter table public.reports add constraint reports_coords_check
      check (lat between -90 and 90 and lng between -180 and 180) not valid;
  end if;
end $$;

create or replace function public.sla_hours_for(p_severity text)
returns integer language sql immutable as $$
  select case p_severity when 'critical' then 24 when 'high' then 72
                         when 'medium' then 168 else 336 end;
$$;

update public.reports
   set sla_deadline = created_at + make_interval(hours => public.sla_hours_for(severity))
 where sla_deadline is null;
update public.reports set resolved_at = updated_at
 where status = 'resolved' and resolved_at is null;

create index if not exists reports_created_idx on public.reports (created_at desc);
create index if not exists reports_status_idx on public.reports (status);
create index if not exists reports_latlng_idx on public.reports (lat, lng);

-- ---------------------------------------------------------------------
-- 3. Reports: insert sanitiser + update guard (owner vs admin)
-- ---------------------------------------------------------------------
create or replace function public.reports_before_insert()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('anon', 'authenticated') then
    new.user_id := auth.uid();
    new.status := 'pending';
    new.verified := false;
    new.upvotes := 0; new.downvotes := 0; new.confirms := 0; new.rejects := 0;
    new.assigned_to := null; new.assigned_at := null;
    new.proof := null; new.escalation := null; new.after_photo_url := null;
    new.resolved_at := null; new.rejection_reason := null; new.reopen_reason := null;
    new.reopened_count := 0;
    new.authority_verification_status := 'none';
    new.created_at := now();
  end if;
  new.sla_deadline := coalesce(new.sla_deadline,
    now() + make_interval(hours => public.sla_hours_for(new.severity)));
  new.sla := jsonb_build_object('deadline', new.sla_deadline, 'status', 'on-track',
                                'escalated', false, 'createdAt', now());
  return new;
end $$;
drop trigger if exists reports_before_insert on public.reports;
create trigger reports_before_insert before insert on public.reports
  for each row execute function public.reports_before_insert();

create or replace function public.reports_before_update()
returns trigger language plpgsql set search_path = public as $$
declare
  r public.reports%rowtype;
begin
  -- SECURITY DEFINER RPCs (votes, reopen, escalate) run as the owner role;
  -- service_role / dashboard edits are trusted.
  if current_user not in ('anon', 'authenticated') then
    if new.status = 'resolved' and old.status is distinct from 'resolved' then
      new.resolved_at := coalesce(new.resolved_at, now());
    end if;
    return new;
  end if;

  if public.is_admin() then
    -- O3: an after-photo is required before a report can be resolved.
    if new.status = 'resolved' and old.status is distinct from 'resolved' then
      if coalesce(nullif(new.after_photo_url, ''), nullif(new.proof->>'afterImage', '')) is null then
        raise exception 'AFTER_PHOTO_REQUIRED: upload an after-photo before resolving';
      end if;
      new.after_photo_url := coalesce(nullif(new.after_photo_url, ''), new.proof->>'afterImage');
      new.resolved_at := now();
    end if;
    -- T4: rejections always carry a visible reason.
    if new.status = 'rejected' and old.status is distinct from 'rejected' then
      new.rejection_reason := coalesce(nullif(trim(new.rejection_reason), ''),
                                       'Rejected by moderator (no reason recorded)');
    end if;
    if new.assigned_to is distinct from old.assigned_to then
      new.assigned_at := case when new.assigned_to is null then null else now() end;
    end if;
    new.user_id := old.user_id;
    new.created_at := old.created_at;
    return new;
  end if;

  -- C9: the reporter may edit their own report while it is still pending.
  if old.user_id is not null and old.user_id = auth.uid() then
    if old.status <> 'pending' then
      raise exception 'REPORT_LOCKED: reports can only be edited while pending';
    end if;
    r := old;
    r.title := new.title;
    r.description := new.description;
    r.category := new.category;
    r.severity := new.severity;
    r.photo_url := new.photo_url;
    r.location_name := new.location_name;
    r.lat := new.lat;
    r.lng := new.lng;
    r.is_anonymous := new.is_anonymous;
    r.updated_at := now();
    return r;
  end if;

  raise exception 'NOT_ALLOWED';
end $$;
drop trigger if exists reports_before_update on public.reports;
create trigger reports_before_update before update on public.reports
  for each row execute function public.reports_before_update();

-- RLS policies
drop policy if exists "reports public read" on public.reports;
drop policy if exists "reports auth insert" on public.reports;
drop policy if exists "reports auth update" on public.reports;
drop policy if exists "reports owner delete" on public.reports;
drop policy if exists "reports delete" on public.reports;
drop policy if exists "reports authenticated read" on public.reports;
drop policy if exists "reports own or admin read" on public.reports;
drop policy if exists "reports insert own" on public.reports;
drop policy if exists "reports update own pending or admin" on public.reports;
drop policy if exists "reports delete own pending or admin" on public.reports;

-- Anonymous visitors read the sanitised public_reports view instead.
-- NOTE: signed-in users keep base-table read until the new frontend is live
-- (the currently deployed build still selects from `reports`). The follow-up
-- migration 20261206130000_reports_lockdown_after_deploy.sql narrows this to
-- own-or-admin.
create policy "reports authenticated read" on public.reports
  for select to authenticated using (true);
create policy "reports insert own" on public.reports
  for insert to authenticated with check (auth.uid() is not null);
create policy "reports update own pending or admin" on public.reports
  for update to authenticated
  using (public.is_admin() or (auth.uid() = user_id and status = 'pending'))
  with check (public.is_admin() or auth.uid() = user_id);
create policy "reports delete own pending or admin" on public.reports
  for delete to authenticated
  using (public.is_admin() or (auth.uid() = user_id and status = 'pending'));
revoke all on public.reports from anon;
revoke truncate, references, trigger on public.reports from authenticated;

-- ---------------------------------------------------------------------
-- 4. Ratings (T3) — needed by the public view
-- ---------------------------------------------------------------------
create or replace function public.report_is_resolved(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.reports where id = p_id and status = 'resolved');
$$;
grant execute on function public.report_is_resolved(uuid) to authenticated;

create table if not exists public.report_ratings (
  report_id  uuid not null references public.reports(id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  rating     smallint not null check (rating between 1 and 5),
  comment    text check (comment is null or char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  primary key (report_id, user_id)
);
alter table public.report_ratings enable row level security;
drop policy if exists "ratings own read" on public.report_ratings;
drop policy if exists "ratings insert resolved" on public.report_ratings;
drop policy if exists "ratings update own" on public.report_ratings;
create policy "ratings own read" on public.report_ratings
  for select to authenticated using (auth.uid() = user_id or public.is_admin());
create policy "ratings insert resolved" on public.report_ratings
  for insert to authenticated with check (
    auth.uid() = user_id
    and public.report_is_resolved(report_id));
create policy "ratings update own" on public.report_ratings
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.report_ratings from anon;

-- ---------------------------------------------------------------------
-- 5. public_reports view — what anonymous visitors (and the map) see.
--    No user_id, no email, GPS rounded to ~11 m, anonymous names masked.
-- ---------------------------------------------------------------------
drop view if exists public.public_reports;
create view public.public_reports with (security_invoker = false) as
select
  r.id, r.code, r.title, r.description, r.category, r.severity, r.status, r.scope,
  round(r.lat::numeric, 4)::double precision as lat,
  round(r.lng::numeric, 4)::double precision as lng,
  r.location_name, r.photo_url, r.ai,
  r.upvotes, r.downvotes, r.confirms, r.rejects, r.verified, r.assigned_to,
  case when r.is_anonymous or r.user_id is null and r.author_name = 'Deleted user'
       then 'Anonymous citizen' else r.author_name end as author_name,
  r.is_anonymous,
  coalesce(r.user_id = auth.uid(), false) as is_mine,
  r.proof, r.escalation, r.sla, r.sla_deadline, r.after_photo_url, r.resolved_at,
  r.rejection_reason, r.reopen_reason, r.reopened_count, r.ward,
  r.authority_verification_status, r.authority_replied_at,
  r.created_at, r.updated_at,
  rt.rating_avg, coalesce(rt.rating_count, 0) as rating_count
from public.reports r
left join lateral (
  select round(avg(x.rating)::numeric, 2)::double precision as rating_avg,
         count(*)::int as rating_count
  from public.report_ratings x where x.report_id = r.id
) rt on true;
revoke all on public.public_reports from anon, authenticated;
grant select on public.public_reports to anon, authenticated;

-- Votes return the public row only (old version leaked user_id + exact GPS).
create or replace function public.vote_on_report(p_report uuid, p_vote text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_inserted boolean := false;
begin
  if v_user is null then raise exception 'NOT_AUTHENTICATED'; end if;
  begin
    insert into public.report_votes (user_id, report_id, vote_type) values (v_user, p_report, p_vote);
    v_inserted := true;
  exception when unique_violation then
    v_inserted := false;
  end;
  if v_inserted then
    update public.reports set
      upvotes   = upvotes   + (p_vote = 'up')::int,
      downvotes = downvotes + (p_vote = 'down')::int,
      confirms  = confirms  + (p_vote = 'confirm')::int,
      rejects   = rejects   + (p_vote = 'reject')::int,
      verified  = verified or (confirms + (p_vote = 'confirm')::int) >= 3,
      status    = case when status = 'pending' and (confirms + (p_vote = 'confirm')::int) >= 3
                       then 'verified' else status end,
      updated_at = now()
    where id = p_report;
  end if;
  return (select to_jsonb(p) from public.public_reports p where p.id = p_report);
end $$;
revoke all on function public.vote_on_report(uuid, text) from public, anon;
grant execute on function public.vote_on_report(uuid, text) to authenticated;
revoke all on function public.vote_on_review(uuid, text) from public, anon;
grant execute on function public.vote_on_review(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Flags, votes, reviews hygiene
-- ---------------------------------------------------------------------
drop policy if exists "flags insert" on public.report_flags;
drop policy if exists "flags select" on public.report_flags;
drop policy if exists "flags delete" on public.report_flags;
create policy "flags insert" on public.report_flags
  for insert to authenticated with check (auth.uid() is not null);
create policy "flags select" on public.report_flags
  for select to authenticated using (auth.uid() = user_id or public.is_admin());
create policy "flags delete" on public.report_flags
  for delete to authenticated using (public.is_admin());
revoke all on public.report_flags from anon;
revoke update on public.report_flags from authenticated;

create or replace function public.stamp_report_flag()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  new.user_id := auth.uid();
  new.flagger_email := (select email from auth.users where id = auth.uid());
  new.created_at := now();
  if new.note is not null then new.note := left(new.note, 500); end if;
  return new;
end $$;
drop trigger if exists stamp_report_flag on public.report_flags;
create trigger stamp_report_flag before insert on public.report_flags
  for each row execute function public.stamp_report_flag();
create unique index if not exists report_flags_one_per_user on public.report_flags(report_id, user_id);

revoke all on public.report_votes from anon;
revoke all on public.review_votes from anon;
revoke insert, update, delete, truncate on public.reviews from anon;

-- ---------------------------------------------------------------------
-- 7. Audit log (D2)
-- ---------------------------------------------------------------------
create table if not exists public.audit_logs (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  actor_id    uuid,
  actor_email text,
  action      text not null,
  table_name  text not null,
  record_id   text,
  old_data    jsonb,
  new_data    jsonb
);
create index if not exists audit_logs_at_idx on public.audit_logs(at desc);
alter table public.audit_logs enable row level security;
drop policy if exists "audit admin read" on public.audit_logs;
create policy "audit admin read" on public.audit_logs
  for select to authenticated using (public.is_admin());
revoke all on public.audit_logs from anon;
revoke insert, update, delete, truncate on public.audit_logs from authenticated;

create or replace function public.write_audit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;
  v_id  text  := coalesce(v_new->>'id', v_old->>'id', v_new->>'email', v_old->>'email', v_new->>'key', v_old->>'key');
begin
  if tg_table_name = 'reports' and tg_op = 'UPDATE' then
    -- Only moderation-relevant changes (skip vote counter churn).
    if (v_old->>'status') is not distinct from (v_new->>'status')
       and (v_old->>'assigned_to') is not distinct from (v_new->>'assigned_to')
       and (v_old->>'scope') is not distinct from (v_new->>'scope')
       and (v_old->>'title') is not distinct from (v_new->>'title')
       and (v_old->'escalation') is not distinct from (v_new->'escalation') then
      return new;
    end if;
    v_old := jsonb_build_object('status', v_old->'status', 'assigned_to', v_old->'assigned_to',
             'scope', v_old->'scope', 'title', v_old->'title', 'escalation', v_old->'escalation');
    v_new := jsonb_build_object('status', v_new->'status', 'assigned_to', v_new->'assigned_to',
             'scope', v_new->'scope', 'title', v_new->'title', 'escalation', v_new->'escalation',
             'rejection_reason', v_new->'rejection_reason', 'after_photo_url', v_new->'after_photo_url');
  end if;
  insert into public.audit_logs(actor_id, actor_email, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), auth.jwt()->>'email', lower(tg_op), tg_table_name, v_id, v_old, v_new);
  return coalesce(new, old);
end $$;

drop trigger if exists audit_reports on public.reports;
create trigger audit_reports after update or delete on public.reports
  for each row execute function public.write_audit();
drop trigger if exists audit_admin_users on public.admin_users;
create trigger audit_admin_users after insert or delete on public.admin_users
  for each row execute function public.write_audit();

-- ---------------------------------------------------------------------
-- 8. Feature flags + settings (D5, D3)
-- ---------------------------------------------------------------------
create table if not exists public.feature_flags (
  key         text primary key check (key ~ '^[a-z0-9_]{2,40}$'),
  enabled     boolean not null default true,
  value       jsonb,
  description text,
  updated_at  timestamptz not null default now(),
  updated_by  text
);
alter table public.feature_flags enable row level security;
drop policy if exists "flags public read" on public.feature_flags;
drop policy if exists "flags admin write" on public.feature_flags;
create policy "flags public read" on public.feature_flags for select using (true);
create policy "flags admin write" on public.feature_flags
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke insert, update, delete, truncate on public.feature_flags from anon;
grant select on public.feature_flags to anon, authenticated;

create or replace function public.feature_flags_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.jwt()->>'email', 'system');
  return new;
end $$;
drop trigger if exists feature_flags_touch on public.feature_flags;
create trigger feature_flags_touch before insert or update on public.feature_flags
  for each row execute function public.feature_flags_touch();
drop trigger if exists audit_feature_flags on public.feature_flags;
create trigger audit_feature_flags after insert or update or delete on public.feature_flags
  for each row execute function public.write_audit();

insert into public.feature_flags (key, enabled, description, value) values
  ('voice_report', true, 'Voice-to-text on the report description (Web Speech API)', null),
  ('offline_drafts', true, 'Save report drafts offline and auto-submit when back online', null),
  ('anonymous_reports', true, 'Let reporters hide their name on public pages', null),
  ('duplicate_warning', true, 'Warn about similar reports within 200 m before submitting', null),
  ('low_data_mode', true, 'Low-data mode toggle (smaller photos, optional photo)', null),
  ('push_notifications', true, 'Web push for status updates and area subscriptions', null),
  ('whatsapp_updates', false, 'WhatsApp/SMS status updates (needs TWILIO_* env on Vercel)', null),
  ('city_heroes', true, 'Public City Hero leaderboard and profiles', null),
  ('ai_tools', true, 'AI detection + chatbot available to signed-out visitors', null),
  ('roboflow_quota', true, 'Roboflow monthly quota alert', '{"monthly_limit": 1000, "alert_ratio": 0.8}'::jsonb)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- 9. Area subscriptions (C8) + push subscriptions (C13)
-- ---------------------------------------------------------------------
create table if not exists public.area_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label      text not null default 'My area' check (char_length(label) <= 80),
  lat        double precision not null check (lat between -90 and 90),
  lng        double precision not null check (lng between -180 and 180),
  radius_m   integer not null default 500 check (radius_m between 100 and 5000),
  categories text[],
  channels   text[] not null default '{email,push}',
  created_at timestamptz not null default now()
);
alter table public.area_subscriptions enable row level security;
drop policy if exists "area subs own" on public.area_subscriptions;
create policy "area subs own" on public.area_subscriptions
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.area_subscriptions from anon;

create or replace function public.area_subscriptions_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  if (select count(*) from public.area_subscriptions where user_id = new.user_id) >= 10 then
    raise exception 'SUBSCRIPTION_LIMIT: max 10 areas per account';
  end if;
  return new;
end $$;
drop trigger if exists area_subscriptions_limit on public.area_subscriptions;
create trigger area_subscriptions_limit before insert on public.area_subscriptions
  for each row execute function public.area_subscriptions_limit();

create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint   text not null unique check (char_length(endpoint) <= 1000),
  p256dh     text not null check (char_length(p256dh) <= 200),
  auth       text not null check (char_length(auth) <= 100),
  user_agent text check (user_agent is null or char_length(user_agent) <= 300),
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions add column if not exists user_agent text;
alter table public.push_subscriptions enable row level security;
drop policy if exists "push subs own" on public.push_subscriptions;
drop policy if exists "Users manage their own push subs" on public.push_subscriptions;
create policy "push subs own" on public.push_subscriptions
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.push_subscriptions from anon;

-- ---------------------------------------------------------------------
-- 10. Notification outbox (C4 WhatsApp/SMS/email, C13 push, C8 areas).
--     Filled by triggers, drained by /api/notify-dispatch (service role).
-- ---------------------------------------------------------------------
create table if not exists public.notification_outbox (
  id         bigserial primary key,
  user_id    uuid references auth.users(id) on delete cascade,
  report_id  uuid references public.reports(id) on delete cascade,
  kind       text not null,
  payload    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  sent_at    timestamptz,
  attempts   integer not null default 0,
  last_error text
);
create index if not exists notification_outbox_pending on public.notification_outbox(created_at) where sent_at is null;
alter table public.notification_outbox enable row level security;
revoke all on public.notification_outbox from anon, authenticated;

create or replace function public.distance_m(lat1 double precision, lng1 double precision,
                                             lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)));
$$;

create or replace function public.queue_report_notifications()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_payload jsonb;
begin
  if tg_op = 'INSERT' then
    v_payload := jsonb_build_object('code', new.code, 'title', new.title, 'status', new.status,
      'category', new.category, 'location', new.location_name);
    insert into public.notification_outbox(user_id, report_id, kind, payload)
    select distinct s.user_id, new.id, 'area_new_report', v_payload
    from public.area_subscriptions s
    where s.user_id is distinct from new.user_id
      and (s.categories is null or new.category = any(s.categories))
      and public.distance_m(s.lat, s.lng, new.lat, new.lng) <= s.radius_m;
    return new;
  end if;
  if new.status is distinct from old.status then
    v_payload := jsonb_build_object('code', new.code, 'title', new.title,
      'old_status', old.status, 'status', new.status, 'location', new.location_name,
      'rejection_reason', new.rejection_reason);
    if new.user_id is not null then
      insert into public.notification_outbox(user_id, report_id, kind, payload)
      values (new.user_id, new.id, 'status_change', v_payload);
    end if;
    insert into public.notification_outbox(user_id, report_id, kind, payload)
    select distinct s.user_id, new.id, 'area_status_change', v_payload
    from public.area_subscriptions s
    where s.user_id is distinct from new.user_id
      and (s.categories is null or new.category = any(s.categories))
      and public.distance_m(s.lat, s.lng, new.lat, new.lng) <= s.radius_m;
  end if;
  return new;
end $$;
drop trigger if exists queue_report_notifications on public.reports;
create trigger queue_report_notifications after insert or update of status on public.reports
  for each row execute function public.queue_report_notifications();

-- ---------------------------------------------------------------------
-- 11. DPDP data-deletion requests (T2), feedback, client errors (D4), AI usage (D3)
-- ---------------------------------------------------------------------
create table if not exists public.data_deletion_requests (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid default auth.uid() references auth.users(id) on delete set null,
  email       text not null check (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  scope       text not null default 'all' check (scope in ('account','reports','photos','all')),
  reason      text check (reason is null or char_length(reason) <= 1000),
  status      text not null default 'received' check (status in ('received','in_progress','completed','rejected')),
  admin_note  text,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);
alter table public.data_deletion_requests enable row level security;
drop policy if exists "ddr anyone insert" on public.data_deletion_requests;
drop policy if exists "ddr own or admin read" on public.data_deletion_requests;
drop policy if exists "ddr admin update" on public.data_deletion_requests;
create policy "ddr anyone insert" on public.data_deletion_requests
  for insert to anon, authenticated with check (status = 'received' and admin_note is null);
create policy "ddr own or admin read" on public.data_deletion_requests
  for select to authenticated using (auth.uid() = user_id or public.is_admin());
create policy "ddr admin update" on public.data_deletion_requests
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
revoke update, delete, truncate on public.data_deletion_requests from anon;
grant insert on public.data_deletion_requests to anon, authenticated;
drop trigger if exists audit_ddr on public.data_deletion_requests;
create trigger audit_ddr after update on public.data_deletion_requests
  for each row execute function public.write_audit();

create table if not exists public.feedback (
  id         bigserial primary key,
  user_id    uuid default auth.uid() references auth.users(id) on delete set null,
  message    text not null check (char_length(message) between 3 and 2000),
  page       text check (page is null or char_length(page) <= 200),
  rating     smallint check (rating is null or rating between 1 and 5),
  created_at timestamptz not null default now()
);
alter table public.feedback enable row level security;
drop policy if exists "feedback anyone insert" on public.feedback;
drop policy if exists "feedback admin read" on public.feedback;
create policy "feedback anyone insert" on public.feedback for insert to anon, authenticated with check (true);
create policy "feedback admin read" on public.feedback for select to authenticated using (public.is_admin());
revoke update, delete, truncate on public.feedback from anon, authenticated;
grant insert on public.feedback to anon, authenticated;

create table if not exists public.client_errors (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  user_id    uuid default auth.uid(),
  message    text not null check (char_length(message) <= 1000),
  stack      text check (stack is null or char_length(stack) <= 4000),
  url        text check (url is null or char_length(url) <= 500),
  user_agent text check (user_agent is null or char_length(user_agent) <= 300),
  release    text check (release is null or char_length(release) <= 60)
);
create index if not exists client_errors_at_idx on public.client_errors(at desc);
alter table public.client_errors enable row level security;
drop policy if exists "errors anyone insert" on public.client_errors;
drop policy if exists "errors admin read" on public.client_errors;
create policy "errors anyone insert" on public.client_errors for insert to anon, authenticated with check (true);
create policy "errors admin read" on public.client_errors for select to authenticated using (public.is_admin());
revoke update, delete, truncate on public.client_errors from anon, authenticated;
grant insert on public.client_errors to anon, authenticated;

create table if not exists public.ai_usage (
  day      date not null default current_date,
  provider text not null,
  calls    integer not null default 0,
  primary key (day, provider)
);
alter table public.ai_usage enable row level security;
drop policy if exists "ai usage admin read" on public.ai_usage;
create policy "ai usage admin read" on public.ai_usage for select to authenticated using (public.is_admin());
revoke all on public.ai_usage from anon;
revoke insert, update, delete, truncate on public.ai_usage from authenticated;

create or replace function public.bump_ai_usage(p_provider text)
returns void language sql security definer set search_path = public as $$
  insert into public.ai_usage(day, provider, calls) values (current_date, left(p_provider, 40), 1)
  on conflict (day, provider) do update set calls = public.ai_usage.calls + 1;
$$;
revoke all on function public.bump_ai_usage(text) from public, anon, authenticated;
grant execute on function public.bump_ai_usage(text) to service_role;

-- ---------------------------------------------------------------------
-- 12. Public RPCs: nearby/duplicates (C6, O7), stats (T1), heroes (C14)
-- ---------------------------------------------------------------------
create or replace function public.nearby_reports(
  p_lat double precision, p_lng double precision,
  p_radius_m integer default 200, p_days integer default 30,
  p_statuses text[] default null, p_category text default null)
returns setof public.public_reports
language sql stable security definer set search_path = public as $$
  select p.* from public.public_reports p
  join public.reports r on r.id = p.id
  where r.created_at >= now() - make_interval(days => least(greatest(p_days, 1), 730))
    and (p_statuses is null or r.status = any(p_statuses))
    and (p_category is null or r.category = p_category)
    and r.lat between p_lat - 0.05 and p_lat + 0.05
    and r.lng between p_lng - 0.05 and p_lng + 0.05
    and public.distance_m(p_lat, p_lng, r.lat, r.lng) <= least(greatest(p_radius_m, 10), 2000)
  order by public.distance_m(p_lat, p_lng, r.lat, r.lng)
  limit 20;
$$;
grant execute on function public.nearby_reports(double precision, double precision, integer, integer, text[], text) to anon, authenticated;

create or replace function public.public_stats(p_scope text default 'city')
returns jsonb language sql stable security definer set search_path = public as $$
  with r as (
    select * from public.reports where (p_scope is null or p_scope = 'all' or scope = p_scope)
  )
  select jsonb_build_object(
    'generated_at', now(),
    'total', (select count(*) from r),
    'open', (select count(*) from r where status in ('pending','verified','in-progress')),
    'resolved', (select count(*) from r where status = 'resolved'),
    'rejected', (select count(*) from r where status = 'rejected'),
    'last_30_days', (select count(*) from r where created_at >= now() - interval '30 days'),
    'resolved_last_30_days', (select count(*) from r where resolved_at >= now() - interval '30 days'),
    'sla_breached_open', (select count(*) from r where status in ('pending','verified','in-progress') and sla_deadline < now()),
    'median_resolution_hours', (select round((percentile_cont(0.5) within group (order by extract(epoch from (resolved_at - created_at)) / 3600))::numeric, 1)
                                from r where resolved_at is not null),
    'rating_avg', (select round(avg(x.rating)::numeric, 2) from public.report_ratings x join r on r.id = x.report_id),
    'rating_count', (select count(*) from public.report_ratings x join r on r.id = x.report_id),
    'by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from r group by status) s),
    'by_category', (select coalesce(jsonb_object_agg(category, n), '{}'::jsonb) from (select category, count(*) n from r group by category) c),
    'by_month', (select coalesce(jsonb_agg(jsonb_build_object('month', m, 'reported', rep, 'resolved', res) order by m), '[]'::jsonb) from (
        select to_char(date_trunc('month', created_at), 'YYYY-MM') m, count(*) rep,
               count(*) filter (where status = 'resolved') res
        from r where created_at >= now() - interval '12 months' group by 1) mm),
    'top_areas', (select coalesce(jsonb_agg(jsonb_build_object('area', a, 'count', n) order by n desc), '[]'::jsonb) from (
        select coalesce(nullif(ward, ''), nullif(split_part(location_name, ',', 1), ''), 'Unknown') a, count(*) n
        from r group by 1 order by 2 desc limit 10) t)
  );
$$;
grant execute on function public.public_stats(text) to anon, authenticated;

create or replace function public.city_heroes(p_scope text default 'city', p_limit integer default 20)
returns table(hero_slug text, display_name text, reports bigint, resolved bigint, verified bigint, first_report date)
language sql stable security definer set search_path = public as $$
  select pr.hero_slug,
         split_part(coalesce(nullif(trim(pr.full_name), ''), 'Citizen'), ' ', 1)
           || coalesce(' ' || left(nullif(split_part(trim(pr.full_name), ' ', 2), ''), 1) || '.', '') as display_name,
         count(*) as reports,
         count(*) filter (where r.status = 'resolved') as resolved,
         count(*) filter (where r.verified) as verified,
         min(r.created_at)::date as first_report
  from public.reports r
  join public.profiles pr on pr.id = r.user_id
  where not r.is_anonymous and pr.show_on_leaderboard
    and r.status <> 'rejected'
    and (p_scope is null or p_scope = 'all' or r.scope = p_scope)
  group by pr.hero_slug, pr.full_name
  order by count(*) filter (where r.status = 'resolved') desc, count(*) desc
  limit least(greatest(p_limit, 1), 100);
$$;
grant execute on function public.city_heroes(text, integer) to anon, authenticated;

create or replace function public.hero_profile(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'hero_slug', pr.hero_slug,
    'display_name', split_part(coalesce(nullif(trim(pr.full_name), ''), 'Citizen'), ' ', 1)
       || coalesce(' ' || left(nullif(split_part(trim(pr.full_name), ' ', 2), ''), 1) || '.', ''),
    'bio', pr.hero_bio,
    'member_since', pr.created_at::date,
    'reports', (select count(*) from public.reports r where r.user_id = pr.id and not r.is_anonymous and r.status <> 'rejected'),
    'resolved', (select count(*) from public.reports r where r.user_id = pr.id and not r.is_anonymous and r.status = 'resolved'),
    'verified', (select count(*) from public.reports r where r.user_id = pr.id and not r.is_anonymous and r.verified),
    'recent', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'code', p.code, 'title', p.title,
                 'status', p.status, 'category', p.category, 'created_at', p.created_at) order by p.created_at desc), '[]'::jsonb)
               from (select pp.* from public.public_reports pp join public.reports r on r.id = pp.id
                     where r.user_id = pr.id and not r.is_anonymous and r.status <> 'rejected'
                     order by r.created_at desc limit 12) p)
  )
  from public.profiles pr
  where pr.hero_slug = p_slug and pr.show_on_leaderboard;
$$;
grant execute on function public.hero_profile(text) to anon, authenticated;

create or replace function public.my_hero_slug()
returns text language sql stable security definer set search_path = public as $$
  select hero_slug from public.profiles where id = auth.uid();
$$;
revoke all on function public.my_hero_slug() from public, anon;
grant execute on function public.my_hero_slug() to authenticated;

-- ---------------------------------------------------------------------
-- 13. Workflow RPCs: reopen (C9), escalate (O2), auto-escalate, delete account (T2)
-- ---------------------------------------------------------------------
create or replace function public.reopen_report(p_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.reports%rowtype;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if p_reason is null or char_length(trim(p_reason)) < 5 then raise exception 'REASON_REQUIRED'; end if;
  select * into v from public.reports where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v.user_id is distinct from auth.uid() and not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  if v.status not in ('resolved', 'rejected') then raise exception 'NOT_CLOSED'; end if;
  update public.reports set
    status = 'pending', reopen_reason = left(trim(p_reason), 500), reopened_count = reopened_count + 1,
    resolved_at = null, verified = false, updated_at = now(),
    sla_deadline = now() + make_interval(hours => public.sla_hours_for(severity))
  where id = p_id;
  insert into public.audit_logs(actor_id, actor_email, action, table_name, record_id, new_data)
  values (auth.uid(), auth.jwt()->>'email', 'reopen', 'reports', p_id::text, jsonb_build_object('reason', p_reason));
  return (select to_jsonb(p) from public.public_reports p where p.id = p_id);
end $$;
revoke all on function public.reopen_report(uuid, text) from public, anon;
grant execute on function public.reopen_report(uuid, text) to authenticated;

create or replace function public.escalate_report(p_id uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.reports%rowtype; v_level int;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select * into v from public.reports where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v.status not in ('pending','verified','in-progress') then raise exception 'NOT_OPEN'; end if;
  if v.sla_deadline is null or v.sla_deadline > now() then raise exception 'SLA_NOT_BREACHED'; end if;
  if (v.escalation->>'escalatedAt') is not null
     and (v.escalation->>'escalatedAt')::timestamptz > now() - interval '24 hours' then
    raise exception 'RECENTLY_ESCALATED';
  end if;
  v_level := coalesce((v.escalation->>'level')::int, 0) + 1;
  update public.reports set escalation = jsonb_build_object(
      'level', v_level, 'escalatedAt', now(),
      'reason', coalesce(left(p_reason, 300), 'SLA breached'),
      'nextAuthority', case v_level when 1 then 'Ward Engineer' when 2 then 'Zonal Commissioner' else 'BBMP Chief Commissioner' end),
    sla = coalesce(sla, '{}'::jsonb) || jsonb_build_object('status', 'breached', 'escalated', true),
    updated_at = now()
  where id = p_id;
  return (select to_jsonb(p) from public.public_reports p where p.id = p_id);
end $$;
revoke all on function public.escalate_report(uuid, text) from public, anon;
grant execute on function public.escalate_report(uuid, text) to authenticated;

create or replace function public.escalate_overdue()
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with due as (
    select id, coalesce((escalation->>'level')::int, 0) + 1 as lvl
    from public.reports
    where status in ('pending','verified','in-progress')
      and sla_deadline < now()
      and ((escalation->>'escalatedAt') is null
           or (escalation->>'escalatedAt')::timestamptz < now() - interval '72 hours')
      and coalesce((escalation->>'level')::int, 0) < 3
  )
  update public.reports r set
    escalation = jsonb_build_object('level', due.lvl, 'escalatedAt', now(), 'reason', 'Automatic: SLA breached',
      'nextAuthority', case due.lvl when 1 then 'Ward Engineer' when 2 then 'Zonal Commissioner' else 'BBMP Chief Commissioner' end),
    sla = coalesce(r.sla, '{}'::jsonb) || jsonb_build_object('status', 'breached', 'escalated', true)
  from due where r.id = due.id;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.escalate_overdue() from public, anon, authenticated;

create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_uid uuid := auth.uid(); v_email text;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select email into v_email from auth.users where id = v_uid;
  -- Keep civic data (potholes still exist) but strip identity from it.
  update public.reports set user_id = null, author_name = 'Deleted user', is_anonymous = true where user_id = v_uid;
  update public.reviews set user_id = null, author_name = 'Deleted user' where user_id = v_uid;
  insert into public.data_deletion_requests(user_id, email, scope, reason, status, resolved_at)
  values (null, coalesce(v_email, 'unknown@deleted.invalid'), 'account', 'Self-service deletion', 'completed', now());
  delete from auth.users where id = v_uid;  -- cascades profile, votes, subscriptions
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------------
-- 14. Storage: size/mime limits, owner delete
-- ---------------------------------------------------------------------
update storage.buckets
   set file_size_limit = 8 * 1024 * 1024,
       allowed_mime_types = array['image/jpeg','image/png','image/webp']
 where id = 'report-photos';

drop policy if exists "report-photos owner delete" on storage.objects;
create policy "report-photos owner delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'report-photos' and (owner = auth.uid() or public.is_admin()));

-- ---------------------------------------------------------------------
-- 15. Scheduled jobs (pg_cron): hourly SLA auto-escalation (O2) + purges
-- ---------------------------------------------------------------------
create extension if not exists pg_cron;
select cron.schedule('civiceye-escalate-overdue', '17 * * * *', $$select public.escalate_overdue()$$);
select cron.schedule('civiceye-purge-client-errors', '30 3 * * *', $$delete from public.client_errors where at < now() - interval '30 days'$$);
select cron.schedule('civiceye-purge-outbox', '45 3 * * *', $$delete from public.notification_outbox where sent_at < now() - interval '30 days' or (sent_at is null and attempts >= 5 and created_at < now() - interval '7 days')$$);

-- ---------------------------------------------------------------------
-- 16. Storage listing lockdown (applied as phase2_f_storage_list_lockdown)
--     The bucket is public, so /object/public/<path> URLs keep working
--     without any SELECT policy. The old "select for public" policy let
--     anyone call the list API and enumerate every file, and the folder
--     names are user ids. Listing is now owner-or-admin only.
-- ---------------------------------------------------------------------
drop policy if exists "report-photos select" on storage.objects;
drop policy if exists "report-photos owner select" on storage.objects;
create policy "report-photos owner select" on storage.objects
  for select to authenticated
  using (bucket_id = 'report-photos' and (owner = auth.uid() or public.is_admin()));
