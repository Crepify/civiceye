-- ===================================================================
-- CivicEye / Amrita Eye — SECURITY HARDENING (Dec 2026 audit)
--
-- Run AFTER schema.sql (and any other files you use) in:
--   Supabase Dashboard → SQL Editor → New query → paste → Run
-- Safe to re-run.
--
-- Why: the Supabase anon key ships in the public JS bundle by design, so
-- anyone can call the database directly with it. Row Level Security is the
-- ONLY thing protecting the data. This file closes the gaps found in the
-- audit:
--   1. profiles: every user's EMAIL was publicly readable (using (true)).
--   2. report_flags: any signed-in user could read flaggers' emails and
--      delete any flag.
--   3. reports: owners could set their own report to verified/resolved or
--      inflate vote counters with a direct UPDATE.
--   4. profiles: users could rewrite their own email / is_amrita / score.
--   5. storage: a catch-all INSERT policy let users write into any folder;
--      no size / MIME limits on the bucket.
-- ===================================================================

-- ---------- 1. Profiles: own row + admins only ------------------------
alter table public.profiles enable row level security;

drop policy if exists "profiles public read" on public.profiles;
drop policy if exists "profiles own or admin read" on public.profiles;
create policy "profiles own or admin read" on public.profiles
  for select using (auth.uid() = id or public.is_admin());

drop policy if exists "profiles own update" on public.profiles;
create policy "profiles own update" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- ---------- 4. Profiles: only harmless columns are user-editable ------
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (full_name) on public.profiles to authenticated;
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'profiles' and column_name = 'neighborhood') then
    execute 'grant update (neighborhood) on public.profiles to authenticated';
  end if;
end $$;

-- ---------- 2. Flags: admins read/delete; inserts are attributed ------
alter table public.report_flags enable row level security;

drop policy if exists "flags insert" on public.report_flags;
create policy "flags insert" on public.report_flags
  for insert with check (auth.uid() is not null);

drop policy if exists "flags select" on public.report_flags;
create policy "flags select" on public.report_flags
  for select using (public.is_admin());

drop policy if exists "flags delete" on public.report_flags;
create policy "flags delete" on public.report_flags
  for delete using (public.is_admin());

-- Stamp the real user + verified email on every new flag (client values
-- are ignored, so nobody can flag "as" someone else).
create or replace function public.stamp_report_flag()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  new.flagger_email := coalesce(auth.jwt()->>'email', new.flagger_email);
  return new;
end $$;

drop trigger if exists report_flags_stamp on public.report_flags;
create trigger report_flags_stamp before insert on public.report_flags
  for each row execute function public.stamp_report_flag();

-- ---------- 3. Reports: protect moderation + counter columns ----------
-- Direct UPDATEs from the browser run as the `authenticated` role. Unless the
-- caller is an admin, moderation/counter columns are reset to their old
-- values. SECURITY DEFINER functions (vote_on_report, authority review) run
-- as the function owner, so they keep working.
create or replace function public.protect_report_columns()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    new.status      := old.status;
    new.verified    := old.verified;
    new.upvotes     := old.upvotes;
    new.downvotes   := old.downvotes;
    new.confirms    := old.confirms;
    new.rejects     := old.rejects;
    new.assigned_to := old.assigned_to;
    new.user_id     := old.user_id;
    new.code        := old.code;
    new.authority_verification_status := old.authority_verification_status;
    new.authority_replied_at    := old.authority_replied_at;
    new.authority_reply_from    := old.authority_reply_from;
    new.authority_reply_subject := old.authority_reply_subject;
    new.authority_reply_reference := old.authority_reply_reference;
  end if;
  return new;
end $$;

drop trigger if exists reports_protect_columns on public.reports;
create trigger reports_protect_columns before update on public.reports
  for each row execute function public.protect_report_columns();

-- New reports always start un-verified with zero counters, owned by the caller.
create or replace function public.sanitize_new_report()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    new.user_id   := auth.uid();
    new.status    := 'pending';
    new.verified  := false;
    new.upvotes   := 0;
    new.downvotes := 0;
    new.confirms  := 0;
    new.rejects   := 0;
    new.assigned_to := null;
    new.authority_verification_status := 'none';
  end if;
  return new;
end $$;

drop trigger if exists reports_sanitize_insert on public.reports;
create trigger reports_sanitize_insert before insert on public.reports
  for each row execute function public.sanitize_new_report();

-- ---------- Admin list is never readable by clients -------------------
alter table public.admin_users enable row level security;
revoke all on public.admin_users from anon, authenticated;

-- ---------- 5. Storage: own folder only + size/MIME limits ------------
-- The older catch-all policy allowed writes to ANY path in the bucket; the
-- "report photos auth insert" policy (own uid/ folder) remains.
drop policy if exists "report-photos insert" on storage.objects;

update storage.buckets
   set file_size_limit = 10485760,  -- 10 MB
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
 where id = 'report-photos';

-- ---------- Verify ----------------------------------------------------
-- Any row returned here is a public table WITHOUT Row Level Security —
-- with the public anon key, anyone can read/write it. Fix before launch:
--   alter table public.<name> enable row level security;  (+ policies)
select schemaname, tablename
  from pg_tables
 where schemaname = 'public' and rowsecurity = false;
