/**
 * Shared server-side auth helpers for Vercel API routes.
 *
 * Files prefixed with `_` are NOT deployed as functions by Vercel, so this is
 * a private module. Nothing in here is ever shipped to the browser.
 *
 * - `safeEqual`        constant-time string compare for shared secrets
 * - `getSessionUser`   verify a Supabase access token (Authorization: Bearer)
 * - `isAdminSession`   ask Postgres `public.is_admin()` (the RLS source of truth)
 */

import { timingSafeEqual, createHash } from 'node:crypto';

/** Constant-time comparison. Hashing first equalises lengths. */
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * Supabase URL + anon key for server-side token verification.
 * Prefer the non-VITE names on the server; VITE_ names are accepted because
 * those two values are public anyway (they ship in the browser bundle).
 */
export function supabaseConfig() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url || !key) return null;
  return { url: url.replace(/\/+$/, ''), key };
}

export function bearerToken(req) {
  const h = req.headers?.authorization;
  if (typeof h !== 'string') return null;
  const m = /^Bearer\s+(\S+)$/i.exec(h);
  return m ? m[1] : null;
}

/**
 * Resolve the signed-in Supabase user for this request.
 * Returns `{ user, token }`, or `{ status, error }` when the caller is not
 * authenticated / auth is not configured.
 */
export async function getSessionUser(req) {
  const token = bearerToken(req);
  if (!token) return { status: 401, error: 'Sign in to use this feature.' };
  const cfg = supabaseConfig();
  if (!cfg) return { status: 503, error: 'Authentication is not configured on the server.' };
  try {
    const r = await fetch(`${cfg.url}/auth/v1/user`, {
      headers: { apikey: cfg.key, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return { status: 401, error: 'Your session is invalid or expired. Sign in again.' };
    const user = await r.json();
    if (!user?.id) return { status: 401, error: 'Your session is invalid or expired. Sign in again.' };
    return { user, token };
  } catch {
    return { status: 503, error: 'Authentication is temporarily unavailable.' };
  }
}

/** True when `public.is_admin()` returns true for this user's JWT. */
export async function isAdminSession(token) {
  const cfg = supabaseConfig();
  if (!cfg || !token) return false;
  try {
    const r = await fetch(`${cfg.url}/rest/v1/rpc/is_admin`, {
      method: 'POST',
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: '{}',
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return false;
    return (await r.json()) === true;
  } catch {
    return false;
  }
}

/**
 * Query PostgREST as the calling user (RLS applies). Returns parsed JSON or
 * null on failure.
 */
export async function restAsUser(token, pathAndQuery) {
  const cfg = supabaseConfig();
  if (!cfg || !token) return null;
  try {
    const r = await fetch(`${cfg.url}/rest/v1/${pathAndQuery}`, {
      headers: { apikey: cfg.key, Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

/** Best-effort client IP (Vercel sets x-forwarded-for). */
export function clientIp(req) {
  return (
    req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
    req.headers['x-real-ip'] ||
    'unknown'
  );
}

/** Tiny in-memory fixed-window rate limiter (per warm instance). */
const buckets = new Map();
export function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || now - entry.start > windowMs) {
    buckets.set(key, { count: 1, start: now });
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) if (now - v.start > windowMs) buckets.delete(k);
    }
    return true;
  }
  if (entry.count >= max) return false;
  entry.count++;
  return true;
}

/**
 * Public site origin for links inside outgoing emails. Never trust the
 * request's Host / X-Forwarded-Host header (host-header injection would let
 * an attacker put their own phishing link in an official email).
 */
const TRUSTED_HOSTS = /^(?:www\.)?civiceye\.co\.in$|^localhost(?::\d+)?$|^127\.0\.0\.1(?::\d+)?$/i;
export function publicOrigin(req) {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/[^/\s]+$/i.test(configured)) return configured;
  const host = String(req?.headers?.host || '');
  if (TRUSTED_HOSTS.test(host)) {
    return `${host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https'}://${host}`;
  }
  return 'https://civiceye.co.in';
}

/**
 * Gate for /api/debug/* — FAIL CLOSED.
 *  - DEBUG_ACCESS_KEY must be configured on the server (otherwise the debug
 *    tools are disabled entirely), and the caller must send it as x-debug-key;
 *  - the caller must also be a signed-in admin (public.is_admin()).
 * Returns null when allowed, or { status, error }.
 */
export async function requireDebugAccess(req) {
  const key = (process.env.DEBUG_ACCESS_KEY || '').trim();
  if (!key) return { status: 503, error: 'Debug tools are disabled. Set DEBUG_ACCESS_KEY on the server to enable them.' };
  if (!safeEqual(String(req.headers['x-debug-key'] || ''), key)) {
    return { status: 401, error: 'Unauthorized — wrong or missing debug access key.' };
  }
  const session = await getSessionUser(req);
  if (!session.user) return { status: session.status, error: session.error };
  if (!(await isAdminSession(session.token))) return { status: 403, error: 'Admins only.' };
  return null;
}

/* ------------------------------------------------------------------ */
/* CORS / origin allowlist (audit: /api returned Access-Control-Allow- */
/* Origin: *). Only the production site, this project's Vercel preview */
/* deployments and local dev may call the API from a browser.          */
/* ------------------------------------------------------------------ */
const ORIGIN_RE = [
  /^https:\/\/(?:www\.)?civiceye\.co\.in$/i,
  /^https:\/\/civiceye(?:-[a-z0-9-]+)?-404-error-found\.vercel\.app$/i,
  /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i,
];
export function isAllowedOrigin(origin) {
  if (!origin || typeof origin !== 'string') return false;
  const extra = (process.env.CIVICEYE_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && s !== '*');
  return extra.includes(origin) || ORIGIN_RE.some((re) => re.test(origin));
}

/** CORS headers for an allowed origin; nothing for others (browser blocks). */
export function corsHeaders(origin) {
  const h = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-debug-key',
    'Access-Control-Max-Age': '86400',
  };
  if (isAllowedOrigin(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

/**
 * Browser requests must come from our own site. Requests without an Origin
 * header (same-origin GET, server-to-server, curl) fall back to Referer;
 * if neither is present we allow it (rate limits still apply) because
 * same-origin navigations/fetches in some browsers omit Origin.
 */
export function isTrustedRequestOrigin(req) {
  const origin = req.headers?.origin;
  if (origin) return isAllowedOrigin(origin);
  const ref = req.headers?.referer || req.headers?.referrer;
  if (ref) {
    try {
      return isAllowedOrigin(new URL(ref).origin);
    } catch {
      return false;
    }
  }
  return true;
}

/** Like getSessionUser, but anonymous callers are fine: returns { user: null }. */
export async function optionalSessionUser(req) {
  if (!bearerToken(req)) return { user: null, token: null };
  const s = await getSessionUser(req);
  return s.user ? s : { user: null, token: null, invalid: true };
}

/** Service-role REST call (server only). Returns Response or null if not configured. */
export async function serviceRest(pathAndQuery, init = {}) {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key) return null;
  return fetch(`${url}/rest/v1/${pathAndQuery}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
    signal: init.signal || AbortSignal.timeout(10_000),
  });
}

/** D3: count AI calls per provider/day for the Roboflow quota alert. Best effort. */
export async function bumpAiUsage(provider) {
  try {
    await serviceRest('rpc/bump_ai_usage', { method: 'POST', body: JSON.stringify({ p_provider: provider }) });
  } catch {
    /* metrics must never break the request */
  }
}

/**
 * Rate-limit policy for public AI endpoints: anonymous visitors get a
 * smaller per-IP budget, signed-in users a larger per-user budget.
 * Returns { ok, user } or { ok:false, status, error }.
 */
export async function aiAccess(req, prefix) {
  if (!isTrustedRequestOrigin(req)) return { ok: false, status: 403, error: 'Origin not allowed.' };
  const ip = clientIp(req);
  if (!rateLimit(`${prefix}-ip:${ip}`, 60, 60_000)) return { ok: false, status: 429, error: 'Too many requests.' };
  const session = await optionalSessionUser(req);
  if (session.user) {
    if (!rateLimit(`${prefix}-user:${session.user.id}`, 40, 60_000)) {
      return { ok: false, status: 429, error: 'Too many requests.' };
    }
    return { ok: true, user: session.user };
  }
  if (!rateLimit(`${prefix}-anon:${ip}`, 12, 60_000) || !rateLimit(`${prefix}-anon-day:${ip}`, 150, 86_400_000)) {
    return { ok: false, status: 429, error: 'Free AI limit reached for now — sign in for a higher limit, or try again later.' };
  }
  return { ok: true, user: null };
}
