'use client';

/*
 * C27 deepraj21 glass-date-picker, Commit B (P05 direct vendor port, R4).
 * Upstream: components/vendor/deepraj21__glass-date-picker/commit-a/upstream/src/components/ui/glass-date-picker.tsx
 * Kept: Radix Popover anchor/portal/content, useActiveIndicator sliding selected-day bubble (500ms cubic-bezier(0.34,1.3,0.64,1)),
 * directional month title slide (320ms cubic-bezier(0.22,1,0.36,1)), open/close popover transitions (360ms/120ms),
 * Arrow/PageUp/PageDown keyboard navigation.
 * Deltas (components/vendor/deepraj21__glass-date-picker/DELTA-P05.md): LiquidGlass removed -> solid Apple surface,
 * Hugeicons -> Lucide, ARIA grid rows/columnheaders/gridcells (S03), AA contrast for selectable adjacent dates (S03),
 * RTL chevron & arrow mirroring + collision-aware popover + 44pt coarse targets (S12), reduced motion.
 */
import * as React from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useActiveIndicator } from '../vendor/deepraj21__glass-date-picker/commit-a/upstream/src/components/ui/glass-date-picker-utils/use-active-indicator';
import styles from './record-date-picker.module.css';

const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const addMonths = (d: Date, n: number) =>
  new Date(d.getFullYear(), d.getMonth() + n, 1);
const sameDay = (a?: Date, b?: Date) =>
  !!a && !!b && a.toDateString() === b.toDateString();
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export type RecordDatePickerProps = {
  value?: Date;
  onChange?: (date: Date) => void;
  min?: Date;
  max?: Date;
  locale: 'en' | 'ar';
  label: string;
  placeholder: string;
  prevMonthLabel: string;
  nextMonthLabel: string;
  weekStartsOn?: 0 | 1 | 6;
  /** Lets the title jump straight to a month or a year, for dates that can be far away. */
  jump?: { month: string; year: string };
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  autoFocus?: boolean;
  disabled?: boolean;
  className?: string;
  triggerRef?: React.Ref<HTMLButtonElement>;
};

export function RecordDatePicker({
  value,
  onChange,
  min,
  max,
  locale,
  label,
  placeholder,
  prevMonthLabel,
  nextMonthLabel,
  weekStartsOn = 0,
  jump,
  id,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  autoFocus,
  disabled = false,
  className,
  triggerRef,
}: RecordDatePickerProps) {
  const [open, setOpen] = React.useState(false);
  const [month, setMonth] = React.useState(() =>
    addMonths(value ?? new Date(), 0),
  );
  const [slide, setSlide] = React.useState<1 | -1>(1);
  const [today] = React.useState<Date>(() => startOfDay(new Date()));
  const handleOpenChange = (next: boolean) => {
    if (disabled && next) return;
    if (next && value) setMonth(addMonths(value, 0));
    setOpen(next);
  };

  const gridRef = React.useRef<HTMLDivElement>(null);
  const rect = useActiveIndicator(gridRef, '[data-selected="true"]');
  const rtl = locale === 'ar';
  const intlLocale = rtl ? 'ar-EG-u-nu-latn' : 'en-US';

  const isDisabled = (d: Date) =>
    (min !== undefined && d < startOfDay(min)) ||
    (max !== undefined && d > startOfDay(max));

  const select = (d: Date, closeOnSelect: boolean) => {
    if (isDisabled(d)) return;
    onChange?.(d);
    if (
      d.getMonth() !== month.getMonth() ||
      d.getFullYear() !== month.getFullYear()
    ) {
      setSlide(d > month ? 1 : -1);
      setMonth(addMonths(d, 0));
    }
    if (closeOnSelect) {
      setOpen(false);
    } else {
      requestAnimationFrame(() =>
        gridRef.current
          ?.querySelector<HTMLButtonElement>(`[data-day="${iso(d)}"]`)
          ?.focus(),
      );
    }
  };

  const go = (n: 1 | -1) => {
    setSlide(n);
    setMonth((m) => addMonths(m, n));
  };

  const first = addDays(month, -((month.getDay() - weekStartsOn + 7) % 7));
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i));
  const weeks = Array.from({ length: 6 }, (_, w) =>
    days.slice(w * 7, w * 7 + 7),
  );

  const weekdayNarrow = React.useMemo(
    () => new Intl.DateTimeFormat(intlLocale, { weekday: 'narrow' }),
    [intlLocale],
  );
  const weekdayLong = React.useMemo(
    () => new Intl.DateTimeFormat(intlLocale, { weekday: 'long' }),
    [intlLocale],
  );
  const fullDateFmt = React.useMemo(
    () =>
      new Intl.DateTimeFormat(intlLocale, {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      }),
    [intlLocale],
  );
  const triggerFmt = React.useMemo(
    () =>
      new Intl.DateTimeFormat(intlLocale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
    [intlLocale],
  );
  const title = React.useMemo(
    () =>
      new Intl.DateTimeFormat(intlLocale, {
        month: 'long',
        year: 'numeric',
      }).format(month),
    [intlLocale, month],
  );

  const weekdays = Array.from({ length: 7 }, (_, i) => {
    const sample = addDays(first, i);
    return {
      short: weekdayNarrow.format(sample),
      long: weekdayLong.format(sample),
    };
  });

  const focusDay =
    value &&
    value.getMonth() === month.getMonth() &&
    value.getFullYear() === month.getFullYear()
      ? value
      : month;

  const PrevIcon = rtl ? ChevronRight : ChevronLeft;
  const NextIcon = rtl ? ChevronLeft : ChevronRight;
  const jumpTo = (next: Date) => {
    setSlide(next > month ? 1 : -1);
    setMonth(next);
  };
  const firstYear = min?.getFullYear() ?? today.getFullYear() - 100;
  const lastYear = max?.getFullYear() ?? today.getFullYear() + 10;
  const monthFmt = new Intl.DateTimeFormat(intlLocale, { month: 'long' });
  const slidePx = `${slide * (rtl ? -24 : 24)}px`;

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={handleOpenChange}>
      <PopoverPrimitive.Trigger
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        autoFocus={autoFocus}
        aria-label={
          value
            ? `${label}: ${triggerFmt.format(value)}`
            : `${label}: ${placeholder}`
        }
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid || undefined}
        className={
          className ? `${styles.trigger} ${className}` : styles.trigger
        }
        data-c27-trigger
      >
        <Calendar size={15} className={styles.triggerIcon} aria-hidden />
        <span className={value ? undefined : styles.triggerPlaceholder}>
          {value ? (
            <bdi dir={rtl ? 'rtl' : 'ltr'}>{triggerFmt.format(value)}</bdi>
          ) : (
            placeholder
          )}
        </span>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={8}
          collisionPadding={12}
          avoidCollisions
          dir={rtl ? 'rtl' : 'ltr'}
          className={styles.popover}
          data-c27-calendar
        >
          <div className={styles.header}>
            <div className={styles.titleWrap}>
              <div
                key={jump ? 'jump' : title}
                aria-live="polite"
                className={styles.title}
                style={{ '--slide-from': slidePx } as React.CSSProperties}
              >
                {jump ? (
                  <>
                    <label className={styles.jump}>
                      <span key={title} aria-hidden>
                        {monthFmt.format(month)}
                      </span>
                      <ChevronDown size={13} aria-hidden />
                      <select
                        aria-label={jump.month}
                        value={month.getMonth()}
                        onChange={(e) =>
                          jumpTo(
                            new Date(
                              month.getFullYear(),
                              Number(e.currentTarget.value),
                              1,
                            ),
                          )
                        }
                      >
                        {Array.from({ length: 12 }, (_, i) => (
                          <option key={i} value={i}>
                            {monthFmt.format(new Date(2024, i, 1))}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className={styles.jump}>
                      <span key={month.getFullYear()} aria-hidden>
                        {month.getFullYear()}
                      </span>
                      <ChevronDown size={13} aria-hidden />
                      <select
                        aria-label={jump.year}
                        value={month.getFullYear()}
                        onChange={(e) =>
                          jumpTo(
                            new Date(
                              Number(e.currentTarget.value),
                              month.getMonth(),
                              1,
                            ),
                          )
                        }
                      >
                        {Array.from(
                          { length: lastYear - firstYear + 1 },
                          (_, i) => lastYear - i,
                        ).map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                ) : (
                  title
                )}
              </div>
            </div>
            <div className={styles.navGroup}>
              <button
                type="button"
                className={styles.navBtn}
                aria-label={prevMonthLabel}
                onClick={() => go(-1)}
              >
                <PrevIcon size={18} aria-hidden />
              </button>
              <button
                type="button"
                className={styles.navBtn}
                aria-label={nextMonthLabel}
                onClick={() => go(1)}
              >
                <NextIcon size={18} aria-hidden />
              </button>
            </div>
          </div>

          <div
            ref={gridRef}
            role="grid"
            aria-label={title}
            className={styles.grid}
            onKeyDown={(e) => {
              const base = value ?? focusDay;
              const leftStep = rtl ? 1 : -1;
              const rightStep = rtl ? -1 : 1;
              const moves: Record<string, Date> = {
                ArrowLeft: addDays(base, leftStep),
                ArrowRight: addDays(base, rightStep),
                ArrowUp: addDays(base, -7),
                ArrowDown: addDays(base, 7),
                PageUp: new Date(
                  base.getFullYear(),
                  base.getMonth() - 1,
                  base.getDate(),
                ),
                PageDown: new Date(
                  base.getFullYear(),
                  base.getMonth() + 1,
                  base.getDate(),
                ),
              };
              const target = moves[e.key];
              if (target) {
                e.preventDefault();
                select(target, false);
              }
            }}
          >
            {rect ? (
              <span
                aria-hidden
                className={styles.indicator}
                style={{
                  left: rect.left,
                  top: rect.top,
                  width: rect.width,
                  height: rect.height,
                }}
              />
            ) : null}

            <div role="row" className={styles.row}>
              {weekdays.map((wd, i) => (
                <div
                  key={i}
                  role="columnheader"
                  aria-label={wd.long}
                  className={styles.weekday}
                >
                  {wd.short}
                </div>
              ))}
            </div>

            {weeks.map((week, wi) => (
              <div key={wi} role="row" className={styles.row}>
                {week.map((d) => {
                  const outside = d.getMonth() !== month.getMonth();
                  const selected = sameDay(d, value) && !outside;
                  const isToday = sameDay(d, today);
                  const off = isDisabled(d);
                  return (
                    <div
                      key={iso(d)}
                      role="gridcell"
                      aria-selected={selected}
                      className={styles.cell}
                    >
                      <button
                        type="button"
                        data-day={iso(d)}
                        data-outside={outside ? 'true' : undefined}
                        data-selected={selected ? 'true' : undefined}
                        data-no-indicator={
                          selected && !rect ? 'true' : undefined
                        }
                        data-today={isToday ? 'true' : undefined}
                        aria-current={isToday ? 'date' : undefined}
                        aria-label={fullDateFmt.format(d)}
                        disabled={off}
                        tabIndex={sameDay(d, focusDay) ? 0 : -1}
                        onClick={() => select(d, true)}
                        className={styles.dayBtn}
                      >
                        {d.getDate()}
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
