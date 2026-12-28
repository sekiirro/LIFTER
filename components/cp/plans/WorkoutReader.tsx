'use client';

import { AnimatePresence, motion } from 'motion/react';
import { InfoTip } from '../core/InfoTip';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown, Moon, PlayCircle, Repeat2 } from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import { cpCopy } from '../../../lib/client-portal/copy';
import {
  formatUiNumber,
  localizeUiDigits,
} from '../../../lib/i18n/format-digits';
import type {
  WorkoutExportDay,
  WorkoutExportItem,
  WorkoutExportPayload,
} from '../../../lib/workout-planner/export-payload';
import { spring } from '../core/motion';
import { usePrefersReducedMotion } from '../core/usePrefersReducedMotion';
import styles from './WorkoutReader.module.css';

/** Approved F17 labels (S58-PO-5), resolved on the server. */
export type WorkoutLabels = {
  restDay: string;
  warmUp: string;
  working: string;
  bodyweight: string;
  addedWeight: string;
  assisted: string;
  load: string;
  setType: string;
  description: string;
  notes: string;
  alternatives: string;
};

export function safeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:'
      ? u.toString()
      : null;
  } catch {
    return null;
  }
}

function repsText(item: WorkoutExportItem, locale: Locale): string | null {
  if (!item.reps) return null;
  const n = (v: number) => formatUiNumber(v, locale);
  return 'value' in item.reps
    ? n(item.reps.value)
    : `${n(item.reps.min)}–${n(item.reps.max)}`;
}

function alternativeCount(count: number, locale: Locale) {
  const value = formatUiNumber(count, locale);
  if (locale === 'en')
    return count === 1 ? '1 alternative' : value + ' alternatives';
  if (count === 1) return 'بديل واحد';
  if (count === 2) return 'بديلين';
  return value + (count % 100 >= 3 && count % 100 <= 10 ? ' بدائل' : ' بديل');
}

function loadText(
  set: WorkoutExportItem['sets'][number],
  labels: WorkoutLabels,
  locale: Locale,
): string {
  if (set.load.mode === 'bodyweight') return labels.bodyweight;
  const mode =
    set.load.mode === 'added_weight' ? labels.addedWeight : labels.assisted;
  return `${mode} \u2066${localizeUiDigits(set.load.value, locale)} ${set.load.unit}\u2069`;
}

function Exercise({
  item,
  index,
  locale,
  labels,
}: {
  item: WorkoutExportItem;
  index: number;
  locale: Locale;
  labels: WorkoutLabels;
}) {
  const t = cpCopy(locale);
  const L = (s: string) => localizeUiDigits(s, locale);
  const n = (v: number) => formatUiNumber(v, locale);
  const reduce = usePrefersReducedMotion();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const working = item.sets.filter((s) => s.type === 'working').length;
  const warmups = item.sets.length - working;
  const reps = repsText(item, locale);
  const video = safeUrl(item.videoUrl);
  const hasDetails =
    item.sets.length > 0 ||
    item.description ||
    item.notes ||
    item.alternatives.length > 0 ||
    video;

  const chips: string[] = [];
  if (working && reps)
    chips.push(t('workout.setsReps', { sets: n(working), reps }));
  else if (working) chips.push(L(t('workout.setsOnly', { n: n(working) })));
  else if (reps) chips.push(`${t('workout.reps')} ${reps}`);
  if (item.restSec !== undefined)
    chips.push(L(t('workout.rest', { n: n(item.restSec) })));
  if (item.rir !== undefined)
    chips.push(L(t('workout.rir', { n: n(item.rir) })));
  if (warmups) chips.push(L(t('workout.warmups', { n: n(warmups) })));
  if (video) chips.push(t('workout.watch'));
  if (item.alternatives.length)
    chips.push(alternativeCount(item.alternatives.length, locale));

  return (
    <li className={styles.exercise} data-open={open ? '' : undefined}>
      <div className={styles.exHead}>
        <span className={styles.exIndex} aria-hidden>
          {n(index + 1)}
        </span>
        <div className={styles.exMain}>
          <h3 className={styles.exName}>
            <bdi dir="ltr" lang="en">
              {item.name}
            </bdi>
          </h3>
          {chips.length ? (
            <ul className={styles.chips}>
              {chips.map((c, i) => (
                <li key={c} className={styles.chip}>
                  {i === 0 && working && reps ? <bdi dir="ltr">{c}</bdi> : c}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {hasDetails ? (
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={open}
            aria-controls={open ? panelId : undefined}
            onClick={() => setOpen((v) => !v)}
          >
            <span className={styles.srOnly}>
              {open ? t('workout.hideDetails') : t('workout.showDetails')}{' '}
            </span>
            <span className={styles.srOnly} dir="ltr" lang="en">
              {item.name}
            </span>
            <ChevronDown size={20} aria-hidden className={styles.toggleIcon} />
          </button>
        ) : null}
      </div>
      {open ? (
        <motion.div
          id={panelId}
          className={styles.panel}
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.15 }}
        >
          <div className={styles.panelInner}>
            {item.description ? (
              <div className={styles.block}>
                <h4 className={styles.blockTitle}>{labels.description}</h4>
                <p className={styles.text}>
                  <bdi>{item.description}</bdi>
                </p>
              </div>
            ) : null}
            {/* Static set prescriptions need row and column headers without interactive grid controls. */}
            {item.sets.length ? (
              <table className={styles.sets}>
                <thead>
                  <tr>
                    <th scope="col">{t('workout.set')}</th>
                    <th scope="col">{labels.setType}</th>
                    <th scope="col">{labels.load}</th>
                  </tr>
                </thead>
                <tbody>
                  {item.sets.map((s, i) => (
                    <tr key={i} data-type={s.type}>
                      <td className={styles.num}>{n(i + 1)}</td>
                      <td>
                        {s.type === 'warmup' ? labels.warmUp : labels.working}
                      </td>
                      <td>
                        <bdi>{loadText(s, labels, locale)}</bdi>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            {item.notes ? (
              <div className={styles.block}>
                <h4 className={styles.blockTitle}>{labels.notes}</h4>
                <p className={styles.text}>
                  <bdi>{item.notes}</bdi>
                </p>
              </div>
            ) : null}
            {item.alternatives.length ? (
              <div className={styles.block}>
                <h4 className={styles.blockTitle}>
                  <Repeat2 size={15} aria-hidden /> {labels.alternatives}
                </h4>
                <ul className={styles.alts}>
                  {item.alternatives.map((alt, i) => {
                    const altVideo = safeUrl(alt.videoUrl);
                    return (
                      <li key={i} className={styles.alt}>
                        <bdi dir="ltr" lang="en">
                          {alt.name}
                        </bdi>
                        {altVideo ? (
                          <a
                            className={styles.altVideo}
                            href={altVideo}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={t('workout.alternativeVideo', {
                              name: alt.name,
                            })}
                          >
                            <PlayCircle size={18} aria-hidden />
                          </a>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
            {video ? (
              <a
                className={`${styles.watch} cp-press`}
                href={video}
                target="_blank"
                rel="noopener noreferrer"
              >
                <PlayCircle size={18} aria-hidden />
                {t('workout.watch')}
              </a>
            ) : null}
          </div>
        </motion.div>
      ) : null}
    </li>
  );
}

function dayLabel(
  day: WorkoutExportDay,
  index: number,
  locale: Locale,
  labels: WorkoutLabels,
) {
  const t = cpCopy(locale);
  const name = localizeUiDigits(
    t('workout.dayN', { n: formatUiNumber(index + 1, locale) }),
    locale,
  );
  const sub = day.kind === 'rest' ? labels.restDay : (day.title ?? '');
  return { name, sub };
}

/**
 * P7-3 — read-only workout plan (no logging; deferred). Days are a segmented
 * tablist (21st 26923 structure, arrow-key roving), exercises are rows with
 * summary chips that expand into sets, notes, alternatives and coach video
 * (21st Workout Card 8218 structure). Exercise names stay English (F17).
 */
export function WorkoutReader({
  locale,
  payload,
  labels,
}: {
  locale: Locale;
  payload: WorkoutExportPayload;
  labels: WorkoutLabels;
}) {
  const t = cpCopy(locale);
  const L = (s: string) => localizeUiDigits(s, locale);
  const reduce = usePrefersReducedMotion();
  const firstSession = Math.max(
    0,
    payload.days.findIndex((d) => d.kind === 'session'),
  );
  const [active, setActive] = useState(firstSession);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const base = useId();
  const day = payload.days[active];

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = payload.days.length - 1;
    const forward = locale === 'ar' ? 'ArrowLeft' : 'ArrowRight';
    const back = locale === 'ar' ? 'ArrowRight' : 'ArrowLeft';
    let next: number | null = null;
    if (e.key === forward) next = active === last ? 0 : active + 1;
    else if (e.key === back) next = active === 0 ? last : active - 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = last;
    if (next === null) return;
    e.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
    tabs.current[next]?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: reduce ? 'auto' : 'smooth',
    });
  };

  if (!payload.days.length)
    return <p className={styles.empty}>{t('workout.empty')}</p>;

  return (
    <div className={styles.reader}>
      <div className={styles.tabsScroller}>
        <div
          role="tablist"
          aria-label={t('workout.days')}
          data-tour="workout-days"
          className={styles.tabs}
          onKeyDown={onKey}
        >
          {payload.days.map((d, i) => {
            const { name, sub } = dayLabel(d, i, locale, labels);
            const selected = i === active;
            return (
              <button
                key={i}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`${base}-tab-${i}`}
                aria-selected={selected}
                aria-controls={`${base}-panel`}
                tabIndex={selected ? 0 : -1}
                className={styles.tab}
                data-rest={d.kind === 'rest' ? '' : undefined}
                onClick={() => setActive(i)}
              >
                {selected ? (
                  <motion.span
                    layoutId={`${base}-thumb`}
                    className={styles.thumb}
                    transition={spring.ui}
                    aria-hidden
                  />
                ) : null}
                <span className={styles.tabName}>{name}</span>
                {sub ? (
                  <span className={styles.tabSub}>
                    <bdi>{sub}</bdi>
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <section
        id={`${base}-panel`}
        role="tabpanel"
        aria-labelledby={`${base}-tab-${active}`}
        className={styles.day}
        tabIndex={0}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={active}
            initial={reduce ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: reduce ? 0 : 0.1 } }}
            transition={{
              duration: reduce ? 0 : 0.2,
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            {day?.kind === 'rest' ? (
              <div className={styles.rest}>
                <span className={styles.restIcon} aria-hidden>
                  <Moon size={26} strokeWidth={1.8} />
                </span>
                <h2 className={styles.dayTitle}>
                  {t('workout.restDay.title')}
                </h2>
                <p className={styles.text}>{t('workout.restDay.body')}</p>
                {day.notes ? (
                  <p className={styles.dayNotes}>
                    <bdi>{day.notes}</bdi>
                  </p>
                ) : null}
              </div>
            ) : day ? (
              <>
                <header className={styles.dayHead}>
                  <h2 className={styles.dayTitle}>
                    <bdi>
                      {day.title || dayLabel(day, active, locale, labels).name}
                    </bdi>
                  </h2>
                  <p className={styles.dayMeta}>
                    {day.items.length === 1
                      ? t('workout.oneExercise')
                      : L(
                          t('workout.exercises', {
                            n: formatUiNumber(day.items.length, locale),
                          }),
                        )}
                    {(() => {
                      const workingSets = day.items.reduce(
                        (sum, it) =>
                          sum +
                          it.sets.filter((s) => s.type === 'working').length,
                        0,
                      );
                      return workingSets > 0
                        ? `${locale === 'ar' ? '، ' : ' · '}${localizeUiDigits(
                            t('workout.setsOnly', {
                              n: formatUiNumber(workingSets, locale),
                            }),
                            locale,
                          )}`
                        : '';
                    })()}{' '}
                    <InfoTip label={t('info.workout.label')}>
                      {t('info.workout')}
                    </InfoTip>
                  </p>
                  {day.notes ? (
                    <p className={styles.dayNotes}>
                      <bdi>{day.notes}</bdi>
                    </p>
                  ) : null}
                </header>
                {day.items.length ? (
                  <ol className={styles.list} data-tour="workout-exercises">
                    {day.items.map((item, i) => (
                      <Exercise
                        key={i}
                        item={item}
                        index={i}
                        locale={locale}
                        labels={labels}
                      />
                    ))}
                  </ol>
                ) : (
                  <p className={styles.empty}>{t('workout.empty')}</p>
                )}
              </>
            ) : null}
          </motion.div>
        </AnimatePresence>
      </section>
    </div>
  );
}
