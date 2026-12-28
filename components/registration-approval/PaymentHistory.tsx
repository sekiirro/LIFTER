'use client';

/*
 * Installment schedule (P09W): C54 vertical stepper (paid = done, earliest unpaid = next, later = waiting) with, inside each
 * step, the recording form (C27 date + C06 confirmation + C41 submit) for the earliest unpaid installment, C33 due badge,
 * C42 status badge, PO-only correction (C34). Shared by the approval review and /payments/[subscriptionId] (Sales entry).
 * Server contracts, request keys and permissions are unchanged; Sales never receives or renders commission.
 */
import { useMemo, useRef, useState } from 'react';
import type { Messages } from '../../lib/i18n';
import {
  correctCollectionAction,
  recordInstallmentAction,
} from '../../app/(app)/registration-approvals/actions';
import { Bidi } from '../ui/Bidi';
import { EmptyState } from '../ui/States';
import { ExpiringBadge } from '../ui/ExpiringBadge';
import {
  Stepper,
  StepperDescription,
  StepperIndicator,
  StepperItem,
  StepperNav,
  StepperSeparator,
  StepperTitle,
  StepperTrigger,
} from '../ui/stepper-c54/Stepper';
import { ActionButton } from '../client-record/ActionButton';
import { AlertConfirm } from '../client-record/AlertConfirm';
import { RecordDatePicker } from '../client-record/RecordDatePicker';
import { PaymentConfirmation } from './PaymentConfirmation';
import { StatusBadge } from './StatusBadge';
import { invalidatePriorities } from '../../lib/priorities/invalidate';
import {
  collectionPaymentStateKey,
  createPaymentRequestKeyStore,
} from './payment-request-keys';
import {
  cairoDayEnd,
  cairoTodayDate,
  dateToIso,
  formatDay,
  isoToDate,
} from '../../lib/registration-approval/cairo-date';
import { fill } from '../../lib/registration-approval/queue-model';
import type { Locale } from '../../lib/design/preferences';
import {
  formatMinorUnits,
  formatSignedMinorUnits,
} from '../../lib/packages/money';

export type Obligation = {
  seq: number;
  amount_minor: string;
  currency: string;
  due_on: string | null;
  paid: boolean | null;
  collected_on: string | null;
  obligation_id?: string;
  revision?: number;
  tail_event_id?: string | null;
  kind?: string | null;
  /** Explicit server FR-027 result; absent only in the pre-approval installment plan. */
  activation_eligible?: boolean;
  /** Issued offset (days after activation) when the obligation does not exist yet (pre-approval plan). */
  issued_day_offset?: number | null;
  /** Terminal cancellation / refund flags when supplied by the projection (S10). */
  canceled?: boolean | null;
  refund_state?: string | null;
  refunded_minor?: string | null;
};
type CommissionEvent = {
  installment_seq: number;
  commission_minor: string;
  rate_bp: number;
  kind: string;
};

export function PaymentHistory({
  obligations,
  role,
  messages,
  commissionEvents = [],
  workspaceId,
  clientId,
  subscriptionId,
  locale = 'en',
  allowRecord = true,
  readOnlyPreview = false,
}: {
  obligations: Obligation[];
  role: string;
  messages: Messages;
  commissionEvents?: CommissionEvent[];
  workspaceId?: string;
  clientId?: string;
  subscriptionId?: string;
  locale?: Locale;
  /** False when paymentContext failed or is absent (e.g. PO-only correction fallback). */
  allowRecord?: boolean;
  /** Dev-only synthetic preview disables live mutations (SW-14). */
  readOnlyPreview?: boolean;
}) {
  const commission =
    role === 'platform_owner' || role === 'workspace_owner'
      ? commissionEvents
      : [];
  const westernDigits = locale === 'ar';
  const [correcting, setCorrecting] = useState<Obligation | null>(null);
  const [notice, setNotice] = useState<{
    text: string;
    tone: 'success' | 'error' | 'warning';
  } | null>(null);
  const [dateErrors, setDateErrors] = useState<Record<string, string>>({});
  const [pendingRequest, setPendingRequest] = useState('');
  const [paymentDates, setPaymentDates] = useState<Record<string, string>>({});
  const [uncertainDates, setUncertainDates] = useState<Record<string, string>>(
    {},
  );
  const [requestKey] = useState(() => createPaymentRequestKeyStore());
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const dateTriggerRefs = useRef(new Map<string, HTMLButtonElement | null>());
  const maxDate = useMemo(() => cairoTodayDate(), []);

  const runCorrection = async () => {
    if (
      !correcting?.obligation_id ||
      !correcting.tail_event_id ||
      !subscriptionId ||
      !clientId ||
      !workspaceId
    )
      return;
    setPendingRequest(`correction:${correcting.obligation_id}`);
    try {
      const paymentState = `${correcting.revision ?? 0}:${correcting.tail_event_id}`;
      const result = await correctCollectionAction({
        workspaceId,
        clientId,
        subscriptionId,
        obligationId: correcting.obligation_id,
        originalEventId: correcting.tail_event_id,
        requestKey: requestKey(
          'correction',
          correcting.obligation_id,
          paymentState,
        ),
        expectedInstallmentSeq: correcting.seq,
        expectedRevision: correcting.revision,
        expectedPreviousEventId: correcting.tail_event_id,
        correctionConfirmed: true,
      });
      if (result.status === 'ok') invalidatePriorities(workspaceId);
      setNotice(
        result.status === 'ok'
          ? { text: messages['registrationApproval.success'], tone: 'success' }
          : result.status === 'stale_state'
            ? { text: messages['registrationApproval.stale'], tone: 'error' }
            : result.status === 'key_conflict'
              ? {
                  text: messages['registrationApproval.keyConflict'],
                  tone: 'error',
                }
              : result.status === 'not_permitted'
                ? {
                    text: messages['registrationApproval.notPermitted'],
                    tone: 'error',
                  }
                : {
                    text: messages['registrationApproval.unavailable'],
                    tone: 'error',
                  },
      );
      setCorrecting(null);
    } catch {
      setNotice({
        text: messages['registrationApproval.uncertain'],
        tone: 'warning',
      });
    } finally {
      setPendingRequest('');
    }
  };
  const runCollection = async (obligation: Obligation, confirmed: boolean) => {
    const id = obligation.obligation_id;
    const paymentDate = id
      ? (uncertainDates[id] ?? paymentDates[id] ?? '')
      : '';
    if (
      readOnlyPreview ||
      !allowRecord ||
      !confirmed ||
      !paymentDate ||
      !workspaceId ||
      !clientId ||
      !subscriptionId ||
      !id
    ) {
      if (id && !paymentDate) {
        setDateErrors((cur) => ({
          ...cur,
          [id]: messages['registrationApproval.paymentDateHint'],
        }));
        dateTriggerRefs.current.get(id)?.focus();
      }
      return;
    }
    setNotice(null);
    setDateErrors((cur) => {
      const next = { ...cur };
      delete next[id];
      return next;
    });
    setPendingRequest(`collection:${id}`);
    try {
      const paymentState = collectionPaymentStateKey(
        obligation.revision ?? 0,
        obligation.tail_event_id,
        paymentDate,
      );
      const result = await recordInstallmentAction({
        workspaceId,
        clientId,
        subscriptionId,
        obligationId: id,
        requestKey: requestKey('collection', id, paymentState),
        expectedInstallmentSeq: obligation.seq,
        expectedRevision: obligation.revision ?? 0,
        expectedPreviousEventId: obligation.tail_event_id ?? null,
        expectedAmountMinor: obligation.amount_minor,
        currency: obligation.currency,
        collectedOn: paymentDate,
        paymentConfirmed: true,
      });
      if (result.status === 'ok') {
        invalidatePriorities(workspaceId);
        setUncertainDates((cur) => {
          if (!cur[id]) return cur;
          const next = { ...cur };
          delete next[id];
          return next;
        });
        setNotice({
          text: messages['registrationApproval.success'],
          tone: 'success',
        });
      } else if (result.status === 'stale_state') {
        setNotice({
          text: messages['registrationApproval.stale'],
          tone: 'error',
        });
      } else if (result.status === 'key_conflict') {
        setNotice({
          text: messages['registrationApproval.keyConflict'],
          tone: 'error',
        });
      } else if (result.status === 'not_permitted') {
        setNotice({
          text: messages['registrationApproval.notPermitted'],
          tone: 'error',
        });
      } else {
        setNotice({
          text: messages['registrationApproval.unavailable'],
          tone: 'error',
        });
      }
    } catch {
      setUncertainDates((cur) => ({ ...cur, [id]: paymentDate }));
      setNotice({
        text: messages['registrationApproval.uncertain'],
        tone: 'warning',
      });
    } finally {
      setPendingRequest('');
    }
  };
  if (!obligations.length)
    return <EmptyState title={messages['registrationApproval.paymentEmpty']} />;

  const money = (amount: string, currency: string) =>
    formatMinorUnits(amount, currency, locale, westernDigits);
  const commissionMoney = (amount: string, currency: string) =>
    formatSignedMinorUnits(amount, currency, locale, westernDigits);
  const sorted = [...obligations].sort((a, b) => a.seq - b.seq);
  const nextUnpaid = sorted.find(
    (row) =>
      row.paid === false &&
      row.canceled !== true &&
      row.refund_state !== 'full',
  );
  const planned = sorted.every((row) => row.paid === null);

  const correctingDate = correcting?.collected_on
    ? formatDay(correcting.collected_on, locale)
    : '—';
  const correctingDescription = correcting
    ? `${messages['registrationApproval.installment']} ${correcting.seq} · ${money(
        correcting.amount_minor,
        correcting.currency,
      )} — ${fill(messages['s93.pd.correctionConsequence'], {
        date: correctingDate,
      })}`
    : messages['registrationApproval.confirmDescription'];

  return (
    <div
      className="grid max-w-[34rem] gap-4"
      data-testid="installment-schedule"
    >
      <Stepper
        value={nextUnpaid?.seq ?? 0}
        aria-label={messages['registrationApproval.history']}
      >
        <StepperNav>
          {sorted.map((obligation, index) => {
            const events = commission.filter(
              (event) => event.installment_seq === obligation.seq,
            );
            const obId = obligation.obligation_id;
            const lockedDate = obId ? uncertainDates[obId] : undefined;
            const dateVal = obId
              ? (lockedDate ?? paymentDates[obId] ?? '')
              : '';
            const dateErr = obId ? dateErrors[obId] : undefined;
            const isTerminal =
              obligation.canceled === true ||
              obligation.refund_state === 'full';
            const isNext = nextUnpaid?.seq === obligation.seq;
            const last = index === sorted.length - 1;
            const canRecord =
              !isTerminal &&
              allowRecord &&
              !readOnlyPreview &&
              isNext &&
              ((obligation.seq === 1 &&
                (planned ||
                  // Taken back by a correction: the right day goes on record here, whether or not the time has started.
                  (role === 'platform_owner' &&
                    obligation.kind === 'correction_reversal'))) ||
                obligation.activation_eligible === true) &&
              Boolean(obId && workspaceId && clientId && subscriptionId);
            const canCorrect =
              !isTerminal &&
              !readOnlyPreview &&
              role === 'platform_owner' &&
              obligation.paid === true &&
              obligation.kind === 'collection' &&
              Boolean(
                obId &&
                obligation.tail_event_id &&
                workspaceId &&
                clientId &&
                subscriptionId,
              );
            const previous = sorted[index - 1];
            const waiting =
              !isTerminal &&
              obligation.paid === false &&
              !isNext &&
              previous !== undefined;
            return (
              <StepperItem
                key={obligation.seq}
                step={obligation.seq}
                completed={obligation.paid === true}
                data-seq={obligation.seq}
              >
                <StepperTrigger className={last ? '' : 'pb-7'}>
                  <StepperIndicator>{obligation.seq}</StepperIndicator>
                  <div className="grid min-w-0 flex-1 gap-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <StepperTitle>
                        {messages['registrationApproval.installment']}{' '}
                        <Bidi>{obligation.seq}</Bidi>
                      </StepperTitle>
                      <span className="text-subheadline font-semibold tabular-nums text-label">
                        <Bidi>
                          {money(obligation.amount_minor, obligation.currency)}
                        </Bidi>
                      </span>
                    </div>
                    <StepperDescription className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                      {obligation.canceled === true ? (
                        <span className="inline-flex items-center rounded-full bg-fill-tertiary px-2 py-0.5 text-caption-1 font-medium text-label-secondary">
                          {messages['s93.pd.canceled']}
                        </span>
                      ) : obligation.refund_state === 'full' ? (
                        <span className="inline-flex items-center rounded-full bg-red-tinted px-2 py-0.5 text-caption-1 font-medium text-red-text">
                          {messages['s93.pd.refunded']}
                        </span>
                      ) : (
                        obligation.paid !== null && (
                          <StatusBadge
                            status={obligation.paid ? 'paid' : 'unpaid'}
                            messages={messages}
                          />
                        )
                      )}
                      {obligation.paid === true && obligation.collected_on ? (
                        <span>
                          {fill(messages['s93.apw.step.paidOn'], {
                            date: formatDay(obligation.collected_on, locale),
                          })}
                        </span>
                      ) : obligation.paid === false && obligation.due_on ? (
                        <ExpiringBadge
                          expiresAt={cairoDayEnd(obligation.due_on)}
                          label={fill(messages['s93.apw.step.due'], {
                            date: formatDay(obligation.due_on, locale),
                          })}
                          expiredLabel={messages['s93.apw.step.pastDue']}
                          locale={locale}
                        />
                      ) : obligation.seq === 1 && planned ? (
                        <span>{messages['s93.apw.step.dueAtApproval']}</span>
                      ) : typeof obligation.issued_day_offset === 'number' ? (
                        <span>
                          {obligation.issued_day_offset === 1
                            ? messages['s93.apw.step.dueAfterOne']
                            : fill(messages['s93.apw.step.dueAfter'], {
                                n: obligation.issued_day_offset,
                              })}
                        </span>
                      ) : null}
                      {events.map((event, eventIndex) => {
                        const reversed = event.kind !== 'collection';
                        const amount = reversed
                          ? money(
                              event.commission_minor.replace(/^-/, ''),
                              obligation.currency,
                            )
                          : commissionMoney(
                              event.commission_minor,
                              obligation.currency,
                            );
                        return (
                          <span
                            className="tabular-nums"
                            key={`${event.kind}:${eventIndex}`}
                          >
                            {fill(
                              messages[
                                reversed
                                  ? 's93.apw.step.commissionReversed'
                                  : 's93.apw.step.commission'
                              ],
                              { amount },
                            )}
                          </span>
                        );
                      })}
                    </StepperDescription>
                    {waiting && (
                      <p className="m-0 text-footnote text-label-secondary">
                        {fill(messages['s93.apw.step.waiting'], {
                          n: previous!.seq,
                        })}
                      </p>
                    )}
                    {canRecord && obId && (
                      <div className="mt-2 grid gap-3 rounded-2xl continuous bg-fill-quaternary p-4">
                        <div className="grid gap-0.5">
                          <h4 className="m-0 text-subheadline font-semibold text-label">
                            {messages['s93.apw.step.recordHeading']}
                          </h4>
                          <p className="m-0 text-footnote font-medium tabular-nums text-label">
                            {fill(messages['s93.pd.recordingTarget'], {
                              seq: obligation.seq,
                              amount: money(
                                obligation.amount_minor,
                                obligation.currency,
                              ),
                            })}
                          </p>
                          <p className="m-0 text-footnote text-label-secondary">
                            {messages['s93.apw.step.recordBody']}
                          </p>
                        </div>
                        <div className="grid gap-1">
                          <label
                            htmlFor={`ob-date-${obId}`}
                            className="text-footnote font-medium text-label-secondary"
                          >
                            {messages['registrationApproval.paymentDate']}
                          </label>
                          {dateErr && (
                            <p
                              id={`ob-err-${obId}`}
                              role="alert"
                              className="m-0 text-caption-1 font-medium text-red-text"
                            >
                              {dateErr}
                            </p>
                          )}
                          <RecordDatePicker
                            id={`ob-date-${obId}`}
                            triggerRef={(el) => {
                              dateTriggerRefs.current.set(obId, el);
                            }}
                            value={isoToDate(dateVal)}
                            disabled={Boolean(lockedDate)}
                            onChange={(d) => {
                              if (lockedDate) return;
                              setPaymentDates((current) => ({
                                ...current,
                                [obId]: dateToIso(d),
                              }));
                              setDateErrors((cur) => {
                                if (!cur[obId]) return cur;
                                const next = { ...cur };
                                delete next[obId];
                                return next;
                              });
                            }}
                            max={maxDate}
                            locale={locale}
                            label={messages['registrationApproval.paymentDate']}
                            placeholder={messages['s93.ap.date.placeholder']}
                            prevMonthLabel={messages['s93.ap.date.prevMonth']}
                            nextMonthLabel={messages['s93.ap.date.nextMonth']}
                            aria-invalid={Boolean(dateErr)}
                            aria-describedby={
                              dateErr ? `ob-err-${obId}` : undefined
                            }
                            className="w-full justify-start"
                          />
                          {dateVal && (
                            <p className="m-0 text-caption-1 font-medium text-label-secondary">
                              {fill(messages['s93.pd.recordingDateChosen'], {
                                date: formatDay(dateVal, locale),
                              })}
                            </p>
                          )}
                          {lockedDate && (
                            <button
                              type="button"
                              onClick={() =>
                                setUncertainDates((cur) => {
                                  const next = { ...cur };
                                  delete next[obId];
                                  return next;
                                })
                              }
                              className="justify-self-start border-0 bg-transparent p-0 text-caption-1 font-medium text-[var(--tint-text)] underline-offset-4 hover:underline"
                            >
                              {messages['s93.apw.step.uncertainReset']}
                            </button>
                          )}
                        </div>
                        <PaymentConfirmation
                          amountMinor={obligation.amount_minor}
                          currency={obligation.currency}
                          locale={locale}
                          westernDigits={westernDigits}
                          requestKey=""
                          showAmount={false}
                          pending={pendingRequest === `collection:${obId}`}
                          onConfirm={(confirmed) =>
                            void runCollection(obligation, confirmed)
                          }
                          messages={messages}
                        />
                      </div>
                    )}
                    {canCorrect && (
                      <div>
                        <ActionButton
                          data-testid="correction-action"
                          tone="gray"
                          onClick={(event) => {
                            openerRef.current = event.currentTarget;
                            setCorrecting(obligation);
                          }}
                        >
                          {messages['registrationApproval.correct']}
                        </ActionButton>
                      </div>
                    )}
                  </div>
                </StepperTrigger>
                {!last && <StepperSeparator />}
              </StepperItem>
            );
          })}
        </StepperNav>
      </Stepper>
      {notice && (
        <p
          role={notice.tone === 'success' ? 'status' : 'alert'}
          aria-live={notice.tone === 'success' ? 'polite' : 'assertive'}
          data-notice-tone={notice.tone}
          className={`m-0 rounded-xl continuous px-4 py-3 text-subheadline ${
            notice.tone === 'success'
              ? 'bg-green-tinted font-medium text-green-text'
              : notice.tone === 'warning'
                ? 'bg-orange-tinted text-orange-text'
                : 'bg-red-tinted text-red-text'
          }`}
        >
          {notice.text}
        </p>
      )}
      <AlertConfirm
        open={correcting !== null}
        title={messages['registrationApproval.correct']}
        description={correctingDescription}
        confirmLabel={messages['registrationApproval.correct']}
        cancelLabel={messages['registrationApproval.cancel']}
        tone="destructive"
        onConfirm={() => void runCorrection()}
        onCancel={() => setCorrecting(null)}
        loading={pendingRequest.startsWith('correction:')}
        onCloseAutoFocus={(event) => {
          if (openerRef.current && document.contains(openerRef.current)) {
            event.preventDefault();
            openerRef.current.focus();
          }
        }}
      />
    </div>
  );
}
