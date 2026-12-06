import type { Report } from '@/types';
import { supabase } from '@/lib/supabase';
import { mapRow, PUBLIC_REPORTS } from '@/services/reportService';
import type { ReportRow } from '@/services/reportService';

/**
 * Typed wrappers around the Phase-2 database features
 * (supabase/migrations/20261206120000_phase2_security_and_features.sql).
 * Public reads work signed out; writes rely on RLS.
 */

function need() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

/* ----------------------------- public ----------------------------- */

/** C6 duplicates (200 m / 30 days / open) and O7 repeat defects (resolved / 180 days). */
export async function nearbyReports(opts: {
  lat: number;
  lng: number;
  radiusM?: number;
  days?: number;
  statuses?: string[] | null;
  category?: string | null;
}): Promise<Report[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('nearby_reports', {
    p_lat: opts.lat,
    p_lng: opts.lng,
    p_radius_m: opts.radiusM ?? 200,
    p_days: opts.days ?? 30,
    p_statuses: opts.statuses ?? null,
    p_category: opts.category ?? null,
  });
  if (error) return [];
  return ((data as ReportRow[]) ?? []).map(mapRow);
}

export interface PublicStats {
  generated_at: string;
  total: number;
  open: number;
  resolved: number;
  rejected: number;
  last_30_days: number;
  resolved_last_30_days: number;
  sla_breached_open: number;
  median_resolution_hours: number | null;
  rating_avg: number | null;
  rating_count: number;
  by_status: Record<string, number>;
  by_category: Record<string, number>;
  by_month: Array<{ month: string; reported: number; resolved: number }>;
  top_areas: Array<{ area: string; count: number }>;
}

/** T1 public stats. */
export async function publicStats(scope: 'city' | 'campus' | 'all' = 'city'): Promise<PublicStats | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('public_stats', { p_scope: scope });
  if (error) throw error;
  return data as PublicStats;
}

export interface Hero {
  hero_slug: string;
  display_name: string;
  reports: number;
  resolved: number;
  verified: number;
  first_report: string;
}

/** C14 City Heroes leaderboard. */
export async function cityHeroes(scope: 'city' | 'campus' | 'all' = 'city', limit = 20): Promise<Hero[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('city_heroes', { p_scope: scope, p_limit: limit });
  if (error) throw error;
  return (data as Hero[]) ?? [];
}

export interface HeroProfile {
  hero_slug: string;
  display_name: string;
  bio: string | null;
  member_since: string;
  reports: number;
  resolved: number;
  verified: number;
  recent: Array<{ id: string; code: string; title: string; status: string; category: string; created_at: string }>;
}

export async function heroProfile(slug: string): Promise<HeroProfile | null> {
  if (!supabase || !/^[a-f0-9]{6,32}$/i.test(slug)) return null;
  const { data, error } = await supabase.rpc('hero_profile', { p_slug: slug });
  if (error) throw error;
  return (data as HeroProfile) ?? null;
}

/** O6 open data: every public report as CSV (rounded GPS, no personal data). */
export async function openDataCsv(scope: 'city' | 'campus' | 'all' = 'city'): Promise<string> {
  const sb = need();
  let q = sb
    .from(PUBLIC_REPORTS)
    .select('code,title,category,severity,status,scope,lat,lng,location_name,ward,upvotes,confirms,verified,created_at,resolved_at,sla_deadline,rejection_reason,rating_avg,rating_count')
    .order('created_at', { ascending: false })
    .limit(5000);
  if (scope !== 'all') q = q.eq('scope', scope);
  const { data, error } = await q;
  if (error) throw error;
  return toCsv((data as Record<string, unknown>[]) ?? []);
}

export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return '';
    let s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    // CSV-injection guard for spreadsheet apps.
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
}

/** T2: DPDP deletion request (works signed out). */
export async function requestDataDeletion(input: { email: string; scope: 'account' | 'reports' | 'photos' | 'all'; reason?: string }) {
  const sb = need();
  const { error } = await sb.from('data_deletion_requests').insert({
    email: input.email.trim().toLowerCase(),
    scope: input.scope,
    reason: input.reason?.trim() || null,
  });
  if (error) throw error;
}

export async function sendFeedback(message: string, page?: string, rating?: number) {
  const sb = need();
  const { error } = await sb.from('feedback').insert({ message, page: page ?? null, rating: rating ?? null });
  if (error) throw error;
}

/* --------------------------- signed in ---------------------------- */

/** T3: rate a resolved fix (1-5). */
export async function rateReport(reportId: string, rating: number, comment?: string) {
  const sb = need();
  const { data: u } = await sb.auth.getUser();
  if (!u.user) throw new Error('Please sign in to rate.');
  const { error } = await sb
    .from('report_ratings')
    .upsert({ report_id: reportId, user_id: u.user.id, rating, comment: comment?.trim() || null }, { onConflict: 'report_id,user_id' });
  if (error) throw error;
}

export async function myRating(reportId: string): Promise<number | null> {
  if (!supabase) return null;
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return null;
  const { data } = await supabase.from('report_ratings').select('rating').eq('report_id', reportId).eq('user_id', u.user.id).maybeSingle();
  return (data as { rating: number } | null)?.rating ?? null;
}

export interface AreaSubscription {
  id: string;
  label: string;
  lat: number;
  lng: number;
  radius_m: number;
  categories: string[] | null;
  channels: string[];
  created_at: string;
}

/** C8 area subscriptions. */
export async function listSubscriptions(): Promise<AreaSubscription[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('area_subscriptions').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data as AreaSubscription[]) ?? [];
}

export async function addSubscription(input: { label: string; lat: number; lng: number; radius_m: number; channels: string[]; categories?: string[] | null }) {
  const sb = need();
  const { error } = await sb.from('area_subscriptions').insert({ ...input, categories: input.categories?.length ? input.categories : null });
  if (error) throw new Error(/SUBSCRIPTION_LIMIT/.test(error.message) ? 'You can follow up to 10 areas.' : error.message);
}

export async function removeSubscription(id: string) {
  const sb = need();
  const { error } = await sb.from('area_subscriptions').delete().eq('id', id);
  if (error) throw error;
}

export async function updateMyProfile(patch: {
  full_name?: string;
  phone?: string | null;
  whatsapp_opt_in?: boolean;
  email_updates?: boolean;
  preferred_lang?: string;
  show_on_leaderboard?: boolean;
  hero_bio?: string | null;
}) {
  const sb = need();
  const { data: u } = await sb.auth.getUser();
  if (!u.user) throw new Error('Please sign in.');
  const { error } = await sb.from('profiles').update(patch).eq('id', u.user.id);
  if (error) throw error;
}

export async function myHeroSlug(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.rpc('my_hero_slug');
  return (data as string | null) ?? null;
}

/** T2: self-service account deletion (anonymises reports, deletes account). */
export async function deleteMyAccount() {
  const sb = need();
  const { error } = await sb.rpc('delete_my_account');
  if (error) throw error;
  await sb.auth.signOut();
}

/** C9: own reports (signed-in) from the public view. */
export async function myReports(): Promise<Report[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from(PUBLIC_REPORTS).select('*').eq('is_mine', true).order('created_at', { ascending: false });
  if (error) throw error;
  return ((data as ReportRow[]) ?? []).map(mapRow);
}

/* ------------------------------ admin ----------------------------- */

export interface AdminUser {
  email: string;
  brand: string;
  added_at: string;
  added_by: string | null;
}

/** D1 admin allowlist. */
export async function listAdmins(): Promise<AdminUser[]> {
  const sb = need();
  const { data, error } = await sb.from('admin_users').select('*').order('added_at');
  if (error) throw error;
  return (data as AdminUser[]) ?? [];
}
export async function addAdmin(email: string, brand: 'civiceye' | 'amrita' | 'both') {
  const sb = need();
  const { error } = await sb.from('admin_users').insert({ email: email.trim().toLowerCase(), brand });
  if (error) throw new Error(/INVALID_EMAIL/.test(error.message) ? 'Enter a valid email address.' : error.message);
}
export async function removeAdmin(email: string) {
  const sb = need();
  const { error } = await sb.from('admin_users').delete().eq('email', email);
  if (error) throw new Error(/LAST_ADMIN/.test(error.message) ? 'You cannot remove the last administrator.' : error.message);
}

export interface AuditLog {
  id: number;
  at: string;
  actor_email: string | null;
  action: string;
  table_name: string;
  record_id: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
}

/** D2 audit log. */
export async function listAuditLogs(limit = 200): Promise<AuditLog[]> {
  const sb = need();
  const { data, error } = await sb.from('audit_logs').select('*').order('at', { ascending: false }).limit(limit);
  if (error) throw error;
  return (data as AuditLog[]) ?? [];
}

/** D5 feature flags. */
export async function setFlag(key: string, enabled: boolean, value?: Record<string, unknown> | null) {
  const sb = need();
  const patch: Record<string, unknown> = { enabled };
  if (value !== undefined) patch.value = value;
  const { error } = await sb.from('feature_flags').update(patch).eq('key', key);
  if (error) throw error;
}

/** D3 AI usage (last 60 days). */
export async function aiUsage(): Promise<Array<{ day: string; provider: string; calls: number }>> {
  const sb = need();
  const since = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
  const { data, error } = await sb.from('ai_usage').select('*').gte('day', since).order('day', { ascending: false });
  if (error) throw error;
  return (data as Array<{ day: string; provider: string; calls: number }>) ?? [];
}

/** D4 client errors. */
export async function listClientErrors(limit = 100) {
  const sb = need();
  const { data, error } = await sb.from('client_errors').select('*').order('at', { ascending: false }).limit(limit);
  if (error) throw error;
  return (data as Array<{ id: number; at: string; message: string; url: string | null; user_agent: string | null; stack: string | null }>) ?? [];
}

export async function listDeletionRequests() {
  const sb = need();
  const { data, error } = await sb.from('data_deletion_requests').select('*').order('created_at', { ascending: false }).limit(200);
  if (error) throw error;
  return (data as Array<{ id: string; email: string; scope: string; reason: string | null; status: string; created_at: string; admin_note: string | null }>) ?? [];
}

export async function updateDeletionRequest(id: string, status: string, admin_note?: string) {
  const sb = need();
  const { error } = await sb
    .from('data_deletion_requests')
    .update({ status, admin_note: admin_note ?? null, resolved_at: status === 'completed' || status === 'rejected' ? new Date().toISOString() : null })
    .eq('id', id);
  if (error) throw error;
}

export async function listFeedback() {
  const sb = need();
  const { data, error } = await sb.from('feedback').select('*').order('created_at', { ascending: false }).limit(200);
  if (error) throw error;
  return (data as Array<{ id: number; message: string; page: string | null; rating: number | null; created_at: string }>) ?? [];
}

/** D6 backup: admin JSON export of every table the admin can read. */
export async function exportBackup(): Promise<Record<string, unknown>> {
  const sb = need();
  const tables = [
    'reports',
    'profiles',
    'report_flags',
    'reviews',
    'report_ratings',
    'admin_users',
    'feature_flags',
    'audit_logs',
    'data_deletion_requests',
    'feedback',
  ];
  const out: Record<string, unknown> = { exported_at: new Date().toISOString(), project: 'civiceye' };
  for (const t of tables) {
    const { data, error } = await sb.from(t).select('*').limit(10000);
    out[t] = error ? { error: error.message } : data;
  }
  return out;
}

/** Admin: precise (unrounded) report data for CSV export. */
export async function adminReportsCsv(): Promise<string> {
  const sb = need();
  const { data, error } = await sb
    .from('reports')
    .select('code,title,category,severity,status,scope,lat,lng,location_name,ward,assigned_to,assigned_at,sla_deadline,resolved_at,rejection_reason,reopened_count,is_anonymous,author_name,created_at')
    .order('created_at', { ascending: false })
    .limit(10000);
  if (error) throw error;
  return toCsv((data as Record<string, unknown>[]) ?? []);
}
