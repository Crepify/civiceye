/**
 * Vercel serverless function — Hugging Face object-detection proxy.
 *
 * POST /api/huggingface   (Authorization: Bearer <supabase access token>)
 * Body: { image: "<base64 jpeg/png>", model?: "facebook/detr-resnet-50" }
 *
 * The HF token stays server-side (`HF_API_TOKEN`). It used to be a
 * `VITE_HF_API_TOKEN`, which Vite bakes into the public JS bundle — anyone
 * could copy it from DevTools. Never prefix secrets with VITE_.
 */

import { clientIp, getSessionUser, rateLimit } from './_auth.js';

const DEFAULT_MODEL = 'facebook/detr-resnet-50';
const DEFAULT_ALLOWED = [
  'facebook/detr-resnet-50',
  'facebook/detr-resnet-101',
  'hustvl/yolos-tiny',
  'hustvl/yolos-small',
];
const MAX_BASE64_CHARS = 8 * 1024 * 1024;

export const config = { api: { bodyParser: { sizeLimit: '10mb' } } };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  if (!rateLimit(`hf-ip:${clientIp(req)}`, 30, 60_000)) {
    res.status(429).json({ error: 'Too many requests.' });
    return;
  }

  const session = await getSessionUser(req);
  if (!session.user) {
    res.status(session.status).json({ error: session.error });
    return;
  }
  if (!rateLimit(`hf-user:${session.user.id}`, 30, 60_000)) {
    res.status(429).json({ error: 'Too many requests.' });
    return;
  }

  const token = (process.env.HF_API_TOKEN || '').trim();
  if (!token) {
    res.status(503).json({ error: 'Hugging Face is not configured on the server (HF_API_TOKEN).' });
    return;
  }

  const image = req.body?.image;
  if (typeof image !== 'string' || !image || !/^[A-Za-z0-9+/=\s]+$/.test(image.slice(0, 200))) {
    res.status(400).json({ error: '`image` (base64) is required.' });
    return;
  }
  if (image.length > MAX_BASE64_CHARS) {
    res.status(413).json({ error: 'Image too large.' });
    return;
  }

  const allowed = (process.env.HF_ALLOWED_MODELS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allowList = allowed.length ? allowed : DEFAULT_ALLOWED;
  const model = String(req.body?.model || DEFAULT_MODEL).trim();
  if (!allowList.includes(model)) {
    res.status(400).json({ error: 'Model not allowed.' });
    return;
  }

  const base = (process.env.HF_INFERENCE_BASE || 'https://router.huggingface.co/hf-inference/models').replace(/\/+$/, '');
  try {
    const r = await fetch(`${base}/${model}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/jpeg' },
      body: Buffer.from(image, 'base64'),
      signal: AbortSignal.timeout(9_000),
    });
    const text = await r.text();
    res.status(r.status).setHeader('Content-Type', 'application/json').send(text);
  } catch (err) {
    const isAbort = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    res.status(isAbort ? 504 : 502).json({ error: isAbort ? 'Hugging Face timed out.' : 'Hugging Face request failed.' });
  }
}
