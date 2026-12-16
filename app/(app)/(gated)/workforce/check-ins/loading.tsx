import { cookies } from 'next/headers';
import { requireActor } from '../../../../../lib/auth/actor';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n/index';
import { Skeleton } from '../../../../../components/ds/Skeleton';

/**
 * Check-ins loading: reserves the real review-queue geometry (header, filters, tabs, rows) inside the persistent shell.
 * role="status" stays outside aria-busy="true".
 */
export default async function Loading() {
  const store = await cookies();
  const m = getMessages(parseLocale(store.get(LOCALE_COOKIE)?.value));
  const actor = await requireActor();
  if (actor.role === 'workspace_owner')
    return (
      <main className="mx-auto grid w-full max-w-[1760px] min-w-0 gap-3 px-5 pt-3 pb-6">
        <div role="status" aria-live="polite" className="sr-only">
          {m['workforce.checkin.loading']}
        </div>
        <h1 className="m-0 text-title-2 font-bold text-label">
          {m['workforce.checkin.title']}
        </h1>
        <div
          aria-busy="true"
          data-testid="checkins-loading"
          className="grid gap-3"
        >
          <div aria-hidden className="grid gap-3 xl:grid-cols-3">
            {Array.from({ length: 3 }, (_, index) => (
              <Skeleton key={index} className="h-56 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-[26rem] rounded-xl" />
        </div>
      </main>
    );
  return (
    <main className="mx-auto flex w-full max-w-[var(--content-width)] min-w-0 flex-col gap-6 px-4 py-6 md:px-5 md:py-8">
      <div role="status" aria-live="polite" className="sr-only">
        {m['workforce.checkin.loading']}
      </div>
      <header className="grid min-w-0 gap-1">
        <h1 className="m-0 text-title-1 text-label">
          {m['workforce.checkin.title']}
        </h1>
        <p className="m-0 max-w-[var(--readable-width)] text-subheadline text-label-secondary">
          {m['s93.checkins.subtitle']}
        </p>
      </header>
      <div
        aria-busy="true"
        data-testid="checkins-loading"
        className="grid gap-4"
      >
        <div aria-hidden className="flex flex-wrap items-end gap-3">
          <Skeleton className="h-[var(--control-lg)] w-full max-w-60 rounded-full" />
          <Skeleton className="h-9 w-56 rounded-lg" />
        </div>
        <div aria-hidden className="flex gap-4 border-b border-separator pb-3">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-5 w-16" />
        </div>
        <div aria-hidden className="flex flex-col gap-1">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="flex flex-wrap items-start gap-3 px-2 py-3"
            >
              <Skeleton className="size-9 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-56 max-w-full" />
                <Skeleton className="h-3.5 w-72 max-w-full" />
                <Skeleton className="h-3.5 w-40 max-w-full" />
              </div>
              <Skeleton className="h-[var(--hit-min)] w-40 rounded-lg" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
