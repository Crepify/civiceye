/**
 * CivicEye — Roboflow proxy (Cloudflare Worker).
 *
 * The browser can't call Roboflow directly (their serverless endpoint
 * omits `Access-Control-Allow-Origin` in the preflight → CORS block).
 * This Worker forwards requests from OUR origin to:
 *
 *   https://serverless.roboflow.com/{workspace}/workflows/{workflow_id}
 *   (or a standard detect.roboflow.com/{model} when `model` is passed)
 *
 * Deploy:
 *   1. wrangler login
 *   2. wrangler deploy                    # or `wrangler dev` to test locally
 *   3. Secrets / vars:
 *        wrangler secret put ROBOFLOW_API_KEY        (required)
 *        wrangler secret put SUPABASE_ANON_KEY       (recommended — enables sign-in check)
 *        SUPABASE_URL      = https://<project>.supabase.co   (recommended)
 *        ALLOWED_ORIGINS   = https://civiceye.co.in,https://www.civiceye.co.in
 *        ROBOFLOW_WORKSPACE / ROBOFLOW_WORKFLOW_ID / ROBOFLOW_ALLOWED_MODELS (optional)
 *
 * SECURITY
 *  - The key only ever comes from the Worker secret. A client-supplied
 *    `api_key` is ignored (it used to be accepted — that let anyone use this
 *    Worker as a relay, and encouraged shipping the key in the frontend).
 *  - CORS is restricted to ALLOWED_ORIGINS (no more `*`).
 *  - When SUPABASE_URL + SUPABASE_ANON_KEY are set, every request must carry
 *    a valid Supabase session (Authorization: Bearer …), so the quota can't
 *    be drained by strangers who found the Worker URL in the JS bundle.
 *
 * Worker runtimes have a 30s (Free) / 60s (Paid) limit — enough for
 * Roboflow's ~5–15s workflow latency (Vercel Hobby kills at 10s).
 */

const WORKFLOW_BASE = 'https://serverless.roboflow.com';
const DETECT_BASE = 'https://detect.roboflow.com';

const DEFAULT_WORKSPACE = 'aswathram-kumar';
const DEFAULT_WORKFLOW_ID = 'civiceye-pothole-reporting-starter-1786336062967';
const DEFAULT_ORIGINS = [
  'https://civiceye.co.in',
  'https://www.civiceye.co.in',
  'http://localhost:5173',
  'http://localhost:4173',
];
const MAX_BASE64_CHARS = 12 * 1024 * 1024;

function allowedOrigins(env) {
  const list = String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return list.length ? list : DEFAULT_ORIGINS;
}

function normaliseModel(raw) {
  const m = String(raw || '')
    .trim()
    .replace(/^https?:\/\/detect\.roboflow\.com\//i, '')
    .replace(/^\/+/, '')
    .replace(/\?.*$/, '');
  if (!m) return '';
  return /^[a-z0-9][a-z0-9-]{0,99}\/\d{1,4}$/i.test(m) ? m : null;
}

async function verifySupabaseSession(request, env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return true; // not enabled
  const auth = request.headers.get('Authorization') || '';
  if (!/^Bearer\s+\S+$/i.test(auth)) return false;
  try {
    const r = await fetch(`${String(env.SUPABASE_URL).replace(/\/+$/, '')}/auth/v1/user`, {
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: auth },
    });
    return r.ok;
  } catch {
    return false;
  }
}

export default {
  async fetch(request, env) {
    const origin = (request.headers.get('Origin') || '').replace(/\/+$/, '');
    const originOk = allowedOrigins(env).includes(origin);
    const corsHeaders = {
      ...(originOk ? { 'Access-Control-Allow-Origin': origin } : {}),
      Vary: 'Origin',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400',
    };
    const json = (status, body) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...corsHeaders },
      });

    if (!originOk) return json(403, { error: 'Origin not allowed.' });

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    if (request.method !== 'POST') return json(405, { error: 'Method not allowed. Use POST.' });

    if (!(await verifySupabaseSession(request, env))) {
      return json(401, { error: 'Sign in to use CivicLENS AI.' });
    }

    const apiKey = String(env.ROBOFLOW_API_KEY || '').trim();
    if (!apiKey) return json(503, { error: 'ROBOFLOW_API_KEY secret is not set on the Worker.' });

    let body;
    try {
      body = await request.json();
    } catch {
      return json(400, { error: 'Invalid JSON body.' });
    }

    const image = body?.image;
    if (typeof image !== 'string' || !image) return json(400, { error: '`image` (base64) is required.' });
    if (image.length > MAX_BASE64_CHARS) return json(413, { error: 'Image too large.' });

    const model = normaliseModel(body?.model);
    if (model === null) return json(400, { error: 'Invalid model. Expected "project/version".' });
    const allowedModels = String(env.ROBOFLOW_ALLOWED_MODELS || '')
      .split(',')
      .map((s) => normaliseModel(s))
      .filter(Boolean);
    if (model && allowedModels.length && !allowedModels.includes(model)) {
      return json(400, { error: 'Model not allowed.' });
    }

    const workspace = env.ROBOFLOW_WORKSPACE || DEFAULT_WORKSPACE;
    const workflowId = env.ROBOFLOW_WORKFLOW_ID || DEFAULT_WORKFLOW_ID;

    let target;
    let payload;
    if (model) {
      target = `${DETECT_BASE}/${model}?api_key=${encodeURIComponent(apiKey)}`;
      payload = JSON.stringify({ image });
    } else {
      target = `${WORKFLOW_BASE}/${encodeURIComponent(workspace)}/workflows/${encodeURIComponent(workflowId)}`;
      payload = JSON.stringify({
        api_key: apiKey,
        inputs: { image: { type: 'base64', value: image } },
      });
    }

    try {
      const rf = await fetch(target, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      });
      const text = await rf.text();
      return new Response(text, {
        status: rf.status,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...corsHeaders },
      });
    } catch {
      return json(502, { error: 'Roboflow proxy failed.' });
    }
  },
};
