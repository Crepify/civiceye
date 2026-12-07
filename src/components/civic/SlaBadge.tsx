import { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';
import type { Report } from '@/types';
import { useT } from '@/context/PreferencesContext';
import { cn } from '@/utils/cn';

function fmt(ms: number): string {
  const h = Math.floor(Math.abs(ms) / 3600000);
  if (h >= 48) return `${Math.floor(h / 24)}d`;
  if (h >= 1) return `${h}h`;
  return `${Math.max(1, Math.floor(Math.abs(ms) / 60000))}m`;
}

/** O2 — live SLA countdown (deadline is computed by the database from severity). */
export function SlaBadge({ report, className }: { report: Report; className?: string }) {
  const t = useT();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(id);
  }, []);
  if (!report.slaDeadline || report.status === 'resolved' || report.status === 'rejected') return null;
  const left = new Date(report.slaDeadline).getTime() - now;
  const overdue = left < 0;
  const atRisk = !overdue && left < 12 * 3600000;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold',
        overdue ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400' : atRisk ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
        className,
      )}
      title={`Service deadline: ${new Date(report.slaDeadline).toLocaleString('en-IN')}`}
    >
      <Timer className="h-3 w-3" />
      {overdue ? `${t('sla.overdue')} ${fmt(left)}` : `${t('sla.dueIn')} ${fmt(left)}`}
    </span>
  );
}
