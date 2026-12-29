import { ReceiptText } from 'lucide-react';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { requireActor } from '../../../../../../lib/auth/actor';
import { roleHasCapability } from '../../../../../../lib/auth/capabilities';
import { cachedSubscriptionPaymentStatus } from '../../../../../../lib/route-gate/cached-reads';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../../lib/design/preferences';
import { getMessages } from '../../../../../../lib/i18n/index';
import { Alert } from '../../../../../../components/ui/Alert';
import {
  PaymentHistory,
  type Obligation,
} from '../../../../../../components/registration-approval/PaymentHistory';
import { PageHeader } from '../../../../../../components/revenue/common';
import {
  PaymentSummary,
  type CommissionReadStatus,
} from '../../../../../../components/revenue/PaymentSummary';
import { subscriptionCommissionAction } from '../../../../registration-approvals/actions';
import { Bidi } from '../../../../../../components/ui/Bidi';

const mainClass =
  'mx-auto flex w-full min-w-0 max-w-[72rem] flex-col gap-6 px-4 py-6 md:px-6 md:py-8';
const link =
  'inline-flex min-h-11 items-center text-subheadline font-medium text-[var(--tint-text)]';

/** Payment detail: schedule summary, installment stepper and the append-only recording form (Platform Owner, Sales). */
export default async function PaymentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ subscriptionId: string }>;
  searchParams: Promise<{
    workspace?: string | string[];
    client?: string | string[];
  }>;
}) {
  const actor = await requireActor();
  if (!actor.role || !roleHasCapability(actor.role, 'record_payment'))
    notFound();
  const { subscriptionId } = await params;
  const query = await searchParams;
  if (typeof query.workspace !== 'string') notFound();
  // F03-001: a workspace the actor cannot act in is indistinguishable from an unknown payment.
  if (
    actor.role !== 'platform_owner' &&
    !actor.activeWorkspaceIds.includes(query.workspace)
  )
    notFound();
  /* A gym owner's plan opens over Payments. Old links, notices and bookmarks land on the same client. */
  if (actor.role === 'workspace_owner') {
    const open = new URLSearchParams({
      workspace: query.workspace,
      who: subscriptionId,
    });
    redirect(`/payments?${open}`);
  }
  if (typeof query.client !== 'string') notFound();
  const result = await cachedSubscriptionPaymentStatus(
    query.workspace,
    query.client,
    subscriptionId,
  );
  // F03-001: unknown or foreign payment ids answer HTTP 404 (no denial UI, no data).
  if (result.status === 'not_permitted') notFound();
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  const back = (
    <Link
      className={link}
      href={`/payments?workspace=${encodeURIComponent(query.workspace)}`}
    >
      {m['s93.pd.back']}
    </Link>
  );
  if (result.status !== 'ok')
    return (
      <main className={mainClass}>
        <PageHeader
          icon={<ReceiptText />}
          title={m['s93.pd.title']}
          actions={back}
        />
        <Alert
          tone="error"
          title={
            m[
              result.status === 'not_permitted'
                ? 'registrationApproval.notPermitted'
                : 'registrationApproval.unavailable'
            ]
          }
        />
      </main>
    );
  const canSeeCommission = actor.role === 'platform_owner';
  const commission = canSeeCommission
    ? await subscriptionCommissionAction({
        workspaceId: query.workspace,
        subscriptionId,
      })
    : null;
  const commissionData = commission as {
    status?: string;
    events?: never[];
  } | null;
  const commissionStatus: CommissionReadStatus = !canSeeCommission
    ? 'hidden'
    : commissionData?.status === 'ok' && Array.isArray(commissionData.events)
      ? 'ok'
      : commissionData?.status === 'not_permitted'
        ? 'not_permitted'
        : 'unavailable';
  const commissionEvents =
    commissionStatus === 'ok' && Array.isArray(commissionData?.events)
      ? commissionData.events
      : [];
  const selfHref = `/payments/${encodeURIComponent(subscriptionId)}?workspace=${encodeURIComponent(query.workspace)}&client=${encodeURIComponent(query.client)}`;
  const paymentContext = result as {
    obligations: (Obligation & { cancelled?: boolean })[];
    /** null: the account was deleted. */
    client_name: string | null;
    package_name: string;
  };
  const obligations = paymentContext.obligations.map((row) => ({
    ...row,
    canceled: row.cancelled ?? false,
  }));
  return (
    <main className={mainClass}>
      <PageHeader
        icon={<ReceiptText />}
        title={m['s93.pd.title']}
        actions={
          <>
            {back}
            {canSeeCommission && (
              <Link
                className={link}
                href={`/clients/${encodeURIComponent(query.client)}?workspace=${encodeURIComponent(query.workspace)}`}
              >
                {m['s93.pd.client']}
              </Link>
            )}
          </>
        }
      />
      <p className="m-0 text-subheadline text-label-secondary">
        <Bidi>{paymentContext.client_name ?? m['s93.pd.deletedClient']}</Bidi> ·{' '}
        <Bidi>{paymentContext.package_name}</Bidi>
      </p>
      <div className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)]">
        {obligations.length > 0 && (
          <section aria-labelledby="pd-summary" className="grid gap-1">
            <h2 id="pd-summary" className="m-0 text-headline text-label">
              {m['s93.pd.summary']}
            </h2>
            <PaymentSummary
              obligations={obligations}
              commissionEvents={
                commissionStatus === 'ok' ? commissionEvents : undefined
              }
              commissionStatus={commissionStatus}
              retryHref={selfHref}
              messages={m}
              locale={locale}
            />
          </section>
        )}
        <section
          aria-labelledby="pd-schedule"
          className="grid min-w-0 gap-3 lg:col-start-2"
        >
          <h2 id="pd-schedule" className="m-0 text-headline text-label">
            {m['s93.pd.schedule']}
          </h2>
          <PaymentHistory
            obligations={obligations}
            workspaceId={query.workspace}
            clientId={query.client}
            subscriptionId={subscriptionId}
            role={actor.role}
            /* Nothing new can be recorded for a deleted account. What is there can still be corrected. */
            allowRecord={paymentContext.client_name !== null}
            commissionEvents={commissionEvents}
            messages={m}
            locale={locale}
          />
        </section>
      </div>
    </main>
  );
}
