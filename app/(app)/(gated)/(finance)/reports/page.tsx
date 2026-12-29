import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { MoneyWaiting } from '../../../../../components/money/draw/States';
import {
  OwnerMoney,
  type MoneySearch,
} from '../../../../../components/money/OwnerMoney';
import { PermissionDenied } from '../../../../../components/shell/wo/states';
import { requireActor } from '../../../../../lib/auth/actor';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n/index';

/** A gym owner's Money. For the platform owner the layout draws the platform's Money instead. */
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<MoneySearch>;
}) {
  const actor = await requireActor();
  if (actor.role === 'platform_owner') return null;
  // This wall precedes workspace reads and every reporting RPC.
  if (actor.role !== 'workspace_owner') {
    const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
    return (
      <main
        className="mx-auto grid w-full max-w-5xl gap-4 px-4 pt-6 sm:px-6"
        lang={locale}
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
      >
        <PermissionDenied title={getMessages(locale)['reports.denied']} />
      </main>
    );
  }
  const query = await searchParams;
  if (query.drilldown !== undefined || actor.activeWorkspaceIds.length === 0)
    notFound();
  return (
    <Suspense fallback={<MoneyWaiting page="money" />}>
      <OwnerMoney actor={actor} query={query} page="money" />
    </Suspense>
  );
}
