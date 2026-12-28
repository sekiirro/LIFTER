import { cookies } from 'next/headers';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../../lib/design/preferences';
import { getMessages } from '../../../../../../lib/i18n/index';
import {
  ListSkeleton,
  StatsSkeleton,
} from '../../../../../../components/ds/PageSkeleton';
import buttonStyles from '../../../../../../components/ui/Button.module.css';

/** Payment detail loading: real title, then summary and schedule skeletons. */
export default async function Loading() {
  const store = await cookies();
  const m = getMessages(parseLocale(store.get(LOCALE_COOKIE)?.value));
  return (
    <main className="mx-auto flex w-full min-w-0 max-w-[72rem] flex-col gap-6 px-4 py-6 md:px-6 md:py-8">
      <h1 className="m-0 text-title-1 text-label">{m['s93.pd.title']}</h1>
      <div
        role="status"
        aria-busy="true"
        className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)]"
      >
        <span className={buttonStyles.srOnly}>
          {m['registrationApproval.loading']}
        </span>
        <StatsSkeleton items={2} />
        <ListSkeleton rows={4} />
      </div>
    </main>
  );
}
