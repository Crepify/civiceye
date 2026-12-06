import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/civic/PageHeader';
import { requestDataDeletion } from '@/services/civicService';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';

/**
 * T2 — DPDP Act 2023 data-principal rights page: what we hold, how long,
 * self-service deletion (account page) and a public deletion request form
 * that works signed out.
 */
export default function DataRightsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [email, setEmail] = useState(user?.email ?? '');
  const [scope, setScope] = useState<'account' | 'reports' | 'photos' | 'all'>('all');
  const [reason, setReason] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast.error('Enter a valid email address');
      return;
    }
    setBusy(true);
    try {
      await requestDataDeletion({ email, scope, reason });
      setSent(true);
    } catch (e) {
      toast.error('Could not send request', e instanceof Error ? e.message : 'Please email info@civiceye.co.in.');
    } finally {
      setBusy(false);
    }
  };

  const rows: Array<[string, string, string]> = [
    ['Account (email, name, sign-in provider)', 'Sign in, attribute reports, send updates', 'Until you delete your account'],
    ['Mobile number (optional)', 'WhatsApp / SMS status updates you opted into', 'Until you remove it or delete your account'],
    ['Reports (text, category, photo, location)', 'Public civic record shared with authorities', 'Kept as a public record; anonymised when you delete your account'],
    ['Photo metadata (EXIF GPS, device)', 'Not collected — removed in your browser before upload', '—'],
    ['Exact GPS of reports', 'Routing to the right ward; public pages show ~11 m precision', 'With the report'],
    ['Area alerts & push subscriptions', 'Notify you about nearby issues', 'Until you remove them'],
    ['Error logs (page, browser, message)', 'Fix bugs', '30 days'],
    ['Notification queue', 'Deliver updates', '30 days after sending'],
  ];

  return (
    <div className="section-pad pb-20 pt-10">
      <PageHeader eyebrow="DPDP Act, 2023" title="Your data rights" icon={<ShieldCheck className="h-4 w-4" />}>
        <p>
          CivicEye is the data fiduciary for the personal data you give us. Under India's Digital Personal Data Protection Act, 2023 you have the
          right to access a summary of your data, correct it, erase it, nominate someone to exercise these rights, and raise a grievance.
        </p>
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <section className="card overflow-x-auto p-6" aria-labelledby="what">
          <h2 id="what" className="text-lg font-extrabold text-slate-900 dark:text-white">What we hold, why, and for how long</h2>
          <table className="mt-4 w-full min-w-[520px] text-left text-sm">
            <thead className="text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="pb-2 pr-3">Data</th>
                <th className="pb-2 pr-3">Purpose</th>
                <th className="pb-2">Retention</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {rows.map(([a, b, c]) => (
                <tr key={a}>
                  <td className="py-2 pr-3 font-semibold">{a}</td>
                  <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">{b}</td>
                  <td className="py-2 text-slate-500">{c}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className="mt-6 font-bold">How to exercise your rights</h3>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-slate-600 dark:text-slate-300">
            <li>
              <strong>Access / portability:</strong> signed in, open <Link to="/account" className="underline">My account</Link> → “Download my data”.
            </li>
            <li>
              <strong>Correction:</strong> edit your name, phone and preferences on the account page; edit a report while it is still pending.
            </li>
            <li>
              <strong>Erasure:</strong> “Delete my account” on the account page removes your account immediately and anonymises your reports. Or use the
              form on this page — we act within 30 days.
            </li>
            <li>
              <strong>Withdraw consent:</strong> switch off email / WhatsApp / push updates or area alerts at any time.
            </li>
            <li>
              <strong>Grievance officer:</strong> <a href="mailto:info@civiceye.co.in" className="underline">info@civiceye.co.in</a> — we reply within 7 days.
              If unresolved you may approach the Data Protection Board of India.
            </li>
          </ol>
          <p className="mt-4 text-xs text-slate-500">
            See also the <Link to="/privacy" className="underline">Privacy Policy</Link>.
          </p>
        </section>

        <section className="card h-fit space-y-4 p-6" aria-labelledby="erase">
          <h2 id="erase" className="text-lg font-extrabold text-slate-900 dark:text-white">Request deletion</h2>
          {sent ? (
            <p className="rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">
              Request received. We will verify it with an email to {email} and complete it within 30 days.
            </p>
          ) : (
            <>
              <label className="block">
                <span className="label-base">Email used on CivicEye</span>
                <input className="input-base" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
              </label>
              <label className="block">
                <span className="label-base">What should we delete?</span>
                <select className="input-base" value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
                  <option value="all">Everything (account, reports, photos)</option>
                  <option value="account">My account only (reports become anonymous)</option>
                  <option value="reports">My reports</option>
                  <option value="photos">Photos in my reports</option>
                </select>
              </label>
              <label className="block">
                <span className="label-base">Details (optional)</span>
                <textarea className="input-base resize-none" rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
              <button type="button" className="btn-primary w-full" disabled={busy} onClick={() => void submit()}>
                {busy ? 'Sending…' : 'Send request'}
              </button>
              {user ? (
                <p className="text-xs text-slate-500">
                  Signed in? You can delete instantly from <Link to="/account" className="underline">My account</Link>.
                </p>
              ) : null}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
