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
import { MoneyWaiting } from '../../../../../components/money/draw/States';
import buttonStyles from '../../../../../components/ui/Button.module.css';

/** Payments loading: real header text, then stats / tabs / rows skeletons inside the persistent shell. */
export default async function Loading() {
  const store = await cookies();
  const m = getMessages(parseLocale(store.get(LOCALE_COOKIE)?.value));
  const actor = await requireActor();
  if (actor.role === 'workspace_owner') return <MoneyWaiting page="payments" />;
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
