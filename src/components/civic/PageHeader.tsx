import type { ReactNode } from 'react';

export function PageHeader({ eyebrow, title, children, icon }: { eyebrow?: string; title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <header className="mb-8">
      {eyebrow ? (
        <p className="flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-primary-600 dark:text-primary-400">
          {icon}
          {eyebrow}
        </p>
      ) : null}
      <h1 className="heading-xl mt-2">{title}</h1>
      {children ? <div className="mt-3 max-w-3xl text-sm text-slate-500 dark:text-slate-400 sm:text-base">{children}</div> : null}
    </header>
  );
}
