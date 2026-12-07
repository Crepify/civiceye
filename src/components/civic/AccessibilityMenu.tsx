import { useEffect, useRef, useState } from 'react';
import { Accessibility, X } from 'lucide-react';
import { usePreferences } from '@/context/PreferencesContext';
import { LANGS } from '@/i18n/strings';
import type { Lang } from '@/i18n/strings';
import { cn } from '@/utils/cn';

/**
 * C1 + C10 + C12 — floating "Display & language" menu available on every
 * page without an account: language, larger text, high contrast, reduced
 * motion and low-data mode.
 */
export function AccessibilityMenu() {
  const prefs = usePreferences();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    panelRef.current?.querySelector<HTMLElement>('select, button')?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  const Toggle = ({ k, label, hint }: { k: 'largeText' | 'highContrast' | 'reduceMotion' | 'lowData'; label: string; hint?: string }) => (
    <label className="flex cursor-pointer items-start justify-between gap-3 py-2">
      <span>
        <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">{label}</span>
        {hint ? <span className="block text-[11px] text-slate-500 dark:text-slate-400">{hint}</span> : null}
      </span>
      <input
        type="checkbox"
        role="switch"
        className="mt-1 h-4 w-4 accent-primary-600"
        checked={prefs[k]}
        onChange={(e) => prefs.set({ [k]: e.target.checked })}
      />
    </label>
  );

  return (
    <div ref={panelRef} className="no-print">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="a11y-panel"
        aria-label={prefs.t('a11y.title')}
        title={prefs.t('a11y.title')}
        className="fixed bottom-5 left-4 z-40 flex h-11 w-11 items-center justify-center rounded-full border-2 border-white bg-slate-900 text-white shadow-lg transition hover:-translate-y-0.5 dark:border-slate-700 sm:bottom-7 sm:left-7"
      >
        <Accessibility className="h-5 w-5" />
      </button>
      {open ? (
        <div
          id="a11y-panel"
          role="dialog"
          aria-label={prefs.t('a11y.title')}
          className={cn(
            'fixed bottom-20 left-4 z-[85] w-[min(92vw,320px)] rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-white/10 dark:bg-slate-900 sm:bottom-24 sm:left-7',
          )}
        >
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">{prefs.t('a11y.title')}</h2>
            <button type="button" onClick={() => setOpen(false)} aria-label={prefs.t('common.close')} className="rounded-lg p-1 text-slate-400 hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
          <label htmlFor="a11y-lang" className="text-xs font-bold uppercase tracking-wider text-slate-500">
            {prefs.t('a11y.language')}
          </label>
          <select
            id="a11y-lang"
            value={prefs.lang}
            onChange={(e) => prefs.set({ lang: e.target.value as Lang })}
            className="input-base mt-1 !py-2 text-sm"
          >
            {LANGS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
          <div className="mt-2 divide-y divide-slate-100 dark:divide-white/5">
            <Toggle k="largeText" label={prefs.t('a11y.largeText')} />
            <Toggle k="highContrast" label={prefs.t('a11y.highContrast')} />
            <Toggle k="reduceMotion" label={prefs.t('a11y.reduceMotion')} />
            <Toggle k="lowData" label={prefs.t('a11y.lowData')} hint={prefs.t('a11y.lowDataHint')} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
