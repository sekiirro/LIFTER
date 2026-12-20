import {
  AlertCircle,
  CalendarCheck,
  CalendarClock,
  CalendarX,
  Check,
  Dumbbell,
  Lock,
  Salad,
  Snowflake,
  Wallet,
} from 'lucide-react';
import { InfoTip } from '../core/InfoTip';
import type { Locale } from '../../../lib/design/preferences';
import type { Messages } from '../../../lib/i18n';
import { cpCopy } from '../../../lib/client-portal/copy';
import type {
  SubscriptionView as Model,
  SubscriptionTone,
} from '../../../lib/client-portal/subscription';
import {
  formatUiNumber,
  localizeUiDigits,
} from '../../../lib/i18n/format-digits';
import {
  formatCalendarDate,
  formatPublishedAt,
} from '../../client-portal/format';
import styles from './Subscription.module.css';

const TONE_ICON: Record<SubscriptionTone, typeof CalendarCheck> = {
  good: CalendarCheck,
  soon: CalendarClock,
  waiting: CalendarClock,
  paused: Snowflake,
  ended: CalendarX,
};

/**
 * P7-8 — subscription page. Hero status (F13 label, days left, last covered
 * day), overdue notice, plan access, and the client's subscription notices
 * as history (timeline structure from 21st Order Status Card 8597). No
 * checkout or payment action: payments stay with the gym team.
 */
export function SubscriptionView({
  locale,
  messages: m,
  model,
}: {
  locale: Locale;
  messages: Messages;
  model: Model;
}) {
  const t = cpCopy(locale);
  const L = (s: string) => localizeUiDigits(s, locale);
  const Icon = TONE_ICON[model.tone];
  const headline =
    model.headlineKey !== null
      ? t(model.headlineKey)
      : model.daysLeft === 1
        ? t('sub.lastToday')
        : model.daysLeft !== null
          ? L(t('sub.daysLeft', { n: formatUiNumber(model.daysLeft, locale) }))
          : null;
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{t('sub.title')}</h1>

      <section
        className={styles.hero}
        data-tone={model.tone}
        aria-labelledby="cp-sub-headline"
      >
        <div className={styles.heroTop}>
          <span className={styles.heroIcon} aria-hidden>
            <Icon size={22} strokeWidth={2} />
          </span>
          {model.labelKey ? (
            <p
              className={styles.pill}
              data-testid="client-portal-subscription-status"
            >
              <span className={styles.srOnly}>{t('sub.status')}: </span>
              {m[model.labelKey]}
            </p>
          ) : null}
        </div>
        <div className={styles.heroBodyRow}>
          <div className={styles.heroCopy}>
            {headline ? (
              <p id="cp-sub-headline" className={styles.headline}>
                {headline}
              </p>
            ) : null}
            <p className={styles.body}>{t(model.bodyKey)}</p>
            {model.termProgress !== null ? (
              <p className={styles.elapsed}>
                {t('sub.progress', {
                  n: formatUiNumber(model.termProgress, locale),
                })}
              </p>
            ) : null}
          </div>
          {model.termProgress !== null ? (
            <div
              className={styles.ringWrap}
              role="meter"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={model.termProgress}
              aria-valuetext={L(
                t('sub.progress', {
                  n: formatUiNumber(model.termProgress, locale),
                }),
              )}
              aria-label={t('sub.progress', {
                n: formatUiNumber(model.termProgress, locale),
              })}
            >
              <svg className={styles.ring} viewBox="0 0 72 72" aria-hidden>
                <circle className={styles.ringTrack} cx="36" cy="36" r="29" />
                <circle
                  className={styles.ringFill}
                  cx="36"
                  cy="36"
                  r="29"
                  strokeDasharray="182.21"
                  strokeDashoffset={
                    182.21 *
                    (1 - Math.min(100, Math.max(0, model.termProgress)) / 100)
                  }
                />
              </svg>
              <span className={styles.ringPct} aria-hidden>
                {formatUiNumber(model.termProgress, locale)}%
              </span>
            </div>
          ) : null}
        </div>
        {model.lastDay ||
        model.startDate ||
        model.packageName ||
        model.freezeUntil ? (
          <dl className={styles.facts}>
            {model.packageName ? (
              <div>
                <dt>{t('sub.package')}</dt>
                <dd>
                  <bdi dir="ltr">{model.packageName}</bdi>
                </dd>
              </div>
            ) : null}
            {model.startDate ? (
              <div>
                <dt>{t('sub.startDate')}</dt>
                <dd>
                  <time dateTime={model.startDate}>
                    {L(formatCalendarDate(model.startDate, locale))}
                  </time>
                </dd>
              </div>
            ) : null}
            {model.lastDay ? (
              <div>
                <dt>
                  {t('sub.lastDay')}{' '}
                  <InfoTip label={t('info.lastDay.label')}>
                    {t('info.lastDay')}
                  </InfoTip>
                </dt>
                <dd>
                  <time dateTime={model.lastDay}>
                    {L(formatCalendarDate(model.lastDay, locale))}
                  </time>
                </dd>
              </div>
            ) : null}
            {model.freezeUntil ? (
              <div>
                <dt>{t('sub.freezeUntil')}</dt>
                <dd>
                  <time dateTime={model.freezeUntil}>
                    {L(formatCalendarDate(model.freezeUntil, locale))}
                  </time>
                </dd>
              </div>
            ) : null}
          </dl>
        ) : null}
      </section>

      {model.overdue ? (
        <section
          className={styles.overdue}
          role="status"
          aria-labelledby="cp-sub-overdue"
        >
          <AlertCircle size={20} aria-hidden className={styles.overdueIcon} />
          <div>
            <h2 id="cp-sub-overdue" className={styles.overdueTitle}>
              {t('sub.overdue.title')}
            </h2>
            <p className={styles.overdueBody}>{t('sub.overdue.body')}</p>
          </div>
        </section>
      ) : null}

      <section className={styles.card} aria-labelledby="cp-sub-access">
        <h2 id="cp-sub-access" className={styles.cardTitle}>
          {t('sub.access.title')}
        </h2>
        <ul className={styles.access}>
          {(
            [
              ['workout', Dumbbell, 'sub.access.workout'],
              ['nutrition', Salad, 'sub.access.nutrition'],
            ] as const
          ).map(([key, PlanIcon, label]) => (
            <li key={key} className={styles.accessRow}>
              <span className={styles.accessIcon} aria-hidden>
                <PlanIcon size={18} />
              </span>
              <span className={styles.accessLabel}>{t(label)}</span>
              <span className={styles.accessState} data-open={model.plansOpen}>
                {model.plansOpen ? (
                  <Check size={14} aria-hidden />
                ) : (
                  <Lock size={14} aria-hidden />
                )}
                {model.plansOpen
                  ? t('sub.access.open')
                  : t('sub.access.locked')}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.card} aria-labelledby="cp-sub-history">
        <h2 id="cp-sub-history" className={styles.cardTitle}>
          {t('sub.history.title')}
        </h2>
        {model.history.length ? (
          <ol className={styles.timeline}>
            {model.history.map((item) => (
              <li key={item.id} className={styles.event}>
                <span
                  className={styles.dot}
                  data-kind={item.kind}
                  aria-hidden
                />
                <div className={styles.eventMain}>
                  <p className={styles.eventTitle}>{L(item.title)}</p>
                  <time className={styles.eventDate} dateTime={item.createdAt}>
                    {L(formatPublishedAt(item.createdAt, locale))}
                  </time>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className={styles.empty}>{t('sub.history.empty')}</p>
        )}
      </section>

      <section className={styles.note} aria-labelledby="cp-sub-pay">
        <Wallet size={18} aria-hidden className={styles.noteIcon} />
        <div>
          <h2 id="cp-sub-pay" className={styles.noteTitle}>
            {t('sub.payments.title')}
          </h2>
          <p className={styles.noteBody}>{t('sub.payments.body')}</p>
        </div>
      </section>
    </div>
  );
}
