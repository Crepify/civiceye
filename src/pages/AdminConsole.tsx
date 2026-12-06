import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, AlertTriangle, Database, Flag, History, Inbox, MessageSquare, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { PageHeader } from '@/components/civic/PageHeader';
import { useToast } from '@/hooks/useToast';
import { useAuth } from '@/hooks/useAuth';
import { useFeatureFlags } from '@/hooks/useFeatureFlags';
import {
  addAdmin,
  adminReportsCsv,
  aiUsage,
  exportBackup,
  listAdmins,
  listAuditLogs,
  listClientErrors,
  listDeletionRequests,
  listFeedback,
  removeAdmin,
  setFlag,
  updateDeletionRequest,
} from '@/services/civicService';
import type { AdminUser, AuditLog } from '@/services/civicService';
import { downloadBlob } from '@/utils/download';
import { cn } from '@/utils/cn';

type Tab = 'admins' | 'audit' | 'flags' | 'usage' | 'errors' | 'requests' | 'backup';

const TABS: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
  { id: 'admins', label: 'Admins', icon: <ShieldCheck className="h-4 w-4" /> },
  { id: 'audit', label: 'Audit log', icon: <History className="h-4 w-4" /> },
  { id: 'flags', label: 'Feature flags', icon: <Flag className="h-4 w-4" /> },
  { id: 'usage', label: 'AI quota', icon: <Activity className="h-4 w-4" /> },
  { id: 'errors', label: 'Errors', icon: <AlertTriangle className="h-4 w-4" /> },
  { id: 'requests', label: 'DPDP & feedback', icon: <Inbox className="h-4 w-4" /> },
  { id: 'backup', label: 'Backup & export', icon: <Database className="h-4 w-4" /> },
];

/** D1–D6 admin console. Every write is enforced again by RLS + audit triggers. */
export default function AdminConsole() {
  const [tab, setTab] = useState<Tab>('admins');
  return (
    <div className="section-pad pb-20 pt-10">
      <PageHeader eyebrow="Administration" title="Admin console">
        <p>
          Manage administrators, review the audit trail, toggle features, watch AI quota and errors, handle data requests and export backups.{' '}
          <Link to="/admin" className="underline">Moderation panel</Link> · <Link to="/dashboard" className="underline">Officer dashboard</Link> ·{' '}
          <Link to="/admin/field" className="underline">Field view</Link> · <Link to="/admin/ward-report" className="underline">Ward report</Link>
        </p>
      </PageHeader>
      <div className="mb-6 flex flex-wrap gap-2" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold',
              tab === t.id ? 'border-primary-500 bg-primary-500/10 text-primary-700 dark:text-primary-300' : 'border-slate-200 dark:border-white/10',
            )}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === 'admins' ? <AdminsTab /> : null}
        {tab === 'audit' ? <AuditTab /> : null}
        {tab === 'flags' ? <FlagsTab /> : null}
        {tab === 'usage' ? <UsageTab /> : null}
        {tab === 'errors' ? <ErrorsTab /> : null}
        {tab === 'requests' ? <RequestsTab /> : null}
        {tab === 'backup' ? <BackupTab /> : null}
      </div>
    </div>
  );
}

function useLoad<T>(fn: () => Promise<T>, initial: T) {
  const [data, setData] = useState<T>(initial);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(() => {
    setLoading(true);
    fn()
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(reload, [reload]);
  return { data, error, loading, reload };
}

function Panel({ title, children, error }: { title: string; children: React.ReactNode; error?: string | null }) {
  return (
    <section className="card p-6">
      <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">{title}</h2>
      {error ? <p className="mt-2 text-sm text-rose-600">{error}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/* D1 */
function AdminsTab() {
  const toast = useToast();
  const { user } = useAuth();
  const { data, error, reload } = useLoad<AdminUser[]>(listAdmins, []);
  const [email, setEmail] = useState('');
  const [brand, setBrand] = useState<'civiceye' | 'amrita' | 'both'>('civiceye');
  return (
    <Panel title="Administrator allow-list" error={error}>
      <p className="mb-4 text-sm text-slate-500">
        Only these emails get admin powers, and only after they confirm the email address. Every change is written to the audit log. The last
        admin cannot be removed.
      </p>
      <ul className="divide-y divide-slate-100 dark:divide-white/5">
        {data.map((a) => (
          <li key={a.email} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <span>
              <span className="font-bold">{a.email}</span>
              <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase dark:bg-white/10">{a.brand}</span>
              <span className="block text-xs text-slate-500">
                added {new Date(a.added_at).toLocaleDateString('en-IN')} {a.added_by ? `by ${a.added_by}` : ''}
              </span>
            </span>
            <button
              type="button"
              className="rounded-lg p-2 text-slate-400 hover:text-rose-600 disabled:opacity-30"
              disabled={a.email === user?.email?.toLowerCase()}
              title={a.email === user?.email?.toLowerCase() ? 'You cannot remove yourself' : 'Remove admin'}
              aria-label={`Remove ${a.email}`}
              onClick={() => {
                if (!window.confirm(`Remove ${a.email} as admin?`)) return;
                removeAdmin(a.email)
                  .then(() => {
                    toast.success('Admin removed');
                    reload();
                  })
                  .catch((e) => toast.error('Could not remove', e instanceof Error ? e.message : ''));
              }}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <input className="input-base flex-1" type="email" placeholder="new-admin@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <select className="input-base !w-auto" value={brand} onChange={(e) => setBrand(e.target.value as typeof brand)} aria-label="Brand">
          <option value="civiceye">CivicEye</option>
          <option value="amrita">Amrita Eye</option>
          <option value="both">Both</option>
        </select>
        <button
          type="button"
          className="btn-primary"
          onClick={() =>
            addAdmin(email, brand)
              .then(() => {
                setEmail('');
                toast.success('Admin added', 'They must sign in with a confirmed email to get access.');
                reload();
              })
              .catch((e) => toast.error('Could not add', e instanceof Error ? e.message : ''))
          }
        >
          <UserPlus className="h-4 w-4" /> Add
        </button>
      </div>
    </Panel>
  );
}

/* D2 */
function AuditTab() {
  const { data, error, loading } = useLoad<AuditLog[]>(() => listAuditLogs(300), []);
  const [q, setQ] = useState('');
  const rows = useMemo(
    () => data.filter((r) => !q || `${r.actor_email} ${r.action} ${r.table_name} ${r.record_id}`.toLowerCase().includes(q.toLowerCase())),
    [data, q],
  );
  return (
    <Panel title="Audit log (latest 300)" error={error}>
      <input className="input-base mb-3" placeholder="Filter by actor, action, table or id" value={q} onChange={(e) => setQ(e.target.value)} />
      {loading ? <div className="skeleton h-20 w-full" /> : null}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead className="text-[10px] uppercase tracking-wider text-slate-400">
            <tr>
              <th className="pb-2 pr-3">When</th>
              <th className="pb-2 pr-3">Who</th>
              <th className="pb-2 pr-3">Action</th>
              <th className="pb-2 pr-3">Record</th>
              <th className="pb-2">Change</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/5">
            {rows.map((r) => (
              <tr key={r.id} className="align-top">
                <td className="py-2 pr-3 whitespace-nowrap">{new Date(r.at).toLocaleString('en-IN')}</td>
                <td className="py-2 pr-3">{r.actor_email ?? 'system'}</td>
                <td className="py-2 pr-3 font-bold">
                  {r.action} {r.table_name}
                </td>
                <td className="py-2 pr-3 font-mono">{r.record_id?.slice(0, 18)}</td>
                <td className="py-2">
                  <ChangeSummary oldData={r.old_data} newData={r.new_data} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function ChangeSummary({ oldData, newData }: { oldData: Record<string, unknown> | null; newData: Record<string, unknown> | null }) {
  if (!oldData || !newData) return <span className="text-slate-500">{newData ? 'created' : 'deleted'}</span>;
  const keys = Object.keys(newData).filter((k) => !['updated_at'].includes(k) && JSON.stringify(oldData[k]) !== JSON.stringify(newData[k]));
  if (!keys.length) return <span className="text-slate-400">no field changes</span>;
  return (
    <span className="space-y-0.5">
      {keys.slice(0, 5).map((k) => (
        <span key={k} className="block">
          <strong>{k}</strong>: {String(JSON.stringify(oldData[k]) ?? '').slice(0, 40)} → {String(JSON.stringify(newData[k]) ?? '').slice(0, 40)}
        </span>
      ))}
    </span>
  );
}

/* D5 */
function FlagsTab() {
  const toast = useToast();
  const { rows, reload } = useFeatureFlags();
  return (
    <Panel title="Feature flags">
      <p className="mb-4 text-sm text-slate-500">Changes apply to every visitor within a minute (flags are read on page load).</p>
      <ul className="divide-y divide-slate-100 dark:divide-white/5">
        {rows.map((f) => (
          <li key={f.key} className="flex items-center justify-between gap-3 py-3">
            <span>
              <span className="font-mono text-sm font-bold">{f.key}</span>
              <span className="block text-xs text-slate-500">{f.description}</span>
              {f.value ? <span className="block font-mono text-[11px] text-slate-400">{JSON.stringify(f.value)}</span> : null}
            </span>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold">
              <input
                type="checkbox"
                role="switch"
                className="h-4 w-4 accent-primary-600"
                checked={f.enabled}
                onChange={(e) =>
                  setFlag(f.key, e.target.checked)
                    .then(() => reload())
                    .then(() => toast.success(`${f.key} ${e.target.checked ? 'enabled' : 'disabled'}`))
                    .catch((err) => toast.error('Could not update', err instanceof Error ? err.message : ''))
                }
              />
              {f.enabled ? 'On' : 'Off'}
            </label>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/* D3 */
function UsageTab() {
  const { data, error } = useLoad(aiUsage, []);
  const { valueOf } = useFeatureFlags();
  const quota = (valueOf('roboflow_quota') as { monthly_limit?: number; alert_ratio?: number } | null) ?? {};
  const limit = quota.monthly_limit ?? 1000;
  const ratio = quota.alert_ratio ?? 0.8;
  const month = new Date().toISOString().slice(0, 7);
  const byProvider = useMemo(() => {
    const m = new Map<string, { month: number; total: number }>();
    for (const r of data) {
      const e = m.get(r.provider) ?? { month: 0, total: 0 };
      e.total += r.calls;
      if (r.day.startsWith(month)) e.month += r.calls;
      m.set(r.provider, e);
    }
    return [...m.entries()];
  }, [data, month]);
  const rf = byProvider.find(([p]) => p === 'roboflow')?.[1].month ?? 0;
  const pct = Math.min(100, Math.round((rf / limit) * 100));
  return (
    <Panel title="AI usage & quota" error={error}>
      <div className="rounded-2xl bg-slate-50 p-4 dark:bg-white/5">
        <p className="text-sm font-bold">Roboflow this month: {rf} / {limit}</p>
        <div className="mt-2 h-3 rounded-full bg-slate-200 dark:bg-white/10">
          <div className={cn('h-3 rounded-full', pct >= ratio * 100 ? 'bg-rose-500' : 'bg-emerald-500')} style={{ width: `${pct}%` }} />
        </div>
        {pct >= ratio * 100 ? (
          <p className="mt-2 text-xs font-bold text-rose-600">Above the {Math.round(ratio * 100)}% alert threshold — on-device AI will be used as fallback when the quota runs out.</p>
        ) : null}
      </div>
      <table className="mt-4 w-full text-left text-sm">
        <thead className="text-[11px] uppercase tracking-wider text-slate-400">
          <tr>
            <th className="pb-2">Provider</th>
            <th className="pb-2">This month</th>
            <th className="pb-2">Last 60 days</th>
          </tr>
        </thead>
        <tbody>
          {byProvider.map(([p, v]) => (
            <tr key={p}>
              <td className="py-1.5 font-bold">{p}</td>
              <td className="py-1.5 tabular-nums">{v.month}</td>
              <td className="py-1.5 tabular-nums">{v.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

/* D4 */
function ErrorsTab() {
  const { data, error, reload } = useLoad(() => listClientErrors(150), []);
  const grouped = useMemo(() => {
    const m = new Map<string, { count: number; last: string; url: string | null; stack: string | null }>();
    for (const e of data) {
      const k = e.message.slice(0, 160);
      const g = m.get(k) ?? { count: 0, last: e.at, url: e.url, stack: e.stack };
      g.count++;
      if (e.at > g.last) g.last = e.at;
      m.set(k, g);
    }
    return [...m.entries()].sort((a, b) => (a[1].last < b[1].last ? 1 : -1));
  }, [data]);
  return (
    <Panel title="Client errors (last 30 days, grouped)" error={error}>
      <button type="button" className="btn-ghost mb-2 text-xs" onClick={reload}>Refresh</button>
      {grouped.length === 0 ? <p className="text-sm text-slate-500">No errors recorded. 🎉</p> : null}
      <ul className="space-y-2">
        {grouped.map(([msg, g]) => (
          <li key={msg} className="rounded-xl border border-slate-200 p-3 text-xs dark:border-white/10">
            <p className="font-bold text-rose-600">{msg}</p>
            <p className="mt-1 text-slate-500">
              ×{g.count} · last {new Date(g.last).toLocaleString('en-IN')} · {g.url}
            </p>
            {g.stack ? (
              <details className="mt-1">
                <summary className="cursor-pointer text-slate-400">stack</summary>
                <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap text-[10px]">{g.stack}</pre>
              </details>
            ) : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/* T2 + feedback */
function RequestsTab() {
  const toast = useToast();
  const reqs = useLoad(listDeletionRequests, []);
  const fb = useLoad(listFeedback, []);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel title="Data deletion requests (DPDP)" error={reqs.error}>
        {reqs.data.length === 0 ? <p className="text-sm text-slate-500">No requests.</p> : null}
        <ul className="space-y-2">
          {reqs.data.map((r) => (
            <li key={r.id} className="rounded-xl border border-slate-200 p-3 text-sm dark:border-white/10">
              <p className="font-bold">
                {r.email} · {r.scope}
              </p>
              <p className="text-xs text-slate-500">
                {new Date(r.created_at).toLocaleString('en-IN')} · <strong>{r.status}</strong>
              </p>
              {r.reason ? <p className="mt-1 text-xs">{r.reason}</p> : null}
              <div className="mt-2 flex gap-2">
                {['in_progress', 'completed', 'rejected'].map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="btn-ghost !px-2 !py-1 text-[11px]"
                    disabled={r.status === s}
                    onClick={() =>
                      updateDeletionRequest(r.id, s)
                        .then(() => {
                          toast.success(`Marked ${s}`);
                          reqs.reload();
                        })
                        .catch((e) => toast.error('Failed', e instanceof Error ? e.message : ''))
                    }
                  >
                    {s}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Feedback" error={fb.error}>
        {fb.data.length === 0 ? <p className="text-sm text-slate-500">No feedback yet.</p> : null}
        <ul className="space-y-2">
          {fb.data.map((f) => (
            <li key={f.id} className="rounded-xl border border-slate-200 p-3 text-sm dark:border-white/10">
              <p className="flex items-center gap-1.5">
                <MessageSquare className="h-3.5 w-3.5 text-slate-400" />
                {f.message}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {new Date(f.created_at).toLocaleString('en-IN')} {f.page ? `· ${f.page}` : ''} {f.rating ? `· ${f.rating}/5` : ''}
              </p>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

/* D6 */
function BackupTab() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (kind: 'json' | 'csv') => {
    setBusy(kind);
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      if (kind === 'json') {
        const data = await exportBackup();
        downloadBlob(`civiceye-backup-${stamp}.json`, JSON.stringify(data, null, 2), 'application/json');
      } else {
        downloadBlob(`civiceye-reports-full-${stamp}.csv`, await adminReportsCsv(), 'text/csv;charset=utf-8');
      }
      toast.success('Export ready');
    } catch (e) {
      toast.error('Export failed', e instanceof Error ? e.message : '');
    } finally {
      setBusy(null);
    }
  };
  return (
    <Panel title="Backup & export">
      <p className="text-sm text-slate-500">
        Manual exports for off-site safekeeping. These contain personal data — store them encrypted. Automated daily backups / point-in-time recovery
        are configured in the Supabase dashboard (Database → Backups).
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className="btn-primary" disabled={!!busy} onClick={() => void run('json')}>
          {busy === 'json' ? 'Exporting…' : 'Full JSON backup'}
        </button>
        <button type="button" className="btn-secondary" disabled={!!busy} onClick={() => void run('csv')}>
          {busy === 'csv' ? 'Exporting…' : 'Reports CSV (exact GPS)'}
        </button>
      </div>
    </Panel>
  );
}
