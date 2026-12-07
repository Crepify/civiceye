/**
 * Vercel serverless function — Roboflow proxy.
 *
 * POST /api/roboflow   (Authorization: Bearer <supabase access token>)
 * Body: { image: "<base64>", model?: "project/version" }
 *
 * SECURITY
 *  - The Roboflow key is read ONLY from server env (`ROBOFLOW_API_KEY`).
 *    The browser never sends a key, and any `api_key` in the body is ignored,
 *    so this can't be used as a free relay for someone else's key either.
 *  - Callers must be signed in (Supabase session) and are rate-limited, so
 *    strangers can't burn the Roboflow quota with curl.
 *  - `model` is validated (project/version) and optionally allow-listed via
 *    ROBOFLOW_ALLOWED_MODELS.
 *
 * maxDuration is 60s (vercel.json `functions`); the upstream timeout is 55s so
 * slow cold-start workflow runs (often 20–50s) finish instead of 504-ing.
 */

import { aiAccess, bumpAiUsage, clientIp, rateLimit } from './_auth.js';

const WORKFLOW_BASE = 'https://serverless.roboflow.com';
const DETECT_BASE = 'https://detect.roboflow.com';
const MAX_BASE64_CHARS = 12 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 55_000;

export const config = { api: { bodyParser: { sizeLimit: '12mb' } } };

// 64×64 grey JPEG used only by the health check below.
const HEALTH_IMAGE = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/wAALCABAAEABAREA/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAA/AKgAAAAAAAAAAAAAAAAAAAAD/9k=';

function serverKey() {
  const primary = (process.env.ROBOFLOW_API_KEY || '').trim();
  if (primary) return { key: primary, source: 'ROBOFLOW_API_KEY' };
  const legacy = (process.env.VITE_ROBOFLOW_API_KEY || '').trim();
  if (legacy) return { key: legacy, source: 'VITE_ROBOFLOW_API_KEY (legacy fallback)' };
  return { key: '', source: null };
}

function workflowTarget() {
  const workspace =
    process.env.ROBOFLOW_WORKSPACE || process.env.VITE_ROBOFLOW_WORKSPACE || 'aswathram-kumar';
  const workflowId =
    process.env.ROBOFLOW_WORKFLOW_ID ||
    process.env.VITE_ROBOFLOW_WORKFLOW_ID ||
    'civiceye-pothole-reporting-starter-1786336062967';
  return { workspace, workflowId };
}

/**
 * GET /api/roboflow?health=1 — configuration self-test. Runs the configured
 * workflow once on a tiny blank image and reports only HTTP statuses and the
 * key *type* (never the key). Publishable keys (`rf_<workspaceId>`) are meant
 * for browser SDKs; the hosted workflow API needs the Private API key.
 */
async function healthCheck(req, res) {
  if (!rateLimit(`rf-health:${clientIp(req)}`, 5, 60_000)) {
    res.status(429).json({ error: 'Too many requests.' });
    return;
  }
  const { key, source } = serverKey();
  const { workspace, workflowId } = workflowTarget();
  const out = {
    configured: Boolean(key),
    keySource: source,
    keyType: !key ? null : key.startsWith('rf_') ? 'publishable (rf_…)' : 'private',
    workspace,
    workflowId,
    workflow: null,
  };
  if (key) {
    try {
      const rf = await fetch(
        `${WORKFLOW_BASE}/${encodeURIComponent(workspace)}/workflows/${encodeURIComponent(workflowId)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ api_key: key, inputs: { image: { type: 'base64', value: HEALTH_IMAGE } } }),
          signal: AbortSignal.timeout(25_000),
        },
      );
      let message = '';
      if (!rf.ok) {
        const body = await rf.text();
        try {
          const j = JSON.parse(body);
          message = String(j.message || j.error || '').slice(0, 200);
        } catch {
          message = body.slice(0, 200);
        }
        if (key && message.includes(key)) message = message.split(key).join('[key]');
      }
      out.workflow = { status: rf.status, ok: rf.ok, message };
    } catch (err) {
      out.workflow = { status: 0, ok: false, message: String(err?.name || 'error') };
    }
  }
  out.ok = Boolean(out.workflow?.ok);
  res.status(200).json(out);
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

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method === 'GET' && String(req.query?.health || '') === '1') {
    await healthCheck(req, res);
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  // AI tools work signed out (smaller anonymous budget); see aiAccess().
  const access = await aiAccess(req, 'rf');
  if (!access.ok) {
    res.status(access.status).json({ error: access.error, fallback: true });
    return;
  }
  void bumpAiUsage('roboflow');

  const apiKey = serverKey().key;
  if (!apiKey) {
    res.status(503).json({ error: 'Roboflow is not configured on the server (ROBOFLOW_API_KEY).', fallback: true });
    return;
  }

  const { workspace, workflowId } = workflowTarget();

  const model = normaliseModel(req.body?.model);
  if (model === null) {
    res.status(400).json({ error: 'Invalid model. Expected "project/version".' });
    return;
  }
  const allowedModels = (process.env.ROBOFLOW_ALLOWED_MODELS || '')
    .split(',')
    .map((s) => normaliseModel(s))
    .filter(Boolean);
  if (model && allowedModels.length && !allowedModels.includes(model)) {
    res.status(400).json({ error: 'Model not allowed.' });
    return;
  }

  const image = req.body?.image;
  if (typeof image !== 'string' || !image) {
    res.status(400).json({ error: '`image` (base64) is required.' });
    return;
  }
  if (image.length > MAX_BASE64_CHARS) {
    res.status(413).json({ error: 'Image too large. Max ~8MB base64.' });
    return;
  }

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
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    const text = await rf.text();
    res.status(rf.status).setHeader('Content-Type', 'application/json').send(text);
  } catch (err) {
    const isAbort = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    console.error('[roboflow proxy] error:', err?.message);
    res.status(isAbort ? 504 : 502).json({
      error: isAbort ? 'Roboflow timed out (55s).' : 'Roboflow proxy failed.',
      fallback: true,
    });
  }
}
