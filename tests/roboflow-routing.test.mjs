import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const svc = readFileSync(new URL('../src/services/roboflowService.ts', import.meta.url), 'utf8');
const api = readFileSync(new URL('../api/roboflow.js', import.meta.url), 'utf8');
const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));

// Regression: production called the Cloudflare Worker (VITE_ROBOFLOW_PROXY_URL)
// first, whose stale key returned 401 "not authorized for serverless inference"
// even though the Vercel function had the correct key.
test('Roboflow client always targets same-origin /api/roboflow first', () => {
  assert.match(svc, /export const PROXY_TARGET = '\/api\/roboflow';/);
  assert.doesNotMatch(svc, /PROXY_TARGET\s*=\s*[^;]*PROXY_URL/);
});

test('Worker is only a fallback when /api/roboflow is missing', () => {
  assert.match(svc, /res\.status === 404 \|\| res\.status === 405/);
  // An auth error from our own proxy must surface, not be masked by the Worker.
  assert.doesNotMatch(svc, /status === 401[^\n]*WORKER_TARGET/);
});

test('Vercel function has enough time for real workflow runs', () => {
  assert.equal(vercel.functions?.['api/roboflow.js']?.maxDuration, 60);
  assert.match(api, /UPSTREAM_TIMEOUT_MS = 55_000/);
  assert.doesNotMatch(api, /AbortSignal\.timeout\(8000\)/);
});
