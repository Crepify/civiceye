import { useState } from 'react';
import { Check, Copy, MessageCircle, Share2 } from 'lucide-react';
import { useT } from '@/context/PreferencesContext';

/**
 * C7 — share a report (native share sheet, WhatsApp, X, copy link).
 * Links always point at the public report page so recipients can upvote
 * without signing in first.
 */
export function ShareButtons({ url, title, compact = false }: { url: string; title: string; compact?: boolean }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const text = `${title} — please upvote so it gets fixed faster: ${url}`;
  const canNative = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this link', url);
    }
  };

  const btn =
    'inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:border-primary-300 dark:border-white/10 dark:bg-white/5 dark:text-slate-200';

  return (
    <div className="flex flex-wrap items-center gap-2" aria-label={t('share.title')}>
      {canNative ? (
        <button
          type="button"
          className={btn}
          onClick={() => void navigator.share({ title, text: `${title} — please upvote so it gets fixed faster`, url }).catch(() => undefined)}
        >
          <Share2 className="h-3.5 w-3.5" />
          {t('share.title')}
        </button>
      ) : null}
      <a className={btn} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
        <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
        {compact ? 'WhatsApp' : t('share.whatsapp')}
      </a>
      {!compact ? (
        <a
          className={btn}
          href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(`${title} @BBMPCOMM @civiceye`)}&url=${encodeURIComponent(url)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          𝕏
        </a>
      ) : null}
      <button type="button" className={btn} onClick={() => void copy()}>
        {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? t('share.copied') : t('share.copy')}
      </button>
    </div>
  );
}
