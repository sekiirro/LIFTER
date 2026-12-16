'use client';

/*
 * 21st haassiib Month Picker (id 43988), adapted.
 * Upstream: components/vendor/haassiib__month-picker/commit-a/upstream/component.tsx
 * Kept: YYYY-MM value, browse-year independent of the applied month, disabled
 * future months, trigger with calendar + chevron, scale-in popover with footer.
 * Deltas: Radix Popover for dismissal and focus, the month grid written here (the
 * registry did not ship MonthGrid), prev/next steppers, "This month" instead of
 * Clear, Cairo month passed in by the server, RTL arrow keys.
 */
import * as Popover from '@radix-ui/react-popover';
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import type { Locale } from '../../lib/design/preferences';
import { shiftMonth } from './model';
import styles from './board.module.css';

export const monthLabel = (
  month: string,
  locale: Locale,
  style: 'long' | 'short' = 'long',
) =>
  new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', {
    month: style,
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));

export function MonthPicker({
  value,
  current,
  locale,
  labels,
  onChange,
}: {
  value: string;
  /** The current month in Cairo; later months cannot be chosen. */
  current: string;
  locale: Locale;
  labels: {
    previous: string;
    next: string;
    previousYear: string;
    nextYear: string;
    choose: string;
    thisMonth: string;
  };
  onChange: (month: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(Number(value.slice(0, 4)));
  const rtl = locale === 'ar';
  const name = new Intl.DateTimeFormat(rtl ? 'ar-EG-u-nu-latn' : 'en-US', {
    month: 'short',
    timeZone: 'UTC',
  });
  const pick = (month: string) => {
    setOpen(false);
    if (month !== value) onChange(month);
  };
  const onGridKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = {
      [rtl ? 'ArrowRight' : 'ArrowLeft']: -1,
      [rtl ? 'ArrowLeft' : 'ArrowRight']: 1,
      ArrowUp: -3,
      ArrowDown: 3,
    }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const buttons = [
      ...event.currentTarget.querySelectorAll<HTMLButtonElement>('button'),
    ];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const target = buttons[index + step];
    if (target && !target.disabled) target.focus();
  };

  return (
    <div className={styles.month}>
      <button
        type="button"
        className={styles.step}
        aria-label={labels.previous}
        onClick={() => onChange(shiftMonth(value, -1))}
      >
        <ChevronLeft aria-hidden className={styles.flip} />
      </button>
      <Popover.Root
        open={open}
        onOpenChange={(next) => {
          if (next) setYear(Number(value.slice(0, 4)));
          setOpen(next);
        }}
      >
        <Popover.Trigger
          className={styles.monthTrigger}
          aria-label={`${labels.choose}: ${monthLabel(value, locale)}`}
        >
          <CalendarDays aria-hidden />
          <span>{monthLabel(value, locale)}</span>
          <ChevronDown aria-hidden data-open={open || undefined} />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            className={styles.popover}
            align="end"
            sideOffset={6}
            dir={rtl ? 'rtl' : 'ltr'}
            aria-label={labels.choose}
          >
            <div className={styles.yearRow}>
              <button
                type="button"
                className={styles.step}
                aria-label={labels.previousYear}
                onClick={() => setYear(year - 1)}
              >
                <ChevronLeft aria-hidden className={styles.flip} />
              </button>
              <strong aria-live="polite">{year}</strong>
              <button
                type="button"
                className={styles.step}
                aria-label={labels.nextYear}
                disabled={year >= Number(current.slice(0, 4))}
                onClick={() => setYear(year + 1)}
              >
                <ChevronRight aria-hidden className={styles.flip} />
              </button>
            </div>
            <div className={styles.monthGrid} onKeyDown={onGridKey}>
              {Array.from({ length: 12 }, (_, index) => {
                const month = `${year}-${String(index + 1).padStart(2, '0')}`;
                return (
                  <button
                    key={month}
                    type="button"
                    disabled={month > current}
                    aria-current={month === value ? 'date' : undefined}
                    data-current={month === current || undefined}
                    aria-label={monthLabel(month, locale)}
                    onClick={() => pick(month)}
                  >
                    {name.format(new Date(`${month}-01T00:00:00Z`))}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className={styles.thisMonth}
              onClick={() => pick(current)}
            >
              {labels.thisMonth}
            </button>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <button
        type="button"
        className={styles.step}
        aria-label={labels.next}
        disabled={value >= current}
        onClick={() => onChange(shiftMonth(value, 1))}
      >
        <ChevronRight aria-hidden className={styles.flip} />
      </button>
    </div>
  );
}
