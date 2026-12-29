'use client';

/** A birthday. Typed as it is said; or the year, then the month, then the day, three presses from any age. */
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { digits, whole } from '../model';
import type { Newcomer } from '../store';
import { wordsFor } from '../words';
import { Pop, walk } from './Pop';

const PAGE = 20;
export function Birth({
  who,
  l,
  id,
  describedBy,
  onEnter,
  onPaste,
}: {
  who: Newcomer;
  l: Locale;
  id: string;
  describedBy: string;
  onEnter: (e: KeyboardEvent) => void;
  onPaste: (e: ClipboardEvent) => void;
}) {
  const t = wordsFor(l);
  const [y = '', m = '', d = ''] = who.person.birth.split('-');
  const box = useRef<HTMLSpanElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const bad = !!who.said('birth');
  const put = (at: 0 | 1 | 2, raw: string) => {
    /* 3/4/1998 may be typed as it is said: the stroke goes on to the next part. */
    const on = /[/.\-،\s]$/.test(raw);
    const v = digits(raw).slice(0, at === 2 ? 4 : 2);
    const p = [d, m, y];
    p[at] = v;
    who.set({ birth: `${p[2]}-${p[1]}-${p[0]}` });
    const full =
      (on && !!v) || (at < 2 && (v.length === 2 || Number(v) > (at ? 1 : 3)));
    if (full && at < 2) box.current!.querySelectorAll('input')[at + 1]!.focus();
  };
  return (
    <>
      <span
        ref={box}
        className="ad-in ad-birth"
        role="group"
        aria-label={t.fact.birth}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) who.leave('birth');
        }}
        onPaste={onPaste}
      >
        {(
          [
            [t.day, d],
            [t.month, m],
            [t.year, y],
          ] as const
        ).map(([label, v], i) => (
          <input
            key={label}
            id={i ? undefined : id}
            data-fact-field={i ? undefined : 'birth'}
            inputMode="numeric"
            autoComplete="off"
            aria-label={label}
            placeholder={label}
            aria-invalid={bad || undefined}
            aria-describedby={describedBy}
            data-year={i === 2 || undefined}
            value={v}
            onChange={(e) => put(i as 0 | 1 | 2, e.target.value)}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
              if (e.key === 'Backspace' && !v && i) {
                e.preventDefault();
                box.current!.querySelectorAll('input')[i - 1]!.focus();
              } else onEnter(e);
            }}
          />
        ))}
        <button
          ref={opener}
          type="button"
          className="ad-tool"
          aria-label={t.m.openDays}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <CalendarDays size={18} aria-hidden />
        </button>
      </span>
      <Pop
        at={opener}
        open={open}
        onClose={() => setOpen(false)}
        label={t.fact.birth}
        wide={320}
      >
        <Days
          l={l}
          was={whole(who.person.birth)}
          onPick={(day) => {
            who.set({ birth: day });
            who.leave('birth');
            setOpen(false);
          }}
        />
      </Pop>
    </>
  );
}

function Days({
  l,
  was,
  onPick,
}: {
  l: Locale;
  was: string;
  onPick: (day: string) => void;
}) {
  const t = wordsFor(l);
  const [now] = useState(() => new Date());
  const last = now.getFullYear();
  const [y0, m0, d0] = was ? was.split('-').map(Number) : [];
  const [year, setYear] = useState<number | null>(y0 ?? null);
  const [month, setMonth] = useState<number | null>(m0 ?? null);
  /* Most people who join a gym were born between twenty and forty years ago. */
  const [from, setFrom] = useState(() => {
    const at = y0 ?? last - 28;
    return at - ((((at - 1900) % PAGE) + PAGE) % PAGE);
  });
  const tag = l === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  const name = (m: number, how: 'long' | 'short') =>
    new Intl.DateTimeFormat(tag, { month: how, timeZone: 'UTC' }).format(
      new Date(Date.UTC(2024, m - 1, 1)),
    );
  const Prev = l === 'ar' ? ChevronRight : ChevronLeft,
    Next = l === 'ar' ? ChevronLeft : ChevronRight;
  const at = year === null ? 'year' : month === null ? 'month' : 'day';
  const lead =
    year && month
      ? (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 1) % 7
      : 0;
  const count =
    year && month ? new Date(Date.UTC(year, month, 0)).getUTCDate() : 0;
  const week = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(tag, { weekday: 'narrow', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2024, 5, 1 + i)),
    ),
  );
  const refocus = (e: { currentTarget: HTMLElement }) => {
    const home = e.currentTarget.closest('.ad-days');
    requestAnimationFrame(() =>
      home
        ?.querySelector<HTMLElement>(
          '[data-cell][aria-pressed="true"], [data-cell]:not(:disabled)',
        )
        ?.focus(),
    );
  };
  return (
    <div className="ad-days" data-at={at}>
      <header>
        {at === 'year' ? (
          <>
            <button
              type="button"
              aria-label={t.m.earlier}
              disabled={from <= 1920}
              onClick={() => setFrom(from - PAGE)}
            >
              <Prev size={18} aria-hidden />
            </button>
            <strong dir="ltr">
              {from} – {Math.min(last, from + PAGE - 1)}
            </strong>
            <button
              type="button"
              aria-label={t.m.later}
              disabled={from + PAGE > last}
              onClick={() => setFrom(from + PAGE)}
            >
              <Next size={18} aria-hidden />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              data-way
              onClick={(e) => {
                setYear(null);
                setMonth(null);
                refocus(e);
              }}
            >
              {year}
              <span className="sr-only">, {t.change}</span>
            </button>
            {month ? (
              <button
                type="button"
                data-way
                onClick={(e) => {
                  setMonth(null);
                  refocus(e);
                }}
              >
                {name(month, 'long')}
                <span className="sr-only">, {t.change}</span>
              </button>
            ) : (
              <span>{t.month}</span>
            )}
          </>
        )}
      </header>
      <div
        key={`${at}${from}`}
        className="ad-cells"
        onKeyDown={(e) => walk(e, at === 'year' ? 5 : at === 'month' ? 3 : 7)}
      >
        {at === 'year' ? (
          Array.from({ length: PAGE }, (_, i) => from + i).map((v) => (
            <button
              key={v}
              type="button"
              data-cell
              disabled={v > last}
              aria-pressed={v === y0}
              onClick={(e) => {
                setYear(v);
                refocus(e);
              }}
            >
              {v}
            </button>
          ))
        ) : at === 'month' ? (
          Array.from({ length: 12 }, (_, i) => i + 1).map((v) => (
            <button
              key={v}
              type="button"
              data-cell
              disabled={year === last && v > now.getMonth() + 1}
              aria-pressed={v === m0 && year === y0}
              onClick={(e) => {
                setMonth(v);
                refocus(e);
              }}
            >
              {name(v, 'long')}
            </button>
          ))
        ) : (
          <>
            {week.map((w, i) => (
              <small key={i} aria-hidden>
                {w}
              </small>
            ))}
            {Array.from({ length: count }, (_, i) => i + 1).map((v) => (
              <button
                key={v}
                type="button"
                data-cell
                style={v === 1 ? { gridColumnStart: lead + 1 } : undefined}
                disabled={
                  new Date(year!, month! - 1, v) >=
                  new Date(last, now.getMonth(), now.getDate())
                }
                aria-label={`${v} ${name(month!, 'long')} ${year}`}
                aria-pressed={v === d0 && month === m0 && year === y0}
                onClick={() =>
                  onPick(
                    `${year}-${String(month).padStart(2, '0')}-${String(v).padStart(2, '0')}`,
                  )
                }
              >
                {v}
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
