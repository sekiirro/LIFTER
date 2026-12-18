'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import type { Messages } from '../../../lib/i18n';
import { dayText, shiftDay, shiftMonth } from './format';
import styles from './inbox.module.css';

/*
 * Receipt-date calendar from the approved prototype. `today` is the Cairo day;
 * later days are disabled, matching the approve RPC, which rejects them.
 */
export function ReceiptCalendar({
  value,
  today,
  locale,
  messages: m,
  labelledBy,
  onPick,
  inPopover = false,
}: {
  value: string;
  today: string;
  locale: Locale;
  messages: Messages;
  labelledBy: string;
  onPick: (day: string) => void;
  inPopover?: boolean;
}) {
  const rtl = locale === 'ar';
  const weekStart = rtl ? 6 : 1;
  const [cursor, setCursor] = useState(value || today);
  const root = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(true);
  const month = cursor.slice(0, 7);
  const first = new Date(`${month}-01T12:00:00Z`);
  const offset = (first.getUTCDay() - weekStart + 7) % 7;
  const length = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const bounded = (day: string) => (day > today ? today : day);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    if (!inPopover) root.current?.scrollIntoView?.({ block: 'nearest' });
    root.current
      ?.querySelector<HTMLButtonElement>(`[data-day="${cursor}"]`)
      ?.focus({ preventScroll: true });
  }, [cursor, inPopover]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step: Record<string, number> = {
      ArrowLeft: rtl ? 1 : -1,
      ArrowRight: rtl ? -1 : 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    const weekday =
      (new Date(`${cursor}T12:00:00Z`).getUTCDay() - weekStart + 7) % 7;
    let next: string;
    if (event.key in step) next = shiftDay(cursor, step[event.key]!);
    else if (event.key === 'PageUp' || event.key === 'PageDown')
      next = shiftMonth(
        cursor,
        (event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1),
      );
    else if (event.key === 'Home') next = shiftDay(cursor, -weekday);
    else if (event.key === 'End') next = shiftDay(cursor, 6 - weekday);
    else return;
    event.preventDefault();
    moveFocus.current = true;
    setCursor(bounded(next));
  };

  const Prev = rtl ? ChevronRight : ChevronLeft;
  const Next = rtl ? ChevronLeft : ChevronRight;
  return (
    <div
      ref={root}
      role="group"
      aria-labelledby={labelledBy}
      className={styles.calendar}
      data-in-popover={inPopover || undefined}
    >
      <div className={styles.calHead}>
        <button
          type="button"
          className={styles.iconButton}
          aria-label={m['s93.in.prevMonth']}
          onClick={() => setCursor(shiftMonth(cursor, -1))}
        >
          <Prev size={16} aria-hidden="true" />
        </button>
        <strong aria-live="polite">
          {dayText(`${month}-01`, locale, { month: 'long', year: 'numeric' })}
        </strong>
        <button
          type="button"
          className={styles.iconButton}
          aria-label={m['s93.in.nextMonth']}
          disabled={month >= today.slice(0, 7)}
          onClick={() => setCursor(bounded(shiftMonth(cursor, 1)))}
        >
          <Next size={16} aria-hidden="true" />
        </button>
      </div>
      <div className={styles.week} aria-hidden="true">
        {Array.from({ length: 7 }, (_, i) => (
          // 2023-01-01 is a Sunday.
          <span key={i}>
            {dayText(shiftDay('2023-01-01', (weekStart + i) % 7), locale, {
              weekday: rtl ? 'narrow' : 'short',
            })}
          </span>
        ))}
      </div>
      <div className={styles.days} onKeyDown={onKeyDown}>
        {Array.from({ length: offset }, (_, i) => (
          <span key={`blank-${i}`} />
        ))}
        {Array.from({ length }, (_, i) => {
          const day = `${month}-${String(i + 1).padStart(2, '0')}`;
          return (
            <button
              key={day}
              type="button"
              className={styles.day}
              data-day={day}
              disabled={day > today}
              tabIndex={day === cursor ? 0 : -1}
              aria-label={dayText(day, locale, { dateStyle: 'full' })}
              aria-pressed={day === value}
              aria-current={day === today ? 'date' : undefined}
              onClick={() => onPick(day)}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <div className={styles.calFoot}>
        <button
          type="button"
          className={styles.minor}
          onClick={() => onPick(shiftDay(today, -1))}
        >
          {m['s93.in.yesterday']}
        </button>
        <button
          type="button"
          className={styles.minor}
          onClick={() => onPick(today)}
        >
          {m['s93.in.today']}
        </button>
      </div>
    </div>
  );
}
