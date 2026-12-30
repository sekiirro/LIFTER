/*
 * Overview: the current plans, latest measurements and recent activity.
 * Server component; every value comes from reads the record page already holds.
 */
import { isolatedDateFormat } from '../../lib/i18n/isolated-date';
import Link from 'next/link';
import { Circle, CreditCard, Dumbbell, Leaf, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ClientPlanSummary } from '../../lib/client-record/load';
import {
  buildSeries,
  recordHref,
  type RecordHrefOptions,
} from '../../lib/client-record/shape';
import type { getMessages } from '../../lib/i18n';
import type {
  ProgressMeasurement,
  TimelineEvent,
} from '../../lib/progress-coaching/types';
import styles from './overview.module.css';

type M = ReturnType<typeof getMessages>;

export type Subscription = {
  phrase: { text: string; tone: 'quiet' | 'warning' | 'danger' } | null;
  packageName: string | null;
  totalDays: number | null;
  /** Today counted, as on the subscription page. */
  daysLeft: number | null;
  /** The last day with access. */
  lastDay: string | null;
};

export function Overview({
  m,
  locale,
  clientId,
  hrefOpts,
  subscription,
  trainerName,
  goalLabel,
  nearGoalText,
  plans,
  measurements,
  activity,
  details,
}: {
  m: M;
  locale: 'en' | 'ar';
  clientId: string;
  hrefOpts: RecordHrefOptions;
  subscription: Subscription | null;
  trainerName: string | null;
  goalLabel: string | null;
  nearGoalText: string | null;
  /** null: unavailable or not permitted. */
  plans: ClientPlanSummary[] | null;
  measurements: readonly ProgressMeasurement[] | null;
  activity:
    | (Pick<TimelineEvent, 'eventType' | 'planKind'> & {
        id: string;
        label: string;
        iso: string;
        date: string;
      })[]
    | null;
  details: ReactNode;
}) {
  const href = (tab: Parameters<typeof recordHref>[1]) =>
    recordHref(clientId, tab, hrefOpts);
  const loc = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en';
  const num = new Intl.NumberFormat(loc, { maximumFractionDigits: 2 });
  const signed = new Intl.NumberFormat(loc, {
    maximumFractionDigits: 2,
    signDisplay: 'exceptZero',
  });
  const date = isolatedDateFormat(
    new Intl.DateTimeFormat(loc, {
      day: 'numeric',
      month: 'short',
      timeZone: 'Africa/Cairo',
    }),
    locale,
  );

  const phrase = subscription?.phrase;
  const planKinds = [
    ['nutrition', 'nutritionPlan', 'nutrition'],
    ['workout', 'trainingPlan', 'training'],
  ] as const;
  const total = subscription?.totalDays ?? null;
  const left =
    subscription?.daysLeft != null ? Math.max(0, subscription.daysLeft) : null;
  const used =
    total && phrase
      ? phrase.tone === 'danger'
        ? total
        : left !== null
          ? Math.min(total, Math.max(0, total - left))
          : null
      : null;
  const series = measurements ? buildSeries(measurements).slice(0, 4) : null;

  const trainingPlan = plans?.find((p) => p.kind === 'workout') ?? null;
  const trainingName = trainingPlan
    ? trainingPlan.title?.[locale] ||
      trainingPlan.title?.en ||
      trainingPlan.title?.ar ||
      m['s100.cl.untitled']
    : null;
  return (
    <div className={styles.root}>
      <div className={styles.grid}>
        <div className={styles.main}>
          {subscription && (
            <section
              aria-label={m['s100.cl.subscription']}
              className={styles.card}
            >
              <div className={styles.facts}>
                <div>
                  <p className={styles.caption}>{m['s100.cl.subscription']}</p>
                  <p className={styles.mid}>
                    <bdi dir="ltr">{subscription.packageName ?? '—'}</bdi>
                  </p>
                  {used !== null && total !== null && (
                    <div
                      className={styles.meter}
                      role="meter"
                      aria-valuemin={0}
                      aria-valuemax={total}
                      aria-valuenow={used}
                      aria-label={m['s100.cl.subscription']}
                    >
                      <span
                        data-tone={phrase?.tone}
                        style={{ inlineSize: `${(used / total) * 100}%` }}
                      />
                    </div>
                  )}
                  <p className={styles.factRow}>
                    {used !== null && total !== null && (
                      <span className={styles.muted}>
                        {m['s100.cl.elapsed']
                          .replace('{used}', String(used))
                          .replace('{total}', String(total))}
                      </span>
                    )}
                    {phrase && (
                      <strong data-tone={phrase.tone}>{phrase.text}</strong>
                    )}
                  </p>
                  {subscription.lastDay && (
                    <p className={styles.caption}>
                      <bdi>{subscription.lastDay}</bdi>
                    </p>
                  )}
                </div>
                <div>
                  <p className={styles.caption}>{m['s100.cl.ov.goal']}</p>
                  <p
                    className={styles.mid}
                    data-empty={!goalLabel || undefined}
                  >
                    {goalLabel ?? m['s100.cl.ov.notSet']}
                  </p>
                  <p className={styles.caption}>{m['s100.cl.ov.shortGoal']}</p>
                  <p
                    className={styles.small}
                    data-empty={!nearGoalText || undefined}
                    dir="auto"
                  >
                    {nearGoalText ?? m['s100.cl.ov.notSet']}
                  </p>
                </div>
                <div>
                  <p className={styles.caption}>{m['s100.cl.ov.trainerL']}</p>
                  <p
                    className={styles.mid}
                    data-empty={!trainerName || undefined}
                  >
                    {trainerName ?? m['s100.cl.ov.unassigned']}
                  </p>
                  <p className={styles.caption}>
                    {m['s100.cl.ov.trainingPlanL']}
                  </p>
                  <p
                    className={styles.small}
                    data-empty={!trainingName || undefined}
                    dir="auto"
                  >
                    {trainingName ?? m['s100.cl.noPlan']}
                  </p>
                </div>
              </div>
            </section>
          )}

          {plans && (
            <section aria-labelledby="ov-plans" className={styles.card}>
              <h2 id="ov-plans" className={styles.cardTitle}>
                {m['s100.cl.plans']}
              </h2>
              <div className={styles.tiles}>
                {planKinds.map(([kind, label]) => {
                  const plan = plans.find((p) => p.kind === kind);
                  const Icon = kind === 'nutrition' ? Leaf : Dumbbell;
                  return (
                    <Link key={kind} href={href(kind)} className={styles.tile}>
                      <span className={styles.tileHead}>
                        <Icon size={16} aria-hidden />
                        {m[`s100.cl.${label}`]}
                      </span>
                      <strong dir="auto" data-empty={!plan || undefined}>
                        {plan
                          ? plan.title?.[locale] ||
                            plan.title?.en ||
                            plan.title?.ar ||
                            m['s100.cl.untitled']
                          : m['s100.cl.noPlan']}
                      </strong>
                      {plan && (
                        <span className={styles.caption}>
                          {(plan.revision === null
                            ? m['s100.cl.draftOnly']
                            : m[
                                plan.draftAhead
                                  ? 's100.cl.draftAhead'
                                  : 's100.cl.published'
                              ]
                          ).replace('{n}', String(plan.revision))}
                          {plan.updatedAt &&
                            ` · ${m['s100.cl.edited'].replace('{date}', date.format(new Date(plan.updatedAt)))}`}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {series && (
            <section aria-labelledby="ov-measure" className={styles.card}>
              <h2 id="ov-measure" className={styles.cardTitle}>
                {m['s100.cl.measurements']}
                <Link href={href('progress')}>{m['s100.cl.viewAll']}</Link>
              </h2>
              {series.length === 0 ? (
                <p className={styles.muted}>{m['s100.cl.noMeasurements']}</p>
              ) : (
                <div className={styles.measures}>
                  {series.map((s) => {
                    const first = s.points[0]!;
                    const last = s.points[s.points.length - 1]!;
                    const sample = measurements!.find(
                      (x) => x.id === first.id,
                    )!;
                    return (
                      <Link
                        key={s.key}
                        href={href('progress')}
                        className={styles.tile}
                      >
                        <span className={styles.caption}>
                          <bdi>
                            {s.label?.[locale] ?? sample.measurementType}
                          </bdi>
                        </span>
                        <span className={styles.value}>
                          <bdi dir="ltr">{num.format(last.value)}</bdi>
                          <small>{locale === 'en' ? s.unitEn : s.unitAr}</small>
                        </span>
                        <span className={styles.caption}>
                          {s.points.length < 2
                            ? m['s100.cl.oneEntry']
                            : m['s100.cl.since']
                                .replace(
                                  '{change}',
                                  `⁦${signed.format(last.value - first.value)}⁩`,
                                )
                                .replace(
                                  '{date}',
                                  date.format(new Date(first.on)),
                                )}
                        </span>
                        {s.points.length > 1 && <Spark points={s.points} />}
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>

        <div className={styles.side}>
          {activity && (
            <section aria-labelledby="ov-activity" className={styles.card}>
              <h2 id="ov-activity" className={styles.cardTitle}>
                {m['s100.cl.ov.activity']}
              </h2>
              {activity.length === 0 ? (
                <p className={styles.muted}>
                  {m['s92.rec.overview.noActivity']}
                </p>
              ) : (
                <ol className={styles.timeline}>
                  {activity.map((event) => {
                    const Icon =
                      event.eventType === 'firstDelivery'
                        ? event.planKind === 'nutrition'
                          ? Leaf
                          : Dumbbell
                        : event.eventType === 'registration'
                          ? UserRound
                          : event.eventType === 'renewal'
                            ? CreditCard
                            : Circle;
                    return (
                      <li key={event.id}>
                        <span className={styles.tlDot} aria-hidden>
                          <Icon size={12} />
                        </span>
                        <span>{event.label}</span>
                        <time dateTime={event.iso}>
                          <bdi>{event.date}</bdi>
                        </time>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          )}
          {details && (
            <section aria-labelledby="ov-profile" className={styles.card}>
              <h2 id="ov-profile" className={styles.cardTitle}>
                {m['s100.cl.ov.profile']}
              </h2>
              {details}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

/** Time-scaled sparkline; the numbers beside it carry the same information. */
function Spark({ points }: { points: { on: string; value: number }[] }) {
  const times = points.map((p) => Date.parse(p.on));
  const values = points.map((p) => p.value);
  const t0 = times[0]!;
  const span = times[times.length - 1]! - t0 || 1;
  const lo = Math.min(...values);
  const range = Math.max(...values) - lo;
  const d = points
    .map((p, i) => {
      const x = ((times[i]! - t0) / span) * 100;
      const y = range ? 22 - ((p.value - lo) / range) * 20 : 12;
      return `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(' ');
  return (
    <svg
      className={styles.spark}
      viewBox="0 0 100 24"
      preserveAspectRatio="none"
      aria-hidden
    >
      <path d={d} />
    </svg>
  );
}
