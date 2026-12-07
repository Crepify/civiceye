import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, LocateFixed, Navigation, Wrench, XCircle } from 'lucide-react';
import type { Report } from '@/types';
import { useReports } from '@/hooks/useReports';
import { useToast } from '@/hooks/useToast';
import { useBrand } from '@/hooks/useBrand';
import { requestLocation } from '@/services/geoService';
import { categoryById, SEVERITY_META } from '@/data/categories';
import { authoritiesForScope } from '@/data/authorities';
import { SlaBadge } from '@/components/civic/SlaBadge';
import { RejectDialog, ResolveDialog } from '@/components/civic/OfficerDialogs';
import { distanceM } from '@/utils/civicAnalytics';
import { cn } from '@/utils/cn';

/**
 * O5 — mobile field view for ward engineers / officers: open reports
 * sorted by distance from where you stand, one-tap navigation, start work,
 * resolve with an after-photo from the camera, or reject with a reason.
 */
export default function FieldView() {
  const { reports, markResolved, assignToAuthority, rejectAsAuthority } = useReports();
  const { isAmrita } = useBrand();
  const toast = useToast();
  const scope = isAmrita ? 'campus' : 'city';
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [filter, setFilter] = useState<'all' | 'overdue' | 'critical'>('all');
  const [resolving, setResolving] = useState<Report | null>(null);
  const [rejecting, setRejecting] = useState<Report | null>(null);

  const locate = async () => {
    setLocating(true);
    const g = await requestLocation(10000);
    setLocating(false);
    if (g.status === 'success') setHere(g.coords);
    else toast.error('Location unavailable', g.error ?? '');
  };
  useEffect(() => {
    void locate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const list = useMemo(() => {
    const now = Date.now();
    return reports
      .filter((r) => r.scope === scope && r.status !== 'resolved' && r.status !== 'rejected')
      .filter((r) =>
        filter === 'overdue' ? r.slaDeadline && new Date(r.slaDeadline).getTime() < now : filter === 'critical' ? r.severity === 'critical' || r.severity === 'high' : true,
      )
      .map((r) => ({ r, d: here ? distanceM(here, r.coordinates) : null }))
      .sort((a, b) => (a.d ?? 0) - (b.d ?? 0) || (a.r.date < b.r.date ? 1 : -1));
  }, [reports, scope, filter, here]);

  const defaultAgency = authoritiesForScope(scope)[0]?.id ?? 'bbmp-roads';

  return (
    <div className="mx-auto max-w-xl px-4 pb-24 pt-6">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">Field view</h1>
        <button type="button" className="btn-secondary !py-2 text-xs" onClick={() => void locate()}>
          <LocateFixed className="h-4 w-4" />
          {locating ? 'Locating…' : here ? 'Update location' : 'Locate me'}
        </button>
      </div>
      <div className="mb-4 flex gap-2" role="tablist">
        {(['all', 'overdue', 'critical'] as const).map((f) => (
          <button
            key={f}
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={cn('rounded-full px-3 py-1.5 text-xs font-bold', filter === f ? 'bg-primary-600 text-white' : 'bg-slate-100 dark:bg-white/10')}
          >
            {f === 'all' ? `Open (${list.length})` : f === 'overdue' ? 'Overdue' : 'High / critical'}
          </button>
        ))}
      </div>
      {list.length === 0 ? <p className="card p-6 text-center text-sm text-slate-500">Nothing open here. 🎉</p> : null}
      <ul className="space-y-3">
        {list.map(({ r, d }) => (
          <li key={r.id} className="card overflow-hidden">
            <Link to={`/report/${r.id}`} className="flex gap-3 p-3">
              <img src={r.image} alt="" className="h-20 w-20 shrink-0 rounded-xl object-cover" loading="lazy" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold text-slate-900 dark:text-white">{r.title}</span>
                <span className="block truncate text-xs text-slate-500">
                  {categoryById(r.category).short} · {r.locationName}
                </span>
                <span className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold', SEVERITY_META[r.severity].bg, SEVERITY_META[r.severity].color)}>
                    {SEVERITY_META[r.severity].label}
                  </span>
                  <SlaBadge report={r} />
                  {d != null ? <span className="text-[11px] font-bold text-slate-500">{d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(1)} km`}</span> : null}
                </span>
              </span>
            </Link>
            <div className="grid grid-cols-4 border-t border-slate-100 text-[11px] font-bold dark:border-white/5">
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${r.coordinates.lat},${r.coordinates.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col items-center gap-1 py-2.5 hover:bg-slate-50 dark:hover:bg-white/5"
              >
                <Navigation className="h-4 w-4" /> Navigate
              </a>
              <button
                type="button"
                disabled={r.status === 'in-progress'}
                className="flex flex-col items-center gap-1 py-2.5 hover:bg-slate-50 disabled:opacity-40 dark:hover:bg-white/5"
                onClick={() =>
                  void assignToAuthority(r.id, r.assignedTo || defaultAgency)
                    .then(() => toast.success('Work started', r.code))
                    .catch((e) => toast.error('Failed', e instanceof Error ? e.message : ''))
                }
              >
                <Wrench className="h-4 w-4" /> Start
              </button>
              <button type="button" className="flex flex-col items-center gap-1 py-2.5 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-white/5" onClick={() => setResolving(r)}>
                <Camera className="h-4 w-4" /> Fixed
              </button>
              <button type="button" className="flex flex-col items-center gap-1 py-2.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-white/5" onClick={() => setRejecting(r)}>
                <XCircle className="h-4 w-4" /> Reject
              </button>
            </div>
          </li>
        ))}
      </ul>
      {resolving ? (
        <ResolveDialog
          beforeImage={resolving.image}
          onClose={() => setResolving(null)}
          onResolve={async (url) => {
            await markResolved(resolving.id, url);
            toast.success('Resolved', `${resolving.code} marked fixed with after-photo.`);
            setResolving(null);
          }}
        />
      ) : null}
      {rejecting ? (
        <RejectDialog
          onClose={() => setRejecting(null)}
          onReject={async (reason) => {
            await rejectAsAuthority(rejecting.id, reason);
            toast.info('Rejected', rejecting.code);
            setRejecting(null);
          }}
        />
      ) : null}
    </div>
  );
}
