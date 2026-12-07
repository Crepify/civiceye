/**
 * Validate a post-login redirect target (`?next=`).
 *
 * Audit finding: /login and /auth/callback accepted `next` values such as
 * `/\evil.com`, `/%2F%2Fevil.com` or `javascript:` that a browser can treat
 * as an off-site URL (open redirect → phishing). Only same-origin, absolute
 * paths are allowed; auth pages are excluded to avoid redirect loops.
 */
const BLOCKED = ['/login', '/auth/callback', '/auth', '/reset'];

/** True when the string contains ASCII control characters (U+0000–U+001F, U+007F). */
function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c <= 0x1f || c === 0x7f) return true;
  }
  return false;
}

export function safeNext(raw: string | null | undefined, fallback = '/'): string {
  if (!raw || typeof raw !== 'string') return fallback;
  let value = raw.trim();
  if (value.length > 512) return fallback;
  // Decode once so encoded tricks (%2F%2F, %5C) are caught too.
  try {
    const decoded = decodeURIComponent(value);
    if (/^[/\\]{2}|\\/.test(decoded) || hasControlChars(decoded)) return fallback;
  } catch {
    return fallback;
  }
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  if (hasControlChars(value)) return fallback;
  // Resolve against a dummy origin and make sure it stays there.
  try {
    const u = new URL(value, 'https://civiceye.invalid');
    if (u.origin !== 'https://civiceye.invalid') return fallback;
    value = u.pathname + u.search + u.hash;
  } catch {
    return fallback;
  }
  const path = value.split(/[?#]/)[0].toLowerCase();
  if (BLOCKED.some((p) => path === p || path.startsWith(p + '/'))) return fallback;
  return value;
}
