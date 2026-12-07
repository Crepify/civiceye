import { useEffect, useState } from 'react';

/**
 * The extended Amrita faculty directory (~290 public profile links) is
 * large and only needed by the campus map's search/faculty tab. Load it on
 * demand as a separate chunk instead of shipping it in every page's bundle
 * (flagged by the Dec-2026 security audit as unnecessary bundle exposure).
 */
type Faculty = Record<string, unknown> & { id: string; name: string };
let cache: Faculty[] | null = null;
let pending: Promise<Faculty[]> | null = null;

export function loadAllFaculty(): Promise<Faculty[]> {
  if (cache) return Promise.resolve(cache);
  if (!pending) {
    pending = import('@/data/amritaCampus/allFaculty')
      .then((m) => {
        cache = m.ALL_FACULTY as unknown as Faculty[];
        return cache;
      })
      .catch(() => {
        pending = null;
        return [];
      });
  }
  return pending;
}

export function useAllFaculty(): Faculty[] {
  const [list, setList] = useState<Faculty[]>(cache ?? []);
  useEffect(() => {
    if (cache) return;
    let alive = true;
    void loadAllFaculty().then((l) => {
      if (alive) setList(l);
    });
    return () => {
      alive = false;
    };
  }, []);
  return list;
}
