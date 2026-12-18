'use client';

/*
 * S93 dashboard port of Kavi Katiyar's Analytics Card
 * (https://21st.dev/@kavikatiyar/components/card, demo 7495).
 * Retains the coach selector, client count and three animated metric bars;
 * replaces demo percentages, striped fills and shadow treatment with live
 * monthly facts and LIFTER design tokens. Coach options come from the
 * workspace-authorized roster and period counts use the approved Cairo-month RPC.
 */
import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ChevronDown, ChevronRight, Users } from 'lucide-react';
import Link from 'next/link';
import type { CoachWorkloadRow } from '../../lib/owner-operations/team-workload';
import type { Locale } from '../../lib/design/preferences';
import { Card } from '../ui/Card';
import { HomeHoverSurface } from './HomeHoverSurface';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../ds/Overlays';
import { fill, formatCount } from './home-format';
import type { HomeCopy } from './home-copy';

const METRICS = [
  { key: 'plans', labelKey: 's90.dash.team.totalPlans', color: 'bg-tint-fill' },
  { key: 'followUps', labelKey: 's90.dash.team.followUps', color: 'bg-indigo' },
  { key: 'late', labelKey: 's90.dash.team.lateCombined', color: 'bg-red' },
] as const;

function monthLabel(period: { start: string; end: string }, locale: Locale) {
  return new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
    { month: 'long', year: 'numeric', timeZone: 'UTC' },
  ).format(new Date(`${period.start}T12:00:00Z`));
}

export function TeamWorkload({
  rows,
  period,
  locale,
  href,
  copy,
}: {
  rows: CoachWorkloadRow[] | null;
  period: { start: string; end: string };
  locale: Locale;
  href: string;
  copy: HomeCopy;
}) {
  const reduce = Boolean(useReducedMotion());
  const [selectedId, setSelectedId] = useState(rows?.[0]?.id ?? '');
  const selected =
    rows?.find((row) => row.id === selectedId) ?? rows?.[0] ?? null;
  const lateCombined =
    selected?.latePlans !== null &&
    selected?.latePlans !== undefined &&
    selected?.lateFollowUps !== null &&
    selected?.lateFollowUps !== undefined
      ? selected.latePlans + selected.lateFollowUps
      : null;
  const values = selected
    ? [selected.completedPlans, selected.completedFollowUps, lateCombined]
    : [];
  const maxValue = Math.max(0, ...values.map((value) => value ?? 0));
  const periodName = monthLabel(period, locale);
  const number = (value: number | null | undefined) =>
    value === null || value === undefined
      ? copy.s.teamUnavailableCount
      : formatCount(value, locale);
  const metricValue = (key: (typeof METRICS)[number]['key']) => {
    if (!selected) return null;
    if (key === 'plans') return selected.completedPlans;
    if (key === 'followUps') return selected.completedFollowUps;
    return lateCombined;
  };

  return (
    <HomeHoverSurface className="h-full">
      <Card
        as="section"
        aria-labelledby="home-team"
        className="home-dashboard-card flex h-full min-w-0 flex-col"
        style={{ filter: 'url(#SkiperSquiCircleFilterLayout)' }}
        data-testid="team-workload"
      >
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="home-team" className="home-section m-0">
            <Link
              href={href}
              className="home-cue-link inline-flex min-h-[var(--control-lg)] items-center gap-1 rounded-[var(--radius-sm)] text-inherit no-underline pointer-coarse:min-h-[var(--hit-min)]"
            >
              {copy.s.teamTitle}
              <ChevronRight
                aria-hidden
                className="home-row-cue size-4 text-label-secondary rtl:-scale-x-100"
              />
            </Link>
          </h2>
          <div className="flex w-full min-w-0 flex-wrap items-center justify-end gap-2 sm:w-auto sm:flex-nowrap">
            {rows && rows.length > 0 ? (
              <Menu>
                <MenuTrigger asChild>
                  <button
                    type="button"
                    title={selected?.name ?? copy.s.unknownCoach}
                    aria-label={fill(copy.t['s90.dash.team.selectCoach'], {
                      name: selected?.name ?? copy.s.unknownCoach,
                    })}
                    className="inline-flex min-h-[var(--control-lg)] max-w-64 min-w-0 items-center gap-2 rounded-[var(--radius-lg)] bg-fill-tertiary px-3 text-start text-label outline-offset-2 hover:bg-fill-quaternary focus-visible:outline focus-visible:outline-2 focus-visible:outline-tint pointer-coarse:min-h-[var(--hit-min)]"
                  >
                    <Users
                      aria-hidden
                      className="size-4 shrink-0 text-tint-text"
                    />
                    <bdi className="min-w-0 flex-1 whitespace-normal break-words text-start font-medium leading-snug">
                      {selected?.name ?? copy.s.unknownCoach}
                    </bdi>
                    <ChevronDown aria-hidden className="size-4 shrink-0" />
                  </button>
                </MenuTrigger>
                <MenuContent align="end" className="min-w-52">
                  {rows.map((row) => (
                    <MenuItem
                      key={row.id}
                      onSelect={() => setSelectedId(row.id)}
                      className="min-h-[var(--hit-min)]"
                    >
                      <span className="min-w-0 flex-1 whitespace-normal break-words">
                        <bdi>{row.name ?? copy.s.unknownCoach}</bdi>
                      </span>
                      <span className="home-cap text-label-secondary">
                        {number(row.assignedClients)}
                      </span>
                    </MenuItem>
                  ))}
                </MenuContent>
              </Menu>
            ) : null}
          </div>
        </header>

        {rows === null ? (
          <p className="home-body m-0 mt-4 text-label-secondary">
            {copy.t['s90.dash.team.unavailable']}
          </p>
        ) : rows.length === 0 ? (
          <p className="home-body m-0 mt-4 text-label-secondary">
            {copy.t['s90.dash.team.empty']}
          </p>
        ) : selected ? (
          <>
            <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <p className="home-kpi m-0 min-h-[var(--type-title-1-leading)] text-label">
                  {number(selected.assignedClients)}
                </p>
                <p className="home-body m-0 text-label-secondary">
                  {copy.t['s90.dash.team.assignedClients']}
                </p>
              </div>
              <p
                className="home-body m-0 text-label-secondary"
                data-testid="team-period"
              >
                {periodName}
              </p>
            </div>

            <div
              role="img"
              aria-label={fill(copy.t['s90.dash.team.chart'], {
                coach: selected.name ?? copy.s.unknownCoach,
                period: periodName,
                plans: number(selected.completedPlans),
                followUps: number(selected.completedFollowUps),
                late: number(lateCombined),
              })}
              className="mt-4 grid min-h-64 flex-1 grid-cols-3 gap-4"
            >
              {METRICS.map((metric, index) => {
                const value = metricValue(metric.key);
                const scale =
                  value === null ||
                  value === undefined ||
                  value === 0 ||
                  maxValue === 0
                    ? 0
                    : Math.max(4, (value / maxValue) * 100) / 100;
                return (
                  <div
                    key={metric.key}
                    className="group/bar flex min-w-0 flex-col items-center text-center"
                  >
                    <p className="home-kpi m-0 text-label">{number(value)}</p>
                    <div className="relative mt-2 w-full max-w-28 flex-1 overflow-hidden rounded-[var(--radius-lg)] bg-fill-quaternary transition-colors duration-200 group-hover/bar:bg-fill-tertiary">
                      <motion.div
                        className={`absolute inset-x-0 bottom-0 h-full rounded-t-[var(--radius-md)] transition-[filter] duration-200 group-hover/bar:brightness-110 ${metric.color}`}
                        style={{ transformOrigin: 'bottom' }}
                        initial={{ scaleY: reduce ? scale : 0 }}
                        animate={{ scaleY: scale }}
                        transition={
                          reduce
                            ? { duration: 0 }
                            : {
                                duration: 0.6,
                                delay: index * 0.08,
                                ease: [0.22, 1, 0.36, 1],
                              }
                        }
                      />
                      {value === 0 ? (
                        /* A zero is a marked baseline, not a bar: no height is implied. */
                        <span
                          aria-hidden
                          className={`absolute inset-x-[30%] bottom-2 h-1 rounded-full opacity-60 ${metric.color}`}
                        />
                      ) : null}
                    </div>
                    <p className="home-body m-0 mt-2.5 min-h-[2lh] font-medium text-label-secondary">
                      {copy.t[metric.labelKey]}
                    </p>
                  </div>
                );
              })}
            </div>
          </>
        ) : null}
      </Card>
    </HomeHoverSurface>
  );
}
