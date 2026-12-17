'use client';

import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import styles from './primitives.module.css';

const dayMs = 86400000;
const atDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());
const sameDay = (a: Date | undefined, b: Date) =>
  !!a &&
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

export function getCalendarKeyDate(
  date: Date,
  key: string,
  direction: 'ltr' | 'rtl',
): Date | null {
  const offsets: Record<string, number> = {
    ArrowLeft: direction === 'rtl' ? dayMs : -dayMs,
    ArrowRight: direction === 'rtl' ? -dayMs : dayMs,
    ArrowUp: -7 * dayMs,
    ArrowDown: 7 * dayMs,
  };
  const offset = offsets[key];
  if (offset !== undefined) return new Date(date.getTime() + offset);
  if (key === 'PageUp' || key === 'PageDown') {
    return new Date(
      date.getFullYear(),
      date.getMonth() + (key === 'PageUp' ? -1 : 1),
      date.getDate(),
    );
  }
  return null;
}

export function GlassDatePicker({
  value,
  onChange,
  locale = 'en',
  placeholder,
  label,
  min,
  max,
  weekStartsOn = 0,
}: {
  value?: Date;
  onChange?: (date: Date) => void;
  locale?: 'en' | 'ar';
  placeholder?: string;
  label?: string;
  min?: Date;
  max?: Date;
  weekStartsOn?: 0 | 1;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(
    () =>
      new Date(
        (value ?? new Date()).getFullYear(),
        (value ?? new Date()).getMonth(),
        1,
      ),
  );
  const [focusDate, setFocusDate] = useState(() => atDay(value ?? new Date()));
  const root = useRef<HTMLDivElement>(null);
  const dayRefs = useRef(new Map<string, HTMLButtonElement>());
  const ar = locale === 'ar';
  const format = (date: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-latn' : 'en', {
      ...options,
      numberingSystem: 'latn',
    }).format(date);
  const monthLabel = format(month, { month: 'long', year: 'numeric' });
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() - weekStartsOn + 7) % 7;
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - offset);
  const days = Array.from(
    { length: 42 },
    (_, i) =>
      new Date(start.getFullYear(), start.getMonth(), start.getDate() + i),
  );
  const weekdays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(2024, 0, 7 + ((i + weekStartsOn) % 7));
    return format(d, { weekday: 'narrow' });
  });
  const close = () => {
    setOpen(false);
    document.getElementById(`${id}-trigger`)?.focus();
  };

  useEffect(() => {
    if (!open) return;
    dayRefs.current
      .get(
        `${focusDate.getFullYear()}-${String(focusDate.getMonth() + 1).padStart(2, '0')}-${String(focusDate.getDate()).padStart(2, '0')}`,
      )
      ?.focus();
  }, [focusDate, month, open]);

  useEffect(() => {
    if (!open) return;
    const listener = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', listener);
    return () => document.removeEventListener('pointerdown', listener);
  }, [open]);

  return (
    <div
      className={styles.datePicker}
      ref={root}
      dir={ar ? 'rtl' : 'ltr'}
      data-glass-date-picker
    >
      <button
        id={`${id}-trigger`}
        type="button"
        className={styles.dateTrigger}
        aria-label={label ?? (ar ? 'اختار تاريخ' : 'Choose date')}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={`${id}-calendar`}
        onClick={() => setOpen((current) => !current)}
      >
        <CalendarDays aria-hidden="true" />
        <span>
          {value
            ? format(value, {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })
            : (placeholder ?? (ar ? 'اختار تاريخ' : 'Pick a date'))}
        </span>
      </button>
      {open && (
        <section
          id={`${id}-calendar`}
          className={styles.calendar}
          role="dialog"
          aria-label={monthLabel}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              close();
            }
          }}
        >
          <header className={styles.calendarHeader}>
            <strong aria-live="polite">{monthLabel}</strong>
            <div>
              <button
                type="button"
                className={styles.calendarNav}
                aria-label={ar ? 'الشهر اللي فات' : 'Previous month'}
                onClick={() =>
                  setMonth(
                    (m) => new Date(m.getFullYear(), m.getMonth() - 1, 1),
                  )
                }
              >
                <ChevronLeft aria-hidden="true" />
              </button>
              <button
                type="button"
                className={styles.calendarNav}
                aria-label={ar ? 'الشهر الجاي' : 'Next month'}
                onClick={() =>
                  setMonth(
                    (m) => new Date(m.getFullYear(), m.getMonth() + 1, 1),
                  )
                }
              >
                <ChevronRight aria-hidden="true" />
              </button>
            </div>
          </header>
          <div
            className={styles.calendarGrid}
            role="grid"
            aria-label={monthLabel}
            onKeyDown={(event) => {
              const next = getCalendarKeyDate(
                focusDate,
                event.key,
                ar ? 'rtl' : 'ltr',
              );
              if (!next) return;
              event.preventDefault();
              setFocusDate(next);
              setMonth(new Date(next.getFullYear(), next.getMonth(), 1));
            }}
          >
            {weekdays.map((day, i) => (
              <span
                key={`${day}-${i}`}
                className={styles.weekday}
                role="columnheader"
              >
                {day}
              </span>
            ))}
            {days.map((day) => {
              const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
              const disabled =
                (!!min && atDay(day) < atDay(min)) ||
                (!!max && atDay(day) > atDay(max));
              const active = sameDay(value, day);
              return (
                <button
                  key={iso}
                  ref={(node) => {
                    if (node) dayRefs.current.set(iso, node);
                    else dayRefs.current.delete(iso);
                  }}
                  type="button"
                  role="gridcell"
                  aria-selected={active}
                  aria-current={sameDay(new Date(), day) ? 'date' : undefined}
                  tabIndex={sameDay(focusDate, day) ? 0 : -1}
                  disabled={disabled}
                  data-outside={
                    day.getMonth() !== month.getMonth() || undefined
                  }
                  className={`${styles.calendarDay} ${active ? styles.selectedDay : ''}`}
                  onFocus={() => setFocusDate(day)}
                  onClick={() => {
                    onChange?.(day);
                    setFocusDate(day);
                    close();
                  }}
                >
                  {day.getDate()}
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
