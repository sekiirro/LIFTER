import { Skeleton } from '../ds/Skeleton';

/** Loading shape of the Exercise library inside the persistent shell: header, tabs, search row and rows (NAV-01/03). */
export function ExerciseLibrarySkeleton({
  title,
  status,
  variant = 'list',
  rows = 8,
}: {
  title: string;
  status: string;
  variant?: 'list' | 'detail' | 'form';
  rows?: number;
}) {
  return (
    <main className="mx-auto flex w-full max-w-[var(--content-width)] min-w-0 flex-col gap-5 px-4 py-6 md:px-5 md:py-8">
      <div role="status" aria-live="polite" className="sr-only">
        {status}
      </div>
      <header className="grid min-w-0 gap-1">
        <h1 className="m-0 text-title-1 text-label [overflow-wrap:anywhere]">
          {title}
        </h1>
        <div aria-hidden className="grid min-w-0 gap-1.5 pt-0.5">
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
      </header>
      <div aria-busy="true" aria-hidden className="grid min-w-0 gap-5">
        {variant === 'list' ? (
          <>
            <div className="flex min-w-0 flex-wrap gap-4 border-b border-[var(--separator)] pb-3">
              <Skeleton className="h-5 w-20 max-w-full" />
              <Skeleton className="h-5 w-20 max-w-full" />
            </div>
            <div className="flex min-w-0 flex-wrap items-end gap-3">
              <Skeleton className="h-[var(--control-lg)] min-w-0 flex-1 basis-56 max-w-full rounded-lg" />
              <Skeleton className="h-[var(--control-lg)] w-full rounded-lg sm:w-44" />
              <Skeleton className="h-[var(--control-lg)] w-full rounded-lg sm:w-44" />
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              {Array.from({ length: rows }).map((_, index) => (
                <div
                  key={index}
                  className="flex min-w-0 items-center gap-3 px-2 py-3.5"
                >
                  <Skeleton className="size-9 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-4 w-48 max-w-full" />
                    <Skeleton className="h-3.5 w-40 max-w-full" />
                  </div>
                  <Skeleton className="h-5 w-16 shrink-0 rounded-full" />
                </div>
              ))}
            </div>
          </>
        ) : variant === 'detail' ? (
          <div className="grid min-w-0 gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
            <Skeleton className="aspect-video w-full rounded-2xl" />
            <div className="grid min-w-0 content-start gap-4">
              <Skeleton className="h-8 w-3/4 max-w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-[var(--control-lg)] w-48 max-w-full rounded-lg" />
              <div className="grid min-w-0 gap-3 pt-3">
                {Array.from({ length: 5 }).map((_, index) => (
                  <div key={index} className="flex min-w-0 gap-4">
                    <Skeleton className="h-4 w-28 max-w-[40%]" />
                    <Skeleton className="h-4 w-40 max-w-[55%]" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid min-w-0 max-w-2xl gap-5">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="grid min-w-0 gap-2">
                <Skeleton className="h-4 w-32 max-w-full" />
                <Skeleton className="h-[var(--control-lg)] w-full rounded-lg" />
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
