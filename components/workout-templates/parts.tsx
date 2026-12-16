'use client';

// Segmented control adapted from 21st.dev @ddoemonn/segmented-control (C69):
// same radiogroup, arrow keys and sliding thumb; app tokens, layout-id thumb.
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { useId, type KeyboardEvent } from 'react';
import type { Copy } from './copy';
import type { Day } from './model';
import styles from './templates.module.css';

export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const reduced = useReducedMotion();
  const id = useId();
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
    const backward = rtl ? 'ArrowRight' : 'ArrowLeft';
    const step =
      event.key === 'ArrowDown' || event.key === forward
        ? 1
        : event.key === 'ArrowUp' || event.key === backward
          ? -1
          : 0;
    if (!step) return;
    event.preventDefault();
    const index = options.findIndex((o) => o.value === value);
    const next = (index + step + options.length) % options.length;
    onChange(options[next]!.value);
    const buttons = event.currentTarget.parentElement!.children;
    (buttons[next] as HTMLElement).focus();
  };
  return (
    <LayoutGroup id={id}>
      <div role="radiogroup" aria-label={label} className={styles.segmented}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            tabIndex={option.value === value ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={onKeyDown}
          >
            {option.value === value ? (
              <motion.span
                layoutId="thumb"
                className={styles.thumb}
                transition={
                  reduced
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 520, damping: 38 }
                }
              />
            ) : null}
            <span>{option.label}</span>
          </button>
        ))}
      </div>
    </LayoutGroup>
  );
}

export const dayName = (day: Day, t: Copy) =>
  day.name || t(day.rest ? 'rest' : 'training');

export const dayDetail = (day: Day, t: Copy) =>
  day.rest
    ? t('rest')
    : day.exercises.length
      ? t('dayTrain', { sets: day.sets, exercises: day.exercises.length })
      : t('noExercises');

/**
 * Program ribbon: one slot per program day, in order. Bar height is working
 * sets on a scale shared by every template; rest days are hollow marks and
 * training days without exercises are dashed. Day 1 stays on the left in both
 * directions, as every LIFTER time axis does.
 */
export function Ribbon({
  days,
  scale,
  t,
  selected,
  onSelect,
}: {
  days: Day[];
  scale: number;
  t: Copy;
  selected?: string | null;
  onSelect?: (id: string) => void;
}) {
  if (!days.length)
    return <span className={styles.ribbonNone}>{t('ribbonNone')}</span>;
  const label = (day: Day, i: number) =>
    `${t('dayLabel', { n: i + 1, name: dayName(day, t) })}. ${dayDetail(day, t)}`;
  const mark = (day: Day) =>
    day.rest ? (
      <span className={styles.restMark} />
    ) : day.exercises.length ? (
      <span
        className={styles.bar}
        style={{ transform: `scaleY(${Math.max(0.06, day.sets / scale)})` }}
      />
    ) : (
      <span className={styles.emptyMark} />
    );
  if (!onSelect)
    return (
      <span
        className={styles.ribbon}
        dir="ltr"
        role="img"
        aria-label={days.map(label).join('; ')}
      >
        {days.map((day, i) => (
          <span key={day.id} className={styles.slot} title={label(day, i)}>
            {mark(day)}
          </span>
        ))}
      </span>
    );
  // Day numbers and set counts stay legible up to two weeks.
  const axis = days.length <= 14;
  return (
    <div
      data-axis={axis || undefined}
      className={styles.ribbonLarge}
      dir="ltr"
      role="group"
      aria-label={t('ribbon')}
    >
      {days.map((day, i) => (
        <button
          key={day.id}
          type="button"
          className={styles.slot}
          aria-label={label(day, i)}
          aria-pressed={selected === day.id}
          data-tip={label(day, i)}
          data-edge={
            i < days.length / 3
              ? 'start'
              : i >= (days.length * 2) / 3
                ? 'end'
                : undefined
          }
          onClick={() => onSelect(day.id)}
        >
          {axis ? (
            <>
              <span className={styles.plot}>
                {day.exercises.length ? (
                  // Chart annotations are drawn from data-n: the button's name already states both numbers.
                  <span
                    aria-hidden
                    className={styles.value}
                    data-n={day.sets}
                    style={{
                      insetBlockEnd: `${Math.max(0.06, day.sets / scale) * 100}%`,
                    }}
                  />
                ) : null}
                {mark(day)}
              </span>
              <span aria-hidden className={styles.axis} data-n={i + 1} />
            </>
          ) : (
            mark(day)
          )}
        </button>
      ))}
    </div>
  );
}
