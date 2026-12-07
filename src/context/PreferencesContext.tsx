import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { LANGS, translate } from '@/i18n/strings';
import type { Lang, StringKey } from '@/i18n/strings';

/**
 * Device-level preferences (no account needed):
 *  - C1 language (en / kn / hi / ta / te)
 *  - C12 accessibility: larger text, high contrast, reduced motion
 *  - C10 low-data mode
 * Stored in localStorage and reflected as classes on <html>.
 */
export interface Preferences {
  lang: Lang;
  largeText: boolean;
  highContrast: boolean;
  reduceMotion: boolean;
  lowData: boolean;
}

interface PreferencesValue extends Preferences {
  set: (patch: Partial<Preferences>) => void;
  t: (key: StringKey) => string;
  speechLang: string;
}

const KEY = 'civiceye:prefs:v1';

function initial(): Preferences {
  const fallback: Preferences = {
    lang: 'en',
    largeText: false,
    highContrast: false,
    reduceMotion: typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    lowData:
      typeof navigator !== 'undefined' &&
      Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData),
  };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<Preferences>;
    const lang = LANGS.some((l) => l.id === parsed.lang) ? (parsed.lang as Lang) : fallback.lang;
    return { ...fallback, ...parsed, lang };
  } catch {
    return fallback;
  }
}

const Ctx = createContext<PreferencesValue | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Preferences>(initial);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
    const root = document.documentElement;
    root.lang = prefs.lang === 'en' ? 'en-IN' : prefs.lang;
    root.classList.toggle('a11y-large-text', prefs.largeText);
    root.classList.toggle('a11y-high-contrast', prefs.highContrast);
    root.classList.toggle('a11y-reduce-motion', prefs.reduceMotion || prefs.lowData);
    root.classList.toggle('low-data', prefs.lowData);
  }, [prefs]);

  const set = useCallback((patch: Partial<Preferences>) => setPrefs((p) => ({ ...p, ...patch })), []);
  const value = useMemo<PreferencesValue>(
    () => ({
      ...prefs,
      set,
      t: (key) => translate(prefs.lang, key),
      speechLang: LANGS.find((l) => l.id === prefs.lang)?.speech ?? 'en-IN',
    }),
    [prefs, set],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

const FALLBACK: PreferencesValue = {
  lang: 'en',
  largeText: false,
  highContrast: false,
  reduceMotion: false,
  lowData: false,
  set: () => undefined,
  t: (key) => translate('en', key),
  speechLang: 'en-IN',
};

// eslint-disable-next-line react-refresh/only-export-components
export function usePreferences(): PreferencesValue {
  return useContext(Ctx) ?? FALLBACK;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useT() {
  return usePreferences().t;
}
