'use client';

import { useShellCopy } from '../../shell/wo/hooks';
import './requests.css';

/** Mirrors the exact Food Requests final geometry (PageHeader + toolbar + split list/detail). */
export function RequestsSkeleton() {
  const { dir } = useShellCopy();
  return (
    <main className="tp-fr" dir={dir} aria-busy="true">
      <header className="tp-fr-skel-head">
        <div className="flex items-center gap-3">
          <span className="tp-skel size-9 rounded-xl" />
          <div className="grid gap-1.5">
            <span className="tp-skel h-6 w-40 rounded-md" />
            <span className="tp-skel h-3.5 w-64 rounded" />
          </div>
        </div>
        <div className="flex gap-2">
          <span className="tp-skel h-7 w-24 rounded-full" />
          <span className="tp-skel h-7 w-20 rounded-full" />
        </div>
      </header>

      <div className="tp-fr-card tp-fr-toolbar-skel">
        <div className="flex gap-3">
          <span className="tp-skel h-8 w-28 rounded-md" />
          <span className="tp-skel h-8 w-20 rounded-md" />
          <span className="tp-skel h-8 w-20 rounded-md" />
        </div>
        <span className="tp-skel h-9 w-64 rounded-lg" />
      </div>

      <div className="tp-fr-grid">
        <div className="tp-fr-card p-2">
          <div className="grid gap-2">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="tp-fr-skel-row">
                <span className="tp-skel size-9 rounded-full" />
                <div className="grid flex-1 gap-1.5">
                  <span className="tp-skel h-4 w-36 rounded" />
                  <span className="tp-skel h-3.5 w-48 rounded" />
                  <span className="tp-skel h-3 w-full max-w-[260px] rounded" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="tp-fr-detail-grid">
          <div className="tp-fr-card grid gap-4 p-5">
            <div className="flex items-center gap-3">
              <span className="tp-skel size-11 rounded-full" />
              <div className="grid gap-1.5">
                <span className="tp-skel h-5 w-44 rounded" />
                <span className="tp-skel h-3.5 w-28 rounded" />
              </div>
            </div>
            <span className="tp-skel h-12 w-full rounded-xl" />
            <span className="tp-skel h-24 w-full rounded-xl" />
            <div className="grid gap-2 sm:grid-cols-2">
              <span className="tp-skel h-16 rounded-xl" />
              <span className="tp-skel h-16 rounded-xl" />
            </div>
          </div>
          <div className="tp-fr-card grid gap-3 p-5">
            <span className="tp-skel h-4 w-28 rounded" />
            <span className="tp-skel h-10 w-full rounded-xl" />
            <span className="tp-skel h-10 w-full rounded-xl" />
            <span className="tp-skel h-10 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </main>
  );
}
