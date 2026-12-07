import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, Download, MapPin, Pencil, RotateCcw, Trash2, Trophy, UserCog } from 'lucide-react';
import type { Report } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { useReports } from '@/hooks/useReports';
import { usePreferences } from '@/context/PreferencesContext';
import { useFeatureFlags } from '@/hooks/useFeatureFlags';
import { LANGS } from '@/i18n/strings';
import type { Lang } from '@/i18n/strings';
import { PageHeader } from '@/components/civic/PageHeader';
import { ReopenDialog } from '@/components/civic/ReopenDialog';
import {
  addSubscription,
  deleteMyAccount,
  listSubscriptions,
  myHeroSlug,
  myReports,
  removeSubscription,
  updateMyProfile,
} from '@/services/civicService';
import type { AreaSubscription } from '@/services/civicService';
import { requestLocation } from '@/services/geoService';
import { currentPushSubscription, disablePush, enablePush, pushConfigured, pushSupported } from '@/lib/push';
import { supabase } from '@/lib/supabase';
import { downloadBlob } from '@/utils/download';
import { CATEGORIES } from '@/data/categories';

/**
 * Personal account page (sign-in required):
 *  C4 WhatsApp/SMS + email preferences · C8 area alerts · C9 my reports
 *  (edit / delete while pending, reopen when closed) · C13 push ·
 *  C14 City Hero opt-in · T2 data export + self-service deletion.
 */
export default function AccountPage() {
  const { user, profile } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const prefs = usePreferences();
  const flags = useFeatureFlags();
  const { updateOwnReport, removeReport, reopenReport } = useReports();

  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    whatsapp_opt_in: false,
    email_updates: true,
    show_on_leaderboard: true,
    hero_bio: '',
  });
  const [saving, setSaving] = useState(false);
  const [reports, setReports] = useState<Report[]>([]);
  const [subs, setSubs] = useState<AreaSubscription[]>([]);
  const [heroSlug, setHeroSlug] = useState<string | null>(null);
  const [pushOn, setPushOn] = useState(false);
  const [editing, setEditing] = useState<Report | null>(null);
  const [reopening, setReopening] = useState<Report | null>(null);
  // C8: "Watch this area" links from a report pre-fill the alert form.
  const [newSub, setNewSub] = useState(() => {
    const q = new URLSearchParams(window.location.search);
    const lat = Number(q.get('watchLat'));
    const lng = Number(q.get('watchLng'));
    const ok = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && lat !== 0;
    return {
      label: ok ? (q.get('watchLabel') ?? '').slice(0, 60) : '',
      radius_m: 1000,
      categories: [] as string[],
      lat: ok ? lat : 0,
      lng: ok ? lng : 0,
      locating: false,
    };
  });

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    const { data } = await supabase
      .from('profiles')
      .select('full_name, phone, whatsapp_opt_in, email_updates, show_on_leaderboard, hero_bio, preferred_lang')
      .eq('id', user.id)
      .maybeSingle();
    if (data) {
      setForm({
        full_name: data.full_name ?? '',
        phone: data.phone ?? '',
        whatsapp_opt_in: Boolean(data.whatsapp_opt_in),
        email_updates: data.email_updates ?? true,
        show_on_leaderboard: data.show_on_leaderboard ?? true,
        hero_bio: data.hero_bio ?? '',
      });
    }
    const [r, s, slug, push] = await Promise.all([
      myReports().catch(() => []),
      listSubscriptions().catch(() => []),
      myHeroSlug().catch(() => null),
      currentPushSubscription().catch(() => null),
    ]);
    setReports(r);
    setSubs(s);
    setHeroSlug(slug);
    setPushOn(Boolean(push));
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    const phone = form.phone.replace(/[\s-]/g, '');
    if (phone && !/^\+?[0-9]{10,15}$/.test(phone)) {
      toast.error('Check the phone number', 'Use 10 digits, or +91 followed by 10 digits.');
      return;
    }
    setSaving(true);
    try {
      await updateMyProfile({
        full_name: form.full_name.trim().slice(0, 80),
        phone: phone ? (phone.startsWith('+') ? phone : `+91${phone.slice(-10)}`) : null,
        whatsapp_opt_in: Boolean(phone) && form.whatsapp_opt_in,
        email_updates: form.email_updates,
        show_on_leaderboard: form.show_on_leaderboard,
        hero_bio: form.hero_bio.trim().slice(0, 280) || null,
        preferred_lang: prefs.lang,
      });
      toast.success('Saved', 'Your preferences were updated.');
    } catch (e) {
      toast.error('Could not save', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const togglePush = async () => {
    try {
      if (pushOn) {
        await disablePush();
        setPushOn(false);
      } else {
        await enablePush();
        setPushOn(true);
        toast.success('Notifications on', 'You will get status updates on this device.');
      }
    } catch (e) {
      toast.error('Notifications', e instanceof Error ? e.message : 'Could not change notification settings.');
    }
  };

  const locateForSub = async () => {
    setNewSub((s) => ({ ...s, locating: true }));
    try {
      const g = await requestLocation();
      if (g.status !== 'success') throw new Error(g.error ?? 'Location unavailable.');
      const c = g.coords;
      setNewSub((s) => ({ ...s, lat: c.lat, lng: c.lng, locating: false, label: s.label || 'Near me' }));
    } catch (e) {
      setNewSub((s) => ({ ...s, locating: false }));
      toast.error('Location unavailable', e instanceof Error ? e.message : 'Allow location access and try again.');
    }
  };

  const addSub = async () => {
    if (!newSub.lat) {
      toast.warning('Pick a location', 'Use "Use my location" first.');
      return;
    }
    try {
      const channels = ['email', ...(pushOn ? ['push'] : []), ...(form.whatsapp_opt_in ? ['whatsapp'] : [])];
      await addSubscription({
        label: newSub.label.trim().slice(0, 60) || 'My area',
        lat: newSub.lat,
        lng: newSub.lng,
        radius_m: newSub.radius_m,
        channels,
        categories: newSub.categories,
      });
      setNewSub({ label: '', radius_m: 1000, categories: [], lat: 0, lng: 0, locating: false });
      setSubs(await listSubscriptions());
      toast.success('Area alerts on', 'You will be notified about new reports and fixes nearby.');
    } catch (e) {
      toast.error('Could not add area', e instanceof Error ? e.message : 'Please try again.');
    }
  };

  const exportData = async () => {
    if (!supabase || !user) return;
    const [p, r, s, ratings] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
      supabase.from('reports').select('*').eq('user_id', user.id),
      supabase.from('area_subscriptions').select('*'),
      supabase.from('report_ratings').select('*').eq('user_id', user.id),
    ]);
    downloadBlob(
      `civiceye-my-data-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify({ exported_at: new Date().toISOString(), account: { id: user.id, email: user.email }, profile: p.data, reports: r.data, area_subscriptions: s.data, ratings: ratings.data }, null, 2),
      'application/json',
    );
  };

  const deleteAccount = async () => {
    const typed = window.prompt('This permanently deletes your account. Your reports stay public but become anonymous. Type DELETE to confirm.');
    if (typed !== 'DELETE') return;
    try {
      await deleteMyAccount();
      toast.success('Account deleted', 'Your personal data has been removed.');
      navigate('/');
    } catch (e) {
      toast.error('Could not delete account', e instanceof Error ? e.message : 'Please email info@civiceye.co.in.');
    }
  };

  if (!user) return null;

  return (
    <div className="section-pad pb-20 pt-10">
      <PageHeader eyebrow={prefs.t('nav.account')} title={profile?.full_name || user.email || 'My account'} icon={<UserCog className="h-4 w-4" />}>
        {user.email}
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Preferences */}
        <section className="card space-y-4 p-6" aria-labelledby="prefs">
          <h2 id="prefs" className="text-lg font-extrabold text-slate-900 dark:text-white">Profile & updates</h2>
          <Field label="Display name">
            <input className="input-base" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} maxLength={80} />
          </Field>
          <Field label="Mobile number (optional)" hint="Used only for status updates on your own reports. Never shown publicly.">
            <input className="input-base" inputMode="tel" placeholder="+91 98xxxxxxxx" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Check
            label="WhatsApp / SMS updates when my report changes status"
            hint={flags.isOn('whatsapp_updates') ? undefined : 'Coming soon — we will start sending once the WhatsApp service is live.'}
            checked={form.whatsapp_opt_in}
            onChange={(v) => setForm({ ...form, whatsapp_opt_in: v })}
          />
          <Check label="Email updates" checked={form.email_updates} onChange={(v) => setForm({ ...form, email_updates: v })} />
          <Field label="Language">
            <select className="input-base" value={prefs.lang} onChange={(e) => prefs.set({ lang: e.target.value as Lang })}>
              {LANGS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </Field>
          {flags.isOn('city_heroes') ? (
            <>
              <Check label="Show me on the City Heroes leaderboard" checked={form.show_on_leaderboard} onChange={(v) => setForm({ ...form, show_on_leaderboard: v })} />
              {form.show_on_leaderboard ? (
                <Field label="Short public bio (optional)">
                  <textarea className="input-base resize-none" rows={2} maxLength={280} value={form.hero_bio} onChange={(e) => setForm({ ...form, hero_bio: e.target.value })} />
                </Field>
              ) : null}
              {heroSlug && form.show_on_leaderboard ? (
                <Link to={`/heroes/${heroSlug}`} className="inline-flex items-center gap-1.5 text-xs font-bold text-primary-600 hover:underline">
                  <Trophy className="h-3.5 w-3.5" /> View my public City Hero profile
                </Link>
              ) : null}
            </>
          ) : null}
          <button type="button" className="btn-primary" disabled={saving} onClick={() => void save()}>
            {saving ? 'Saving…' : prefs.t('common.save')}
          </button>
        </section>

        {/* Area alerts + push */}
        <section className="card space-y-4 p-6" aria-labelledby="alerts">
          <h2 id="alerts" className="flex items-center gap-2 text-lg font-extrabold text-slate-900 dark:text-white">
            <Bell className="h-4 w-4" /> Alerts
          </h2>
          {flags.isOn('push_notifications') && pushSupported() ? (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-white/5">
              <span>
                <span className="block font-bold">Push notifications on this device</span>
                {!pushConfigured() ? <span className="text-xs text-slate-500">Not configured on this deployment yet.</span> : null}
              </span>
              <button type="button" className="btn-secondary !py-2 text-xs" disabled={!pushConfigured()} onClick={() => void togglePush()}>
                {pushOn ? 'Turn off' : 'Turn on'}
              </button>
            </div>
          ) : null}

          <div>
            <h3 className="text-sm font-bold">{prefs.t('subscribe.cta')}</h3>
            <p className="text-xs text-slate-500">Get notified when something is reported or fixed near home, work or school (up to 10 areas).</p>
          </div>
          <ul className="space-y-2">
            {subs.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-sm dark:border-white/10">
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 font-bold">
                    <MapPin className="h-3.5 w-3.5 text-primary-500" />
                    {s.label}
                  </span>
                  <span className="text-xs text-slate-500">
                    {s.radius_m >= 1000 ? `${s.radius_m / 1000} km` : `${s.radius_m} m`} radius · {s.categories?.length ? s.categories.join(', ') : 'all categories'} · {s.channels.join(', ')}
                  </span>
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${s.label}`}
                  className="rounded-lg p-2 text-slate-400 hover:text-rose-500"
                  onClick={() => void removeSubscription(s.id).then(load)}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
          <div className="space-y-3 rounded-xl border border-dashed border-slate-300 p-3 dark:border-white/10">
            <div className="flex gap-2">
              <input className="input-base flex-1" placeholder="Label, e.g. Home" value={newSub.label} onChange={(e) => setNewSub({ ...newSub, label: e.target.value })} />
              <button type="button" className="btn-secondary !py-2 text-xs" onClick={() => void locateForSub()}>
                {newSub.locating ? 'Locating…' : newSub.lat ? '✓ Located' : 'Use my location'}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label htmlFor="sub-radius" className="font-bold">Radius</label>
              <select id="sub-radius" className="input-base !w-auto !py-1.5 text-xs" value={newSub.radius_m} onChange={(e) => setNewSub({ ...newSub, radius_m: Number(e.target.value) })}>
                {[250, 500, 1000, 2000, 5000].map((r) => (
                  <option key={r} value={r}>{r >= 1000 ? `${r / 1000} km` : `${r} m`}</option>
                ))}
              </select>
              <label htmlFor="sub-cat" className="ml-2 font-bold">Only</label>
              <select
                id="sub-cat"
                className="input-base !w-auto !py-1.5 text-xs"
                value={newSub.categories[0] ?? ''}
                onChange={(e) => setNewSub({ ...newSub, categories: e.target.value ? [e.target.value] : [] })}
              >
                <option value="">All categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </div>
            <button type="button" className="btn-primary !py-2 text-xs" onClick={() => void addSub()} disabled={subs.length >= 10}>
              Add area
            </button>
          </div>
        </section>
      </div>

      {/* My reports */}
      <section className="card mt-6 p-6" aria-labelledby="mine">
        <h2 id="mine" className="text-lg font-extrabold text-slate-900 dark:text-white">My reports</h2>
        {reports.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">
            No reports yet. <Link to="/report" className="underline">Report an issue</Link>.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-white/5">
            {reports.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <Link to={`/report/${r.id}`} className="min-w-0 flex-1">
                  <span className="block truncate font-bold text-slate-800 dark:text-slate-100">{r.title}</span>
                  <span className="text-xs text-slate-500">
                    {r.code} · {prefs.t(`status.${r.status}` as 'status.pending')} {r.isAnonymous ? '· anonymous' : ''}
                    {r.rejectionReason ? ` · reason: ${r.rejectionReason}` : ''}
                  </span>
                </Link>
                <span className="flex gap-1">
                  {r.status === 'pending' ? (
                    <>
                      <button type="button" className="btn-ghost !px-2 !py-1.5 text-xs" onClick={() => setEditing(r)}>
                        <Pencil className="h-3.5 w-3.5" /> {prefs.t('common.edit')}
                      </button>
                      <button
                        type="button"
                        className="btn-ghost !px-2 !py-1.5 text-xs text-rose-600"
                        onClick={() => {
                          if (window.confirm('Delete this report? This cannot be undone.')) {
                            void removeReport(r.id).then(load).catch((e) => toast.error('Could not delete', e instanceof Error ? e.message : ''));
                          }
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> {prefs.t('common.delete')}
                      </button>
                    </>
                  ) : null}
                  {r.status === 'resolved' || r.status === 'rejected' ? (
                    <button type="button" className="btn-ghost !px-2 !py-1.5 text-xs" onClick={() => setReopening(r)}>
                      <RotateCcw className="h-3.5 w-3.5" /> {prefs.t('reopen.cta')}
                    </button>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* DPDP */}
      <section className="card mt-6 p-6" aria-labelledby="data">
        <h2 id="data" className="text-lg font-extrabold text-slate-900 dark:text-white">Your data</h2>
        <p className="mt-1 text-sm text-slate-500">
          Under India's DPDP Act 2023 you can access, correct and erase your personal data. <Link to="/data-rights" className="underline">Learn more</Link>.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" className="btn-secondary" onClick={() => void exportData()}>
            <Download className="h-4 w-4" /> Download my data
          </button>
          <button type="button" className="btn-ghost text-rose-600" onClick={() => void deleteAccount()}>
            <Trash2 className="h-4 w-4" /> Delete my account
          </button>
        </div>
      </section>

      {editing ? (
        <EditReportDialog
          report={editing}
          onClose={() => setEditing(null)}
          onSave={async (patch) => {
            try {
              await updateOwnReport(editing.id, patch);
              setEditing(null);
              await load();
              toast.success('Report updated');
            } catch (e) {
              toast.error('Could not update', e instanceof Error ? e.message : '');
            }
          }}
        />
      ) : null}
      {reopening ? (
        <ReopenDialog
          onClose={() => setReopening(null)}
          onSubmit={async (reason) => {
            await reopenReport(reopening.id, reason);
            setReopening(null);
            await load();
            toast.success('Report reopened', 'The ward team has been notified.');
          }}
        />
      ) : null}
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label-base">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-[11px] text-slate-500">{hint}</span> : null}
    </label>
  );
}

function Check({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" className="mt-1 h-4 w-4 accent-primary-600" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">{label}</span>
        {hint ? <span className="block text-[11px] text-slate-500">{hint}</span> : null}
      </span>
    </label>
  );
}

function EditReportDialog({
  report,
  onClose,
  onSave,
}: {
  report: Report;
  onClose: () => void;
  onSave: (patch: { title: string; description: string; severity: Report['severity']; is_anonymous: boolean }) => Promise<void>;
}) {
  const [title, setTitle] = useState(report.title);
  const [description, setDescription] = useState(report.description);
  const [severity, setSeverity] = useState(report.severity);
  const [anon, setAnon] = useState(Boolean(report.isAnonymous));
  const [busy, setBusy] = useState(false);
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/50 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Edit report">
      <div className="card w-full max-w-lg space-y-4 p-6">
        <h2 className="text-lg font-extrabold">Edit report</h2>
        <input className="input-base" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} aria-label="Title" />
        <textarea className="input-base resize-none" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} aria-label="Description" />
        <select className="input-base" value={severity} onChange={(e) => setSeverity(e.target.value as Report['severity'])} aria-label="Severity">
          {['low', 'medium', 'high', 'critical'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={anon} onChange={(e) => setAnon(e.target.checked)} className="h-4 w-4 accent-primary-600" /> Post anonymously
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn-primary"
            disabled={busy || title.trim().length < 5 || description.trim().length < 10}
            onClick={() => {
              setBusy(true);
              void onSave({ title: title.trim(), description: description.trim(), severity, is_anonymous: anon }).finally(() => setBusy(false));
            }}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
