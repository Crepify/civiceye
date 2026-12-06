import { Link } from 'react-router-dom';
import { PhoneCall } from 'lucide-react';
import { Helplines } from '@/components/civic/Helplines';
import { PageHeader } from '@/components/civic/PageHeader';
import { useT } from '@/context/PreferencesContext';

/** C11 — public helplines page (works signed out, cached by the service worker). */
export default function HelplinesPage() {
  const t = useT();
  return (
    <div className="section-pad pb-20 pt-10">
      <PageHeader eyebrow={t('nav.helplines')} title="Bengaluru civic helplines" icon={<PhoneCall className="h-4 w-4" />}>
        <p data-speakable>
          {t('helplines.subtitle')} For a pothole, garbage or a streetlight call the BBMP / GBA helpline <strong>1533</strong> (toll-free, 24×7)
          or WhatsApp a photo to <strong>94806 85700</strong>. For anything dangerous call <strong>112</strong>.
        </p>
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Helplines />
        <aside className="card h-fit p-5 text-sm">
          <h2 className="font-extrabold text-slate-900 dark:text-white">Phone lines busy or website down?</h2>
          <p className="mt-2 text-slate-500 dark:text-slate-400">
            File it on CivicEye instead — it takes about 60 seconds, works in any browser, saves offline, and gives you a public tracking page with a
            service deadline and automatic escalation.
          </p>
          <Link to="/report" className="btn-primary mt-4 w-full">
            {t('cta.report')}
          </Link>
          <Link to="/how-to-report-pothole-bengaluru" className="mt-3 block text-center text-xs font-bold text-primary-600 hover:underline dark:text-primary-400">
            Step-by-step guide →
          </Link>
        </aside>
      </div>
    </div>
  );
}
