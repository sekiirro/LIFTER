'use client';

import * as Dialog from '@radix-ui/react-dialog';
import {
  AlertCircle,
  Calendar,
  Check,
  ChevronDown,
  CreditCard,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  approveRegistrationAction,
  registrationApprovalDetailAction,
  rejectRegistrationAction,
} from '../../../app/(app)/registration-approvals/actions';
import type { Locale } from '../../../lib/design/preferences';
import type { MessageKey, Messages } from '../../../lib/i18n';
import { fill } from '../../../lib/registration-approval/queue-model';
import type { DetailData } from '../../../lib/registration-approval/read';
import type { createApprovalRequestKeyStore } from '../../registration-approval/approval-request-keys';
import {
  amountText,
  cairoIso,
  dayText,
  initials,
  timestampText,
} from './format';
import { ReceiptCalendar } from './ReceiptCalendar';
import styles from './inbox.module.css';

export type ModalTarget = {
  clientId: string;
  name: string;
  /** Opened from the row's Reject: confirmation first, no review behind it. */
  directReject?: boolean;
};

type Outcome = 'approved' | 'rejected';
export type Decision = { clientId: string; name: string; status: Outcome };
type Failure =
  | 'errUnavailable'
  | 'errStale'
  | 'errNotPermitted'
  | 'errInput'
  | 'errConflict';

const FAILURES: Record<string, Failure> = {
  stale_state: 'errStale',
  not_permitted: 'errNotPermitted',
  invalid_input: 'errInput',
  key_conflict: 'errConflict',
};

export function RegistrationModal({
  target,
  workspaceId,
  locale,
  messages: m,
  keyFor,
  onDecided,
  onStale,
  onClose,
  restoreFocus,
}: {
  target: ModalTarget;
  workspaceId: string;
  locale: Locale;
  messages: Messages;
  keyFor: ReturnType<typeof createApprovalRequestKeyStore>;
  onDecided: (decision: Decision) => void;
  onStale: () => void;
  onClose: () => void;
  restoreFocus: () => void;
}) {
  const [detail, setDetail] = useState<DetailData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [confirming, setConfirming] = useState(Boolean(target.directReject));
  const [result, setResult] = useState<{
    status: Outcome;
    collectedOn: string | null;
  } | null>(null);
  const [date, setDate] = useState('');
  const [ack, setAck] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const dateArea = useRef<HTMLDivElement>(null);
  const today = cairoIso(new Date());
  const key = (name: string) => m[`s93.in.${name}` as MessageKey];

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      const read = await registrationApprovalDetailAction({
        workspaceId,
        clientId: target.clientId,
      });
      if (read.status === 'ok') setDetail(read.item);
      else setLoadFailed(true);
    } catch {
      setLoadFailed(true);
    }
  }, [workspaceId, target.clientId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on open
    if (!target.directReject) void load();
  }, [load, target.directReject]);

  const stage = result
    ? 'result'
    : confirming
      ? 'danger'
      : detail && detail.approval_state !== 'pending-approval'
        ? 'result'
        : 'review';
  const status: Outcome =
    result?.status ??
    (detail?.approval_state === 'rejected' ? 'rejected' : 'approved');

  useEffect(() => {
    if (stage === 'danger') cancel.current?.focus({ preventScroll: true });
    else if (stage === 'result')
      heading.current?.focus({ preventScroll: true });
  }, [stage]);

  const pickDate = (day: string) => {
    setDate(day);
    setCalendarOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };

  const submit = async (outcome: Outcome) => {
    if (busy) return;
    const first = detail?.installments[0];
    if (outcome === 'approved' && (!first || !date || !ack)) return;
    setBusy(true);
    setFailure(null);
    try {
      const response =
        outcome === 'approved'
          ? await approveRegistrationAction({
              workspaceId,
              clientId: target.clientId,
              requestKey: keyFor('approve', `${target.clientId}:${date}`),
              expectedAmountMinor: first!.amount_minor,
              currency: detail!.currency,
              collectedOn: date,
              paymentConfirmed: true,
            })
          : await rejectRegistrationAction({
              workspaceId,
              clientId: target.clientId,
              // Scoped per client: one actor/key may never target two clients.
              requestKey: keyFor('reconsider', `reject:${target.clientId}`),
              reasonCode: 'registration_rejected',
            });
      if (response.status === 'ok') {
        const receipt = (response as { receipt?: { collected_on?: unknown } })
          .receipt;
        setResult({
          status: outcome,
          collectedOn:
            typeof receipt?.collected_on === 'string'
              ? receipt.collected_on
              : null,
        });
        onDecided({
          clientId: target.clientId,
          name: target.name || detail?.name || '',
          status: outcome,
        });
        return;
      }
      const next = FAILURES[String(response.status)] ?? 'errUnavailable';
      setFailure(next);
      if (next === 'errStale') {
        onStale();
        setConfirming(false);
        await load();
      }
    } catch {
      setFailure('errUnavailable');
    } finally {
      setBusy(false);
    }
  };

  const backFromReject = () => {
    if (target.directReject) onClose();
    else {
      setConfirming(false);
      setFailure(null);
    }
  };

  const money = (minor: string) => (
    <bdi dir="ltr" className={styles.num}>
      {amountText(minor)} {detail?.currency}
    </bdi>
  );
  const alert = failure && (
    <p role="alert" className={styles.alert}>
      {key(failure)}
    </p>
  );
  const first = detail?.installments[0];
  const ready = Boolean(date && ack && first);
  const name = detail?.name ?? target.name;
  const title =
    stage === 'review'
      ? m['s93.in.heading']
      : stage === 'danger'
        ? m['s93.in.dangerHeading']
        : key(status === 'approved' ? 'resultApproved' : 'resultRejected');

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={styles.veil} />
        <Dialog.Content
          className={styles.dialog}
          data-step={stage}
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (target.directReject ? cancel : heading).current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            restoreFocus();
          }}
          onEscapeKeyDown={(event) => {
            if (calendarOpen) {
              event.preventDefault();
              setCalendarOpen(false);
              trigger.current?.focus();
            } else if (stage === 'danger') {
              event.preventDefault();
              if (!busy) backFromReject();
            }
          }}
        >
          {stage === 'review' && (
            <>
              <header className={styles.modalHead}>
                <span className={styles.headIcon} aria-hidden="true">
                  <CreditCard size={19} />
                </span>
                <div className={styles.headText}>
                  <Dialog.Title ref={heading} tabIndex={-1}>
                    {title}
                  </Dialog.Title>
                  <p>{m['s93.in.headingSub']}</p>
                </div>
                <Dialog.Close
                  className={styles.dismiss}
                  aria-label={m['s93.in.close']}
                >
                  <X size={18} aria-hidden="true" />
                </Dialog.Close>
              </header>
              <div className={styles.scroll}>
                <section className={styles.identity}>
                  <span className={styles.avatar} aria-hidden="true">
                    {initials(name)}
                  </span>
                  <div>
                    <span className={styles.label}>{m['s93.in.client']}</span>
                    <h3>
                      <bdi dir="auto">{name}</bdi>
                    </h3>
                  </div>
                  <span className={styles.badge} data-status="pending-approval">
                    {m['s93.in.statusPending']}
                  </span>
                </section>
                {!detail || !first ? (
                  loadFailed ? (
                    <div className={styles.empty} role="alert">
                      <p>{m['s93.in.detailError']}</p>
                      <button
                        type="button"
                        className={styles.minor}
                        onClick={() => void load()}
                      >
                        {m['s93.in.retry']}
                      </button>
                    </div>
                  ) : (
                    <div
                      className={`${styles.skeleton} ${styles.modalSkeleton}`}
                      aria-busy="true"
                    >
                      <span />
                      <span />
                      <span />
                      <span />
                    </div>
                  )
                ) : (
                  <div className={styles.reviewGrid}>
                    <section aria-labelledby="reg-payment">
                      <h3 className={styles.sectionTitle} id="reg-payment">
                        {m['s93.in.payment']}
                      </h3>
                      <div className={styles.amount}>
                        <span>
                          <CreditCard size={15} aria-hidden="true" />
                          {m['s93.in.firstDue']}
                        </span>
                        <p className={styles.money} dir="ltr">
                          <strong>{amountText(first.amount_minor)}</strong>
                          <span>{detail.currency}</span>
                        </p>
                        <p>{m['s93.in.outside']}</p>
                      </div>
                      <div
                        className={styles.dateArea}
                        ref={dateArea}
                        onBlur={(event) => {
                          const next = event.relatedTarget;
                          if (next && !dateArea.current?.contains(next))
                            setCalendarOpen(false);
                        }}
                      >
                        <div className={styles.dateLabel}>
                          <span id="reg-date">{m['s93.in.date']}</span>
                          {date === today && (
                            <span className={styles.todayTag}>
                              {m['s93.in.today']}
                            </span>
                          )}
                        </div>
                        <button
                          ref={trigger}
                          type="button"
                          className={styles.dateTrigger}
                          aria-labelledby="reg-date reg-date-value"
                          aria-expanded={calendarOpen}
                          disabled={busy}
                          onClick={() => setCalendarOpen((open) => !open)}
                        >
                          <Calendar size={16} aria-hidden="true" />
                          <span id="reg-date-value">
                            {date
                              ? dayText(date, locale)
                              : m['s93.in.datePlaceholder']}
                          </span>
                          <ChevronDown size={16} aria-hidden="true" />
                        </button>
                        <p className={styles.hint}>{m['s93.in.dateHint']}</p>
                        {calendarOpen && (
                          <ReceiptCalendar
                            value={date}
                            today={today}
                            locale={locale}
                            messages={m}
                            labelledBy="reg-date"
                            onPick={pickDate}
                          />
                        )}
                      </div>
                      <label className={styles.ack}>
                        <input
                          type="checkbox"
                          checked={ack}
                          disabled={busy}
                          onChange={(event) => setAck(event.target.checked)}
                        />
                        <span>
                          <strong>{m['s93.in.ack']}</strong>
                          <small>{m['s93.in.ackHint']}</small>
                        </span>
                      </label>
                    </section>
                    <section
                      className={styles.context}
                      aria-labelledby="reg-details"
                    >
                      <h3 className={styles.sectionTitle} id="reg-details">
                        {m['s93.in.details']}
                      </h3>
                      <Facts
                        detail={detail}
                        locale={locale}
                        messages={m}
                        money={money}
                      />
                      <h3 className={styles.sectionTitle}>
                        {m['s93.in.schedule']}
                      </h3>
                      <p className={styles.hint}>{m['s93.in.scheduleHint']}</p>
                      <ol className={styles.schedule}>
                        {detail.installments.map((row, i) => (
                          <li key={row.seq} data-current={i === 0}>
                            <span className={styles.step} aria-hidden="true">
                              {row.seq}
                            </span>
                            <div>
                              <strong>
                                {fill(m['s93.in.installment'], { n: row.seq })}
                              </strong>
                              <small>
                                {i === 0
                                  ? m['s93.in.atApproval']
                                  : row.day_offset === 1
                                    ? m['s93.in.afterDay']
                                    : fill(m['s93.in.afterDays'], {
                                        n: row.day_offset,
                                      })}
                              </small>
                            </div>
                            {money(row.amount_minor)}
                          </li>
                        ))}
                      </ol>
                    </section>
                  </div>
                )}
              </div>
              {alert}
              <footer className={styles.modalFoot}>
                <button
                  type="button"
                  className={styles.rejectLink}
                  disabled={busy || !detail}
                  onClick={() => {
                    setCalendarOpen(false);
                    setFailure(null);
                    setConfirming(true);
                  }}
                >
                  {m['s93.in.reject']}
                </button>
                <div className={styles.confirmGroup}>
                  <p id="reg-approve-hint">
                    {ready
                      ? ' '
                      : date
                        ? m['s93.in.approveHint']
                        : m['s93.in.needsReceipt']}
                  </p>
                  <button
                    type="button"
                    className={styles.primary}
                    aria-describedby="reg-approve-hint"
                    disabled={!ready || busy}
                    onClick={() => void submit('approved')}
                  >
                    <Check size={16} aria-hidden="true" />
                    {busy ? m['s93.in.approving'] : m['s93.in.approve']}
                  </button>
                </div>
              </footer>
            </>
          )}
          {stage === 'danger' && (
            <>
              <div className={styles.decision}>
                <span className={styles.decisionIcon} data-tone="rejected">
                  <AlertCircle size={22} aria-hidden="true" />
                </span>
                <Dialog.Title>{title}</Dialog.Title>
                <p>
                  <bdi dir="auto">{name}</bdi>
                </p>
                <p>{m['s93.in.dangerHint']}</p>
              </div>
              {alert}
              <footer className={styles.modalFoot} data-end="">
                <button
                  ref={cancel}
                  type="button"
                  className={styles.secondary}
                  disabled={busy}
                  onClick={backFromReject}
                >
                  {target.directReject
                    ? m['s93.in.backList']
                    : m['s93.in.backReview']}
                </button>
                <button
                  type="button"
                  className={styles.danger}
                  disabled={busy}
                  onClick={() => void submit('rejected')}
                >
                  {busy ? m['s93.in.rejecting'] : m['s93.in.doReject']}
                </button>
              </footer>
            </>
          )}
          {stage === 'result' && (
            <>
              <div className={styles.decision}>
                <span className={styles.decisionIcon} data-tone={status}>
                  {status === 'approved' ? (
                    <Check size={22} aria-hidden="true" />
                  ) : (
                    <X size={22} aria-hidden="true" />
                  )}
                </span>
                <Dialog.Title ref={heading} tabIndex={-1}>
                  {title}
                </Dialog.Title>
                <p>
                  <bdi dir="auto">{name}</bdi>
                </p>
                {result ? (
                  <p>
                    {status === 'rejected'
                      ? m['s93.in.resultRejection']
                      : fill(m['s93.in.resultPayment'], {
                          amount: `⁦${amountText(first!.amount_minor)} ${detail!.currency}⁩`,
                          date: result.collectedOn
                            ? dayText(result.collectedOn, locale)
                            : m['s93.in.notRecorded'],
                        })}
                  </p>
                ) : (
                  detail && (
                    <>
                      {status === 'rejected' && (
                        <p>{m['s93.in.resultRejection']}</p>
                      )}
                      <Facts
                        detail={detail}
                        locale={locale}
                        messages={m}
                        money={money}
                        receipt={status === 'approved'}
                      />
                      {detail.has_record && (
                        <Link
                          className={styles.minor}
                          href={`/registration-approvals/${detail.client_id}?workspace=${encodeURIComponent(workspaceId)}`}
                        >
                          {m['s93.in.fullRecord']}
                        </Link>
                      )}
                    </>
                  )
                )}
              </div>
              <footer className={styles.modalFoot} data-end="">
                <button
                  type="button"
                  className={styles.primary}
                  onClick={onClose}
                >
                  {m['s93.in.done']}
                </button>
              </footer>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Facts({
  detail,
  locale,
  messages: m,
  money,
  receipt = false,
}: {
  detail: DetailData;
  locale: Locale;
  messages: Messages;
  money: (minor: string) => React.ReactNode;
  receipt?: boolean;
}) {
  return (
    <dl className={styles.facts}>
      <div data-wide="">
        <dt>{m['s93.in.packageOffer']}</dt>
        <dd>
          <bdi dir="auto">{detail.package_name}</bdi>
        </dd>
      </div>
      {receipt && (
        <>
          <div>
            <dt>{m['s93.in.firstPayment']}</dt>
            <dd>{money(detail.installments[0]!.amount_minor)}</dd>
          </div>
          <div>
            <dt>{m['s93.in.receiptDate']}</dt>
            <dd>
              {detail.receipt_date
                ? dayText(detail.receipt_date, locale)
                : m['s93.in.notRecorded']}
            </dd>
          </div>
        </>
      )}
      <div>
        <dt>{m['s93.in.total']}</dt>
        <dd>{money(detail.price_minor)}</dd>
      </div>
      <div>
        <dt>{m['s93.in.count']}</dt>
        <dd>{detail.installments.length}</dd>
      </div>
      <div>
        <dt>{m['s93.in.registered']}</dt>
        <dd>{timestampText(detail.signup_time, locale)}</dd>
      </div>
    </dl>
  );
}
