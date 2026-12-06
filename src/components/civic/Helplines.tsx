import { MessageCircle, Phone, ShieldAlert } from 'lucide-react';
import { useT } from '@/context/PreferencesContext';
import { cn } from '@/utils/cn';

/**
 * C11 — one-tap helplines. These work even when government websites are
 * down (a common complaint this app is built around). Numbers mirror
 * src/data/authorities.ts.
 */
export interface Helpline {
  name: string;
  detail: string;
  tel?: string;
  whatsapp?: string;
  emergency?: boolean;
}

export const HELPLINES: Helpline[] = [
  { name: 'Emergency (Police / Fire / Ambulance)', detail: 'Accidents, live wires, fallen trees blocking roads', tel: '112', emergency: true },
  { name: 'BBMP / GBA civic helpline', detail: 'Potholes, garbage, streetlights, drains — toll-free, 24×7', tel: '1533' },
  { name: 'BBMP control room', detail: '080-2266 0000 — if 1533 is busy', tel: '+918022660000' },
  { name: 'BBMP WhatsApp (roads & potholes)', detail: 'Send photo + location', whatsapp: '919480685700' },
  { name: 'BBMP WhatsApp (garbage)', detail: 'Solid-waste complaints', whatsapp: '919448197197' },
  { name: 'BESCOM (power, streetlight poles)', detail: '24×7 electricity helpline', tel: '1912' },
  { name: 'BWSSB (water / sewage)', detail: 'Water leaks, sewage overflow', tel: '19145' },
  { name: 'Traffic police', detail: 'Broken signals, traffic hazards', tel: '103' },
  { name: 'Ambulance', detail: 'Medical emergency', tel: '108', emergency: true },
];

export function Helplines({ compact = false, className }: { compact?: boolean; className?: string }) {
  const t = useT();
  const list = compact ? HELPLINES.slice(0, 4) : HELPLINES;
  return (
    <section className={cn('card p-5', className)} aria-labelledby="helplines-title">
      <h2 id="helplines-title" className="flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-white">
        <ShieldAlert className="h-4 w-4 text-rose-500" />
        {t('helplines.title')}
      </h2>
      {!compact ? <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('helplines.subtitle')}</p> : null}
      <ul className="mt-3 divide-y divide-slate-100 dark:divide-white/5">
        {list.map((h) => (
          <li key={h.name} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0">
              <span className={cn('block text-sm font-bold', h.emergency ? 'text-rose-600 dark:text-rose-400' : 'text-slate-800 dark:text-slate-100')}>
                {h.name}
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">{h.detail}</span>
            </span>
            {h.tel ? (
              <a
                href={`tel:${h.tel}`}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-extrabold text-white hover:bg-emerald-500"
                aria-label={`Call ${h.name} on ${h.tel}`}
              >
                <Phone className="h-3.5 w-3.5" />
                {h.tel.replace('+91', '0')}
              </a>
            ) : h.whatsapp ? (
              <a
                href={`https://wa.me/${h.whatsapp}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-extrabold text-white hover:bg-emerald-500"
                aria-label={`WhatsApp ${h.name}`}
              >
                <MessageCircle className="h-3.5 w-3.5" />
                WhatsApp
              </a>
            ) : null}
          </li>
        ))}
      </ul>
      {compact ? (
        <a href="/helplines" className="mt-2 inline-block text-xs font-bold text-primary-600 hover:underline dark:text-primary-400">
          All helplines →
        </a>
      ) : null}
    </section>
  );
}
