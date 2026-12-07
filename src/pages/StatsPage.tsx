import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, Download, Star, TimerReset } from 'lucide-react';
import { openDataCsv, publicStats } from '@/services/civicService';
import type { PublicStats } from '@/services/civicService';
import { categoryById } from '@/data/categories';
import { PageHeader } from '@/components/civic/PageHeader';
import { downloadBlob } from '@/utils/download';
import { useToast } from '@/hooks/useToast';
import { useBrand } from '@/hooks/useBrand';
import type { CategoryId } from '@/types';

/** T1 public transparency stats + O6 open-data CSV (no sign-in). */
export default function StatsPage() {
  const { isAmrita } = useBrand();
  const scope = isAmrita ? 'campus' : 'city';
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const toast = useToast();

  useEffect(() => {
    publicStats(scope)
      .then((data) => {
        // A null payload (backend not configured / RPC returned nothing) used to
        // leave the skeleton spinning forever.
        if (data) setStats(data);
        else setError('Statistics are not available right now. Please try again later.');
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load statistics.'));
  }, [scope]);

  const download = async () => {
    setDownloading(true);
    try {
      const csv = await openDataCsv(scope);
      downloadBlob(`civiceye-open-data-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
    } catch (e) {
      toast.error('Download failed', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  const resolutionRate = stats && stats.total ? Math.round((stats.resolved / stats.total) * 100) : 0;
  const maxCat = Math.max(1, ...Object.values(stats?.by_category ?? { x: 1 }));
  const maxMonth = Math.max(1, ...(stats?.by_month ?? []).map((m) => Math.max(m.reported, m.resolved)));

  return (
    <div className="section-pad pb-20 pt-10">
      <PageHeader eyebrow="Transparency" title="Public civic statistics" icon={<BarChart3 className="h-4 w-4" />}>
        <p data-speakable>
          Live numbers from every CivicEye report: what was reported, what got fixed, how long it took and where deadlines were missed. Updated
          continuously; anyone can download the anonymised data.
        </p>
      </PageHeader>

      {error ? <p className="card p-6 text-sm text-rose-600 dark:text-rose-300">{error}</p> : null}
      {!stats && !error ? <div className="skeleton h-40 w-full rounded-2xl" /> : null}

      {stats ? (
        <div className="space-y-8">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Kpi label="Total reports" value={stats.total} />
            <Kpi label="Open" value={stats.open} />
            <Kpi label="Resolved" value={`${stats.resolved} (${resolutionRate}%)`} />
            <Kpi label="Open & past deadline" value={stats.sla_breached_open} tone="rose" />
            <Kpi label="Reported in last 30 days" value={stats.last_30_days} />
            <Kpi label="Fixed in last 30 days" value={stats.resolved_last_30_days} />
            <Kpi
              label="Median time to fix"
              value={stats.median_resolution_hours == null ? '—' : stats.median_resolution_hours < 48 ? `${Math.round(stats.median_resolution_hours)} h` : `${Math.round(stats.median_resolution_hours / 24)} days`}
              icon={<TimerReset className="h-4 w-4" />}
            />
            <Kpi
              label="Citizen rating of fixes"
              value={stats.rating_avg == null ? '—' : `${stats.rating_avg} / 5 (${stats.rating_count})`}
              icon={<Star className="h-4 w-4" />}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="card p-6" aria-labelledby="by-cat">
              <h2 id="by-cat" className="font-extrabold text-slate-900 dark:text-white">Reports by category</h2>
              <ul className="mt-4 space-y-2.5">
                {Object.entries(stats.by_category)
                  .sort((a, b) => b[1] - a[1])
                  .map(([cat, n]) => (
                    <li key={cat}>
                      <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
                        <span>{categoryById(cat as CategoryId)?.label ?? cat}</span>
                        <span className="tabular-nums">{n}</span>
                      </div>
                      <div className="mt-1 h-2 rounded-full bg-slate-100 dark:bg-white/5">
                        <div className="h-2 rounded-full bg-primary-500" style={{ width: `${(n / maxCat) * 100}%` }} />
                      </div>
                    </li>
                  ))}
              </ul>
            </section>
            <section className="card p-6" aria-labelledby="by-month">
              <h2 id="by-month" className="font-extrabold text-slate-900 dark:text-white">Reported vs fixed (last 12 months)</h2>
              {stats.by_month.length ? (
                <div className="mt-6 flex h-40 items-end gap-2" role="img" aria-label="Monthly reported and fixed counts">
                  {stats.by_month.map((m) => (
                    <div key={m.month} className="flex flex-1 flex-col items-center gap-1">
                      <div className="flex h-32 w-full items-end justify-center gap-0.5">
                        <div className="w-1/2 rounded-t bg-primary-400" style={{ height: `${(m.reported / maxMonth) * 100}%` }} title={`${m.reported} reported`} />
                        <div className="w-1/2 rounded-t bg-emerald-500" style={{ height: `${(m.resolved / maxMonth) * 100}%` }} title={`${m.resolved} fixed`} />
                      </div>
                      <span className="text-[10px] text-slate-400">{m.month.slice(2)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-4 text-sm text-slate-400">No data yet.</p>
              )}
              <p className="mt-3 flex gap-4 text-[11px] text-slate-500">
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded bg-primary-400" /> Reported</span>
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded bg-emerald-500" /> Fixed</span>
              </p>
            </section>
          </div>

          <section className="card p-6" aria-labelledby="areas">
            <h2 id="areas" className="font-extrabold text-slate-900 dark:text-white">Areas with the most reports</h2>
            <ol className="mt-3 grid gap-2 sm:grid-cols-2">
              {stats.top_areas.map((a, i) => (
                <li key={a.area} className="flex justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm dark:bg-white/5">
                  <span>
                    {i + 1}. {a.area}
                  </span>
                  <span className="font-bold tabular-nums">{a.count}</span>
                </li>
              ))}
            </ol>
          </section>

          <section id="open-data" className="card p-6" aria-labelledby="od">
            <h2 id="od" className="font-extrabold text-slate-900 dark:text-white">Open data</h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Every public report as CSV — category, severity, status, area, rounded coordinates (~11 m), dates, deadlines and ratings. No names,
              emails or account ids. Free to reuse with attribution to CivicEye (CC BY 4.0).
            </p>
            <button type="button" onClick={() => void download()} disabled={downloading} className="btn-primary mt-4">
              <Download className="h-4 w-4" />
              {downloading ? 'Preparing…' : 'Download CSV'}
            </button>
          </section>
          <p className="text-xs text-slate-400">
            {stats.generated_at ? `Generated ${new Date(stats.generated_at).toLocaleString('en-IN')}. ` : ''}See also <Link to="/heroes" className="underline">City Heroes</Link>.
          </p>
        </div>
      ) : null}
    </div>
  );
}

function Kpi({ label, value, tone, icon }: { label: string; value: string | number; tone?: 'rose'; icon?: React.ReactNode }) {
  return (
    <div className="card p-4">
      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
        {icon}
        {label}
      </p>
      <p className={`mt-1 text-2xl font-extrabold tabular-nums ${tone === 'rose' ? 'text-rose-600' : 'text-slate-900 dark:text-white'}`}>{value}</p>
    </div>
  );
}
