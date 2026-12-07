import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';

/**
 * Is the signed-in user an admin?
 *
 * Asks Postgres `public.is_admin()` — the same function every RLS policy
 * uses — instead of shipping a hard-coded list of admin emails in the public
 * JS bundle (anyone could read it in DevTools). The UI check is only
 * cosmetic; the database is what actually enforces admin rights.
 */
const cache = new Map<string, Promise<boolean>>();

function checkIsAdmin(userId: string): Promise<boolean> {
  const hit = cache.get(userId);
  if (hit) return hit;
  const p = (async () => {
    if (!supabase) return false;
    try {
      const { data, error } = await supabase.rpc('is_admin');
      if (error) return false;
      return data === true;
    } catch {
      return false;
    }
  })();
  cache.set(userId, p);
  // Don't cache failures/negatives forever (e.g. admin added mid-session).
  p.then((ok) => {
    if (!ok) setTimeout(() => cache.delete(userId), 60_000);
  });
  return p;
}

export function useIsAdmin(): { isAdmin: boolean; checking: boolean } {
  const { user, loading } = useAuth();
  const userId = user?.id ?? null;
  const [state, setState] = useState<{ userId: string | null; isAdmin: boolean }>({
    userId: null,
    isAdmin: false,
  });

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    void checkIsAdmin(userId).then((isAdmin) => {
      if (alive) setState({ userId, isAdmin });
    });
    return () => {
      alive = false;
    };
  }, [userId]);

  if (!userId) return { isAdmin: false, checking: loading };
  const resolved = state.userId === userId;
  return { isAdmin: resolved && state.isAdmin, checking: !resolved };
}
