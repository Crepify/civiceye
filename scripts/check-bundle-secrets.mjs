#!/usr/bin/env node
/**
 * Post-build guard: fail the build if a private key ends up in the public
 * bundle (dist/). Runs automatically at the end of `npm run build`.
 *
 * Checks
 *  1. Known secret formats (OpenRouter / OpenAI-style `sk-…`, Hugging Face
 *     `hf_…`, GitHub tokens, Supabase `sb_secret_…` / `sbp_…`, PEM private
 *     keys, Supabase JWTs whose role is `service_role`).
 *  2. The exact VALUE of every secret-looking env var present at build time
 *     (…KEY / …SECRET / …TOKEN / …PASS / …PRIVATE…), except the few that are
 *     public by design. Catches keys with no recognisable prefix (Roboflow).
 *  3. Warns when a secret-looking variable is prefixed `VITE_` — Vite would
 *     inline it the moment any code referenced it.
 *
 * Output never prints the secret itself — only the variable name / pattern
 * and the file it was found in.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const DIST = new URL('../dist/', import.meta.url).pathname;

// Values that are public by design (still lock them down — see SECURITY.md).
const PUBLIC_ALLOWLIST = new Set([
  'VITE_SUPABASE_ANON_KEY',
  'SUPABASE_ANON_KEY',
  'VITE_GOOGLE_MAPS_API_KEY',
  'GOOGLE_MAPS_API_KEY',
  'VITE_EMAILJS_PUBLIC_KEY',
  'VITE_SUPABASE_URL',
  'SUPABASE_URL',
  // Web Push: the VAPID *public* key must ship to browsers (the private key
  // stays server-only as VAPID_PRIVATE_KEY).
  'VITE_VAPID_PUBLIC_KEY',
  'VAPID_PUBLIC_KEY',
]);
const SECRET_NAME = /(KEY|SECRET|TOKEN|PASS(WORD)?|PRIVATE|CREDENTIAL|SERVICE_ROLE)/i;
// Env vars injected by CI / Vercel / the OS that aren't app secrets or are
// too generic to search for.
const IGNORE_NAME = /^(npm_|VERCEL_GIT_|GITHUB_|RUNNER_|ACTIONS_|INPUT_|NODE_|TERM|SSH_AUTH_SOCK)/;

const PATTERNS = [
  { name: 'OpenRouter key', re: /sk-or-v1-[A-Za-z0-9]{20,}/g },
  { name: 'OpenAI/DeepSeek-style key', re: /\bsk-(?!or-)[A-Za-z0-9_-]{32,}/g },
  { name: 'Hugging Face token', re: /\bhf_[A-Za-z0-9]{30,}/g },
  { name: 'GitHub token', re: /\b(?:ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_]{30,}/g },
  { name: 'Supabase secret key', re: /\bsb_secret_[A-Za-z0-9_-]{20,}/g },
  { name: 'Supabase personal access token', re: /\bsbp_[a-f0-9]{30,}/g },
  { name: 'PEM private key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
];
const JWT = /eyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g;

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...walk(p));
    else if (/\.(m?js|html|css|json|webmanifest|map|txt|xml)$/i.test(name)) out.push(p);
  }
  return out;
}

let files;
try {
  files = walk(DIST);
} catch {
  console.error('[check-bundle-secrets] dist/ not found — run vite build first.');
  process.exit(1);
}

const findings = [];
const warnings = [];

const secretEnv = Object.entries(process.env).filter(
  ([k, v]) =>
    SECRET_NAME.test(k) &&
    !PUBLIC_ALLOWLIST.has(k) &&
    !IGNORE_NAME.test(k) &&
    typeof v === 'string' &&
    v.trim().length >= 12 &&
    !/^(true|false|undefined|null)$/i.test(v.trim()),
);

for (const [k] of secretEnv) {
  if (k.startsWith('VITE_')) {
    warnings.push(
      `${k} looks like a secret but has the VITE_ prefix. Rename it (drop VITE_) in Vercel/.env, ` +
        `use it only from /api/* or the Worker, and rotate it if it was ever deployed.`,
    );
  }
}

for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const rel = relative(DIST, file);

  for (const { name, re } of PATTERNS) {
    re.lastIndex = 0;
    if (re.test(text)) findings.push(`${rel}: matches ${name} pattern`);
  }

  JWT.lastIndex = 0;
  let m;
  while ((m = JWT.exec(text))) {
    try {
      const payload = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
      if (payload?.role === 'service_role') findings.push(`${rel}: contains a Supabase service_role JWT`);
    } catch {
      /* not a JWT */
    }
  }

  for (const [k, v] of secretEnv) {
    if (text.includes(v.trim())) findings.push(`${rel}: contains the value of env var ${k}`);
  }
}

for (const w of warnings) console.warn(`[check-bundle-secrets] WARNING: ${w}`);

if (findings.length) {
  console.error('\n[check-bundle-secrets] ✖ Secret material found in the public bundle:');
  for (const f of [...new Set(findings)]) console.error(`  - ${f}`);
  console.error(
    '\nAnything in dist/ is downloadable by every visitor. Move the secret to a server-only env var ' +
      '(no VITE_ prefix), call it from /api/* or the Cloudflare Worker, and ROTATE the leaked key.\n',
  );
  process.exit(1);
}

console.log(`[check-bundle-secrets] ✓ ${files.length} files scanned — no private keys in dist/.`);
