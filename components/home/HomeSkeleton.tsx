import { Skeleton } from '../ds/Skeleton';
import './home.css';

/**
 * Mirrors the settled Home layout so nothing shifts when data arrives (P03-13).
 * Payment rows use C09's extracted 2s cubic-bezier(0.4, 0, 0.6, 1) opacity pulse
 * on cell-aligned placeholders (P03-05). Server-renderable.
 */
const card = 'home-dashboard-card';

export function HomeSkeleton({ label }: { label: string }) {
  return (
    <main
      role="status"
      aria-busy="true"
      aria-label={label}
      className="@container mx-auto w-full min-w-0 max-w-7xl space-y-6 px-[var(--margin-page)] pb-28 pt-5 lg:pb-14 lg:pt-7"
    >
      <span className="sr-only">{label}</span>
      <div aria-hidden className="space-y-1.5">
        <Skeleton className="h-[var(--type-title-1-leading)] w-56" />
        <Skeleton className="h-[var(--type-subheadline-leading)] w-40" />
      </div>
      <div aria-hidden className="home-kpi-grid grid gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`${card} min-h-36 space-y-3`}>
            <Skeleton className="h-[var(--type-footnote-leading)] w-24" />
            <Skeleton className="h-[var(--type-title-2-leading)] w-32" />
            <Skeleton className="h-[var(--type-caption-1-leading)] w-20" />
          </div>
        ))}
      </div>
      <div
        aria-hidden
        className="grid grid-cols-1 gap-6 @2xl:grid-cols-[minmax(0,2fr)_minmax(15rem,1fr)]"
      >
        <div className={`${card} space-y-3`}>
          <Skeleton className="h-[var(--type-headline-leading)] w-36" />
          <div className="flex h-56 items-end gap-2 pt-6">
            {[40, 65, 50, 80, 55, 90, 45, 70, 60, 85, 50, 75].map((h, i) => (
              <div
                key={i}
                className="flex h-full min-w-0 flex-1 items-end justify-center"
              >
                <Skeleton
                  className="w-full max-w-10 rounded-t-[var(--radius-xs)]"
                  style={{ height: `${h}%` }}
                />
              </div>
            ))}
          </div>
        </div>
        <div className={`${card} flex flex-col items-center gap-4`}>
          <Skeleton className="h-[var(--type-headline-leading)] w-28 self-start" />
          <Skeleton className="size-56 rounded-full" />
          <Skeleton className="h-[var(--row-min)] w-full" />
        </div>
      </div>
      <div aria-hidden className="grid grid-cols-1 gap-6 @xl:grid-cols-2">
        {[0, 1].map((col) => (
          <div key={col} className={`${card} space-y-3`}>
            <Skeleton className="h-[var(--type-headline-leading)] w-40" />
            {[0, 1, 2, 3, 4].map((r) => (
              <Skeleton key={r} className="h-[var(--row-min)] w-full" />
            ))}
          </div>
        ))}
      </div>
      {/* Payments table skeleton: C09 extracted 2s cubic-bezier(0.4,0,0.6,1) opacity pulse on cell-aligned placeholders */}
      <div aria-hidden className={`${card} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Skeleton className="h-[var(--type-headline-leading)] w-28" />
          <Skeleton className="h-[var(--control-lg)] w-64 max-w-full rounded-[var(--radius-lg)]" />
        </div>
        <div className="space-y-2" data-skeleton-motion="c09">
          {[0, 1, 2, 3, 4].map((r) => (
            <div
              key={r}
              className="grid min-h-[var(--hit-min)] grid-cols-[2.75rem_minmax(0,1fr)_5.5rem] items-center gap-2 @2xl:grid-cols-[2.75rem_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_6rem]"
            >
              <div className="flex items-center justify-center">
                <div className="home-c09-pulse size-4 rounded-[var(--radius-xs)] bg-fill-tertiary" />
              </div>
              <div className="space-y-1.5">
                <div className="home-c09-pulse h-4 w-3/4 rounded-[var(--radius-sm)] bg-fill-tertiary" />
                <div className="home-c09-pulse h-3 w-1/2 rounded-[var(--radius-sm)] bg-fill-tertiary @2xl:hidden" />
              </div>
              <div className="space-y-1.5">
                <div className="home-c09-pulse h-4 w-20 rounded-[var(--radius-sm)] bg-fill-tertiary" />
                <div className="home-c09-pulse h-3 w-14 rounded-[var(--radius-sm)] bg-fill-tertiary @2xl:hidden" />
              </div>
              <div className="home-c09-pulse hidden h-4 w-20 rounded-[var(--radius-sm)] bg-fill-tertiary @2xl:block" />
              <div className="home-c09-pulse hidden h-4 w-16 rounded-[var(--radius-sm)] bg-fill-tertiary @2xl:block" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
