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
 * Has an 8s upstream timeout to stay under the Vercel Hobby 10s limit.
 */

import { clientIp, getSessionUser, rateLimit } from './_auth.js';

const WORKFLOW_BASE = 'https://serverless.roboflow.com';
const DETECT_BASE = 'https://detect.roboflow.com';
const MAX_BASE64_CHARS = 12 * 1024 * 1024;

export const config = { api: { bodyParser: { sizeLimit: '12mb' } } };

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

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  if (!rateLimit(`rf-ip:${clientIp(req)}`, 40, 60_000)) {
    res.status(429).json({ error: 'Too many requests.' });
    return;
  }

  const session = await getSessionUser(req);
  if (!session.user) {
    res.status(session.status).json({ error: session.error, fallback: true });
    return;
  }
  if (!rateLimit(`rf-user:${session.user.id}`, 40, 60_000)) {
    res.status(429).json({ error: 'Too many requests.', fallback: true });
    return;
  }

  // Server-only key. (VITE_ROBOFLOW_API_KEY is read only as a temporary
  // migration fallback — rename it to ROBOFLOW_API_KEY in Vercel.)
  const apiKey = (process.env.ROBOFLOW_API_KEY || process.env.VITE_ROBOFLOW_API_KEY || '').trim();
  if (!apiKey) {
    res.status(503).json({ error: 'Roboflow is not configured on the server (ROBOFLOW_API_KEY).', fallback: true });
    return;
  }

  const workspace =
    process.env.ROBOFLOW_WORKSPACE || process.env.VITE_ROBOFLOW_WORKSPACE || 'aswathram-kumar';
  const workflowId =
    process.env.ROBOFLOW_WORKFLOW_ID ||
    process.env.VITE_ROBOFLOW_WORKFLOW_ID ||
    'civiceye-pothole-reporting-starter-1786336062967';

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
      signal: AbortSignal.timeout(8000),
    });
    const text = await rf.text();
    res.status(rf.status).setHeader('Content-Type', 'application/json').send(text);
  } catch (err) {
    const isAbort = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    console.error('[roboflow proxy] error:', err?.message);
    res.status(isAbort ? 504 : 502).json({
      error: isAbort ? 'Roboflow timed out (8s Vercel limit).' : 'Roboflow proxy failed.',
      fallback: true,
    });
  }
}
