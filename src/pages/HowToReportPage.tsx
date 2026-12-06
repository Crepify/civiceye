import { Link } from 'react-router-dom';
import { CheckCircle2, HelpCircle, ListOrdered, WifiOff } from 'lucide-react';
import seo from '@/seo/seoConfig.json';
import { Helplines } from '@/components/civic/Helplines';
import { PageHeader } from '@/components/civic/PageHeader';

type Route = { path: string; h1: string; body: string; howTo?: { name: string; steps: Array<{ name: string; text: string }> }; faq?: Array<{ q: string; a: string }> };
const route = (seo.publicRoutes as Route[]).find((r) => r.path === '/how-to-report-pothole-bengaluru') as Route;

/**
 * AEO landing page for "how to report a pothole in Bengaluru when the
 * BBMP / government website isn't working". The visible text is the exact
 * text used for the HowTo + FAQPage JSON-LD (src/seo/structuredData.js).
 */
export default function HowToReportPage() {
  return (
    <article className="section-pad pb-20 pt-10">
      <PageHeader eyebrow="Guide · updated 2026" title={route.h1} icon={<ListOrdered className="h-4 w-4" />}>
        <p data-speakable className="text-base leading-relaxed text-slate-600 dark:text-slate-300">
          {route.body}
        </p>
      </PageHeader>

      <div className="mb-8 flex flex-wrap gap-3">
        <Link to="/report" className="btn-primary">
          Report a pothole now
        </Link>
        <Link to="/map" className="btn-secondary">
          See potholes already reported
        </Link>
        <Link to="/helplines" className="btn-ghost">
          Helpline numbers
        </Link>
      </div>

      <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
        <div className="space-y-10">
          {route.howTo ? (
            <section aria-labelledby="steps">
              <h2 id="steps" className="text-2xl font-extrabold text-slate-900 dark:text-white">
                {route.howTo.name}
              </h2>
              <ol className="mt-5 space-y-4">
                {route.howTo.steps.map((s, i) => (
                  <li key={s.name} id={`step-${i + 1}`} className="card flex gap-4 p-5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-600 text-sm font-extrabold text-white">
                      {i + 1}
                    </span>
                    <div>
                      <h3 className="font-bold text-slate-900 dark:text-white">{s.name}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{s.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          <section aria-labelledby="why" className="card p-6">
            <h2 id="why" className="flex items-center gap-2 text-xl font-extrabold text-slate-900 dark:text-white">
              <WifiOff className="h-5 w-5 text-amber-500" /> Why CivicEye works when government sites don't
            </h2>
            <ul className="mt-4 space-y-2 text-sm text-slate-600 dark:text-slate-300">
              {[
                'Runs on independent cloud infrastructure, not on BBMP / GBA servers.',
                'Works in any mobile browser — no app store download, no OTP to start.',
                'Drafts are saved on your phone; reports made offline are sent automatically later.',
                'Low-data mode lets you report without a photo on a weak 2G/3G signal.',
                'Every report gets a public link you can share with your ward councillor, RWA or on social media.',
                'Missed deadlines escalate automatically: ward engineer → zonal commissioner → chief commissioner.',
              ].map((x) => (
                <li key={x} className="flex gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                  {x}
                </li>
              ))}
            </ul>
          </section>

          {route.faq?.length ? (
            <section aria-labelledby="faq">
              <h2 id="faq" className="flex items-center gap-2 text-2xl font-extrabold text-slate-900 dark:text-white">
                <HelpCircle className="h-5 w-5 text-primary-500" /> Frequently asked questions
              </h2>
              <div className="mt-4 space-y-3">
                {route.faq.map((f) => (
                  <details key={f.q} className="card group p-5" open>
                    <summary className="cursor-pointer list-none font-bold text-slate-900 dark:text-white">{f.q}</summary>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{f.a}</p>
                  </details>
                ))}
              </div>
            </section>
          ) : null}
        </div>
        <aside className="space-y-6">
          <Helplines />
        </aside>
      </div>
    </article>
  );
}
