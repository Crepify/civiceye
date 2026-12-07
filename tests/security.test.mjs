import assert from 'node:assert/strict';
import { test } from 'node:test';
import { publicOrigin, safeEqual } from '../api/_auth.js';
import roboflow from '../api/roboflow.js';
import huggingface from '../api/huggingface.js';
import reportResolved from '../api/report-resolved.js';
import reportAuthority from '../api/report-authority.js';
import debugLogs from '../api/debug/logs.js';
import debugChat from '../api/debug/chat.js';
import drain from '../api/debug/drain.js';

function mockRes() {
  return {
    headers: {},
    setHeader(k, v) { this.headers[k] = v; return this; },
    writeHead(code) { this.statusCode = code; return this; },
    write() { return true; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    send(b) { this.body = b; return this; },
    end() { return this; },
  };
}

async function call(handler, req) {
  const res = mockRes();
  await handler({ method: 'POST', headers: {}, query: {}, body: {}, ...req }, res);
  return res;
}

function withEnv(vars, fn) {
  return async () => {
    const prev = { ...process.env };
    Object.assign(process.env, vars);
    for (const [k, v] of Object.entries(vars)) if (v === undefined) delete process.env[k];
    try {
      await fn();
    } finally {
      process.env = prev;
    }
  };
}

test('safeEqual is exact and rejects empty values', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('', ''), false);
  assert.equal(safeEqual(undefined, 'x'), false);
});

test('publicOrigin ignores spoofed Host headers', withEnv({ APP_URL: undefined }, () => {
  assert.equal(publicOrigin({ headers: { host: 'evil.example' } }), 'https://civiceye.co.in');
  assert.equal(publicOrigin({ headers: { host: 'www.civiceye.co.in' } }), 'https://www.civiceye.co.in');
}));

test('roboflow proxy never trusts a client api_key (uses only the server key)', withEnv({ ROBOFLOW_API_KEY: undefined }, async () => {
  const res = await call(roboflow, { headers: { 'x-forwarded-for': '203.0.113.7' }, body: { image: 'AAAA', api_key: 'attacker-key' } });
  // No server key configured → refuses instead of using the attacker-supplied key.
  assert.equal(res.statusCode, 503);
}));

test('AI proxies reject cross-site origins', async () => {
  for (const h of [roboflow, huggingface]) {
    const res = await call(h, { headers: { origin: 'https://evil.example', 'x-forwarded-for': '203.0.113.8' }, body: { image: 'AAAA' } });
    assert.equal(res.statusCode, 403);
  }
});

test('signed-out AI use is rate limited per IP', withEnv({ HF_API_TOKEN: undefined }, async () => {
  const codes = [];
  for (let i = 0; i < 14; i++) {
    const res = await call(huggingface, { headers: { 'x-forwarded-for': '198.51.100.99' }, body: { image: 'AAAA' } });
    codes.push(res.statusCode);
  }
  assert.ok(codes.slice(0, 12).every((c) => c !== 429), `first 12 allowed: ${codes}`);
  assert.equal(codes.at(-1), 429);
}));

test('report-authority requires a signed-in user', async () => {
  const res = await call(reportAuthority, {
    body: { authorityId: 'bbmp-42', report: { title: 't', category: 'pothole' } },
  });
  assert.equal(res.statusCode, 401);
});

test('report-resolved rejects anonymous calls and wrong webhook secrets', withEnv({ EMAIL_WEBHOOK_SECRET: 'real-secret' }, async () => {
  const anon = await call(reportResolved, { body: { report: { id: 'x', reporterEmail: 'a@b.co', title: 't' } } });
  assert.equal(anon.statusCode, 401);
  const wrong = await call(reportResolved, {
    headers: { 'x-webhook-secret': 'guess' },
    body: { report: { reporterEmail: 'a@b.co', title: 't' } },
  });
  assert.equal(wrong.statusCode, 401);
}));

test('debug endpoints fail closed when DEBUG_ACCESS_KEY is unset', withEnv({ DEBUG_ACCESS_KEY: undefined }, async () => {
  const logs = await call(debugLogs, { method: 'GET', query: { source: 'supabase' } });
  assert.equal(logs.statusCode, 503);
  const info = await call(debugLogs, { method: 'GET', query: { source: 'info' } });
  assert.equal(info.body.authorized, false);
  assert.equal(info.body.provider, undefined, 'info must not reveal providers to anonymous callers');
  const chat = await call(debugChat, { body: { messages: [{ role: 'user', content: 'hi' }] } });
  assert.equal(chat.statusCode, 503);
}));

test('debug endpoints reject a wrong key', withEnv({ DEBUG_ACCESS_KEY: 'k3y' }, async () => {
  const logs = await call(debugLogs, { method: 'GET', headers: { 'x-debug-key': 'nope' }, query: { source: 'supabase' } });
  assert.equal(logs.statusCode, 401);
}));

test('log drain fails closed without VERCEL_DRAIN_SECRET', withEnv({ VERCEL_DRAIN_SECRET: undefined }, async () => {
  const res = await call(drain, { body: [] });
  assert.equal(res.statusCode, 503);
}));

test('notify-dispatch rejects callers without admin session or cron secret', withEnv({ CRON_SECRET: 'cron-secret-value' }, async () => {
  const { default: dispatch } = await import('../api/notify-dispatch.js');
  assert.equal((await call(dispatch, {})).statusCode, 401);
  assert.equal((await call(dispatch, { headers: { authorization: 'Bearer wrong' } })).statusCode, 401);
}));

test('food-hygiene refuses cross-site browser origins', async () => {
  const { default: food } = await import('../api/food-hygiene.js');
  const res = await call(food, { headers: { origin: 'https://evil.example' }, body: {} });
  assert.equal(res.statusCode, 403);
  assert.equal(res.headers['Access-Control-Allow-Origin'], undefined);
});

test('photo upload never fetch()es data: URLs (CSP blocks it → "Failed to fetch" on Submit)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/lib/storage.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /fetch\(\s*dataUrl\s*\)/);
  assert.match(src, /export function dataUrlToBlob/);
});

test('CSP is identical in vercel.json and public/_headers and allows data:/blob: connections', async () => {
  const { readFileSync } = await import('node:fs');
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const fromVercel = vercel.headers.flatMap((h) => h.headers).find((x) => x.key === 'Content-Security-Policy' && x.value.includes('connect-src')).value;
  const fromHeaders = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8').split('\n').find((l) => l.includes('connect-src')).split('Content-Security-Policy:')[1].trim();
  assert.equal(fromHeaders, fromVercel);
  const connect = fromVercel.split(';').find((d) => d.trim().startsWith('connect-src'));
  assert.match(connect, /\sdata:\s/);
  assert.match(connect, /\sblob:\s/);
});
