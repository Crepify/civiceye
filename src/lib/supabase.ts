import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase bootstrap.
 *
 * The app runs fully without Supabase (nice setup screen, empty states),
 * and lights up the moment `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`
 * are set in `.env`.
 */

const URL = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';

export const isSupabaseConfigured = Boolean(URL && ANON_KEY);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(URL, ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
    })
  : null;

/**
 * `Authorization: Bearer <access token>` for calls to our own /api/* routes
 * (and the Roboflow Worker). Server routes verify this token with Supabase —
 * the browser never holds a private API key or shared secret.
 */
export async function authHeaders(): Promise<Record<string, string>> {
  if (!supabase) return {};
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}
