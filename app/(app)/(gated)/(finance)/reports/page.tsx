import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { MoneyWaiting } from '../../../../../components/money/draw/States';
import {
  OwnerMoney,
  type MoneySearch,
} from '../../../../../components/money/OwnerMoney';
import { PermissionDenied } from '../../../../../components/shell/wo/states';
import { requireActor } from '../../../../../lib/auth/actor';

/** A gym owner's Money. For the platform owner the layout draws the platform's Money instead. */
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<MoneySearch>;
}) {
  const actor = await requireActor();
  if (actor.role === 'platform_owner') return null;
  // This wall precedes workspace reads and every reporting RPC.
  if (actor.role !== 'workspace_owner') return <PermissionDenied />;
  const query = await searchParams;
  if (query.drilldown !== undefined || actor.activeWorkspaceIds.length === 0)
    notFound();
  return (
    <Suspense fallback={<MoneyWaiting page="money" />}>
      <OwnerMoney actor={actor} query={query} page="money" />
    </Suspense>
  );
}
