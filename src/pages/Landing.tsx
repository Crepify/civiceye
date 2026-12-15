import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, Check, MapPin, ShieldAlert, Sparkles, Users } from 'lucide-react';
import { useReports } from '@/hooks/useReports';
import { useBrand } from '@/hooks/useBrand';
import { useAuth } from '@/hooks/useAuth';
import seoConfig from '@/seo/seoConfig.json';

const steps = [
  ['01', 'Spot it', 'Notice a pothole, a dark street, or an open manhole.'],
  ['02', 'Snap it', 'Capture evidence with your phone.'],
  ['03', 'Pin it', 'We grab GPS, or you can drop a map pin.'],
  ['04', 'Verify it', 'Neighbours confirm the report.'],
  ['05', 'Fix it', 'Authorities assign, work, and resolve it.'],
];

const features = [
  { icon: Camera, title: 'Snap & Report', text: 'Photo evidence meets AI-assisted category and severity information.' },
  { icon: MapPin, title: 'Live Community Map', text: 'Verified issues appear on a map with clusters, heatmaps, and filters.' },
  { icon: Sparkles, title: 'AI Photo Analysis', text: 'Computer vision helps identify issue details in seconds.' },
];

/** The four founders of CivicEye — initials stand in until real photos are added. */
const creators = [
  ['AR', 'Archit Renjeev', 'Founder · Backend'],
  ['AS', 'Aswathram', 'Founder · AI & Backend'],
  ['KI', 'Koushik', 'Founder · UI Designer'],
  ['SH', 'S. Himeshkara', 'Founder · UI Designer'],
];

/** Why the team built CivicEye — written by the founders. */
const mission =
  'Our team of four built CivicEye to solve a specific problem: urban hazards are frequently ignored until they cause harm. CivicEye is a reporting platform that allows citizens across India to document and track infrastructure failures like potholes and broken streetlights. Beyond infrastructure, we prioritize personal security. CivicEye exists to give citizens a practical tool to improve their surroundings and ensure their safety.';

const INK = '#3B5030';
const MUTED = '#3B5030';
const SOFT = '#6E8C57';
const PALE = '#FBF6DC';

const sectionTitle = 'text-3xl font-bold tracking-tight text-[#1F2A19] sm:text-4xl';
const eyebrow = 'text-xs font-bold uppercase tracking-[.14em] text-[#D92F3E]';
const card = 'ce-lift rounded-2xl border border-[#6E8C57]/50 bg-[#FFFFFF] shadow-sm';
const primaryBtn =
  'ce-btn inline-flex items-center justify-center gap-2 rounded-xl bg-[#D92F3E] px-5 py-3 text-sm font-semibold text-white shadow-[0_8px_20px_-10px_rgba(217,47,62,0.7)] hover:bg-[#B52232] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A1A]';
const secondaryBtn =
  'ce-btn inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#FF7A1A] bg-[#FFFFFF] px-5 py-3 text-sm font-semibold text-[#1F2A19] hover:bg-[#FFF2A0] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A1A]';

/** Staggered word reveal for the hero headline (CSS-driven; reduced-motion safe). */
function heroWords(words: string[], start: number) {
  return words.map((word, i) => (
    <span key={word} className="ce-word mr-[0.25em]" style={{ animationDelay: `${(start + i) * 90}ms` }}>{word}</span>
  ));
}

/** CivicEye landing page — clean, professional civic-reporting homepage. Keeps routes and live report data intact. */
export function Landing() {
  const { reports } = useReports();
  const { isAmrita } = useBrand();
  const { user } = useAuth();
  const [promoOpen, setPromoOpen] = useState(false);
  const [certificateOpen, setCertificateOpen] = useState(false);
  const [certificateIssued, setCertificateIssued] = useState(false);
  const [certificateName, setCertificateName] = useState('');
  const [certificatePlace, setCertificatePlace] = useState('');
  const [certificateImage, setCertificateImage] = useState('');
  // Shows the sticky "About us" prompt once a visitor has left the hero.
  const [pastHero, setPastHero] = useState(false);

  useEffect(() => {
    const onScroll = () => setPastHero(window.scrollY > 420);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const scoped = useMemo(
    () => reports.filter((r) => r.scope === (isAmrita ? 'campus' : 'city')),
    [reports, isAmrita],
  );
  const pendingCount = useMemo(() => scoped.filter((r) => r.status === 'pending').length, [scoped]);
  const escalatedCount = useMemo(() => scoped.filter((r) => r.escalation && r.escalation.level > 0).length, [scoped]);
  const stats = useMemo(
    () => ({
      total: scoped.length,
      verified: scoped.filter((r) => r.verified).length,
      resolved: scoped.filter((r) => r.status === 'resolved').length,
    }),
    [scoped],
  );

  const leaders = useMemo(() => {
    const acc: { author: string; count: number; verified: number }[] = [];
    for (const r of scoped) {
      const ex = acc.find((a) => a.author === r.author);
      if (ex) {
        ex.count++;
        if (r.verified) ex.verified++;
      } else acc.push({ author: r.author, count: 1, verified: r.verified ? 1 : 0 });
    }
    return acc.sort((a, b) => b.verified - a.verified || b.count - a.count).slice(0, 3);
  }, [scoped]);

  const missionProgress = useMemo(() => {
    if (!user) return 2; // demo shows 2/3 for visitors
    const userReports = reports.filter((r) => r.isMine || r.userId === user.id);
    const verifiedCount = userReports.filter((r) => r.verified).length;
    const totalCount = userReports.length;
    // Mission: 3 verified reports or 3 total reports with at least 1 verified
    return Math.min(3, Math.max(verifiedCount, Math.min(totalCount, 2) + (verifiedCount > 0 ? 1 : 0)));
  }, [reports, user]);
  const missionComplete = missionProgress >= 3;

  const downloadCertificate = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1600;
    canvas.height = 1100;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, 1600, 1100);
    ctx.fillStyle = INK; ctx.fillRect(0, 0, 1600, 16);
    ctx.strokeStyle = SOFT; ctx.lineWidth = 6; ctx.strokeRect(70, 70, 1460, 960);
    ctx.fillStyle = INK; ctx.textAlign = 'center';
    ctx.font = '600 30px Arial'; ctx.fillText('CIVICEYE · CITY HERO CERTIFICATE', 800, 175);
    ctx.font = '700 88px Georgia'; ctx.fillText('Street Guardian', 800, 355);
    ctx.fillStyle = MUTED; ctx.font = '700 52px Georgia'; ctx.fillText(certificateName, 800, 490);
    ctx.fillStyle = INK; ctx.font = '400 30px Arial'; ctx.fillText('is recognised for verified civic action in', 800, 580);
    ctx.font = '700 40px Arial'; ctx.fillText(certificatePlace, 800, 645);
    ctx.fillStyle = PALE; ctx.fillRect(520, 730, 560, 74);
    ctx.fillStyle = INK; ctx.font = '600 24px Arial'; ctx.fillText('Community power awarded', 800, 778);
    ctx.font = '400 24px Arial'; ctx.fillText('CivicEye · Bengaluru', 800, 905);
    const image = canvas.toDataURL('image/jpeg', 0.94);
    setCertificateImage(image);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `CivicEye-Street-Guardian-${certificateName.replace(/\s+/g, '-') || 'Certificate'}.jpg`;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 3000);
    }, 'image/jpeg', 0.96);
  };

  return (
    <div className="overflow-hidden bg-[#FBF6DC] text-[#3B5030]">
      {pastHero ? (
        <Link
          to="/about#creators"
          className="fixed left-3 top-[calc(var(--nav-height)+.5rem)] z-[55] inline-flex items-center gap-2 rounded-full bg-[#3B5030] px-4 py-2 text-xs font-semibold text-white shadow-md transition hover:bg-[#3B5030] sm:left-5"
        >
          <Users className="h-4 w-4" strokeWidth={2.25} />
          <span>About us</span>
        </Link>
      ) : null}

      {/* Hero */}
      <section className="ce-hero section-pad pb-16 pt-28 sm:pt-32">
        <div className="grid items-center gap-12 lg:grid-cols-[1fr_1.1fr]">
          <div>
            <p className={eyebrow}>Civic reporting for Bengaluru</p>
            <h1 className="mt-5 text-4xl font-bold leading-[1.05] tracking-tight text-[#1F2A19] sm:text-5xl lg:text-6xl">
              <span className="block">{heroWords(['Your', 'street.'], 0)}</span>
              <span className="block text-[#FF7A1A]">{heroWords(['Your', 'report.'], 2)}</span>
              <span className="block">{heroWords(['Resolved', 'together.'], 4)}</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-[#3B5030] sm:text-lg">
              CivicEye turns everyday city problems into clear, trackable reports. Citizens report, neighbours verify, and authorities respond.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link to="/report" className={primaryBtn}>Report an issue</Link>
              <Link to="/map" className={secondaryBtn}><MapPin className="h-4 w-4" /> Explore the map</Link>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm font-medium text-[#3B5030]">
              {['Free for citizens', 'Verified by neighbours', 'Shared with authorities'].map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#FBF6DC] text-[#3B5030]"><Check className="h-3 w-3" strokeWidth={3} /></span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="relative overflow-hidden rounded-3xl border border-[#6E8C57]/50 bg-[#3B5030] shadow-xl">
            <img
              src="/comic-assets/civiceye-talking-characters.gif"
              alt="Ravi and Meera discussing a civic issue"
              className="aspect-video w-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 bg-[#3B5030]/85 px-5 py-3 text-sm font-medium text-[#FBF6DC]">
              Ravi and Meera — reporting a street issue, step by step
            </div>
          </div>
        </div>
      </section>

      {/* Founders / about */}
      <section id="about-us" aria-labelledby="about-us-title" className="scroll-mt-24 border-y border-[#6E8C57]/50 py-16 sm:py-20">
        <div className="section-pad">
          <p className={eyebrow}>About us</p>
          <h2 id="about-us-title" className={`mt-3 ${sectionTitle}`}>Built by four founders for one city.</h2>
          <p className="mt-6 max-w-3xl text-base leading-relaxed text-[#3B5030] sm:text-lg">{mission}</p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-xl bg-[#FBF6DC] px-4 py-2.5 text-xs font-semibold text-[#3B5030]">
              <ShieldAlert className="h-4 w-4" strokeWidth={2.25} /> SOS for women — alerts local law enforcement
            </span>
            <Link to="/about#creators" className={secondaryBtn}><Users className="h-4 w-4" /> Meet the founders</Link>
            <Link to="/contact" className={secondaryBtn}>Talk to the team</Link>
          </div>
          <p className="mt-10 text-xs font-semibold uppercase tracking-[.14em] text-[#3B5030]">The four founders of CivicEye</p>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {creators.map(([badge, name, role]) => (
              <li key={name}>
                <Link to="/about#creators" className={`${card} flex h-full items-center gap-4 p-4 transition hover:-translate-y-0.5 hover:shadow-md`}>
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#FBF6DC] text-sm font-bold text-[#3B5030]">{badge}</span>
                  <span className="min-w-0">
                    <span className="block text-base font-semibold text-[#3B5030]">{name}</span>
                    <span className="mt-1 block text-xs text-[#3B5030]">{role}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-8 text-lg font-semibold text-[#3B5030]">Alert today, alive tomorrow.</p>
        </div>
      </section>

      {/* Live stats */}
      <section className="section-pad py-14 sm:py-16">
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          <div className={`${card} p-6`}>
            <p className="text-xs font-semibold uppercase tracking-[.12em] text-[#3B5030]">Fixed issues</p>
            <p className="mt-3 text-4xl font-bold text-[#3B5030]">{stats.resolved}</p>
            <p className="mt-2 text-sm text-[#3B5030]">Resolved and verified with before/after proof.</p>
            <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-[#FBF6DC]">
              <div className="h-full rounded-full bg-[#3B5030]" style={{ width: `${Math.min(100, (stats.resolved / Math.max(1, stats.total)) * 100)}%` }} />
            </div>
          </div>
          <div className={`${card} p-6`}>
            <p className="text-xs font-semibold uppercase tracking-[.12em] text-[#3B5030]">Pending issues</p>
            <p className="mt-3 text-4xl font-bold text-[#3B5030]">{pendingCount}</p>
            <p className="mt-2 text-sm text-[#3B5030]">Awaiting community verification.</p>
            <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-[#FBF6DC]">
              <div className="h-full rounded-full bg-[#6E8C57]" style={{ width: `${Math.min(100, (pendingCount / Math.max(1, stats.total)) * 100)}%` }} />
            </div>
          </div>
          <div className={`${card} p-6`}>
            <p className="text-xs font-semibold uppercase tracking-[.12em] text-[#3B5030]">Escalated</p>
            <p className="mt-3 text-4xl font-bold text-[#3B5030]">{escalatedCount}</p>
            <p className="mt-2 text-sm text-[#3B5030]">SLA breached and auto-escalated.</p>
            <ul className="mt-5 space-y-2 text-sm text-[#3B5030]">
              <li className="flex justify-between border-b border-[#6E8C57]/50 pb-2"><span>Critical</span><span className="font-semibold">24h</span></li>
              <li className="flex justify-between border-b border-[#6E8C57]/50 pb-2"><span>High</span><span className="font-semibold">48h</span></li>
              <li className="flex justify-between"><span>Medium</span><span className="font-semibold">7d</span></li>
            </ul>
          </div>
          <div className="rounded-2xl bg-[#3B5030] p-6 text-white shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-[.12em] text-[#6E8C57]">Top reporters</p>
            <ul className="mt-4 space-y-3">
              {leaders.length === 0 ? (
                <li className="text-sm text-[#6E8C57]">No reports yet this period.</li>
              ) : leaders.map((leader, i) => (
                <li key={leader.author} className="flex items-center gap-3 rounded-xl bg-white/10 px-3 py-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#6E8C57] text-xs font-bold text-[#3B5030]">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{leader.author}</span>
                  <span className="text-xs text-[#FBF6DC]">{leader.count} reports</span>
                </li>
              ))}
            </ul>
            <p className="mt-5 text-xs text-[#6E8C57]">Report 3 issues to earn a Street Guardian certificate.</p>
          </div>
        </div>
        <p className="mt-6 text-sm text-[#3B5030]">{stats.verified} reports verified so far.</p>
      </section>

      {/* How it works */}
      <section className="section-pad py-14 sm:py-20">
        <p className={eyebrow}>How it works</p>
        <h2 className={`mt-3 ${sectionTitle}`}>From spotted to sorted</h2>
        <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {steps.map(([number, title, text]) => (
            <li key={title} className={`${card} min-h-48 p-5`}>
              <span className="inline-flex h-8 min-w-[2rem] items-center justify-center rounded-full bg-[#FBF6DC] px-2 text-xs font-bold text-[#3B5030]">{number}</span>
              <h3 className="mt-4 text-lg font-semibold text-[#3B5030]">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#3B5030]">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Features */}
      <section className="border-y border-[#6E8C57]/50 py-14 sm:py-20">
        <div className="section-pad">
          <p className={eyebrow}>Features</p>
          <h2 className={`mt-3 ${sectionTitle}`}>A complete civic toolkit</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {features.map(({ icon: Icon, title, text }) => (
              <article key={title} className={`${card} p-7 transition hover:-translate-y-0.5 hover:shadow-md`}>
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FBF6DC] text-[#3B5030]">
                  <Icon className="h-5 w-5" strokeWidth={2} />
                </span>
                <h3 className="mt-6 text-xl font-semibold text-[#3B5030]">{title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-[#3B5030]">{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Live map */}
      <section className="section-pad py-14 sm:py-20">
        <div className="grid overflow-hidden rounded-3xl border border-[#6E8C57]/50 bg-[#FFFFFF] shadow-sm lg:grid-cols-[1.1fr_.9fr]">
          <div className="p-8 sm:p-12">
            <p className={eyebrow}>Live map</p>
            <h2 className="mt-4 text-3xl font-bold leading-tight tracking-tight text-[#3B5030] sm:text-4xl">See the danger before you hit it.</h2>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#3B5030]">
              Heatmaps, filters, and severity pins help people choose safer routes and show authorities where action is needed first.
            </p>
            <Link to="/map" className={`${primaryBtn} mt-8`}><MapPin className="h-4 w-4" /> Open interactive map</Link>
          </div>
          <div className="relative min-h-64 border-t border-[#6E8C57]/50 bg-[#FBF6DC] lg:border-l lg:border-t-0">
            <iframe
              title="Live Bengaluru map"
              loading="lazy"
              className="absolute inset-0 h-full w-full border-0"
              src="https://www.google.com/maps?q=Bengaluru%2C%20Karnataka&z=12&output=embed"
            />
          </div>
        </div>
      </section>

      {/* Civic hero missions */}
      <section className="section-pad pb-16 sm:pb-24">
        <div className="rounded-3xl bg-[#3B5030] p-6 text-white shadow-lg sm:p-10">
          <p className="text-xs font-semibold uppercase tracking-[.14em] text-[#6E8C57]">Civic hero missions</p>
          <div className="mt-6 grid gap-8 lg:grid-cols-[1.15fr_.85fr]">
            <div>
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Your next city mission.</h2>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-[#FBF6DC]/90">
                Confirm three neighbourhood reports and help a real civic issue get resolved.
              </p>
              <div className="mt-6 rounded-2xl bg-white/10 p-5">
                <p className="text-xs font-semibold uppercase tracking-[.12em] text-[#6E8C57]">Mission — Light up the block</p>
                <p className="mt-2 text-xl font-semibold">Progress: {missionProgress} / 3</p>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/20">
                  <div className="h-full rounded-full bg-[#6E8C57]" style={{ width: `${(missionProgress / 3) * 100}%` }} />
                </div>
                <p className="mt-3 text-xs text-[#FBF6DC]/80">{missionProgress} of 3 confirmed{missionComplete ? '. Complete!' : ' — keep going.'}</p>
              </div>
            </div>
            <div className="flex flex-col justify-between rounded-2xl bg-[#FFFFFF] p-6 text-[#3B5030]">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[.12em] text-[#3B5030]">Reward at 3 / 3</p>
                <h3 className="mt-3 text-2xl font-bold">Street Guardian</h3>
                <p className="mt-3 text-sm leading-relaxed text-[#3B5030]">A personalised appreciation certificate for verified civic action.</p>
              </div>
              <button
                disabled={!missionComplete}
                onClick={() => { setCertificateOpen(true); setCertificateIssued(false); }}
                className="mt-6 w-full rounded-xl bg-[#3B5030] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#3B5030] disabled:cursor-not-allowed disabled:bg-[#FBF6DC] disabled:text-[#3B5030]"
              >
                {missionComplete ? 'View City Hero rewards' : `Locked — complete ${3 - missionProgress} more`}
              </button>
              <p className="mt-3 text-xs text-[#3B5030]">{missionComplete ? 'Ready to claim.' : 'Complete one more report to unlock.'}</p>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ — mirrors the FAQPage JSON-LD for "/" */}
      <section aria-labelledby="home-faq" className="scroll-mt-24 mx-auto max-w-5xl px-5 pb-16">
        <h2 id="home-faq" className={sectionTitle}>Questions, answered</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {(seoConfig.publicRoutes.find((r) => r.path === '/')?.faq ?? []).map((f) => (
            <details key={f.q} className={`${card} group p-5`}>
              <summary className="cursor-pointer list-none font-semibold text-[#3B5030]">{f.q}</summary>
              <p className="mt-3 text-sm leading-relaxed text-[#3B5030]">{f.a}</p>
            </details>
          ))}
        </div>
        <p className="mt-8 text-sm text-[#3B5030]">
          BBMP website down?{' '}
          <Link to="/how-to-report-pothole-bengaluru" className="font-medium text-[#3B5030] underline underline-offset-4">
            Read the 60-second pothole reporting guide
          </Link>{' '}
          or see all{' '}
          <Link to="/helplines" className="font-medium text-[#3B5030] underline underline-offset-4">
            Bengaluru civic helplines
          </Link>
          .
        </p>
      </section>

      {/* Story video */}
      <button
        onClick={() => setPromoOpen(true)}
        aria-label="Watch the CivicEye story"
        title="Watch the CivicEye story"
        className={`fixed bottom-6 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-[#3B5030] font-semibold text-white shadow-lg transition hover:bg-[#3B5030] ${pastHero ? 'px-3 py-2 text-xs' : 'px-4 py-2.5 text-xs'}`}
      >
        {pastHero ? 'Story' : 'Watch the CivicEye story'}
      </button>

      {certificateOpen ? (
        <div role="dialog" aria-label="City Hero certificate" className="fixed inset-0 z-[95] grid place-items-center bg-[#3B5030]/70 p-5" onClick={() => setCertificateOpen(false)}>
          <div className="w-full max-w-2xl rounded-2xl bg-[#FFFFFF] p-6 shadow-2xl sm:p-10" onClick={(e) => e.stopPropagation()}>
            {!certificateIssued ? (
              <>
                <p className={eyebrow}>City Hero certificate</p>
                <h2 className="mt-3 text-3xl font-bold text-[#3B5030]">Tell us who helped the block.</h2>
                <p className="mt-3 text-sm text-[#3B5030]">Enter your name and neighbourhood to create your Street Guardian appreciation certificate.</p>
                <label className="mt-6 block text-xs font-semibold uppercase tracking-[.12em] text-[#3B5030]">
                  Your name
                  <input value={certificateName} onChange={(e) => setCertificateName(e.target.value)} className="input-base mt-2 w-full" placeholder="Your name" />
                </label>
                <label className="mt-4 block text-xs font-semibold uppercase tracking-[.12em] text-[#3B5030]">
                  Your place / ward
                  <input value={certificatePlace} onChange={(e) => setCertificatePlace(e.target.value)} className="input-base mt-2 w-full" placeholder="Example: Koramangala, Bengaluru" />
                </label>
                <button
                  disabled={!certificateName.trim() || !certificatePlace.trim()}
                  onClick={() => { setCertificateIssued(true); downloadCertificate(); }}
                  className={`${primaryBtn} mt-6 disabled:opacity-40`}
                >
                  Generate & download JPG
                </button>
              </>
            ) : (
              <div className="text-center">
                <p className={eyebrow}>CivicEye City Hero certificate</p>
                <h2 className="mt-4 text-4xl font-bold text-[#3B5030]">Street Guardian</h2>
                <p className="mt-6 text-2xl font-semibold text-[#3B5030]">{certificateName}</p>
                <p className="mt-3 text-sm text-[#3B5030]">is recognised for verified civic action in <strong className="text-[#3B5030]">{certificatePlace}</strong></p>
                {certificateImage ? <img src={certificateImage} alt="Generated CivicEye certificate" className="mx-auto mt-6 max-h-64 rounded-lg border border-[#6E8C57]/50 shadow-sm" /> : null}
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <a href={certificateImage || '#'} download={`CivicEye-Street-Guardian-${certificateName || 'Certificate'}.jpg`} className={primaryBtn}>Download JPG</a>
                  <a href={certificateImage || '#'} target="_blank" rel="noopener" className={secondaryBtn}>Open JPG</a>
                  <button onClick={downloadCertificate} className={secondaryBtn}>Regenerate</button>
                  <button onClick={() => { setCertificateIssued(false); setCertificateName(''); setCertificatePlace(''); }} className={secondaryBtn}>Create another</button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {promoOpen ? (
        <div role="dialog" aria-label="CivicEye story" className="fixed inset-0 z-[95] grid place-items-center bg-[#3B5030]/80 p-5" onClick={() => setPromoOpen(false)}>
          <div className="relative w-full max-w-5xl overflow-hidden rounded-2xl bg-[#3B5030] shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setPromoOpen(false)} aria-label="Close" className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-[#FFFFFF] text-xl font-semibold text-[#3B5030] shadow">×</button>
            <img src="/comic-assets/civiceye-talking-characters.gif" alt="Animated CivicEye awareness story" className="aspect-video w-full object-cover" />
            <div className="absolute bottom-6 left-6 rounded-xl bg-white/95 px-5 py-3 text-xl font-semibold text-[#3B5030] shadow sm:text-2xl">See it. Speak up.</div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
