import { cookies } from 'next/headers';
import { LOCALE_COOKIE, parseLocale } from '../../../lib/design/preferences';
import { s91ShellAr } from '../../../lib/i18n/messages/s91-shell.ar';
import { s91ShellEn } from '../../../lib/i18n/messages/s91-shell.en';
import { Skeleton } from '../../ds/Skeleton';

/**
 * Compact rank-rail loading skeleton matching WoLeaderboardView and WoReviewView geometry
 * inside the canonical readable-width rail (SOL-P15W-11, NAV-03). Uses the approved reduced-motion
 * DS Skeleton primitive and never renders phantom toolbars or table actions.
 */
export async function LeaderboardSkeleton({ rows = 5 }: { rows?: number }) {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const label =
    locale === 'ar' ? s91ShellAr.loadingPage : s91ShellEn.loadingPage;

  return (
    <main
      style={{ maxWidth: 'var(--readable-width)' }}
      className="mx-auto flex w-full min-w-0 flex-col gap-6 px-4 py-6 md:px-6 md:py-8"
    >
      <span role="status" aria-live="polite" className="sr-only">
        {label}
      </span>
      <div aria-busy="true" className="flex min-w-0 flex-col gap-6">
        <div className="grid min-w-0 gap-2">
          <Skeleton className="h-7 w-48 max-w-full" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          {Array.from({ length: rows }, (_, index) => (
            <div
              key={index}
              className="flex min-w-0 items-center gap-3 px-2 py-2.5"
            >
              <Skeleton className="h-9 w-12 shrink-0 rounded-full" />
              <Skeleton
                className="h-5 flex-1 rounded-md"
                style={{ maxWidth: `${68 - (index % 3) * 12}%` }}
              />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
