import type { Profile, Report, ReportStatus, VoteType } from '@/types';
import { authHeaders, supabase } from '@/lib/supabase';
import type { BrandId } from '@/types';

/**
 * Real report database backed by Supabase Postgres.
 *
 * Mirrors the shape the frontend expects (`Report`) so pages didn't have
 * to change when we moved off the mock JSON. All reads are public; all
 * writes require an authenticated user (see supabase/schema.sql + RLS).
 * Reports carry a `scope` ('city' | 'campus') so Amrita Eye only sees
 * campus posts.
 */

export interface ReportRow {
  id: string;
  code: string;
  user_id: string | null;
  author_name: string;
  title: string;
  description: string;
  category: Report['category'];
  severity: Report['severity'];
  status: ReportStatus;
  scope: 'city' | 'campus';
  lat: number;
  lng: number;
  location_name: string | null;
  photo_url: string | null;
  ai: unknown;
  proof: unknown;
  escalation: unknown;
  sla: unknown;
  upvotes: number;
  downvotes: number;
  confirms: number;
  rejects: number;
  verified: boolean;
  assigned_to: string | null;
  authority_verification_status?: Report['authorityVerificationStatus'];
  authority_replied_at?: string | null;
  authority_reply_from?: string | null;
  authority_reply_subject?: string | null;
  authority_reply_reference?: string | null;
  created_at: string;
  is_mine?: boolean;
  is_anonymous?: boolean;
  rejection_reason?: string | null;
  reopen_reason?: string | null;
  reopened_count?: number;
  sla_deadline?: string | null;
  after_photo_url?: string | null;
  resolved_at?: string | null;
  rating_avg?: number | null;
  rating_count?: number;
}

/**
 * Public, privacy-safe read model (see supabase/migrations/*phase2*):
 * no user_id/email, GPS rounded to ~11 m, anonymous names masked, plus
 * `is_mine` for the signed-in viewer. Anonymous visitors can read it.
 */
export const PUBLIC_REPORTS = 'public_reports';

export function mapRow(row: ReportRow): Report {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description,
    coordinates: { lat: row.lat, lng: row.lng },
    locationName: row.location_name ?? '',
    category: row.category,
    severity: row.severity,
    status: row.status,
    scope: row.scope,
    image: row.photo_url || '/no-photo.svg',
    upvotes: row.upvotes,
    downvotes: row.downvotes,
    votes: row.upvotes - row.downvotes,
    confirms: row.confirms,
    rejects: row.rejects,
    date: row.created_at,
    verified: row.verified,
    author: row.author_name,
    assignedTo: row.assigned_to ?? undefined,
    authorityVerificationStatus: row.authority_verification_status ?? 'none',
    authorityRepliedAt: row.authority_replied_at ?? undefined,
    authorityReplyFrom: row.authority_reply_from ?? undefined,
    authorityReplySubject: row.authority_reply_subject ?? undefined,
    authorityReplyReference: row.authority_reply_reference ?? undefined,
    userId: row.user_id ?? undefined,
    isMine: row.is_mine ?? false,
    isAnonymous: row.is_anonymous ?? false,
    rejectionReason: row.rejection_reason ?? null,
    reopenReason: row.reopen_reason ?? null,
    reopenedCount: row.reopened_count ?? 0,
    slaDeadline: row.sla_deadline ?? (row.sla as any)?.deadline ?? null,
    afterPhotoUrl: row.after_photo_url ?? (row.proof as any)?.afterImage ?? null,
    resolvedAt: row.resolved_at ?? null,
    ratingAvg: row.rating_avg ?? null,
    ratingCount: row.rating_count ?? 0,
    ai: (row.ai as any) ?? null,
    proof: (row.proof as any) ?? null,
    escalation: (row.escalation as any) ?? null,
    sla: (row.sla as any) ?? null,
  };
}

export const reportService = {
  /** All reports, newest first — optionally scoped to city or campus. */
  async getAll(scope?: 'city' | 'campus' | 'all'): Promise<Report[]> {
    if (!supabase) return [];
    // Admins read the base table (exact GPS + reporter id for moderation);
    // everyone else — including signed-out visitors — reads the sanitised view.
    const viewer = await viewerContext();
    let query = supabase.from(viewer.isAdmin ? 'reports' : PUBLIC_REPORTS).select('*');
    if (scope === 'city' || scope === 'campus') query = query.eq('scope', scope);
    const { data, error } = await query.order('created_at', { ascending: false });
    if (error) throw error;
    return (data as ReportRow[]).map((row) =>
      mapRow(viewer.isAdmin ? { ...row, is_mine: Boolean(viewer.userId && row.user_id === viewer.userId) } : row),
    );
  },

  async getById(idOrCode: string): Promise<Report | undefined> {
    if (!supabase) return undefined;
    // Only UUIDs / report codes are accepted (prevents PostgREST filter injection).
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrCode);
    const isCode = /^[A-Za-z0-9-]{3,40}$/.test(idOrCode);
    if (!isUuid && !isCode) return undefined;
    const { data, error } = await supabase
      .from(PUBLIC_REPORTS)
      .select('*')
      .eq(isUuid ? 'id' : 'code', idOrCode)
      .maybeSingle();
    if (error) throw error;
    return data ? mapRow(data as ReportRow) : undefined;
  },

  /** Create a report. `photoUrl` is already uploaded to storage. */
  async create(input: {
    title: string;
    description: string;
    coordinates: { lat: number; lng: number };
    locationName: string;
    category: Report['category'];
    severity: Report['severity'];
    photoUrl: string | null;
    author: string;
    userId: string;
    scope: 'city' | 'campus';
    ai?: unknown;
    isAnonymous?: boolean;
    lowData?: boolean;
  }): Promise<Report> {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { data: sessionData, error: sessionError } = await supabase.auth.getUser();
    if (sessionError || !sessionData.user) throw new Error('Your sign-in session expired. Sign in again before submitting the report.');
    if (sessionData.user.id !== input.userId) throw new Error('Your sign-in session does not match this report. Sign in again and retry.');
    const { data, error } = await supabase
      .from('reports')
      .insert({
        user_id: input.userId,
        author_name: input.author,
        title: input.title,
        description: input.description,
        category: input.category,
        severity: input.severity,
        scope: input.scope,
        lat: input.coordinates.lat,
        lng: input.coordinates.lng,
        location_name: input.locationName,
        photo_url: input.photoUrl,
        ai: input.ai ?? null,
        is_anonymous: Boolean(input.isAnonymous),
        low_data: Boolean(input.lowData),
      })
      .select()
      .single();
    if (error) throw new Error(`Report save failed (${error.message}). Please try again.`);
    return mapRow({ ...(data as ReportRow), is_mine: true });
  },

  /** Community vote via the atomic `vote_on_report` RPC. */
  async vote(id: string, voteType: VoteType): Promise<Report | undefined> {
    if (!supabase) return undefined;
    const { data, error } = await supabase.rpc('vote_on_report', {
      p_report: id,
      p_vote: voteType,
    });
    if (error) throw error;
    return data ? mapRow(data as ReportRow) : undefined;
  },

  /** Authority actions (admin only — enforced by RLS + reports_before_update). */
  /**
   * O3: resolving requires an after-photo. The database rejects a resolve
   * without one (AFTER_PHOTO_REQUIRED), so the UI collects it first.
   */
  async markResolved(id: string, afterPhotoUrl?: string, resolverName?: string): Promise<void> {
    if (!supabase) return;
    const { error } = await supabase
      .from('reports')
      .update({ status: 'resolved', after_photo_url: afterPhotoUrl ?? null })
      .eq('id', id);
    if (error) {
      if (/AFTER_PHOTO_REQUIRED/.test(error.message)) {
        throw new Error('Upload an after-photo of the fix before marking this report resolved.');
      }
      throw error;
    }
    // Thank-you email: the server re-reads the report + reporter email with
    // the admin's session (no secret or reporter email in the browser).
    const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) };
    fetch('/api/report-resolved', {
      method: 'POST',
      headers,
      body: JSON.stringify({ report: { id, resolverName: resolverName || 'the concerned authority' } }),
    }).catch(() => undefined);
    void dispatchNotifications();
  },

  async markInProgress(id: string, assignedTo: string): Promise<void> {
    if (!supabase) return;
    const { error } = await supabase
      .from('reports')
      .update({ status: 'in-progress', assigned_to: assignedTo, verified: true })
      .eq('id', id);
    if (error) throw error;
    void dispatchNotifications();
  },

  /** T4: rejections always carry a reason that is shown publicly. */
  async rejectReport(id: string, reason?: string): Promise<void> {
    if (!supabase) return;
    const { error } = await supabase
      .from('reports')
      .update({ status: 'rejected', rejection_reason: reason?.trim() || null })
      .eq('id', id);
    if (error) throw error;
    void dispatchNotifications();
  },

  async updateStatus(id: string, status: ReportStatus): Promise<void> {
    if (!supabase) return;
    const { error } = await supabase.from('reports').update({ status }).eq('id', id);
    if (error) throw error;
  },

  /** O1: bulk assign / status change. Returns per-id failures. */
  async bulkUpdate(
    ids: string[],
    patch: { status?: ReportStatus; assigned_to?: string | null; rejection_reason?: string | null; after_photo_url?: string | null },
  ): Promise<{ ok: string[]; failed: Array<{ id: string; error: string }> }> {
    const ok: string[] = [];
    const failed: Array<{ id: string; error: string }> = [];
    if (!supabase) return { ok, failed };
    for (const id of ids) {
      const { error } = await supabase.from('reports').update(patch).eq('id', id);
      if (error) failed.push({ id, error: error.message });
      else ok.push(id);
    }
    if (ok.length) void dispatchNotifications();
    return { ok, failed };
  },

  /** Admin (any) or owner (while pending): delete a post. */
  async remove(id: string): Promise<void> {
    if (!supabase) return;
    const { error } = await supabase.from('reports').delete().eq('id', id);
    if (error) throw error;
  },

  /** C9: reporter edits their own report while it is still pending. */
  async updateOwn(
    id: string,
    patch: Partial<{ title: string; description: string; category: Report['category']; severity: Report['severity']; is_anonymous: boolean }>,
  ): Promise<void> {
    if (!supabase) return;
    const { error } = await supabase.from('reports').update(patch).eq('id', id);
    if (error) {
      if (/REPORT_LOCKED/.test(error.message)) throw new Error('This report can no longer be edited (it is already being handled).');
      throw error;
    }
  },

  /** C9: reopen a resolved/rejected report with a reason (owner or admin). */
  async reopen(id: string, reason: string): Promise<Report | undefined> {
    if (!supabase) return undefined;
    const { data, error } = await supabase.rpc('reopen_report', { p_id: id, p_reason: reason });
    if (error) throw new Error(friendlyRpcError(error.message));
    return data ? mapRow(data as ReportRow) : undefined;
  },

  /** Admin: move a report between City (CivicEye) and Campus (Amrita Eye). */
  async updateScope(id: string, scope: 'city' | 'campus'): Promise<void> {
    if (!supabase) return;
    const { error } = await supabase.from('reports').update({ scope }).eq('id', id);
    if (error) throw error;
  },

  /** Proof of fix — before/after (admin). Uses the after-image as the O3 photo. */
  async addProof(
    id: string,
    proof: {
      beforeImage: string;
      afterImage: string;
      fixedDate: string;
      verifiedByAI?: boolean;
      aiConfidence?: number;
      description?: string;
    },
    resolverName?: string,
  ): Promise<void> {
    if (!supabase) return;
    const { error } = await supabase
      .from('reports')
      .update({ proof, status: 'resolved', after_photo_url: proof.afterImage })
      .eq('id', id);
    if (error) throw error;
    const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) };
    fetch('/api/report-resolved', {
      method: 'POST',
      headers,
      body: JSON.stringify({ report: { id, resolverName: resolverName || 'the concerned authority' } }),
    }).catch(() => undefined);
    void dispatchNotifications();
  },

  /**
   * O2: escalate a report whose SLA is breached. Any signed-in citizen may
   * do this (once per 24 h per report) — the database checks the deadline.
   */
  async escalate(id: string, escalation: { level: number; escalatedAt: string; reason: string; nextAuthority?: string }): Promise<void> {
    if (!supabase) return;
    const { error } = await supabase.rpc('escalate_report', { p_id: id, p_reason: escalation.reason });
    if (error) throw new Error(friendlyRpcError(error.message));
  },

  /** SLA is now computed by the database from severity; kept for API compatibility. */
  async updateSLA(_id: string, _sla: { deadline: string; status: 'on-track' | 'at-risk' | 'breached'; escalated: boolean; createdAt: string }): Promise<void> {
    return;
  },
};

let viewerCache: { key: string; value: { isAdmin: boolean; userId: string | null } } | null = null;

/** Who is looking? Cached per access token so we don't call is_admin() on every poll. */
async function viewerContext(): Promise<{ isAdmin: boolean; userId: string | null }> {
  if (!supabase) return { isAdmin: false, userId: null };
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session) return { isAdmin: false, userId: null };
  const key = session.access_token.slice(-24);
  if (viewerCache?.key === key) return viewerCache.value;
  const { data: admin } = await supabase.rpc('is_admin');
  const value = { isAdmin: admin === true, userId: session.user.id };
  viewerCache = { key, value };
  return value;
}

/** Ask the server to deliver queued notifications now (admin session only). */
async function dispatchNotifications(): Promise<void> {
  try {
    const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) };
    await fetch('/api/notify-dispatch', { method: 'POST', headers, body: '{}' });
  } catch {
    /* the daily cron is the backstop */
  }
}

export function friendlyRpcError(message: string): string {
  const map: Record<string, string> = {
    NOT_AUTHENTICATED: 'Please sign in first.',
    REASON_REQUIRED: 'Please describe what is still wrong (at least 5 characters).',
    NOT_ALLOWED: 'Only the reporter or an administrator can do that.',
    NOT_CLOSED: 'Only resolved or rejected reports can be reopened.',
    NOT_OPEN: 'This report is already closed.',
    SLA_NOT_BREACHED: 'This report is still within its service deadline.',
    RECENTLY_ESCALATED: 'This report was escalated in the last 24 hours.',
    NOT_FOUND: 'Report not found.',
  };
  const key = Object.keys(map).find((k) => message.includes(k));
  return key ? map[key] : message;
}

/** Resolve a report's public display name from the logged-in profile. */
export function displayName(profile: Profile | null): string {
  if (!profile) return 'Anonymous citizen';
  return profile.full_name?.trim() || profile.email.split('@')[0] || 'Anonymous citizen';
}

/** Brand → report scope for filtering + creation. */
export function scopeForBrand(brand: BrandId): 'city' | 'campus' {
  return brand === 'amrita' ? 'campus' : 'city';
}
