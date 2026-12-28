import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { requireActor } from '../../../../../lib/auth/actor';
import { roleHasCapability } from '../../../../../lib/auth/capabilities';
import {
  readRegistrationApprovalPaymentContext,
  readSubscriptionCommission,
} from '../../../../../lib/registration-approval/read';
import {
  cachedRegistrationApprovalReview,
  cachedWorkspaceExists,
} from '../../../../../lib/route-gate/cached-reads';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n/index';
import { isUuid } from '../../../../../lib/registration-links/validation';
import { devWorstCaseItems } from '../../../../../lib/registration-approval/dev-worst-case';
import { QUEUE_TABS } from '../../../../../lib/registration-approval/queue-model';
import { LiveReview } from '../../../../../components/po/approval-detail/LiveReview';
import { readReview } from '../../../../../lib/platform-owner/registration-approvals.server';
import { ApprovalReview } from '../../../../../components/registration-approval/ApprovalReview';
import { RegistrationReviewDialog } from '../../../../../components/registration-approval/RegistrationReviewDialog';

export default async function RegistrationApprovalReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string }>;
  searchParams: Promise<{
    workspace?: string | string[];
    tab?: string | string[];
    cursor?: string | string[];
    trail?: string | string[];
    modal?: string | string[];
  }>;
}) {
  const actor = await requireActor();
  if (
    !actor.role ||
    !roleHasCapability(actor.role, 'approve_registration') ||
    (actor.role !== 'platform_owner' && actor.role !== 'workspace_owner')
  )
    notFound();
  const { clientId } = await params;
  const query = await searchParams;
  const modalMode = query.modal === '1';
  const workspace = query.workspace;
  if (typeof workspace !== 'string' || !isUuid(clientId)) notFound();
  if (
    (actor.role !== 'platform_owner' &&
      !actor.activeWorkspaceIds.includes(workspace)) ||
    !(await cachedWorkspaceExists(workspace))
  )
    notFound();
  // The Platform Owner's own page. What follows is the Workspace Owner's.
  if (actor.role === 'platform_owner') {
    const story = await readReview(workspace, clientId);
    if (story === 'missing') notFound();
    return (
      <LiveReview
        key={workspace}
        who={actor.userId}
        ws={workspace}
        story={story}
      />
    );
  }
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  const backParams = new URLSearchParams({ workspace });
  if (
    typeof query.tab === 'string' &&
    (QUEUE_TABS as readonly string[]).includes(query.tab) &&
    query.tab !== 'pending'
  ) {
    backParams.set('tab', query.tab);
  }
  if (typeof query.cursor === 'string' && isUuid(query.cursor)) {
    backParams.set('cursor', query.cursor);
    if (typeof query.trail === 'string' && query.trail.length > 0) {
      const parts = query.trail.split(',');
      if (parts.length <= 50 && parts.every((id) => isUuid(id))) {
        backParams.set('trail', query.trail);
      }
    }
  }
  backParams.set('focus', clientId);
  const back = `/registration-approvals?${backParams.toString()}`;
  const frame = (children: React.ReactNode) => (
    <main className="mx-auto grid w-full min-w-0 max-w-[var(--content-width)] gap-5 px-4 pb-24 pt-6 md:px-5 md:py-8">
      {children}
    </main>
  );

  // Dev-only read-only worst-case preview for synthetic QA fixtures (never active in production).
  if (process.env.NODE_ENV !== 'production') {
    const worst = devWorstCaseItems().find((w) => w.client_id === clientId);
    if (worst) {
      return frame(
        <ApprovalReview
          item={{
            ...worst,
            installments: [
              {
                seq: 1,
                amount_minor: worst.price_minor,
                currency: worst.currency,
                issued_day_offset: 0,
              },
            ],
          }}
          workspaceId={workspace}
          role={actor.role}
          messages={m}
          locale={locale}
          backHref={back}
          readOnlyPreview
        />,
      );
    }
  }

  const result = await cachedRegistrationApprovalReview(workspace, clientId);
  if (result.status === 'not_permitted') notFound();
  if (result.status === 'unavailable' && actor.role === 'workspace_owner')
    throw new Error('registration_review_unavailable');
  if (result.status !== 'ok')
    return frame(
      <>
        <h1 className="m-0 text-title-1 font-bold text-label">
          {m['registrationApproval.review']}
        </h1>
        <p
          role="alert"
          className="m-0 rounded-xl continuous bg-red-tinted px-4 py-3 text-subheadline text-red-text"
        >
          {m['registrationApproval.unavailable']}
        </p>
      </>,
    );
  const reviewItem = (
    result as { item: { approval_state?: string; name: string } }
  ).item;
  const paymentContext =
    reviewItem.approval_state === 'approved'
      ? await readRegistrationApprovalPaymentContext({
          workspaceId: workspace,
          clientId,
        })
      : null;
  const paymentContextOk = paymentContext as {
    status: string;
    subscriptionId?: string;
    obligations?: unknown[];
  } | null;
  const commissionResult =
    paymentContextOk?.status === 'ok'
      ? await readSubscriptionCommission({
          workspaceId: workspace,
          subscriptionId: paymentContextOk.subscriptionId!,
        })
      : null;
  const commissionContext = commissionResult as {
    status: string;
    events?: unknown[];
  } | null;
  const paymentContextStatus:
    'ok' | 'unavailable' | 'not_permitted' | 'not_applicable' =
    reviewItem.approval_state !== 'approved'
      ? 'not_applicable'
      : paymentContextOk?.status === 'ok'
        ? 'ok'
        : paymentContextOk?.status === 'not_permitted'
          ? 'not_permitted'
          : 'unavailable';
  const review = (
    <ApprovalReview
      item={(result as { item: never }).item}
      workspaceId={workspace}
      role={actor.role}
      messages={m}
      locale={locale}
      backHref={back}
      paymentContextStatus={paymentContextStatus}
      paymentContext={
        paymentContextOk?.status === 'ok'
          ? {
              subscriptionId: paymentContextOk.subscriptionId!,
              obligations: paymentContextOk.obligations as never[],
              commissionEvents:
                commissionContext?.status === 'ok'
                  ? (commissionContext.events as never[])
                  : [],
            }
          : null
      }
      modalMode={modalMode}
    />
  );
  return modalMode ? (
    <RegistrationReviewDialog title={reviewItem.name} locale={locale}>
      {review}
    </RegistrationReviewDialog>
  ) : (
    frame(review)
  );
}
