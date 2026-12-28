import { ChevronLeft, ChevronRight, CircleAlert, X } from 'lucide-react';
import Link from 'next/link';
import type { Locale } from '../../lib/design/preferences';
import {
  Stepper,
  StepperDescription,
  StepperIndicator,
  StepperItem,
  StepperNav,
  StepperSeparator,
  StepperTitle,
} from '../ui/stepper-c54/Stepper';
import { date, daysBetween, money, type Copy } from './format';
import type { Item } from './model';
import { Ring } from './Ring';
import styles from './board.module.css';

export function statusText(item: Item, t: Copy) {
  if (item.status !== 'notApproved')
    return t(
      item.status === 'paid'
        ? 'status.paid'
        : item.status === 'refunded'
          ? 'status.refunded'
          : 'status.installment',
    );
  return t(
    item.row.approval_state === 'rejected'
      ? 'status.rejected'
      : 'status.pending',
  );
}

export function Panel({
  item,
  today,
  locale,
  t,
  position,
  total,
  onStep,
  onRecord,
  onReview,
  onClose,
  preview = false,
}: {
  item: Item;
  today: string;
  locale: Locale;
  t: Copy;
  /** 1-based place in the current view, 0 when the record has left it. */
  position: number;
  total: number;
  onStep: (delta: number) => void;
  onRecord: () => void;
  onReview: () => void;
  onClose?: () => void;
  preview?: boolean;
}) {
  const { row } = item;
  const approved = item.status !== 'notApproved';
  const live = row.obligations.filter((o) => !o.cancelled);
  const when = (value: string) =>
    date(value, locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const cash = (value: bigint, currency = row.currency) => (
    <bdi dir="ltr">{money(value, currency)}</bdi>
  );
  /* Installments, corrections and upgrades, newest first. */
  const past = [
    ...row.events.map((e) => ({
      key: `${e.recorded_at}:${e.seq}:${e.kind}`,
      at: e.recorded_at,
      text: t(
        e.kind === 'collection' ? 'event.collection' : 'event.correction',
        { n: e.seq },
      ),
      note: when(e.effective_on),
      minor: e.amount_minor,
      currency: e.currency,
    })),
    ...(row.upgrades ?? []).map((u) => ({
      key: u.upgrade_id,
      at: u.recorded_at,
      text: t('event.upgrade', { name: u.package_name ?? t('noPackage') }),
      note: `${when(u.recorded_at)}${u.refunded_minor === '0' ? '' : ` · ${t('refunded', { amount: money(u.refunded_minor, u.currency) })}`}`,
      minor: u.amount_minor,
      currency: u.currency,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const state = (o: (typeof live)[number]) => {
    if (o.paid) return 'paid';
    if (!o.due_on) return 'noDue';
    return o.due_on < today ? 'overdue' : 'upcoming';
  };

  return (
    <div className={styles.panel}>
      <div className={styles.panelHead}>
        <div>
          <h2>
            <bdi dir="auto">{row.name}</bdi>
          </h2>
          <p>
            {row.package_name ?? t('noPackage')} · {statusText(item, t)}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            className={styles.icon}
            onClick={onClose}
            aria-label={t('close')}
          >
            <X aria-hidden />
          </button>
        )}
      </div>

      <div className={styles.panelScroll} key={item.key}>
        <div className={styles.panelMoney}>
          {approved && (
            <Ring
              percent={item.percent}
              label={
                item.percent === null
                  ? t('noSchedule')
                  : t('collectedShare', { n: item.percent })
              }
            >
              {item.percent === null ? '—' : `${item.percent}%`}
            </Ring>
          )}
          <dl>
            <div>
              <dt>{t('price')}</dt>
              <dd>{cash(item.price)}</dd>
            </div>
            {approved && (
              <>
                <div>
                  <dt>{t('paid')}</dt>
                  <dd>{cash(item.paid)}</dd>
                </div>
                <div data-strong>
                  <dt>{t('outstanding')}</dt>
                  <dd>{cash(item.outstanding)}</dd>
                </div>
              </>
            )}
          </dl>
        </div>

        {item.isOverdue && (
          <p className={styles.callout}>
            <CircleAlert aria-hidden />
            <span>
              {t('overdueBy', {
                amount: money(item.overdue, row.currency),
                n: daysBetween(item.nextDue!, today),
              })}
            </span>
          </p>
        )}

        {!approved ? (
          <div className={styles.registration}>
            <p>
              {t(
                row.approval_state === 'rejected'
                  ? 'rejectedNote'
                  : 'pendingNote',
              )}
            </p>
            <p className={styles.quiet}>
              {t('registeredOn', { date: when(row.registered_at) })}
            </p>
          </div>
        ) : (
          <>
            <section>
              <h3>{t('schedule')}</h3>
              {live.length === 0 ? (
                <p className={styles.quiet}>{t('noSchedule')}</p>
              ) : (
                <Stepper value={item.next?.seq ?? 0} aria-label={t('schedule')}>
                  <StepperNav className={styles.stepNav}>
                    {live.map((o, index) => (
                      <StepperItem
                        key={o.obligation_id}
                        step={o.seq}
                        completed={o.paid}
                      >
                        <div className={styles.stepRow} data-state={state(o)}>
                          <StepperIndicator>{o.seq}</StepperIndicator>
                          <div className={styles.stepText}>
                            <StepperTitle>
                              <span>
                                {t('installmentOf', {
                                  n: o.seq,
                                  total: live.length,
                                })}
                              </span>
                              {cash(BigInt(o.amount_minor), o.currency)}
                            </StepperTitle>
                            <StepperDescription>
                              <span data-tone-text={state(o)}>
                                {t(`state.${state(o)}`)}
                              </span>
                              {' · '}
                              {o.paid
                                ? t('receivedOn', {
                                    date: when(o.collected_on!),
                                  })
                                : o.due_on
                                  ? t('dueOn', { date: when(o.due_on) })
                                  : t('noDueDate')}
                              {o.refunded_minor !== '0' &&
                                ` · ${t('refunded', { amount: money(o.refunded_minor, o.currency) })}`}
                            </StepperDescription>
                          </div>
                        </div>
                        {index < live.length - 1 && <StepperSeparator />}
                      </StepperItem>
                    ))}
                  </StepperNav>
                </Stepper>
              )}
            </section>
            <section>
              <h3>{t('history')}</h3>
              {past.length === 0 ? (
                <p className={styles.quiet}>{t('noHistory')}</p>
              ) : (
                <ol className={styles.history}>
                  {past.map((event) => (
                    <li key={event.key}>
                      <span>
                        {event.text}
                        <small>{event.note}</small>
                      </span>
                      {cash(BigInt(event.minor), event.currency)}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </>
        )}
      </div>

      <div className={styles.panelFoot}>
        {item.next && row.subscription_id ? (
          <button type="button" className={styles.primary} onClick={onRecord}>
            {t('recordAction')}
          </button>
        ) : row.approval_state === 'pending-approval' ? (
          <button type="button" className={styles.primary} onClick={onReview}>
            {t('review')}
          </button>
        ) : row.approval_state === 'rejected' && preview ? (
          <span className={styles.secondary}>{t('openApprovals')}</span>
        ) : row.approval_state === 'rejected' ? (
          <Link className={styles.secondary} href="/registration-approvals">
            {t('openApprovals')}
          </Link>
        ) : (
          <p className={styles.quiet}>
            {t(
              item.status === 'paid' || item.status === 'refunded'
                ? 'nothingDue'
                : 'notYetPayable',
            )}
          </p>
        )}
        <div className={styles.stepper}>
          <button
            type="button"
            className={styles.icon}
            onClick={() => onStep(-1)}
            disabled={position <= 1}
            aria-label={t('previous')}
          >
            <ChevronLeft className={styles.flip} aria-hidden />
          </button>
          <span>
            {position ? t('position', { n: position, total }) : t('leftView')}
          </span>
          <button
            type="button"
            className={styles.icon}
            onClick={() => onStep(1)}
            disabled={position === 0 || position >= total}
            aria-label={t('next')}
          >
            <ChevronRight className={styles.flip} aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}
