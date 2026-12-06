import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Star } from 'lucide-react';
import { myRating, rateReport } from '@/services/civicService';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { useT } from '@/context/PreferencesContext';
import { cn } from '@/utils/cn';

/** T3 — citizens rate the quality of a fix (resolved reports only). */
export function RatingWidget({ reportId, avg, count, onRated }: { reportId: string; avg?: number | null; count?: number; onRated?: () => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const t = useT();
  const [mine, setMine] = useState<number | null>(null);
  const [hover, setHover] = useState(0);

  useEffect(() => {
    if (user) void myRating(reportId).then(setMine);
  }, [reportId, user]);

  const rate = async (n: number) => {
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(window.location.pathname)}`);
      return;
    }
    try {
      await rateReport(reportId, n);
      setMine(n);
      toast.success(t('rate.thanks'));
      onRated?.();
    } catch (e) {
      toast.error('Could not save rating', e instanceof Error ? e.message : '');
    }
  };

  const shown = hover || mine || 0;
  return (
    <div className="rounded-2xl border border-slate-200 p-4 dark:border-white/10">
      <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{t('rate.title')}</p>
      <div className="mt-2 flex items-center gap-1" role="radiogroup" aria-label={t('rate.title')} onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={mine === n}
            aria-label={`${n} star${n > 1 ? 's' : ''}`}
            onMouseEnter={() => setHover(n)}
            onFocus={() => setHover(n)}
            onClick={() => void rate(n)}
            className="p-0.5"
          >
            <Star className={cn('h-6 w-6', n <= shown ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-600')} />
          </button>
        ))}
        <span className="ml-2 text-xs text-slate-500">
          {avg != null && count ? `${avg} / 5 · ${count} rating${count > 1 ? 's' : ''}` : 'No ratings yet'}
        </span>
      </div>
    </div>
  );
}
