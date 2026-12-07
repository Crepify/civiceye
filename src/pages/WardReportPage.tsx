import { useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import { useReports } from '@/hooks/useReports';
import { useBrand } from '@/hooks/useBrand';
import { categoryById, SEVERITY_META, STATUS_META } from '@/data/categories';
import { hotspots, repeatDefects } from '@/utils/civicAnalytics';
import type { CategoryId } from '@/types';

/**
 * O8 — printable ward report (Print → "Save as PDF"): KPIs, SLA breaches,
 * O4 hotspots, O7 contractor defect-liability list and the open backlog.
 */
export default function WardReportPage() {
  const { reports } = useReports();
  const { isAmrita, meta } = useBrand();
  const scope = isAmrita ? 'campus' : 'city';
  const areas = useMemo(() => ['All areas', ...new Set(reports.filter((r) => r.scope === scope).map((r) => r.locationName))].slice(0, 200), [reports, scope]);
  const [area, setArea] = useState('All areas');
  const [days, setDays] = useState(30);

  const data = useMemo(() => {
    const since = Date.now() - days * 86400000;
    const all = reports.filter((r) => r.scope === scope && (area === 'All areas' || r.locationName === area));
    const period = all.filter((r) => new Date(r.date).getTime() >= since);
    const open = all.filter((r) => r.status !== 'resolved' && r.status !== 'rejected');
    const overdue = open.filter((r) => r.slaDeadline && new Date(r.slaDeadline).getTime() < Date.now());
    const resolvedPeriod = all.filter((r) => r.status === 'resolved' && r.resolvedAt && new Date(r.resolvedAt).getTime() >= since);
    const hours = resolvedPeriod.map((r) => (new Date(r.resolvedAt as string).getTime() - new Date(r.date).getTime()) / 3600000).sort((a, b) => a - b);
    const median = hours.length ? hours[Math.floor(hours.length / 2)] : null;
    return { all, period, open, overdue, resolvedPeriod, median, hot: hotspots(all).slice(0, 10), repeats: repeatDefects(all) };
  }, [reports, scope, area, days]);

  return (
    <div className="print-page section-pad pb-20 pt-8">
      <div className="no-print mb-6 flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="label-base">Area</span>
          <select className="input-base" value={area} onChange={(e) => setArea(e.target.value)}>
            {areas.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label-base">Period</span>
          <select className="input-base" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {[7, 30, 90, 365].map((d) => (
              <option key={d} value={d}>Last {d} days</option>
            ))}
          </select>
        </label>
        <button type="button" className="btn-primary" onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Print / Save as PDF
        </button>
      </div>

      <header className="border-b border-slate-300 pb-4">
        <p className="text-xs font-bold uppercase tracking-widest text-slate-500">{meta.appName} · {isAmrita ? 'Estate office' : 'Ward'} report</p>
        <h1 className="text-3xl font-extrabold">{area}</h1>
        <p className="text-sm text-slate-500">
          Last {days} days · generated {new Date().toLocaleString('en-IN')}
        </p>
      </header>

      <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ['New reports', data.period.length],
          ['Fixed', data.resolvedPeriod.length],
          ['Open backlog', data.open.length],
          ['Past deadline', data.overdue.length],
          ['Median time to fix', data.median == null ? '—' : data.median < 48 ? `${Math.round(data.median)} h` : `${Math.round(data.median / 24)} d`],
        ].map(([l, v]) => (
          <div key={l as string} className="rounded-xl border border-slate-200 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{l}</p>
            <p className="text-2xl font-extrabold">{v}</p>
          </div>
        ))}
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-extrabold">Hotspots (≈500 m cells)</h2>
        {data.hot.length === 0 ? <p className="text-sm text-slate-500">No clusters of 2+ reports.</p> : null}
        <table className="mt-2 w-full text-left text-sm">
          <thead className="text-[10px] uppercase tracking-wider text-slate-500">
            <tr><th className="py-1">Area</th><th>Reports</th><th>Open</th><th>High/critical</th><th>Overdue</th><th>Main issue</th><th>Map</th></tr>
          </thead>
          <tbody>
            {data.hot.map((h) => (
              <tr key={h.key} className="border-t border-slate-100">
                <td className="py-1.5 font-semibold">{h.area}</td>
                <td>{h.count}</td>
                <td>{h.open}</td>
                <td>{h.critical}</td>
                <td className={h.overdue ? 'font-bold text-rose-600' : ''}>{h.overdue}</td>
                <td>{categoryById(h.topCategory as CategoryId)?.short ?? h.topCategory}</td>
                <td className="font-mono text-[11px]">{h.center.lat.toFixed(4)}, {h.center.lng.toFixed(4)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-extrabold">Possible contractor defect-liability cases</h2>
        <p className="text-xs text-slate-500">Same issue re-reported within 50 m less than 6 months after it was marked fixed.</p>
        {data.repeats.length === 0 ? <p className="mt-2 text-sm text-slate-500">None found.</p> : null}
        <ul className="mt-2 space-y-1 text-sm">
          {data.repeats.map((x) => (
            <li key={x.report.id}>
              <strong>{x.report.code}</strong> ({categoryById(x.report.category).short}, {x.report.locationName}) — {x.daysSinceFix} days after{' '}
              <strong>{x.previous.code}</strong> was fixed, {x.distance} m away.
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-extrabold">Open backlog</h2>
        <table className="mt-2 w-full text-left text-xs">
          <thead className="text-[10px] uppercase tracking-wider text-slate-500">
            <tr><th className="py-1">Code</th><th>Issue</th><th>Area</th><th>Severity</th><th>Status</th><th>Reported</th><th>Deadline</th></tr>
          </thead>
          <tbody>
            {data.open
              .sort((a, b) => (a.slaDeadline ?? '').localeCompare(b.slaDeadline ?? ''))
              .map((r) => {
                const late = r.slaDeadline && new Date(r.slaDeadline).getTime() < Date.now();
                return (
                  <tr key={r.id} className="border-t border-slate-100">
                    <td className="py-1 font-mono">{r.code}</td>
                    <td>{r.title}</td>
                    <td>{r.locationName}</td>
                    <td>{SEVERITY_META[r.severity].label}</td>
                    <td>{STATUS_META[r.status].label}</td>
                    <td>{new Date(r.date).toLocaleDateString('en-IN')}</td>
                    <td className={late ? 'font-bold text-rose-600' : ''}>{r.slaDeadline ? new Date(r.slaDeadline).toLocaleDateString('en-IN') : '—'}</td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </section>
      <p className="mt-10 text-[10px] text-slate-400">Source: {meta.appName} live database · https://civiceye.co.in/stats</p>
    </div>
  );
}
