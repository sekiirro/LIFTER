'use client';

import { Skeleton } from '../../../../components/ds/Skeleton';
import { useShellCopy } from '../../../../components/shell/wo/hooks';

/**
 * D03-003: mirrors the settled Forms library (header, mode tabs, status tools + one card) with the
 * same container padding and gaps. Block heights are the measured settled heights per locale
 * (EN/AR text wraps differently) and breakpoint, so fallback and settled page differ by <= 8px
 * (evidence/UI-3/MEASURED.md). Synchronous client component: shows immediately, before the
 * generic `(gated)/loading.tsx` fallback (no cookie await).
 */
export default function Loading() {
  const { s, locale } = useShellCopy();
  const ar = locale === 'ar';
  return (
    <div className="mx-auto grid w-full max-w-[1200px] gap-5 px-4 pt-5 pb-12 md:px-8 md:pt-7 md:pb-14">
      <div role="status" aria-live="polite" className="sr-only">
        {s.loadingPage}
      </div>
      <div
        aria-hidden
        className={
          ar
            ? 'flex h-[214px] flex-col gap-3 overflow-hidden md:h-[57px] md:flex-row md:items-end md:justify-between'
            : 'flex h-[199px] flex-col gap-3 overflow-hidden md:h-[65px] md:flex-row md:items-end md:justify-between'
        }
      >
        <div className="grid gap-2">
          <Skeleton className="h-9 w-44" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <div className="grid gap-2.5 md:flex md:items-center">
          <Skeleton className="h-11 w-full rounded-full md:h-10 md:w-48" />
          <Skeleton className="h-11 w-full rounded-full md:h-10 md:w-36" />
        </div>
      </div>
      <Skeleton className="h-12 w-52 rounded-xl md:h-9" aria-hidden />
      <div
        aria-busy="true"
        className={
          ar
            ? 'grid h-[289px] grid-rows-[auto_1fr] gap-4 md:h-[198px]'
            : 'grid h-[270px] grid-rows-[auto_1fr] gap-4 md:h-[179px]'
        }
      >
        <Skeleton className="h-[88px] rounded-xl md:h-9" />
        <Skeleton className="rounded-2xl md:max-w-72" />
      </div>
    </div>
  );
}
