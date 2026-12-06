import { supabase } from '@/lib/supabase';

/**
 * D4 — lightweight client error monitoring. Uncaught errors and unhandled
 * promise rejections are written to `public.client_errors` (insert-only
 * for the public, admin read) with de-duplication and a per-session cap so
 * a render loop can't flood the table. No PII beyond the page URL path.
 */
const seen = new Set<string>();
let sent = 0;
const MAX_PER_SESSION = 15;

export function reportClientError(message: string, stack?: string | null) {
  try {
    if (!supabase || sent >= MAX_PER_SESSION) return;
    const msg = String(message || 'Unknown error').slice(0, 1000);
    // Ignore noise from extensions / cancelled fetches.
    if (/ResizeObserver loop|Script error\.?$|AbortError|chrome-extension:\/\//i.test(msg)) return;
    const sig = msg.slice(0, 160);
    if (seen.has(sig)) return;
    seen.add(sig);
    sent++;
    void supabase.from('client_errors').insert({
      message: msg,
      stack: stack ? String(stack).slice(0, 4000) : null,
      url: (window.location.pathname + window.location.search).slice(0, 500),
      user_agent: navigator.userAgent.slice(0, 300),
      release: (import.meta.env.VITE_APP_VERSION as string | undefined)?.slice(0, 60) ?? null,
    });
  } catch {
    /* never throw from the reporter */
  }
}

export function installErrorReporter() {
  if (typeof window === 'undefined' || import.meta.env.DEV) return;
  window.addEventListener('error', (e) => reportClientError(e.message, e.error?.stack));
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    reportClientError(r instanceof Error ? r.message : String(r), r instanceof Error ? r.stack : null);
  });
}
