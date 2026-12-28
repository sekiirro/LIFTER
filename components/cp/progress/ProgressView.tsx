import type { ReactNode } from 'react';
import { InfoTip } from '../core/InfoTip';
import {
  CalendarCheck,
  CalendarPlus,
  Crown,
  Flag,
  PackageCheck,
  Repeat2,
  Snowflake,
  Sun,
  UserRoundCog,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import type { Messages } from '../../../lib/i18n';
import { cpCopy } from '../../../lib/client-portal/copy';
import type { MeasurementTrend } from '../../../lib/client-portal/progress';
import {
  formatUiNumber,
  localizeUiDigits,
} from '../../../lib/i18n/format-digits';
import {
  formatQualifyingCount,
  formatRankLabel,
  formatRankOfTotal,
  formatResultsMonth,
} from '../../../lib/leaderboard/format';
import type {
  LeaderboardView,
  MyRankView,
} from '../../../lib/leaderboard/projection';
import type {
  ProgressMeasurement,
  TimelineEvent,
} from '../../../lib/progress-coaching/types';
import type { TimelineEventType } from '../../../lib/progress-coaching/constants';
import {
  formatCalendarDate,
  formatPublishedAt,
} from '../../client-portal/format';
import { TrendChart } from './TrendChart';
import styles from './Progress.module.css';

const MINUS = '−';

const EVENT_ICON: Record<TimelineEventType, LucideIcon> = {
  registration: Flag,
  renewal: CalendarCheck,
  firstDelivery: PackageCheck,
  trainerChange: UserRoundCog,
  replacementOpen: UtensilsCrossed,
  replacementApproved: UtensilsCrossed,
  replacementRejected: UtensilsCrossed,
  replacementStale: UtensilsCrossed,
  freezeApply: Snowflake,
  freezeRemove: Sun,
  closure: Repeat2,
};

function eventDate(value: string, locale: Locale) {
  return localizeUiDigits(
    /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? formatCalendarDate(value, locale)
      : formatPublishedAt(value, locale),
    locale,
  );
}

const RECENT = 5;

function TrendCard({
  trend,
  locale,
  messages: m,
  add,
  edit,
}: {
  trend: MeasurementTrend;
  locale: Locale;
  messages: Messages;
  add: ReactNode;
  edit: (row: ProgressMeasurement) => ReactNode;
}) {
  const t = cpCopy(locale);
  const L = (s: string) => localizeUiDigits(s, locale);
  const n = (v: number) => formatUiNumber(v, locale);
  const label = trend.label ? trend.label[locale] : trend.type;
  const unit = locale === 'en' ? trend.unitEn : trend.unitAr;
  const withUnit = (v: string) => (unit ? `${v} ${unit}` : v);
  const titleId = `trend-${trend.type}`;
  const renderRow = (row: ProgressMeasurement) => (
    <li key={row.id} className={styles.row}>
      <time className={styles.rowDate} dateTime={row.recordedOn}>
        {L(formatCalendarDate(row.recordedOn, locale))}
      </time>
      <span className={styles.rowValue}>
        <bdi dir="ltr">{formatUiNumber(row.value, locale)}</bdi>
        {unit ? <span className={styles.rowUnit}> {unit}</span> : null}
      </span>
      <span className={styles.rowAction}>{edit(row)}</span>
    </li>
  );
  const change =
    trend.change === null || !trend.first
      ? null
      : trend.change === 0
        ? t('progress.noChange', {
            date: L(formatCalendarDate(trend.first.date, locale)),
          })
        : t('progress.change', {
            change: withUnit(
              `\u2066${trend.change > 0 ? '+' : MINUS}${n(Math.abs(trend.change))}\u2069`,
            ),
            date: L(formatCalendarDate(trend.first.date, locale)),
          });
  return (
    <article className={styles.trend} aria-labelledby={titleId}>
      <header className={styles.trendHead}>
        <div className={styles.trendTitleBox}>
          <h3 id={titleId} className={styles.trendTitle}>
            <bdi>{label}</bdi>
          </h3>
        </div>
        {add ? <div className={styles.addSlot}>{add}</div> : null}
      </header>
      {trend.latest ? (
        <>
          <div className={styles.figureRow}>
            <div>
              <p className={styles.kicker}>
                {t('progress.latest')}
                {' · '}
                <time dateTime={trend.latest.date}>
                  {L(formatCalendarDate(trend.latest.date, locale))}
                </time>
              </p>
              {/* Value and unit share one text node (the e2e reads row values exactly). */}
              <p className={styles.figure}>{withUnit(n(trend.latest.value))}</p>
            </div>
            {change ? (
              <p
                className={styles.change}
                data-flat={trend.change === 0 ? '' : undefined}
              >
                {change}{' '}
                <InfoTip label={t('info.trend.label')}>
                  {t('info.trend')}
                </InfoTip>
              </p>
            ) : null}
          </div>
          {trend.points.length > 1 ? (
            <TrendChart
              points={trend.points}
              unit={unit}
              locale={locale}
              label={t('progress.chartLabel', { label })}
            />
          ) : (
            // One point draws no line: say what unlocks the trend instead of a near-empty plot.
            <p className={styles.oneEntry}>{t('progress.oneEntryNudge')}</p>
          )}
          <details className={styles.history} open>
            <summary className={styles.historySummary}>
              {t('progress.history')}{' '}
              <span className={styles.historyCount}>
                {n(trend.rows.length)}
              </span>
            </summary>
            <ul className={styles.rows}>
              {trend.rows.slice(0, RECENT).map(renderRow)}
            </ul>
            {trend.rows.length > RECENT ? (
              <details className={styles.older}>
                <summary className={styles.historySummary}>
                  {L(
                    t('progress.showAll', { n: n(trend.rows.length - RECENT) }),
                  )}
                </summary>
                <ul className={styles.rows}>
                  {trend.rows.slice(RECENT).map(renderRow)}
                </ul>
              </details>
            ) : null}
          </details>
        </>
      ) : (
        <p className={styles.empty}>
          {add ? t('progress.firstEntry') : m['progress.measurements.empty']}
        </p>
      )}
    </article>
  );
}

export function LeaderboardCard({
  view,
  myRank,
  locale,
  messages: m,
}: {
  view: LeaderboardView;
  myRank: MyRankView;
  locale: Locale;
  messages: Messages;
}) {
  const t = cpCopy(locale);
  if (view.status === 'not_permitted') return null;
  return (
    <section
      id="leaderboard"
      className={`${styles.card} ${styles.board}`}
      aria-labelledby="leaderboard-title"
    >
      <header className={styles.boardHead}>
        <span className={styles.boardIcon} aria-hidden>
          <Crown size={18} />
        </span>
        <div>
          <h2 id="leaderboard-title" className={styles.sectionTitle}>
            {m['leaderboard.title']}
          </h2>
          {view.status === 'available' ? (
            <p className={styles.fine}>
              {formatResultsMonth(
                view.periodMonth,
                m['leaderboard.resultsMonthLabel'],
                locale,
              )}
            </p>
          ) : null}
        </div>
      </header>
      {myRank.status === 'ranked' ? (
        <dl className={styles.myRank}>
          <dt>
            {m['leaderboard.yourRank']}{' '}
            <InfoTip label={t('info.rank.label')}>{t('info.rank')}</InfoTip>
          </dt>
          <dd>
            {formatRankOfTotal(
              myRank.rank,
              myRank.total,
              m['leaderboard.rankOfTotal'],
              locale,
            )}
          </dd>
        </dl>
      ) : null}
      {view.status === 'available' ? (
        <>
          <ol className={styles.ranks}>
            {view.entries.map((entry) => (
              <li
                key={entry.rank}
                className={styles.rankRow}
                data-podium={entry.rank <= 3 ? entry.rank : undefined}
              >
                <span className={styles.rankBadge}>
                  {formatRankLabel(
                    entry.rank,
                    m['leaderboard.rankLabel'],
                    locale,
                  )}
                </span>
                <span className={styles.username}>
                  <bdi dir="ltr">{entry.username}</bdi>
                </span>
                {entry.rank === 1 ? (
                  <Crown size={16} aria-hidden className={styles.crown} />
                ) : null}
              </li>
            ))}
          </ol>
          {view.entries.length < 5 ? (
            <p className={styles.fine}>
              {formatQualifyingCount(
                view.entries.length,
                m['leaderboard.fewerThanFive'],
                locale,
              )}
            </p>
          ) : null}
        </>
      ) : view.status === 'empty' ? (
        <p className={styles.empty}>{m['leaderboard.empty']}</p>
      ) : (
        <p className={styles.empty} role="alert">
          {m['states.error.description']}
        </p>
      )}
      <p className={styles.fine}>{t('progress.leaderboardNote')}</p>
    </section>
  );
}

export function TimelineCard({
  events,
  locale,
  messages: m,
}: {
  events: readonly TimelineEvent[];
  locale: Locale;
  messages: Messages;
}) {
  const t = cpCopy(locale);
  return (
    <section
      id="timeline"
      className={styles.card}
      aria-labelledby="progress-timeline-title"
    >
      <h2 id="progress-timeline-title" className={styles.sectionTitle}>
        {m['timeline.title']}
      </h2>
      {events.length === 0 ? (
        <p className={styles.empty}>{m['timeline.empty']}</p>
      ) : (
        <ol className={styles.timeline}>
          {events.map((event) => {
            const Icon = EVENT_ICON[event.eventType] ?? CalendarPlus;
            return (
              <li
                key={`${event.eventType}:${event.referenceId}`}
                className={styles.event}
                data-type={event.eventType}
              >
                <span className={styles.eventIcon} aria-hidden>
                  <Icon size={15} />
                </span>
                <span className={styles.eventLabel}>
                  {m[`timeline.event.${event.eventType}`]}
                  {/* Two deliveries on one day read as duplicates without the plan kind. */}
                  {event.planKind ? (
                    <span className={styles.eventKind}>
                      {' '}
                      · {t(`sub.access.${event.planKind}`)}
                    </span>
                  ) : null}
                </span>
                <time className={styles.eventDate} dateTime={event.occurredAt}>
                  {eventDate(event.occurredAt, locale)}
                </time>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/**
 * P7-5 — Progress (Plan mode). Approved headings/copy and the e2e contract of
 * the old page are kept (h1, check-in note, Measurements heading, add/edit
 * test ids, #leaderboard, Timeline); the add/edit controls are the existing
 * F23 dialogs, passed in by the route.
 */
export function ProgressView({
  locale,
  messages: m,
  measurementsVisible,
  trends,
  addFor,
  editFor,
  leaderboard,
  timeline,
}: {
  locale: Locale;
  messages: Messages;
  measurementsVisible: boolean;
  trends: MeasurementTrend[];
  addFor: (trend: MeasurementTrend) => ReactNode;
  editFor: (row: ProgressMeasurement) => ReactNode;
  leaderboard: ReactNode;
  timeline: readonly TimelineEvent[];
}) {
  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <h1 className={styles.title}>{m['progress.title']}</h1>
        {/* FR-005: check-ins never gate login or access. */}
        <p className={styles.lede}>{m['checkin.completed.notGate']}</p>
      </header>
      {measurementsVisible ? (
        <section
          className={styles.measurements}
          aria-labelledby="progress-measurements-title"
          data-tour="progress-measurements"
        >
          <h2 id="progress-measurements-title" className={styles.sectionTitle}>
            {m['progress.measurements.title']}
          </h2>
          {trends.length === 0 ? (
            <p className={`${styles.card} ${styles.empty}`}>
              {m['progress.measurements.empty']}
            </p>
          ) : (
            <div className={styles.trends}>
              {trends.map((trend) => (
                <TrendCard
                  key={trend.type}
                  trend={trend}
                  locale={locale}
                  messages={m}
                  add={addFor(trend)}
                  edit={editFor}
                />
              ))}
            </div>
          )}
        </section>
      ) : null}
      <div className={styles.lower}>
        {leaderboard}
        <TimelineCard events={timeline} locale={locale} messages={m} />
      </div>
    </div>
  );
}
