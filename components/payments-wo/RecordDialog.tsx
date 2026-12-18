'use client';

/*
 * Record a full installment. Same dialog anatomy and receipt calendar as the approved
 * Registration Approval Modal; the write is the existing installment_collect operation
 * (request key, expected revision/tail/amount, row locks), so nothing is decided here.
 */
import * as Dialog from '@radix-ui/react-dialog';
import { Calendar, Check, ChevronDown, CreditCard, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { recordInstallmentAction } from '../../app/(app)/registration-approvals/actions';
import type { Locale } from '../../lib/design/preferences';
import type { Messages } from '../../lib/i18n/index';
import { invalidatePriorities } from '../../lib/priorities/invalidate';
import { dayText } from '../approvals/inbox/format';
import { ReceiptCalendar } from '../approvals/inbox/ReceiptCalendar';
import inbox from '../approvals/inbox/inbox.module.css';
import {
  collectionPaymentStateKey,
  type createPaymentRequestKeyStore,
} from '../registration-approval/payment-request-keys';
import { initials, money, type Copy } from './format';
import type { Item } from './model';
import { SuccessCheck } from './SuccessCheck';
import styles from './board.module.css';

type Failure =
  | 'errStale'
  | 'errNotPermitted'
  | 'errInput'
  | 'errConflict'
  | 'errUnavailable';
const FAILURES: Record<string, Failure> = {
  stale_state: 'errStale',
  not_permitted: 'errNotPermitted',
  invalid_input: 'errInput',
  key_conflict: 'errConflict',
};

export function RecordDialog({
  item,
  workspaceId,
  today,
  locale,
  messages,
  t,
  keyFor,
  onRecorded,
  onStale,
  onClose,
}: {
  item: Item;
  workspaceId: string;
  today: string;
  locale: Locale;
  messages: Messages;
  t: Copy;
  keyFor: ReturnType<typeof createPaymentRequestKeyStore>;
  onRecorded: () => void;
  onStale: () => void;
  onClose: () => void;
}) {
  // Frozen at open: a refresh behind the dialog must not swap what is being confirmed.
  const [target] = useState(() => ({
    obligation: item.next!,
    outstanding: item.outstanding,
    count: item.row.obligations.filter((o) => !o.cancelled).length,
  }));
  const { obligation } = target;
  const amount = BigInt(obligation.amount_minor);
  const after = target.outstanding - amount;
  const [date, setDate] = useState('');
  const [ack, setAck] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const inFlight = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const currency = obligation.currency;
  const cash = (value: bigint) => (
    <bdi dir="ltr" className={inbox.num}>
      {money(value, currency)}
    </bdi>
  );

  const submit = async () => {
    if (inFlight.current || !date || !ack || !item.row.subscription_id) return;
    inFlight.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const response = await recordInstallmentAction({
        workspaceId,
        clientId: item.row.client_id,
        subscriptionId: item.row.subscription_id,
        obligationId: obligation.obligation_id,
        // Same intent, same key: a retry after a lost response cannot record twice.
        requestKey: keyFor(
          'collection',
          obligation.obligation_id,
          collectionPaymentStateKey(
            obligation.revision,
            obligation.tail_event_id,
            date,
          ),
        ),
        expectedInstallmentSeq: obligation.seq,
        expectedRevision: obligation.revision,
        expectedPreviousEventId: obligation.tail_event_id,
        expectedAmountMinor: obligation.amount_minor,
        currency,
        collectedOn: date,
        paymentConfirmed: true,
      });
      if (response.status === 'ok') {
        setDone(true);
        invalidatePriorities(workspaceId);
        onRecorded();
        return;
      }
      const next = FAILURES[String(response.status)] ?? 'errUnavailable';
      setFailure(next);
      if (next === 'errStale') onStale();
    } catch {
      setFailure('errUnavailable');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && !busy && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={inbox.veil} />
        <Dialog.Content
          className={`${inbox.dialog} ${styles.recordDialog}`}
          data-step="review"
          lang={locale}
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          aria-describedby={undefined}
          onEscapeKeyDown={(event) => {
            if (calendarOpen) {
              event.preventDefault();
              setCalendarOpen(false);
              trigger.current?.focus();
            }
          }}
        >
          {done ? (
            <div className={styles.done} role="status">
              <SuccessCheck />
              <Dialog.Title>{t('done.title')}</Dialog.Title>
              <p>
                {cash(amount)} · <bdi dir="auto">{item.row.name}</bdi>
              </p>
              <p className={styles.doneNote}>
                {after > 0n
                  ? t('done.left', { amount: money(after, currency) })
                  : t('done.paid')}
              </p>
              <button
                type="button"
                className={inbox.primary}
                onClick={onClose}
                autoFocus
              >
                {t('done.close')}
              </button>
            </div>
          ) : (
            <>
              <header className={inbox.modalHead}>
                <span className={inbox.headIcon} aria-hidden="true">
                  <CreditCard size={19} />
                </span>
                <div className={inbox.headText}>
                  <Dialog.Title>{t('record.title')}</Dialog.Title>
                  <p>{t('record.sub')}</p>
                </div>
                <Dialog.Close
                  className={inbox.dismiss}
                  aria-label={t('close')}
                  disabled={busy}
                >
                  <X size={18} aria-hidden="true" />
                </Dialog.Close>
              </header>
              <div className={`${inbox.scroll} ${styles.recordBody}`}>
                <section className={inbox.identity}>
                  <span className={inbox.avatar} aria-hidden="true">
                    {initials(item.row.name)}
                  </span>
                  <div>
                    <span className={inbox.label}>{item.row.package_name}</span>
                    <h3>
                      <bdi dir="auto">{item.row.name}</bdi>
                    </h3>
                  </div>
                </section>
                <div className={styles.recordGrid}>
                  <div className={inbox.amount}>
                    <span>
                      {t('installmentOf', {
                        n: obligation.seq,
                        total: target.count,
                      })}
                    </span>
                    <p className={inbox.money} dir="ltr">
                      <strong>
                        {money(amount, currency).replace(` ${currency}`, '')}
                      </strong>
                      <span>{currency}</span>
                    </p>
                    <p>{t('record.full')}</p>
                  </div>
                  <dl className={styles.afterList}>
                    <div>
                      <dt>{t('record.now')}</dt>
                      <dd>{cash(target.outstanding)}</dd>
                    </div>
                    <div>
                      <dt>{t('record.this')}</dt>
                      <dd>{cash(amount)}</dd>
                    </div>
                    <div data-total>
                      <dt>{t('record.after')}</dt>
                      <dd>{cash(after)}</dd>
                    </div>
                  </dl>
                </div>
                <div className={inbox.dateArea}>
                  <div className={inbox.dateLabel}>
                    <span id="pay-date">{t('record.date')}</span>
                    {date === today && (
                      <span className={inbox.todayTag}>{t('today')}</span>
                    )}
                  </div>
                  <button
                    ref={trigger}
                    type="button"
                    className={inbox.dateTrigger}
                    aria-labelledby="pay-date pay-date-value"
                    aria-expanded={calendarOpen}
                    disabled={busy}
                    onClick={() => setCalendarOpen((open) => !open)}
                  >
                    <Calendar size={16} aria-hidden="true" />
                    <span id="pay-date-value">
                      {date ? dayText(date, locale) : t('record.pickDate')}
                    </span>
                    <ChevronDown size={16} aria-hidden="true" />
                  </button>
                  {calendarOpen && (
                    <ReceiptCalendar
                      value={date}
                      today={today}
                      locale={locale}
                      messages={messages}
                      labelledBy="pay-date"
                      onPick={(day) => {
                        setDate(day);
                        setCalendarOpen(false);
                        trigger.current?.focus({ preventScroll: true });
                      }}
                    />
                  )}
                </div>
                <label className={inbox.ack}>
                  <input
                    type="checkbox"
                    checked={ack}
                    disabled={busy}
                    onChange={(event) => setAck(event.target.checked)}
                  />
                  <span>
                    <strong>{t('record.ack')}</strong>
                    <small>{t('record.ackHint')}</small>
                  </span>
                </label>
              </div>
              {failure && (
                <p role="alert" className={inbox.alert}>
                  {t(failure)}
                </p>
              )}
              <footer className={inbox.modalFoot}>
                <Dialog.Close className={inbox.secondary} disabled={busy}>
                  {t('cancel')}
                </Dialog.Close>
                <button
                  type="button"
                  className={inbox.primary}
                  disabled={!date || !ack || busy || failure === 'errStale'}
                  onClick={() => void submit()}
                >
                  <Check size={16} aria-hidden="true" />
                  {/* Both labels stay laid out so the footer does not move. */}
                  <span className="grid [&>*]:col-start-1 [&>*]:row-start-1">
                    <span className={busy ? 'invisible' : undefined}>
                      {t('record.submit', { amount: money(amount, currency) })}
                    </span>
                    <span className={busy ? undefined : 'invisible'}>
                      {t('record.saving')}
                    </span>
                  </span>
                </button>
              </footer>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
