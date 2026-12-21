'use client';

import { useShellCopy } from '../../shell/wo/hooks';
import './me.css';

/** Mirrors the exact My Work dashboard geometry (PageHeader + 4 KPI strip + bento analytics + points). */
export function MeSkeleton() {
  const { dir } = useShellCopy();
  return (
    <main className="tp-mw" dir={dir} aria-busy="true">
      <header className="tp-mw-skel-head">
        <div className="flex items-center gap-3">
          <span className="tp-skel size-9 rounded-xl" />
          <div className="grid gap-1.5">
            <span className="tp-skel h-6 w-32 rounded-md" />
            <span className="tp-skel h-3.5 w-64 rounded" />
          </div>
        </div>
        <span className="tp-skel h-9 w-48 rounded-xl" />
      </header>

      <div className="tp-mw-kpis">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="tp-mw-kpi grid gap-2.5">
            <span className="tp-skel h-3.5 w-24 rounded" />
            <span className="tp-skel h-8 w-16 rounded-md" />
            <span className="tp-skel h-2.5 w-full rounded-full" />
          </div>
        ))}
      </div>

      <div className="tp-mw-bento">
        <div className="tp-mw-card grid gap-4">
          <div className="flex items-center justify-between">
            <span className="tp-skel h-4 w-32 rounded" />
            <span className="tp-skel h-5 w-20 rounded-full" />
          </div>
          <span className="tp-skel h-9 w-44 rounded-md" />
          <div className="grid grid-cols-3 gap-2">
            <span className="tp-skel h-14 rounded-xl" />
            <span className="tp-skel h-14 rounded-xl" />
            <span className="tp-skel h-14 rounded-xl" />
          </div>
          <span className="tp-skel h-44 w-full rounded-xl" />
        </div>
        <div className="tp-mw-card grid gap-4">
          <div className="flex items-center justify-between">
            <span className="tp-skel h-4 w-40 rounded" />
            <span className="tp-skel h-5 w-16 rounded-full" />
          </div>
          <div className="grid grid-cols-4 gap-2">
            <span className="tp-skel h-12 rounded-lg" />
            <span className="tp-skel h-12 rounded-lg" />
            <span className="tp-skel h-12 rounded-lg" />
            <span className="tp-skel h-12 rounded-lg" />
          </div>
          <span className="tp-skel h-48 w-full rounded-xl" />
        </div>
      </div>

      <div className="tp-mw-points-row">
        <div className="tp-mw-card grid gap-3">
          <span className="tp-skel h-4 w-28 rounded" />
          <span className="tp-skel h-8 w-20 rounded-md" />
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <span key={i} className="tp-skel h-14 rounded-xl" />
            ))}
          </div>
        </div>
        <div className="tp-mw-card grid gap-2.5">
          <span className="tp-skel h-4 w-32 rounded" />
          {Array.from({ length: 4 }, (_, i) => (
            <span key={i} className="tp-skel h-4 w-full rounded" />
          ))}
        </div>
      </div>
    </main>
  );
}
