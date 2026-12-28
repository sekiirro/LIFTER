'use client';

/** One month to choose a day from, part of the page and not a window over it. Arrow keys walk the days. */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef, useState } from 'react';
import { addDays, lengthOf, monthOf, shiftMonth } from './model';
import { useFin } from './store';
import { longDay } from './words';

export function Cal({
  value,
  min,
  max,
  onChange,
}: {
  value: string;
  min: string;
  max: string;
  onChange: (day: string) => void;
}) {
  const { locale, rtl, mName, x } = useFin(),
    [month, setMonth] = useState(monthOf(value)),
    box = useRef<HTMLDivElement>(null),
    start = 6;
  const lead = (new Date(`${month}-01T12:00:00Z`).getUTCDay() - start + 7) % 7,
    days = Array.from(
      { length: lengthOf(month) },
      (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`,
    ),
    names = Array.from({ length: 7 }, (_, i) =>
      new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', {
        weekday: 'narrow',
        timeZone: 'UTC',
      }).format(new Date(`2023-01-0${1 + ((start + i) % 7)}T12:00:00Z`)),
    );
  const at = monthOf(value) === month ? value : null,
    go = (day: string) => {
      if (day < min || day > max) return;
      setMonth(monthOf(day));
      requestAnimationFrame(() =>
        box.current?.querySelector<HTMLElement>(`[data-day="${day}"]`)?.focus(),
      );
    };
  return (
    <div ref={box} className="cal" role="group" aria-label={x.calendar}>
      <header>
        <b aria-live="polite">
          {mName(month)} {month.slice(0, 4)}
        </b>
        <span>
          <button
            type="button"
            aria-label={x.prev}
            disabled={month <= monthOf(min)}
            onClick={() => setMonth(shiftMonth(month, -1))}
          >
            <ChevronLeft size={17} aria-hidden />
          </button>
          <button
            type="button"
            aria-label={x.next}
            disabled={month >= monthOf(max)}
            onClick={() => setMonth(shiftMonth(month, 1))}
          >
            <ChevronRight size={17} aria-hidden />
          </button>
        </span>
      </header>
      <div
        className="cal-days"
        onKeyDown={(e) => {
          const day = (e.target as HTMLElement).dataset.day,
            side = rtl ? -1 : 1,
            by =
              e.key === 'ArrowRight'
                ? side
                : e.key === 'ArrowLeft'
                  ? -side
                  : e.key === 'ArrowDown'
                    ? 7
                    : e.key === 'ArrowUp'
                      ? -7
                      : 0;
          if (!day || !by) return;
          e.preventDefault();
          e.stopPropagation();
          go(addDays(day, by));
        }}
      >
        {names.map((n, i) => (
          <small key={i} aria-hidden>
            {n}
          </small>
        ))}
        {days.map((d, i) => (
          <button
            key={d}
            type="button"
            data-day={d}
            data-today={d === max || undefined}
            aria-pressed={d === at}
            aria-label={longDay(d, locale)}
            disabled={d > max || d < min}
            tabIndex={
              d === (at ?? (monthOf(max) === month ? max : days[0])) ? 0 : -1
            }
            style={i ? undefined : { gridColumnStart: lead + 1 }}
            onClick={() => onChange(d)}
          >
            {i + 1}
          </button>
        ))}
      </div>
    </div>
  );
}
