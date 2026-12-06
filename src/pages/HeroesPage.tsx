import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Medal, Trophy } from 'lucide-react';
import { cityHeroes } from '@/services/civicService';
import type { Hero } from '@/services/civicService';
import { PageHeader } from '@/components/civic/PageHeader';
import { useBrand } from '@/hooks/useBrand';
import { useFeatureFlags } from '@/hooks/useFeatureFlags';
import { useT } from '@/context/PreferencesContext';

/** C14 — City Heroes leaderboard (opt-out from the account page). */
export default function HeroesPage() {
  const { isAmrita } = useBrand();
  const t = useT();
  const flags = useFeatureFlags();
  const [heroes, setHeroes] = useState<Hero[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    cityHeroes(isAmrita ? 'campus' : 'city', 50)
      .then(setHeroes)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load.'));
  }, [isAmrita]);

  if (!flags.isOn('city_heroes')) {
    return (
      <div className="section-pad pb-20 pt-10">
        <PageHeader title={t('nav.heroes')}>The leaderboard is currently turned off.</PageHeader>
      </div>
    );
  }

  return (
    <div className="section-pad pb-20 pt-10">
      <PageHeader eyebrow="Leaderboard" title={t('nav.heroes')} icon={<Trophy className="h-4 w-4" />}>
        <p>
          Citizens whose reports got verified and fixed. Ranked by fixed reports, then verified, then total. Anonymous reports are never counted,
          and anyone can hide themselves from <Link to="/account" className="underline">their account page</Link>.
        </p>
      </PageHeader>
      {error ? <p className="card p-6 text-sm text-rose-600">{error}</p> : null}
      {!heroes && !error ? <div className="skeleton h-40 w-full rounded-2xl" /> : null}
      {heroes && heroes.length === 0 ? <p className="card p-6 text-sm text-slate-500">No heroes yet — be the first!</p> : null}
      {heroes && heroes.length ? (
        <ol className="space-y-2">
          {heroes.map((h, i) => (
            <li key={h.hero_slug}>
              <Link to={`/heroes/${h.hero_slug}`} className="card flex items-center gap-4 p-4 transition hover:-translate-y-0.5">
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${
                    i === 0 ? 'bg-amber-400 text-amber-950' : i === 1 ? 'bg-slate-300 text-slate-800' : i === 2 ? 'bg-orange-300 text-orange-900' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                  }`}
                >
                  {i < 3 ? <Medal className="h-5 w-5" /> : i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold text-slate-900 dark:text-white">{h.display_name}</span>
                  <span className="block text-xs text-slate-500">Reporting since {new Date(h.first_report).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</span>
                </span>
                <span className="grid grid-cols-3 gap-3 text-center text-xs">
                  <Stat n={h.resolved} label="fixed" />
                  <Stat n={h.verified} label="verified" />
                  <Stat n={h.reports} label="reports" />
                </span>
              </Link>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <span>
      <span className="block text-base font-extrabold tabular-nums text-slate-900 dark:text-white">{n}</span>
      <span className="text-slate-400">{label}</span>
    </span>
  );
}
