import { Skeleton } from '../ds/Skeleton';

/*
 * Loading skeleton for the WO pricing plan (S91 P12). Shares the exact frame, canonical tokens,
 * header-to-controls rhythm, and container query breakpoints with OwnerPackages + PricingPlans
 * so loading-to-resolved geometry stays stable across tablet and desktop boundaries.
 * Animation = DS pulse; static under prefers-reduced-motion. Server-renderable.
 */
export function PricingSkeleton({ label }: { label: string }) {
  return (
    <main className="mx-auto w-full min-w-0 max-w-[var(--content-width)] px-4 py-6 md:px-5 md:py-8">
      <div role="status" aria-live="polite" className="sr-only">
        {label}
      </div>
      <div aria-busy="true">
        <div
          className="mx-auto mb-4 flex max-w-[var(--readable-width)] flex-col items-center gap-2"
          aria-hidden
        >
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-full max-w-xs" />
        </div>
        <div className="flex flex-col items-center gap-4" aria-hidden>
          <div className="flex items-center gap-3">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-[var(--toggle-height)] w-[var(--toggle-width)] rounded-full" />
            <Skeleton className="h-4 w-24" />
          </div>
          <Skeleton className="h-5 w-36" />
          <div className="@container w-full">
            <div className="mx-auto grid w-full gap-4 pt-3 @2xl:max-w-3xl @2xl:grid-cols-2">
              {[0, 1].map((index) => (
                <div
                  key={index}
                  className="flex flex-col items-center gap-4 rounded-2xl border border-separator-opaque bg-grouped-secondary p-6"
                >
                  <Skeleton className="h-5 w-20" />
                  <Skeleton className="h-9 w-36" />
                  <Skeleton className="h-3 w-28" />
                  <div className="mt-2 flex w-full flex-col gap-2">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-5/6" />
                    <Skeleton className="h-4 w-4/6" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
