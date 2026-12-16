'use client';

import { CalendarCheck, FileText, Flag, Info, Users } from 'lucide-react';
import type { KeyboardEvent, ReactNode } from 'react';
import type { Locale } from '../../lib/design/preferences';
import type { Messages } from '../../lib/i18n';
import {
  lateCount,
  type OverviewMember,
  type summarize,
} from '../../lib/team/overview';
import { cn } from '../../lib/utils';
import {
  Count,
  Key,
  SERIES_CLASS,
  fill,
  num,
  type Series,
  type Tip,
  type TipContent,
} from './bits';
import styles from './team.module.css';

type Summary = ReturnType<typeof summarize>;

const WIDTH = 300;
const HEIGHT = 46;

/** One group of zero-based columns per trainer; each group is a keyboard-selectable mark. */
function MiniColumns({
  trainers,
  series,
  values,
  reference,
  label,
  locale,
  tip,
  tipFor,
  onSelect,
}: {
  trainers: OverviewMember[];
  series: Series[];
  values: (member: OverviewMember) => (number | null)[];
  reference?: number | null;
  label: string;
  locale: Locale;
  tip: Tip;
  tipFor: (member: OverviewMember) => TipContent;
  onSelect: (id: string, opener: HTMLElement | SVGElement) => void;
}) {
  const group = WIDTH / trainers.length;
  const width = Math.max(
    2,
    Math.min(series.length === 1 ? 16 : 10, (group - 6) / series.length),
  );
  const max = Math.max(
    1,
    ...trainers.flatMap((member) => values(member).map((v) => v ?? 0)),
  );
  const x = (index: number) =>
    (locale === 'ar' ? trainers.length - 1 - index : index) * group + group / 2;
  return (
    <svg
      className={styles.mini}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      role="group"
      aria-label={label}
    >
      {trainers.map((member, index) => {
        const content = tipFor(member);
        const accessible = `${content.title}: ${content.rows
          ?.map((row) => `${row.value} ${row.label}`)
          .join(', ')}`;
        return (
          <g
            key={member.id}
            role="button"
            tabIndex={0}
            aria-label={accessible}
            className={styles.miniGroup}
            {...tip.bind(content)}
            onClick={(event) => onSelect(member.id, event.currentTarget)}
            onKeyDown={(event: KeyboardEvent<SVGGElement>) => {
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault();
              onSelect(member.id, event.currentTarget);
            }}
          >
            {values(member).map((value, i) => {
              const pointX =
                x(index) - ((series.length - 1) * width) / 2 + i * width;
              if (value === 0) {
                return (
                  <circle
                    key={series[i]}
                    className={styles.zeroPoint}
                    cx={pointX}
                    cy={HEIGHT - 3}
                    r={2.5}
                  />
                );
              }
              if (value == null) return null;
              const height = (value / max) * (HEIGHT - 2);
              return (
                <rect
                  key={series[i]}
                  className={cn(styles.col, SERIES_CLASS[series[i]!])}
                  x={x(index) - (series.length * width) / 2 + i * width}
                  y={HEIGHT - 1 - height}
                  width={Math.max(1, width - 1)}
                  height={height}
                  rx={2}
                  style={{ animationDelay: `${index * 22 + i * 60}ms` }}
                />
              );
            })}
            <rect
              className={styles.hit}
              x={x(index) - group / 2}
              y={0}
              width={group}
              height={HEIGHT}
            />
          </g>
        );
      })}
      {reference != null && reference > 0 ? (
        <line
          className={styles.reference}
          x1={0}
          x2={WIDTH}
          y1={HEIGHT - 1 - (reference / max) * (HEIGHT - 2)}
          y2={HEIGHT - 1 - (reference / max) * (HEIGHT - 2)}
        />
      ) : null}
    </svg>
  );
}

export function Ring({
  fraction,
  className,
}: {
  fraction: number;
  className?: string;
}) {
  const length = 2 * Math.PI * 26;
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      className={cn(styles.ring, className)}
    >
      <circle className={styles.track} cx="32" cy="32" r="26" />
      {fraction > 0 ? (
        <circle
          className={styles.arc}
          cx="32"
          cy="32"
          r="26"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - fraction)}
          style={{ ['--length' as string]: length }}
        />
      ) : null}
    </svg>
  );
}

function Card({
  title,
  icon,
  info,
  tip,
  m,
  children,
}: {
  title: string;
  icon: ReactNode;
  info?: string;
  tip: Tip;
  m: Messages;
  children: ReactNode;
}) {
  return (
    <article className={cn(styles.card, styles.kpi)} aria-label={title}>
      <h2 className={styles.kpiTop}>
        {icon}
        <span>{title}</span>
      </h2>
      {info ? (
        <button
          type="button"
          className={styles.info}
          aria-label={`${m['s94.team.howTitle']}: ${title}`}
          {...tip.bind({ title: m['s94.team.howTitle'], note: info })}
          onClick={(event) =>
            tip.show(event.currentTarget, {
              title: m['s94.team.howTitle'],
              note: info,
            })
          }
        >
          <Info aria-hidden />
        </button>
      ) : null}
      {children}
    </article>
  );
}

export function TeamKpis({
  summary,
  locale,
  m,
  tip,
  onSelect,
  onShowAttention,
}: {
  summary: Summary;
  locale: Locale;
  m: Messages;
  tip: Tip;
  onSelect: (id: string, opener: HTMLElement | SVGElement) => void;
  onShowAttention: () => void;
}) {
  const { trainers, attention } = summary;
  const name = (member: OverviewMember) => member.name ?? m['s94.team.trainer'];
  const n = (value: number | null) =>
    value === null ? m['s94.team.unavailable'] : num(value, locale);
  const value = (total: number | null, label: string, series?: Series) => (
    <span className={styles.kv}>
      <span className={cn(styles.n, total === null && styles.nOff)}>
        {total === null ? '—' : <Count value={total} locale={locale} />}
      </span>
      <span className={styles.l}>
        {series ? <Key series={series} /> : null}
        {total === null ? `${label} · ${m['s94.team.unavailable']}` : label}
      </span>
    </span>
  );
  const none = <p className={styles.miniEmpty}>{m['s94.team.noTrainers']}</p>;

  const pairCard = (kind: 'plans' | 'ci') => {
    const done = kind === 'plans' ? 'plansDone' : 'ciDone';
    const late = kind === 'plans' ? 'plansLate' : 'ciLate';
    const series: Series[] =
      kind === 'plans' ? ['plan', 'planLate'] : ['ci', 'ciLate'];
    const title = m[kind === 'plans' ? 's94.team.kPlans' : 's94.team.kCi'];
    const hasPeriodData = trainers.some((member) =>
      [member[done], member[late]].some((value) => value != null && value > 0),
    );
    return (
      <Card
        title={title}
        icon={
          kind === 'plans' ? (
            <FileText aria-hidden />
          ) : (
            <CalendarCheck aria-hidden />
          )
        }
        info={m['s94.team.how']}
        tip={tip}
        m={m}
      >
        <div className={styles.values}>
          {value(summary[done], m['s94.team.completed'], series[0])}
          {value(summary[late], m['s94.team.late'], series[1])}
        </div>
        <div className={styles.foot}>
          {!trainers.length ? (
            none
          ) : summary[done] === null ? null : (
            <>
              <MiniColumns
                trainers={trainers}
                series={series}
                values={(member) => [member[done], member[late]]}
                label={title}
                locale={locale}
                tip={tip}
                tipFor={(member) => ({
                  title: name(member),
                  rows: [
                    {
                      series: series[0]!,
                      value: n(member[done]),
                      label:
                        m[
                          kind === 'plans'
                            ? 's94.team.lgPlansDone'
                            : 's94.team.lgCiDone'
                        ],
                    },
                    {
                      series: series[1]!,
                      value: n(member[late]),
                      label:
                        m[
                          kind === 'plans'
                            ? 's94.team.lgPlansLate'
                            : 's94.team.lgCiLate'
                        ],
                    },
                  ],
                  note: m['s94.team.overlap'],
                })}
                onSelect={onSelect}
              />
              {!hasPeriodData ? (
                <p className={styles.caption}>
                  {
                    m[
                      kind === 'plans'
                        ? 's94.team.noPlansData'
                        : 's94.team.noCheckinsData'
                    ]
                  }
                </p>
              ) : null}
            </>
          )}
        </div>
      </Card>
    );
  };

  const clear = attention ? trainers.length - attention.length : 0;
  return (
    <section className={styles.kpis} aria-label={m['wo.team']}>
      {pairCard('plans')}
      {pairCard('ci')}
      <Card
        title={m['s94.team.kClients']}
        icon={<Users aria-hidden />}
        tip={tip}
        m={m}
      >
        <div className={styles.values}>
          {value(summary.clients, m['s94.team.assigned'])}
        </div>
        <div className={styles.foot}>
          {!trainers.length ? (
            none
          ) : summary.clients === null ? null : (
            <>
              <MiniColumns
                trainers={trainers}
                series={['load']}
                values={(member) => [member.clients]}
                reference={summary.average}
                label={m['s94.team.kClients']}
                locale={locale}
                tip={tip}
                tipFor={(member) => ({
                  title: name(member),
                  rows: [
                    {
                      series: 'load',
                      value: n(member.clients),
                      label: m['s94.team.kClients'],
                    },
                  ],
                  note: fill(m['s94.team.teamAvg'], {
                    v: num(summary.average ?? 0, locale, 1),
                  }),
                })}
                onSelect={onSelect}
              />
              {summary.withoutClients ? (
                <p className={styles.caption}>
                  <span>
                    {summary.withoutClients === 1
                      ? m['s94.team.noClients1']
                      : fill(m['s94.team.noClientsN'], {
                          n: num(summary.withoutClients, locale),
                        })}
                  </span>
                </p>
              ) : null}
            </>
          )}
        </div>
      </Card>
      <article
        className={cn(styles.card, styles.kpi, styles.kpiAction)}
        aria-label={m['s94.team.kAtt']}
      >
        <h2 className={styles.kpiTop}>
          <Flag aria-hidden />
          <button
            type="button"
            className={styles.cover}
            onClick={onShowAttention}
          >
            {m['s94.team.kAtt']}
          </button>
        </h2>
        <button
          type="button"
          className={styles.info}
          aria-label={`${m['s94.team.howTitle']}: ${m['s94.team.kAtt']}`}
          {...tip.bind({
            title: m['s94.team.kAtt'],
            note: m['s94.team.attRule'],
          })}
        >
          <Info aria-hidden />
        </button>
        <div className={styles.values}>
          {value(
            attention ? attention.length : null,
            attention?.length === 1
              ? m['s94.team.trainerOne']
              : m['s94.team.trainerMany'],
          )}
        </div>
        <div className={styles.foot}>
          {!trainers.length ? (
            none
          ) : attention ? (
            <div className={styles.ringRow}>
              <div className={styles.ringBox}>
                <Ring fraction={clear / trainers.length} />
                <span dir="ltr">
                  {num(clear, locale)}/{num(trainers.length, locale)}
                </span>
              </div>
              <div className={styles.attNames}>
                {attention.slice(0, 3).map((member) => (
                  <span key={member.id} className={styles.attRow}>
                    <bdi>{name(member)}</bdi>
                    <span aria-label={num(lateCount(member), locale)}>
                      {member.plansLate ? (
                        <>
                          <Key series="planLate" round />
                          {num(member.plansLate, locale)}
                        </>
                      ) : null}
                      {member.ciLate ? (
                        <>
                          <Key series="ciLate" round />
                          {num(member.ciLate, locale)}
                        </>
                      ) : null}
                    </span>
                  </span>
                ))}
                {!attention.length ? (
                  <span>{m['s94.team.attNone']}</span>
                ) : null}
                <span className={styles.attNote}>
                  {fill(m['s94.team.clear'], {
                    a: num(clear, locale),
                    b: num(trainers.length, locale),
                  })}
                </span>
              </div>
            </div>
          ) : null}
        </div>
      </article>
    </section>
  );
}
