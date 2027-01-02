'use client';

import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import type { Locale } from '../../../lib/design/preferences';
import {
  BUCKETS,
  trainerLoads,
  type Bucket,
  type BoardRow,
  type Tab,
} from '../../../lib/workforce/checkin-board-model';
import { Count, initials, num, type Tip } from '../../team/bits';
import { cn } from '../../../lib/utils';
import type { T } from './format';
import s from './board.module.css';

const grow = { duration: 0.5, ease: [0.32, 0.72, 0, 1] as const };

/** The numbers come counted from the database: they are never those of the rows that happen to be loaded. */
export function StatusCard({
  counts: c,
  whose,
  disputed,
  locale,
  t,
  tip,
  tab,
  bucket,
  onTab,
  onBucket,
}: {
  counts: Record<Bucket, number>;
  /** Whose numbers these are, and of which time. */
  whose: string;
  /** In nobody's hands here: counted beside the five, never among those that wait. */
  disputed: { label: string; n: number; on: boolean; press: () => void };
  locale: Locale;
  t: T;
  tip: Tip;
  tab: Tab | null;
  bucket: Bucket | null;
  onTab: (tab: Tab) => void;
  onBucket: (bucket: Bucket) => void;
}) {
  const done = c.onTime + c.late;
  const metrics: { tab: Tab; label: string; value: number; note: string }[] = [
    {
      tab: 'review',
      label: t('s95.ci.needs'),
      value: c.overdue + c.awaiting,
      note: t('s95.ci.needsNote', { n: num(c.overdue, locale) }),
    },
    {
      tab: 'reviewed',
      label: t('s95.ci.reviewed'),
      value: done,
      note: done
        ? t('s95.ci.reviewedNote', {
            n: num(Math.round((c.onTime / done) * 100), locale),
          })
        : t('s95.ci.reviewedNone'),
    },
    {
      tab: 'overdue',
      label: t('s95.ci.overdue'),
      value: c.overdue + c.late,
      note: t('s95.ci.overdueNote', {
        open: num(c.overdue, locale),
        late: num(c.late, locale),
      }),
    },
    {
      tab: 'all',
      label: t('s95.ci.all'),
      value: BUCKETS.reduce((n, key) => n + c[key], disputed.n),
      note: t('s95.ci.allNote', { n: num(c.missing, locale) }),
    },
  ];
  return (
    <section className={cn(s.card, s.status)} aria-labelledby="ci-status">
      <h2 id="ci-status" className="sr-only">
        {t('s95.ci.status')}
      </h2>
      <p className={s.whose} data-testid="checkins-whose">
        {whose}
      </p>
      <div className={s.metrics}>
        {metrics.map((m) => (
          <button
            key={m.tab}
            type="button"
            className={s.metric}
            aria-pressed={tab === m.tab && !bucket}
            onClick={() => onTab(m.tab)}
          >
            <span>{m.label}</span>
            <strong>
              <Count value={m.value} locale={locale} />
            </strong>
            <small>{m.note}</small>
          </button>
        ))}
      </div>
      <div className={s.bar} aria-hidden="true">
        {BUCKETS.filter((key) => c[key]).map((key) => (
          <span
            key={key}
            className={s.seg}
            data-b={key}
            data-dim={(bucket && bucket !== key) || undefined}
            style={{ flexGrow: c[key] }}
            onClick={() => onBucket(key)}
            {...tip.bind({
              title: `${t(`s95.ci.b.${key}`)} · ${num(c[key], locale)}`,
            })}
          />
        ))}
      </div>
      <ul className={s.legend}>
        {BUCKETS.map((key) => (
          <li key={key}>
            <button
              type="button"
              aria-pressed={bucket === key}
              onClick={() => onBucket(key)}
            >
              <i data-b={key} aria-hidden="true" />
              {t(`s95.ci.b.${key}`)}
              <b>{num(c[key], locale)}</b>
            </button>
          </li>
        ))}
        {disputed.n ? (
          <li>
            <button
              type="button"
              aria-pressed={disputed.on}
              onClick={disputed.press}
            >
              <i data-b="rest" aria-hidden="true" />
              {disputed.label}
              <b>{num(disputed.n, locale)}</b>
            </button>
          </li>
        ) : null}
      </ul>
    </section>
  );
}

export function TrainerCard({
  rows,
  now,
  locale,
  t,
  tip,
  selected,
  onSelect,
}: {
  rows: BoardRow[];
  now: number;
  locale: Locale;
  t: T;
  tip: Tip;
  /** null = all; '' = unassigned. */
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const reduce = useReducedMotion();
  const [all, setAll] = useState(false);
  const loads = trainerLoads(rows, now);
  const unassigned = loads.find((load) => !load.id);
  const named = loads.filter((load) => load.id);
  const slots = unassigned ? 3 : 4;
  const shown = all
    ? loads
    : [...named.slice(0, slots), ...(unassigned ? [unassigned] : [])];
  const max = Math.max(1, ...loads.map((load) => load.total));
  return (
    <section className={cn(s.card, s.trainers)} aria-labelledby="ci-trainers">
      <header className={s.cardHead}>
        <h2 id="ci-trainers">{t('s95.ci.trainers')}</h2>
        {named.length > slots ? (
          <button
            type="button"
            className={s.link}
            aria-expanded={all}
            onClick={() => setAll(!all)}
          >
            {all
              ? t('s95.ci.fewer')
              : t('s95.ci.allTrainers', { n: num(named.length, locale) })}
          </button>
        ) : null}
      </header>
      <ul className={cn(s.trainerList, all && s.scroll)}>
        {shown.map((load) => {
          const name = load.name ?? t('s95.ci.unassigned');
          const id = load.id ?? '';
          const open = load.counts.overdue + load.counts.awaiting;
          return (
            <motion.li key={id} layout={!reduce} transition={grow}>
              <button
                type="button"
                className={s.trainer}
                aria-pressed={selected === id}
                onClick={() => onSelect(id)}
                {...tip.bind({
                  title: name,
                  note: BUCKETS.map(
                    (key) =>
                      `${t(`s95.ci.b.${key}`)} ${num(load.counts[key], locale)}`,
                  ).join(' · '),
                })}
              >
                <i
                  className={s.avatar}
                  data-empty={!load.id || undefined}
                  aria-hidden="true"
                >
                  {load.id ? initials(name) : ''}
                </i>
                <bdi className={s.trainerName}>{name}</bdi>
                <span className={s.track} aria-hidden="true">
                  <span
                    className={s.bar}
                    style={{ inlineSize: `${(load.total / max) * 100}%` }}
                  >
                    {BUCKETS.filter((key) => load.counts[key]).map((key) => (
                      <span
                        key={key}
                        className={s.seg}
                        data-b={key}
                        style={{ flexGrow: load.counts[key] }}
                      />
                    ))}
                  </span>
                </span>
                <span className={s.trainerCount}>
                  {load.counts.overdue ? (
                    <b data-b="overdue">
                      {t('s95.ci.overdueCount', {
                        n: num(load.counts.overdue, locale),
                      })}
                    </b>
                  ) : null}
                  {t('s95.ci.openCount', { n: num(open, locale) })}
                </span>
              </button>
              {loads.length <= 2 ? (
                <dl className={s.figures}>
                  {BUCKETS.map((key) => (
                    <div key={key} data-b={key}>
                      <dt>{t(`s95.ci.b.${key}`)}</dt>
                      <dd>{num(load.counts[key], locale)}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </motion.li>
          );
        })}
      </ul>
    </section>
  );
}
