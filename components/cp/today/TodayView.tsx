import { EnergyDial } from '../core/EnergyDial';
import Link from 'next/link';
import {
  BellRing,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Dumbbell,
  Lock,
  Salad,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import type { Messages } from '../../../lib/i18n';
import type { ClientNoticeKind } from '../../../lib/client-access/notices-projection';
import { cpCopy } from '../../../lib/client-portal/copy';
import {
  NUTRITION_HREF,
  WORKOUT_HREF,
  type TodayModel,
} from '../../../lib/client-portal/today';
import {
  formatUiNumber,
  localizeUiDigits,
} from '../../../lib/i18n/format-digits';
import {
  formatCalendarDate,
  formatPublishedAt,
} from '../../client-portal/format';
import { CpLinkButton } from '../core/CpButton';
import { Sparkline } from './Sparkline';
import styles from './TodayView.module.css';

const ACTION_ICON: Record<ClientNoticeKind, LucideIcon> = {
  workout_delivered: Dumbbell,
  workout_delivered_activated: Dumbbell,
  nutrition_delivered: Salad,
  nutrition_delivered_activated: Salad,
  food_replacement_resolved: Salad,
  subscription_activated: CalendarCheck,
  subscription_expiring_t3: CalendarCheck,
  subscription_expiring_t3_short_lead: CalendarCheck,
  subscription_expiring_t1: CalendarCheck,
  subscription_expired: CalendarCheck,
  checkin_reminder_day_of: ClipboardList,
  checkin_reminder_followup: ClipboardList,
  checkin_submission_deadline: ClipboardList,
};

function todayLabel(date: string, locale: Locale): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    },
  ).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

/**
 * D-TODAY-1 — Plan-mode home. Cadence from the Steadyfit "today" reference:
 * date + greeting, what needs the client, one hero (workout), then the
 * nutrition target and two quiet tiles (progress, subscription). Every figure
 * is a real projection; a missing source drops its tile.
 */
export function TodayView({
  locale,
  model,
  messages: m,
}: {
  locale: Locale;
  model: TodayModel;
  messages: Messages;
}) {
  const t = cpCopy(locale);
  const L = (s: string) => localizeUiDigits(s, locale);
  const n = (v: number) => formatUiNumber(v, locale);
  const Chevron = locale === 'ar' ? ChevronLeft : ChevronRight;
  // '·' next to Arabic-Indic digits reads as a zero (٠); Arabic uses its comma.
  const sep = locale === 'ar' ? '، ' : ' · ';
  const restricted = model.access === 'restricted';
  const sub = model.subscription;

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <p className={styles.date}>
          <time dateTime={model.today}>{todayLabel(model.today, locale)}</time>
        </p>
        <h1 className={styles.greeting}>
          {t(`today.${model.part}`)}
          {model.displayName && !restricted ? (
            <>
              {locale === 'ar' ? ' يا ' : ', '}
              <bdi>{model.displayName}</bdi>
            </>
          ) : null}
        </h1>
      </header>

      {model.actions.length ? (
        <section
          className={styles.actions}
          aria-labelledby="cp-today-actions"
          data-tour="today-waiting"
        >
          <h2 id="cp-today-actions" className={styles.sectionTitle}>
            <BellRing size={16} strokeWidth={2.2} aria-hidden />
            {t('today.actions.title')}
          </h2>
          <ul className={styles.actionList}>
            {model.actions.map((a) => {
              const Icon = ACTION_ICON[a.kind];
              return (
                <li key={a.noticeId}>
                  <Link href={a.href} className={`${styles.action} cp-press`}>
                    <span
                      className={styles.actionIcon}
                      data-kind={a.kind.split('_')[0]}
                      aria-hidden
                    >
                      <Icon size={18} strokeWidth={2} />
                    </span>
                    <span className={styles.actionText}>{L(m[a.message])}</span>
                    <Chevron className={styles.chev} size={18} aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <div className={styles.grid}>
        {restricted ? (
          <section
            className={`${styles.card} ${styles.restricted}`}
            aria-labelledby="cp-today-restricted"
          >
            <span className={styles.lock} aria-hidden>
              <Lock size={22} strokeWidth={2} />
            </span>
            <h2 id="cp-today-restricted" className={styles.cardTitle}>
              {t('today.restricted.title')}
            </h2>
            <p className={styles.body} data-testid="client-portal-restricted">
              {m['client.portal.restricted']}
            </p>
            <CpLinkButton href="/subscription" tone="secondary">
              {t('today.subscription.details')}
            </CpLinkButton>
          </section>
        ) : null}

        {!restricted && model.workout ? (
          <section
            className={`${styles.card} ${styles.hero}`}
            aria-labelledby="cp-today-workout"
            data-tour="today-workout"
          >
            <span className={styles.badge} aria-hidden>
              <span className={styles.stripes} /> LIFTER
            </span>
            <h2 id="cp-today-workout" className={styles.heroTitle}>
              {t('today.workout.title')}
            </h2>
            {model.workout.sessions !== null && model.workout.rest !== null ? (
              <p className={styles.heroMeta}>
                {L(
                  t('today.workout.meta', {
                    sessions: n(model.workout.sessions),
                    rest: n(model.workout.rest),
                  }),
                )}
              </p>
            ) : null}
            <p className={styles.fine}>
              {L(t('today.version', { n: n(model.workout.revision) }))}
              {sep}
              <time dateTime={model.workout.publishedAt}>
                {t('today.updated', {
                  date: L(formatPublishedAt(model.workout.publishedAt, locale)),
                })}
              </time>
            </p>
            <CpLinkButton
              href={WORKOUT_HREF}
              size="lg"
              className={styles.heroCta}
            >
              {t('kitchen.partial.openWorkout')}
              <Chevron aria-hidden size={18} />
            </CpLinkButton>
          </section>
        ) : null}

        {!restricted && model.nutrition ? (
          <section
            className={`${styles.card} ${styles.nutrition}`}
            aria-labelledby="cp-today-nutrition"
            data-tour="today-nutrition"
          >
            <div className={styles.cardHead}>
              <span className={styles.icon} data-tone="nutrition" aria-hidden>
                <Salad size={18} strokeWidth={2} />
              </span>
              <h2 id="cp-today-nutrition" className={styles.cardTitle}>
                {t('today.nutrition.title')}
              </h2>
              <Link href={NUTRITION_HREF} className={`${styles.more} cp-press`}>
                {t('kitchen.partial.openNutrition')}
                <Chevron size={16} aria-hidden />
              </Link>
            </div>
            {model.nutrition.perDay ? (
              <>
                <p className={styles.kicker}>
                  {model.nutrition.dayCount > 1
                    ? t('today.nutrition.average')
                    : t('today.nutrition.daily')}
                </p>
                <EnergyDial macros={model.nutrition.perDay} locale={locale}>
                  {n(model.nutrition.perDay.kcal)}
                </EnergyDial>
              </>
            ) : null}
            <p className={styles.fine}>
              {L(t('today.version', { n: n(model.nutrition.revision) }))}
              {sep}
              <time dateTime={model.nutrition.publishedAt}>
                {t('today.updated', {
                  date: L(
                    formatPublishedAt(model.nutrition.publishedAt, locale),
                  ),
                })}
              </time>
            </p>
          </section>
        ) : null}

        {!restricted ? (
          <section
            className={`${styles.card} ${styles.progress}`}
            aria-labelledby="cp-today-progress"
            data-tour="today-progress"
          >
            <div className={styles.cardHead}>
              <span className={styles.icon} data-tone="progress" aria-hidden>
                <TrendingUp size={18} strokeWidth={2} />
              </span>
              <h2 id="cp-today-progress" className={styles.cardTitle}>
                {t('today.progress.title')}
              </h2>
              <Link href="/progress" className={`${styles.more} cp-press`}>
                {t('today.progress.open')}
                <Chevron size={16} aria-hidden />
              </Link>
            </div>
            {model.progress ? (
              <>
                <p className={styles.kicker}>
                  {model.progress.label
                    ? model.progress.label[locale]
                    : model.progress.measurementType}
                </p>
                <div className={styles.figureRow}>
                  <p className={styles.figure}>
                    {n(model.progress.latest)}
                    {(
                      locale === 'ar'
                        ? model.progress.unitAr
                        : model.progress.unitEn
                    ) ? (
                      <span className={styles.unit}>
                        {locale === 'ar'
                          ? model.progress.unitAr
                          : model.progress.unitEn}
                      </span>
                    ) : null}
                  </p>
                  {model.progress.series.length > 1 ? (
                    <Sparkline
                      values={model.progress.series}
                      className={styles.spark}
                    />
                  ) : null}
                </div>
                <p className={styles.fine}>
                  <span
                    className={styles.deltaPill}
                    data-trend={
                      model.progress.delta === null
                        ? 'base'
                        : model.progress.delta > 0
                          ? 'up'
                          : model.progress.delta < 0
                            ? 'down'
                            : 'flat'
                    }
                  >
                    {model.progress.delta !== null
                      ? L(
                          t('today.progress.since', {
                            delta:
                              `\u2066${model.progress.delta > 0 ? '+' : model.progress.delta < 0 ? '−' : ''}${n(Math.abs(model.progress.delta))}\u2069 ${(locale === 'ar' ? model.progress.unitAr : model.progress.unitEn) ?? ''}`.trim(),
                          }),
                        )
                      : t('today.progress.first')}
                  </span>
                  {sep}
                  <time dateTime={model.progress.recordedOn}>
                    {t('today.progress.recorded', {
                      date: L(
                        formatCalendarDate(model.progress.recordedOn, locale),
                      ),
                    })}
                  </time>
                </p>
              </>
            ) : (
              <p className={styles.body}>{t('today.progress.empty')}</p>
            )}
          </section>
        ) : null}

        <section
          className={`${styles.card} ${styles.subscription}`}
          aria-labelledby="cp-today-subscription"
          data-tour="today-subscription"
        >
          <div className={styles.cardHead}>
            <span className={styles.icon} data-tone="subscription" aria-hidden>
              <CalendarCheck size={18} strokeWidth={2} />
            </span>
            <h2 id="cp-today-subscription" className={styles.cardTitle}>
              {t('today.subscription.title')}
            </h2>
            <Link href="/subscription" className={`${styles.more} cp-press`}>
              {t('today.subscription.details')}
              <Chevron size={16} aria-hidden />
            </Link>
          </div>
          <div className={styles.membership}>
            <div>
              {sub.labelKey ? (
                <p
                  className={styles.status}
                  data-status={sub.status}
                  data-testid="client-portal-subscription-status"
                >
                  {m[sub.labelKey]}
                </p>
              ) : null}
              {sub.daysLeft !== null ? (
                <p className={styles.figure}>
                  {sub.daysLeft === 1
                    ? t('today.subscription.lastToday')
                    : L(
                        t('today.subscription.daysLeft', {
                          n: n(sub.daysLeft),
                        }),
                      )}
                </p>
              ) : null}
              {sub.lastDay ? (
                <p className={styles.fine}>
                  <time dateTime={sub.lastDay}>
                    {t('today.subscription.lastDay', {
                      date: L(formatCalendarDate(sub.lastDay, locale)),
                    })}
                  </time>
                </p>
              ) : null}
            </div>
            {sub.lastDay && (
              <div className={styles.calendar} aria-hidden="true">
                <span>
                  {new Intl.DateTimeFormat(
                    locale === 'ar' ? 'ar-EG' : 'en-GB',
                    { month: 'short', timeZone: 'UTC' },
                  ).format(new Date(sub.lastDay))}
                </span>
                <strong>{n(Number(sub.lastDay.slice(-2)))}</strong>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
