import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Award } from 'lucide-react';
import { heroProfile } from '@/services/civicService';
import type { HeroProfile } from '@/services/civicService';
import { PageHeader } from '@/components/civic/PageHeader';
import { ShareButtons } from '@/components/civic/ShareButtons';
import { categoryById } from '@/data/categories';
import type { CategoryId } from '@/types';

/** C14 — public City Hero profile (no email / account id exposed). */
export default function HeroProfilePage() {
  const { slug = '' } = useParams();
  const [hero, setHero] = useState<HeroProfile | null | undefined>(undefined);

  useEffect(() => {
    heroProfile(slug)
      .then(setHero)
      .catch(() => setHero(null));
  }, [slug]);

  if (hero === undefined) return <div className="section-pad pt-10"><div className="skeleton h-40 w-full rounded-2xl" /></div>;
  if (!hero)
    return (
      <div className="section-pad pb-20 pt-10">
        <PageHeader title="Hero not found">This profile is private or does not exist. <Link to="/heroes" className="underline">See all City Heroes</Link>.</PageHeader>
      </div>
    );

  const url = `${window.location.origin}/heroes/${hero.hero_slug}`;
  return (
    <div className="section-pad pb-20 pt-10">
      <PageHeader eyebrow="City Hero" title={hero.display_name} icon={<Award className="h-4 w-4" />}>
        {hero.bio ? <p>{hero.bio}</p> : null}
        <p className="mt-1 text-xs">Member since {new Date(hero.member_since).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</p>
      </PageHeader>
      <div className="grid grid-cols-3 gap-4">
        {[
          ['Fixed', hero.resolved],
          ['Verified', hero.verified],
          ['Reports', hero.reports],
        ].map(([l, n]) => (
          <div key={l as string} className="card p-4 text-center">
            <p className="text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">{n}</p>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{l}</p>
          </div>
        ))}
      </div>
      <div className="mt-6">
        <ShareButtons url={url} title={`${hero.display_name} is a CivicEye City Hero`} />
      </div>
      <h2 className="mt-10 text-lg font-extrabold text-slate-900 dark:text-white">Recent reports</h2>
      <ul className="mt-3 space-y-2">
        {hero.recent.map((r) => (
          <li key={r.id}>
            <Link to={`/report/${r.id}`} className="card flex items-center justify-between gap-3 p-4 text-sm hover:-translate-y-0.5">
              <span className="min-w-0">
                <span className="block truncate font-bold">{r.title}</span>
                <span className="text-xs text-slate-500">
                  {categoryById(r.category as CategoryId)?.label ?? r.category} · {new Date(r.created_at).toLocaleDateString('en-IN')}
                </span>
              </span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase dark:bg-white/10">{r.status}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
