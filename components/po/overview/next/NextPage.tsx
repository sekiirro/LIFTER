'use client';

import { Plus, RotateCw } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Locale } from '../../../../lib/design/preferences';
import type { CommandCenterPeriod } from '../../../../lib/platform-owner/command-center';
import { overviewCopy } from '../../../../lib/platform-owner/command-center.copy';
import { nextCopy } from '../../../../lib/platform-owner/command-center-next.copy';
import type { Roster } from '../../../../lib/platform-owner/command-center-next';
import {
  dataOf,
  dayKey,
  monthProgress,
  type OverviewModel,
} from '../../../../lib/platform-owner/command-center-overview';
import { day, OverviewContext, Segments } from '../command/shared';
import { dates } from '../format';
import { useNumberedOptions } from '../../deck/pageKeys';
import { Details } from './Details';
import {
  NextContext,
  ReadsContext,
  useMonths,
  type Focus,
  type Next,
  type Reads,
} from './parts';
import { Pulse } from './Pulse';
import { TitleMark } from './TitleMark';
import './next.css';
import './pulse.css';

export type NextPageProps = {
  /** null while the first read is on its way. */
  model: OverviewModel | null;
  roster: Roster;
  /** Another layout for the same data, and its own waiting shape. Preview only. */
  layout?: { name: string; body: ReactNode; waiting: ReactNode };
  /** The gauge beside the title. */
  mark?: boolean;
  period: CommandCenterPeriod;
  locale: Locale;
  pending?: boolean;
  /** Asking again for the parts that failed. What is on show stays as it is. */
  retrying?: boolean;
  reads?: Reads;
  /** A workspace to open the page on. */
  start?: string;
  href: (route: string) => string;
  onPeriod: (period: CommandCenterPeriod) => void;
  onRefresh: () => void;
  onRetry?: () => void;
};

const NO_READS: Reads = {};
const PERIODS = ['this', 'last', 'all'] as const;

/** Second round of the platform overview. Prototype: the host gives it data and routes. */
export function NextPage({
  model,
  roster,
  layout,
  mark = true,
  period,
  locale,
  pending = false,
  retrying = false,
  reads = NO_READS,
  start,
  href,
  onPeriod,
  onRefresh,
  onRetry = onRefresh,
}: NextPageProps) {
  const t = overviewCopy(locale);
  const n = nextCopy(locale);
  useNumberedOptions(
    t.period,
    PERIODS,
    t.periods,
    onPeriod,
    !!model && !pending,
  );
  const [trail, setTrail] = useState<Focus[]>(
    start ? [{ on: 'space', id: start }] : [],
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const asked = useRef(false);
  useEffect(() => {
    // The recovery button leaves with the message it was in; whoever pressed it lands on the page's title.
    if (asked.current && !retrying && document.activeElement === document.body)
      heading.current?.focus({ preventScroll: true });
    asked.current = retrying;
  }, [retrying]);
  const { month, before } = useMonths(model, locale);
  const overview = useMemo(
    () => ({
      locale,
      t,
      href,
      retry: onRetry,
      pending: pending || retrying,
      focusName: null,
    }),
    [locale, t, href, onRetry, pending, retrying],
  );
  const progress = model ? monthProgress(model) : null;
  const next = useMemo<Next | null>(() => {
    if (!model) return null;
    const rows = dataOf(roster);
    return {
      n,
      model,
      scope: model.platform,
      rows,
      names: new Map((rows ?? []).map((row) => [row.id, row])),
      month,
      before,
      running: progress !== null,
      rowsPending: roster.status === 'pending',
      // From the list, a workspace opens in the same place and can go back to it.
      open: (focus) =>
        setTrail((now) =>
          focus.on === 'space' && now.at(-1)?.on === 'spaces'
            ? [...now, focus]
            : [focus],
        ),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- progress is derived from model
  }, [model, roster, n, month, before]);
  const dead =
    model &&
    [model.decisions, roster, ...Object.values(model.platform)].every(
      (part) => part.status === 'unavailable',
    );
  const time = model
    ? dates(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Africa/Cairo',
      }).format(new Date(model.asOf))
    : '';

  return (
    <OverviewContext.Provider value={overview}>
      <div
        className="ccn"
        lang={locale}
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        data-direction={layout?.name ?? 'pulse'}
        aria-busy={pending || !model}
      >
        <header className="ccn-head">
          {mark ? (
            <TitleMark
              part={!model ? 0 : progress ? progress.day / progress.length : 1}
            />
          ) : null}
          <div>
            <h1 ref={heading} tabIndex={-1}>
              {t.title}
            </h1>
            <div className="ccn-asof">
              {model ? (
                <>
                  <p title={n.refreshAt(time)}>
                    {(['long', 'short'] as const).map((size) => (
                      <span key={size} data-size={size}>
                        {n.at(
                          day(dayKey(model.asOf), locale, {
                            weekday: size,
                            day: 'numeric',
                            month: size,
                          }),
                          time,
                        )}
                      </span>
                    ))}
                  </p>
                  <button
                    type="button"
                    className="ccn-more"
                    data-tour="po-refresh"
                    aria-label={pending ? t.refreshing : t.refresh}
                    title={t.refresh}
                    aria-disabled={pending}
                    data-spin={pending || undefined}
                    onClick={() => {
                      if (!pending) onRefresh();
                    }}
                  >
                    <RotateCw size={16} aria-hidden />
                  </button>
                </>
              ) : (
                <p>
                  <span className="ccn-bone" style={{ inlineSize: 220 }}>
                    &nbsp;
                  </span>
                </p>
              )}
            </div>
          </div>
          <div className="ccn-actions" data-tour="po-period">
            <Segments
              label={t.period}
              value={period}
              options={PERIODS.map((value) => ({
                value,
                label: t.periods[value],
              }))}
              onChange={onPeriod}
            />
            <label className="ccn-pick">
              <span className="ccn-vh">{t.period}</span>
              <select
                value={period}
                onChange={(event) =>
                  onPeriod(event.target.value as CommandCenterPeriod)
                }
              >
                {PERIODS.map((value) => (
                  <option key={value} value={value}>
                    {t.periods[value]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </header>

        {!model || !next ? (
          (layout?.waiting ?? <Waiting />)
        ) : dead ? (
          <section className="ccn-start" role="alert">
            <h2>{t.allFailed}</h2>
            <p>{t.allFailedBody}</p>
            <button
              type="button"
              className="ccn-btn"
              data-main=""
              onClick={() => {
                if (!pending && !retrying) onRetry();
              }}
              aria-disabled={pending || retrying}
            >
              <RotateCw size={16} aria-hidden />
              {t.retry}
            </button>
          </section>
        ) : model.workspaceTotal === 0 ? (
          <section className="ccn-start">
            <h2>{t.emptyTitle}</h2>
            <p>{n.emptyBody}</p>
            <Link
              href={href('/workspaces?new=1')}
              className="ccn-btn"
              data-main=""
            >
              <Plus size={16} aria-hidden />
              {t.emptyAction}
            </Link>
            <ol>
              {t.emptySteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </section>
        ) : (
          <ReadsContext.Provider value={reads}>
            <NextContext.Provider value={next}>
              <div className="ccn-body" data-stale={pending || undefined}>
                {layout?.body ?? <Pulse />}
              </div>
              <Details
                focus={trail.at(-1) ?? null}
                onClose={() => setTrail([])}
                onBack={
                  trail.length > 1 ? () => setTrail(trail.slice(0, -1)) : null
                }
              />
            </NextContext.Provider>
          </ReadsContext.Provider>
        )}
      </div>
    </OverviewContext.Provider>
  );
}

/** The page's own shape while it loads: same rows, same heights, so nothing jumps when data lands. */
export function Waiting() {
  return (
    <div className="ccn-body ccn-wait" aria-hidden>
      <div className="ccn-wide ccn-pulse">
        <div style={{ blockSize: 'var(--h-clients)' }}>
          <span
            className="ccn-bone"
            style={{ inlineSize: 220, blockSize: 40 }}
          />
          <span
            className="ccn-bone"
            style={{
              blockSize: 'calc(var(--h-clients) - 48px)',
              marginBlockStart: 8,
            }}
          />
        </div>
        <div className="ccn-first" data-n={3}>
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="ccn-card"
              style={{ blockSize: 'var(--h-first)' }}
            />
          ))}
        </div>
      </div>
      <div className="ccn-phone ccn-pulse">
        <div className="ccn-card" style={{ blockSize: 'var(--h-decision)' }} />
        <span
          className="ccn-bone"
          style={{ blockSize: 'var(--h-clients-s)' }}
        />
        <ul className="ccn-tiles">
          {[0, 1, 2, 3].map((i) => (
            <li
              key={i}
              className="ccn-tile"
              style={{ blockSize: 'var(--h-tile)' }}
            />
          ))}
        </ul>
      </div>
    </div>
  );
}
