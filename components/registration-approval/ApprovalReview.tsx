'use client';

/*
 * P09W full-page review (FR-021): header (name, status, package), details list (C53), decision panel (first payment amount
 * read-only, C27 date, C06 confirmation, C41 submit, C34 reject) and the installment schedule (C54, PaymentHistory).
 * Actions, request keys and permissions are unchanged; only PO/WO reach this page (Sales records later installments from
 * /payments/[subscriptionId], which renders the same schedule).
 */
import {
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import type { Role } from '../../lib/auth/capabilities';
import type { Messages } from '../../lib/i18n';
import {
  approveRegistrationAction,
  reconsiderRegistrationAction,
  rejectRegistrationAction,
} from '../../app/(app)/registration-approvals/actions';
import { Bidi } from '../ui/Bidi';
import { Button } from '../ds/Button';
import { KeyValueList } from '../ui/KeyValueList';
import { AlertConfirm } from '../client-record/AlertConfirm';
import { RecordDatePicker } from '../client-record/RecordDatePicker';
import { StatusBadge } from './StatusBadge';
import { PaymentConfirmation } from './PaymentConfirmation';
import { PaymentHistory } from './PaymentHistory';
import { invalidatePriorities } from '../../lib/priorities/invalidate';
import { createApprovalRequestKeyStore } from './approval-request-keys';
import {
  cairoTodayDate,
  dateToIso,
  isoToDate,
} from '../../lib/registration-approval/cairo-date';
import { fill } from '../../lib/registration-approval/queue-model';
import { registrationApprovalNoticeKey } from '../../lib/registration-approval/results';
import type { Locale } from '../../lib/design/preferences';
import { formatMinorUnits } from '../../lib/packages/money';

const subscribeToHydration = () => () => {};
const getHydratedSnapshot = () => true;
const getServerHydrationSnapshot = () => false;

type Item = {
  client_id: string;
  name: string;
  signup_time: string;
  approval_state: string;
  offer_version_label: string;
  price_minor: string;
  currency: string;
  installments: {
    seq: number;
    amount_minor: string;
    currency: string;
    issued_day_offset: number | null;
  }[];
};
type PaymentContext = {
  subscriptionId: string;
  obligations: {
    obligation_id: string;
    seq: number;
    amount_minor: string;
    currency: string;
    due_on: string | null;
    paid: boolean;
    collected_on: string | null;
    revision: number;
    tail_event_id: string | null;
    kind: string | null;
    activation_eligible: boolean;
  }[];
  commissionEvents: {
    installment_seq: number;
    commission_minor: string;
    rate_bp: number;
    kind: string;
  }[];
};
type CorrectionContext = {
  subscriptionId: string | null;
  corrections: {
    seq: number;
    obligationId: string;
    revision: number;
    tailEventId: string;
  }[];
};

export type ReviewResult = {
  action: 'approve' | 'reject' | 'reconsider';
  status:
    | 'ok'
    | 'stale_state'
    | 'key_conflict'
    | 'capacity_reached'
    | 'missing_intake'
    | 'invalid_translation'
    | 'not_permitted'
    | 'failed'
    | 'uncertain';
};

export function ApprovalReview({
  item,
  workspaceId,
  role,
  messages,
  correctionContext = null,
  paymentContext = null,
  paymentContextStatus = 'not_applicable',
  locale = 'en',
  onResult,
  backHref,
  readOnlyPreview = false,
  modalMode = false,
}: {
  item: Item;
  workspaceId: string;
  role: Role;
  messages: Messages;
  correctionContext?: CorrectionContext | null;
  paymentContext?: PaymentContext | null;
  paymentContextStatus?:
    'ok' | 'unavailable' | 'not_permitted' | 'not_applicable';
  locale?: Locale;
  onResult?: (result: ReviewResult, item: Item) => void;
  /** Queue URL for the back link. */
  backHref?: string;
  /** Dev-only synthetic preview disables live mutations (SW-14). */
  readOnlyPreview?: boolean;
  modalMode?: boolean;
}) {
  const firstInstallment = item.installments[0];
  const amountDue = firstInstallment?.amount_minor ?? item.price_minor;
  const currencyDue = firstInstallment?.currency ?? item.currency;
  const [resolvedState, setResolvedState] = useState(item.approval_state);
  const [notice, setNotice] = useState('');
  const [successNotice, setSuccessNotice] = useState('');
  const [dateError, setDateError] = useState('');
  const [paymentDate, setPaymentDate] = useState('');
  const [pending, setPending] = useState(false);
  const [confirmingReject, setConfirmingReject] = useState(false);
  const dateTriggerRef = useRef<HTMLButtonElement>(null);
  const rejectTriggerRef = useRef<HTMLButtonElement>(null);
  const maxDate = useMemo(() => cairoTodayDate(), []);

  const hydrated = useSyncExternalStore(
    subscribeToHydration,
    getHydratedSnapshot,
    getServerHydrationSnapshot,
  );
  const requestKey = useRef(createApprovalRequestKeyStore()).current;
  const owner = role === 'platform_owner';
  const westernDigits = locale === 'ar';
  const canApprove = !readOnlyPreview && resolvedState === 'pending-approval';
  const canReconsider =
    !readOnlyPreview && resolvedState === 'rejected' && owner;
  const canDecide = canApprove || canReconsider;

  const run = async (action: 'approve' | 'reject' | 'reconsider') => {
    setPending(true);
    setDateError('');
    setNotice('');
    let status: ReviewResult['status'] = 'failed';
    try {
      const key = requestKey(
        action,
        action === 'reject' ? undefined : paymentDate,
      );
      const input = {
        workspaceId,
        clientId: item.client_id,
        requestKey: key,
        expectedAmountMinor: amountDue,
        currency: currencyDue,
        collectedOn: paymentDate,
        paymentConfirmed: true,
      };
      const result =
        action === 'approve'
          ? await approveRegistrationAction(input)
          : action === 'reconsider'
            ? await reconsiderRegistrationAction(input)
            : await rejectRegistrationAction({
                workspaceId,
                clientId: item.client_id,
                requestKey: key,
                reasonCode: 'registration_rejected',
              });
      if (result.status === 'ok') {
        status = 'ok';
        setNotice('');
        setResolvedState(action === 'reject' ? 'rejected' : 'approved');
        setSuccessNotice(
          action === 'reject'
            ? messages['registrationApproval.rejectSuccess']
            : messages['s93.apw.decision.approvedSuccess'],
        );
        invalidatePriorities(workspaceId);
      } else if (result.status === 'stale_state') {
        status = 'stale_state';
        setNotice(messages['registrationApproval.stale']);
      } else if (result.status === 'key_conflict') {
        status = 'key_conflict';
        setNotice(messages['registrationApproval.keyConflict']);
      } else if (result.status === 'capacity_reached') {
        status = 'capacity_reached';
        setNotice(messages['registrationApproval.capacityReached']);
      } else if (
        result.status === 'missing_intake' ||
        result.status === 'invalid_translation' ||
        result.status === 'not_permitted'
      ) {
        status = result.status;
        setNotice(messages[registrationApprovalNoticeKey(result.status)]);
      } else setNotice(messages['registrationApproval.unavailable']);
    } catch {
      status = 'uncertain';
      setNotice(messages['registrationApproval.uncertain']);
    } finally {
      setPending(false);
    }
    onResult?.({ action, status }, item);
  };

  const handleConfirmAttempt = (
    action: 'approve' | 'reconsider',
    confirmed: boolean,
  ) => {
    if (confirmed && paymentDate) {
      void run(action);
    } else {
      setDateError(messages['registrationApproval.paymentDateHint']);
      dateTriggerRef.current?.focus();
    }
  };

  const dateErrId = `pay-err-${item.client_id}`;
  const dateHintId = `pay-hint-${item.client_id}`;

  const details: { label: ReactNode; value: ReactNode }[] = [
    {
      label: messages['registrationApproval.offer'],
      value: <Bidi>{item.offer_version_label}</Bidi>,
    },
    {
      label: messages['s93.ap.detail.packagePrice'],
      value: (
        <span className="tabular-nums">
          <Bidi>
            {formatMinorUnits(
              item.price_minor,
              item.currency,
              locale,
              westernDigits,
            )}
          </Bidi>
        </span>
      ),
    },
    {
      label: messages['s93.ap.detail.installments'],
      value: <Bidi>{item.installments.length}</Bidi>,
    },
    {
      label: messages['registrationApproval.signupTime'],
      value: <Bidi>{signup(item.signup_time, locale)}</Bidi>,
    },
  ];

  const decisionTitle = canApprove
    ? messages['s93.apw.decision.pending']
    : canReconsider
      ? messages['s93.ap.detail.reconsiderHeading']
      : resolvedState === 'rejected'
        ? messages['s93.apw.decision.rejected']
        : messages['s93.apw.decision.approved'];
  const decisionBody = canApprove
    ? messages['s93.apw.decision.pendingBody']
    : canReconsider
      ? messages['s93.apw.decision.rejectedBody']
      : resolvedState === 'rejected'
        ? messages['s93.apw.decision.rejectedStaff']
        : messages['s93.apw.decision.approvedBody'];
  const confirmation = canDecide ? (
    <PaymentConfirmation
      amountMinor={amountDue}
      currency={currencyDue}
      locale={locale}
      westernDigits={westernDigits}
      requestKey=""
      showAmount={false}
      pending={pending}
      submitLabel={
        canReconsider ? messages['registrationApproval.reconsider'] : undefined
      }
      onConfirm={(confirmed) =>
        handleConfirmAttempt(
          canReconsider ? 'reconsider' : 'approve',
          confirmed,
        )
      }
      messages={messages}
      secondary={
        canApprove ? (
          <Button
            ref={rejectTriggerRef}
            variant="tinted"
            size="lg"
            destructive
            disabled={pending}
            onClick={() => setConfirmingReject(true)}
          >
            {messages['registrationApproval.reject']}
          </Button>
        ) : undefined
      }
    />
  ) : null;

  return (
    <section
      className={
        modalMode
          ? '@container flex h-full min-h-0 flex-col gap-4'
          : '@container grid gap-6'
      }
      data-confirmation-required="true"
      data-testid="approval-review"
      data-hydrated={hydrated ? 'true' : 'false'}
    >
      {!modalMode && (
        <header className="grid gap-2">
          {backHref && (
            <Link
              href={backHref}
              className="inline-flex min-h-[var(--hit-min)] items-center gap-1 justify-self-start text-subheadline text-[var(--tint-text)] underline-offset-4 hover:underline"
            >
              <ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden />
              {messages['wo.needsApproval']}
            </Link>
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="m-0 min-w-0 break-words text-title-1 font-bold text-label">
              <Bidi>{item.name}</Bidi>
            </h1>
            <StatusBadge status={resolvedState} messages={messages} size="md" />
          </div>
        </header>
      )}
      {modalMode && (
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status={resolvedState} messages={messages} size="md" />
          <span className="text-subheadline text-label-secondary">
            <Bidi>{item.offer_version_label}</Bidi>
          </span>
        </div>
      )}

      {successNotice && (
        <p
          role="status"
          aria-live="polite"
          className="m-0 max-w-[60rem] rounded-xl continuous bg-green-tinted px-4 py-3 text-subheadline font-medium text-green-text"
        >
          {successNotice}
        </p>
      )}

      <div
        className={
          modalMode
            ? 'grid min-h-0 min-w-0 flex-1 gap-x-8 gap-y-6 overflow-y-auto overscroll-contain @3xl:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)]'
            : 'grid min-w-0 max-w-[60rem] gap-x-10 gap-y-8 @3xl:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)]'
        }
      >
        <div className="grid min-w-0 content-start gap-8">
          <section aria-labelledby="decision-heading" className="grid gap-4">
            <div className="grid gap-1">
              <h2
                id="decision-heading"
                className="m-0 text-title-3 font-semibold text-label"
              >
                {decisionTitle}
              </h2>
              <p
                data-reason-code={
                  resolvedState === 'rejected'
                    ? 'registration_rejected'
                    : undefined
                }
                className="m-0 max-w-[var(--readable-width)] text-subheadline text-label-secondary"
              >
                {decisionBody}
              </p>
            </div>
            {canDecide && (
              <div
                className={
                  modalMode
                    ? 'grid w-full max-w-none gap-5'
                    : 'grid max-w-[var(--readable-width)] gap-5'
                }
              >
                <div className="grid gap-0.5">
                  <span className="text-footnote font-medium text-label-secondary">
                    {messages['s93.apw.firstPayment']}
                  </span>
                  <output
                    dir="auto"
                    className="inline-flex min-h-[var(--control-md)] min-w-0 items-center text-title-3 font-semibold tabular-nums text-label"
                  >
                    <bdi dir="ltr">
                      {formatMinorUnits(
                        amountDue,
                        currencyDue,
                        locale,
                        westernDigits,
                      )}
                    </bdi>
                  </output>
                </div>
                <div className="grid gap-1">
                  <label
                    htmlFor={`pay-date-${item.client_id}`}
                    className="text-footnote font-medium text-label-secondary"
                  >
                    {messages['registrationApproval.paymentDate']}
                  </label>
                  {dateError ? (
                    <p
                      id={dateErrId}
                      role="alert"
                      className="m-0 text-caption-1 font-medium text-red-text"
                    >
                      {dateError}
                    </p>
                  ) : (
                    <span
                      id={dateHintId}
                      className="text-caption-1 font-normal text-label-secondary"
                    >
                      {messages['registrationApproval.paymentDateHint']}
                    </span>
                  )}
                  <RecordDatePicker
                    id={`pay-date-${item.client_id}`}
                    triggerRef={dateTriggerRef}
                    value={isoToDate(paymentDate)}
                    onChange={(d) => {
                      setPaymentDate(dateToIso(d));
                      setDateError('');
                      setNotice('');
                    }}
                    max={maxDate}
                    locale={locale}
                    label={messages['registrationApproval.paymentDate']}
                    placeholder={messages['s93.ap.date.placeholder']}
                    prevMonthLabel={messages['s93.ap.date.prevMonth']}
                    nextMonthLabel={messages['s93.ap.date.nextMonth']}
                    aria-invalid={Boolean(dateError)}
                    aria-describedby={dateError ? dateErrId : dateHintId}
                    className="w-full justify-start"
                  />
                </div>
                {!modalMode && confirmation}
              </div>
            )}
            {notice && (
              <p
                role="alert"
                className="m-0 max-w-[var(--readable-width)] rounded-xl continuous bg-red-tinted px-4 py-3 text-subheadline text-red-text"
              >
                {notice}
              </p>
            )}
          </section>

          <section aria-labelledby="schedule-heading" className="grid gap-3">
            <div className="grid gap-1">
              <h2
                id="schedule-heading"
                className="m-0 text-title-3 font-semibold text-label"
              >
                {messages['s93.apw.schedule']}
              </h2>
              <p className="m-0 text-footnote text-label-secondary">
                {messages['s93.apw.schedule.body']}
              </p>
            </div>
            {resolvedState === 'approved' &&
            paymentContextStatus === 'unavailable' ? (
              <div
                role="alert"
                className="flex max-w-[var(--readable-width)] flex-wrap items-center justify-between gap-3 rounded-xl continuous bg-red-tinted px-4 py-3 text-subheadline text-red-text"
              >
                <span>{messages['s93.apw.paymentContext.unavailable']}</span>
                <Button
                  type="button"
                  variant="gray"
                  size="sm"
                  onClick={() => window.location.reload()}
                >
                  {messages['s93.apw.paymentContext.retry']}
                </Button>
              </div>
            ) : null}
            {resolvedState === 'approved' &&
            paymentContextStatus === 'unavailable' &&
            !correctionContext?.subscriptionId ? null : (
              <PaymentHistory
                obligations={
                  paymentContext?.obligations ??
                  item.installments.map((row) => {
                    const correction = correctionContext?.corrections.find(
                      (candidate) => candidate.seq === row.seq,
                    );
                    return {
                      seq: row.seq,
                      amount_minor: row.amount_minor,
                      currency: row.currency,
                      due_on: null,
                      paid: correctionContext?.subscriptionId
                        ? correction !== undefined
                        : null,
                      collected_on: null,
                      obligation_id: correction?.obligationId,
                      revision: correction?.revision,
                      tail_event_id: correction?.tailEventId,
                      kind: correction ? 'collection' : null,
                      issued_day_offset: row.issued_day_offset,
                    };
                  })
                }
                commissionEvents={paymentContext?.commissionEvents ?? []}
                role={role}
                messages={messages}
                locale={locale}
                allowRecord={Boolean(paymentContext)}
                readOnlyPreview={readOnlyPreview}
                workspaceId={
                  paymentContext || correctionContext?.subscriptionId
                    ? workspaceId
                    : undefined
                }
                clientId={
                  paymentContext || correctionContext?.subscriptionId
                    ? item.client_id
                    : undefined
                }
                subscriptionId={
                  paymentContext?.subscriptionId ??
                  correctionContext?.subscriptionId ??
                  undefined
                }
              />
            )}
          </section>
        </div>

        <aside
          aria-label={messages['s93.apw.details']}
          className="grid content-start gap-1"
        >
          <h2 className="m-0 text-headline text-label">
            {messages['s93.apw.details']}
          </h2>
          <KeyValueList items={details} />
        </aside>
      </div>
      {modalMode && canDecide && (
        <footer className="-mx-4 shrink-0 border-t border-separator bg-grouped-secondary px-4 pt-3 pb-1">
          {confirmation}
        </footer>
      )}
      <AlertConfirm
        open={confirmingReject}
        title={fill(messages['s93.ap.confirmReject.titleNamed'], {
          name: item.name,
        })}
        description={messages['s93.ap.confirmReject.body']}
        confirmLabel={messages['registrationApproval.reject']}
        cancelLabel={messages['registrationApproval.cancel']}
        tone="destructive"
        loading={pending}
        onCancel={() => setConfirmingReject(false)}
        onConfirm={() => {
          setConfirmingReject(false);
          void run('reject');
        }}
        onCloseAutoFocus={(event) => {
          if (
            rejectTriggerRef.current &&
            document.contains(rejectTriggerRef.current)
          ) {
            event.preventDefault();
            rejectTriggerRef.current.focus();
          }
        }}
      />
      <input type="hidden" value={workspaceId} readOnly aria-hidden="true" />
    </section>
  );
}

function signup(raw: string, locale: Locale): string {
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' },
  ).format(date);
}
