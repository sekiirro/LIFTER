import { cookies } from 'next/headers';
import { Skeleton } from '../../../../components/ds/Skeleton';
import { ListWaiting } from '../../../../components/po/clients/Waiting';
import { ClientsTableSkeleton } from '../../../../components/clients-table/ClientsTableSkeleton';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { clientsTableCopy } from '../../../../lib/client-directory/table-copy';

/** Persistent-shell loading state: real title + the real table structure as the C09 skeleton (no blank page). */
export default async function Loading() {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const others = (
    <main className="w-full min-w-0 space-y-4 px-4 pb-28 pt-4 sm:px-6 lg:px-8 lg:pb-14">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-title-1 font-bold text-label">
          {clientsTableCopy(locale).title}
        </h1>
        <Skeleton
          className="h-[var(--control-md)] w-28 rounded-lg"
          aria-hidden
        />
      </header>
      <ClientsTableSkeleton />
    </main>
  );
  return <ListWaiting others={others} />;
}
