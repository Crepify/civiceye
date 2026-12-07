-- =====================================================================
-- Run AFTER the Phase-2 frontend is deployed to civiceye.co.in.
--
-- The previously deployed build reads `reports` with select('*'), so the
-- Phase-2 migration kept base-table SELECT for signed-in users to avoid
-- breaking production. The new build reads the sanitised `public_reports`
-- view, so signed-in users only need their own rows (admins: all rows).
-- After this, user_id and exact GPS are visible only to the owner/admins.
-- =====================================================================
drop policy if exists "reports authenticated read" on public.reports;
drop policy if exists "reports own or admin read" on public.reports;
create policy "reports own or admin read" on public.reports
  for select to authenticated using (auth.uid() = user_id or public.is_admin());
