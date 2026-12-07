import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

/**
 * D5 — runtime feature flags from `public.feature_flags` (public read,
 * admin write). Defaults below apply until the table loads or when
 * Supabase is not configured, so the UI never blocks on flags.
 */
export type FlagKey =
  | 'voice_report'
  | 'offline_drafts'
  | 'anonymous_reports'
  | 'duplicate_warning'
  | 'low_data_mode'
  | 'push_notifications'
  | 'whatsapp_updates'
  | 'city_heroes'
  | 'ai_tools'
  | 'roboflow_quota';

export interface FlagRow {
  key: string;
  enabled: boolean;
  value: Record<string, unknown> | null;
  description: string | null;
  updated_at?: string;
  updated_by?: string | null;
}

const DEFAULTS: Record<FlagKey, boolean> = {
  voice_report: true,
  offline_drafts: true,
  anonymous_reports: true,
  duplicate_warning: true,
  low_data_mode: true,
  push_notifications: true,
  whatsapp_updates: false,
  city_heroes: true,
  ai_tools: true,
  roboflow_quota: true,
};

let cache: FlagRow[] | null = null;
let pending: Promise<FlagRow[]> | null = null;
const listeners = new Set<(rows: FlagRow[]) => void>();

export function loadFlags(force = false): Promise<FlagRow[]> {
  if (cache && !force) return Promise.resolve(cache);
  if (pending && !force) return pending;
  pending = (async () => {
    if (!supabase) return [];
    const { data, error } = await supabase.from('feature_flags').select('*').order('key');
    if (error) return cache ?? [];
    cache = (data as FlagRow[]) ?? [];
    listeners.forEach((l) => l(cache as FlagRow[]));
    return cache;
  })().finally(() => {
    pending = null;
  });
  return pending;
}

export function useFeatureFlags() {
  const [rows, setRows] = useState<FlagRow[]>(cache ?? []);
  useEffect(() => {
    listeners.add(setRows);
    void loadFlags();
    return () => {
      listeners.delete(setRows);
    };
  }, []);
  const isOn = (key: FlagKey) => rows.find((r) => r.key === key)?.enabled ?? DEFAULTS[key];
  const valueOf = (key: FlagKey) => rows.find((r) => r.key === key)?.value ?? null;
  return { rows, isOn, valueOf, reload: () => loadFlags(true) };
}
