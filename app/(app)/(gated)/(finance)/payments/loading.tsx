import { cookies } from 'next/headers';
import { requireActor } from '../../../../../lib/auth/actor';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n/index';
import {
  ListSkeleton,
  StatsSkeleton,
  ToolbarSkeleton,
} from '../../../../../components/ds/PageSkeleton';
import { Skeleton } from '../../../../../components/ds/Skeleton';
import board from '../../../../../components/payments-wo/board.module.css';
import buttonStyles from '../../../../../components/ui/Button.module.css';

/** Payments loading: real header text, then stats / tabs / rows skeletons inside the persistent shell. */
export default async function Loading() {
  const store = await cookies();
  const m = getMessages(parseLocale(store.get(LOCALE_COOKIE)?.value));
  const actor = await requireActor();
  // The owner board has its own geometry; reserve it so nothing jumps on arrival.
  if (actor.role === 'workspace_owner')
    return (
      <main className={board.page}>
        <div className={board.header}>
          <div className={board.heading}>
            <h1>{m['s93.pay.title']}</h1>
            <Skeleton className="mt-1 h-4 w-96 max-w-full" />
          </div>
          <Skeleton className="h-[42px] w-full max-w-[34rem] rounded-xl" />
        </div>
        <div role="status" aria-busy="true" className="grid gap-4">
          <span className={buttonStyles.srOnly}>
            {m['registrationApproval.loading']}
          </span>
          <div className={board.band} aria-hidden>
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className={board.zone}>
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-9 w-32" />
                <Skeleton className="h-20 w-full" />
              </div>
            ))}
          </div>
          <ToolbarSkeleton />
          <ListSkeleton rows={8} />
        </div>
      </main>
    );
  return (
    <main className="mx-auto flex w-full min-w-0 max-w-[72rem] flex-col gap-6 px-4 py-6 md:px-6 md:py-8">
      <h1 className="m-0 text-title-1 text-label">{m['s93.pay.title']}</h1>
      <div role="status" aria-busy="true" className="grid gap-6">
        <span className={buttonStyles.srOnly}>
          {m['registrationApproval.loading']}
        </span>
        <StatsSkeleton items={2} />
        <ToolbarSkeleton />
        <ListSkeleton rows={8} />
      </div>
    </main>
  );
}
