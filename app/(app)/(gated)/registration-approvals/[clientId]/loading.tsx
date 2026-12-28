import { cookies } from 'next/headers';
import { OpeningReview } from '../../../../../components/po/approval-detail/ApprovalDetail';
import { getCachedActor } from '../../../../../lib/auth/actor';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n/index';
import buttonStyles from '../../../../../components/ui/Button.module.css';
import '../../../../../components/client-record/record.css';

function Pulse({ className }: { className: string }) {
  return (
    <div
      aria-hidden="true"
      className={`rec-c09-pulse rounded-md bg-fill-tertiary ${className}`}
    />
  );
}

export default async function Loading() {
  if ((await getCachedActor())?.role === 'platform_owner')
    return <OpeningReview />;
  const store = await cookies();
  const m = getMessages(parseLocale(store.get(LOCALE_COOKIE)?.value));
  return (
    <main className="mx-auto grid w-full min-w-0 max-w-[var(--content-width)] gap-5 px-4 pb-24 pt-6 md:px-5 md:py-8">
      <header className="grid gap-2">
        <Pulse className="h-4 w-28" />
        <div className="flex flex-wrap items-center gap-3">
          <Pulse className="h-9 w-64 max-w-full" />
          <Pulse className="h-6 w-20 rounded-full" />
        </div>
        <Pulse className="h-4 w-44" />
        <span className="sr-only">{m['registrationApproval.review']}</span>
      </header>
      <div
        role="status"
        aria-busy="true"
        className="grid min-w-0 max-w-[60rem] gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)]"
      >
        <span className={buttonStyles.srOnly}>
          {m['s93.ap.detail.loading']}
        </span>
        <div aria-hidden className="grid content-start gap-8">
          <div className="grid gap-3">
            <Pulse className="h-6 w-56" />
            <Pulse className="h-4 w-full max-w-[var(--readable-width)]" />
            <Pulse className="h-4 w-2/3 max-w-[var(--readable-width)]" />
          </div>
          <div className="grid gap-4">
            <Pulse className="h-6 w-44" />
            {[0, 1].map((i) => (
              <div key={i} className="flex gap-3">
                <Pulse className="size-6 rounded-full" />
                <div className="grid flex-1 gap-1.5">
                  <Pulse className="h-4 w-1/2" />
                  <Pulse className="h-3 w-2/3" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <aside aria-hidden className="grid content-start gap-3">
          <Pulse className="h-5 w-20" />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="grid gap-1.5 py-1">
              <Pulse className="h-3 w-20" />
              <Pulse className="h-4 w-36" />
            </div>
          ))}
        </aside>
      </div>
    </main>
  );
}
