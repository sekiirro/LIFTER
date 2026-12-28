import { Wallet } from 'lucide-react';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { requireActor } from '../../../../../lib/auth/actor';
import { roleHasCapability } from '../../../../../lib/auth/capabilities';
import { createSessionClient } from '../../../../../lib/supabase/server';
import { ensureRequestedWorkspace } from '../../../../../lib/workspaces/switcher';
import {
  readWorkspacePaymentQueue,
  readWorkspacePaymentsLedgerPage,
} from '../../../../../lib/registration-approval/read';
import { PaymentsBoard } from '../../../../../components/payments-wo/PaymentsBoard';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n/index';
import { ActionButton } from '../../../../../components/client-record/ActionButton';
import { Alert } from '../../../../../components/ui/Alert';
import { Button } from '../../../../../components/ui/Button';
import { WorkspaceRouteSelect } from '../../../../../components/owner-operations/WorkspaceRouteSelect';
import { EmptyState } from '../../../../../components/ui/States';
import {
  PaymentQueue,
  type PaymentQueueFilter,
} from '../../../../../components/registration-approval/PaymentQueue';
import { PageHeader } from '../../../../../components/revenue/common';
import { isUuid } from '../../../../../lib/registration-links/validation';

const mainClass =
  'mx-auto flex w-full min-w-0 max-w-[72rem] flex-col gap-6 px-4 py-6 md:px-6 md:py-8';
const link =
  'inline-flex min-h-11 items-center text-subheadline font-medium text-[var(--tint-text)]';

/** Shared route-eligibility predicate for /revenue (AR-P13W-6; matches app/(app)/revenue/page.tsx). */
function canAccessRevenue(role: string | null | undefined): boolean {
  return role === 'workspace_owner';
}

const VALID_FILTERS = new Set<PaymentQueueFilter>([
  'all',
  'installment',
  'paid',
  'refunded',
  'notApproved',
]);

/** Payments: a workspace owner's ledger and the queue for Sales. Trainer is denied by FR-031. */
export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string | string[];
    cursor?: string | string[];
    status?: string | string[];
  }>;
}) {
  const actor = await requireActor();
  if (!actor.role || !roleHasCapability(actor.role, 'record_payment'))
    notFound();
  /* The layout draws Payments for the platform owner. */
  if (actor.role === 'platform_owner') return null;
  const canOpenRevenue = canAccessRevenue(actor.role);
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  const query = await searchParams;
  const requested = query.workspace;
  const workspaces = await loadWorkspaces(
    actor.activeWorkspaceIds,
    actor,
    requested,
  );
  const selected = requested;
  const main = (children: React.ReactNode, actions?: React.ReactNode) => (
    <main className={mainClass}>
      <PageHeader
        icon={<Wallet />}
        title={m['s93.pay.title']}
        subtitle={m['s93.pay.subtitle']}
        actions={
          <>
            {canOpenRevenue && (
              <Link
                className={link}
                href={`/revenue${typeof selected === 'string' ? `?workspace=${encodeURIComponent(selected)}` : ''}`}
              >
                {m['wo.revenue']}
              </Link>
            )}
            {actions}
          </>
        }
      />
      {children}
    </main>
  );
  if (!workspaces && actor.role === 'workspace_owner')
    throw new Error('payment_queue_unavailable');
  if (!workspaces)
    return main(
      <Alert tone="error" title={m['registrationApproval.unavailable']} />,
    );
  if (!workspaces.length)
    return main(<EmptyState title={m['registrationApproval.noWorkspace']} />);
  const workspaceId = requested ?? workspaces[0]!.id;
  if (
    typeof workspaceId !== 'string' ||
    !workspaces.some((workspace) => workspace.id === workspaceId)
  )
    notFound();
  const cursor = query.cursor;
  if (cursor !== undefined && (typeof cursor !== 'string' || !isUuid(cursor)))
    notFound();
  const initialFilter: PaymentQueueFilter =
    typeof query.status === 'string' &&
    VALID_FILTERS.has(query.status as PaymentQueueFilter)
      ? (query.status as PaymentQueueFilter)
      : 'all';
  // Workspace Owner: server-paginated ledger (<30 KiB initial RSC payload; F16 optimization).
  if (actor.role === 'workspace_owner') {
    const overdueOnly = query.status === 'overdue';
    const initialPage = await readWorkspacePaymentsLedgerPage({
      workspaceId,
      tab: initialFilter,
      quick: overdueOnly ? 'overdue' : null,
      page: 1,
      pageSize: 20,
    });
    if (!initialPage) throw new Error('payment_queue_unavailable');
    return (
      <PaymentsBoard
        key={`${workspaceId}:${overdueOnly}`}
        today={initialPage.today}
        rows={initialPage.rows}
        initialPage={initialPage}
        workspaces={workspaces}
        workspaceId={workspaceId}
        initialTab={initialFilter}
        overdueOnly={overdueOnly}
        locale={locale}
      />
    );
  }
  const result = await readWorkspacePaymentQueue({
    workspaceId,
    cursorId: cursor ?? null,
    status: initialFilter,
  });
  if (result.status !== 'ok')
    return main(
      <Alert
        tone="error"
        title={
          m[
            result.status === 'not_permitted'
              ? 'registrationApproval.notPermitted'
              : 'registrationApproval.unavailable'
          ]
        }
      />,
    );
  const items = result.items;
  const nextCursor = result.next_cursor;
  const firstPageParams = new URLSearchParams({ workspace: workspaceId });
  if (initialFilter !== 'all') firstPageParams.set('status', initialFilter);
  return main(
    <>
      <PaymentQueue
        items={items}
        totals={result.unpaid_totals}
        statusTotals={result.totals}
        workspaceId={workspaceId}
        messages={m}
        locale={locale}
        canOpenRevenue={canOpenRevenue}
        initialFilter={initialFilter}
      />
      {(cursor || nextCursor) && (
        <div className="flex flex-wrap items-center gap-3">
          {cursor && (
            <Link
              className={link}
              href={`/payments?${firstPageParams.toString()}`}
            >
              {m['s93.pay.firstPage']}
            </Link>
          )}
          {nextCursor && (
            <form method="get" className="flex flex-wrap items-center gap-3">
              <input type="hidden" name="workspace" value={workspaceId} />
              <input type="hidden" name="cursor" value={nextCursor} />
              <input
                type="hidden"
                name="status"
                data-payments-status-sync=""
                value={initialFilter === 'all' ? '' : initialFilter}
                disabled={initialFilter === 'all'}
              />
              <ActionButton type="submit" tone="gray">
                {m['registrationApproval.nextPage']}
              </ActionButton>
            </form>
          )}
        </div>
      )}
    </>,
    <form
      method="get"
      className="flex w-full flex-nowrap items-center gap-3 sm:w-auto [&>div]:min-w-0! [&>div]:flex-1 sm:[&>div]:min-w-[12rem]!"
    >
      <WorkspaceRouteSelect
        label={m['registrationApproval.workspace']}
        closeLabel={m['auth.close']}
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        workspaces={workspaces}
        defaultValue={workspaceId}
      />
      <Button type="submit" variant="secondary">
        {m['packages.select']}
      </Button>
    </form>,
  );
}

async function loadWorkspaces(
  ids: readonly string[],
  actor: Awaited<ReturnType<typeof requireActor>>,
  requested?: string | string[],
) {
  try {
    const client = await createSessionClient();
    if (!client) return null;
    const result = await client
      .from('workspaces')
      .select('id,name')
      .order('name')
      .in('id', [...ids]);
    if (result.error || !result.data) return null;
    return await ensureRequestedWorkspace(
      client,
      actor,
      result.data,
      requested,
    );
  } catch {
    return null;
  }
}
