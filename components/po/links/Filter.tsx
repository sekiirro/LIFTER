'use client';

/** Narrowing the list. Every choice says how many links it would leave, so nothing has to be tried to be known. */
import NumberFlow from '@number-flow/react';
import {
  CalendarArrowDown,
  CalendarArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Hourglass,
} from 'lucide-react';
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Locale } from '../../../lib/design/preferences';
import type { LinkSort } from '../../../lib/registration-links/list-model';
import { Panel } from '../deck/shared';
import { calm, dayKey, useWords } from './logic';
import { play } from './motion';
import { css } from './parts';
import { useNow, type Finding } from './store';
import { copyFor, type Copy } from './copy';
import { GLIDE, OUT } from './move';
import { Seg } from './ui';
import { EVERYTHING } from '../../../lib/platform-owner/registration-links';

const DAY = 86_400_000;
const noon = (key: string) => Date.parse(`${key}T12:00:00Z`);
const names = (l: Locale, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(l === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    timeZone: 'UTC',
    ...o,
  });

/**
 * What marks the chosen one travels to the next one instead of going out here and coming on there. It is placed once per
 * choice; only a transform runs.
 */
function useGlide(key: string | null) {
  const box = useRef<HTMLDivElement>(null);
  const was = useRef<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const row = box.current!;
    const mark = row.querySelector<HTMLElement>(':scope > .rx-glide')!;
    const place = () => {
      const el = row.querySelector<HTMLElement>(':scope > [aria-pressed=true]');
      if (!el) return null;
      const at = { x: el.offsetLeft, y: el.offsetTop };
      Object.assign(mark.style, {
        left: `${at.x}px`,
        top: `${at.y}px`,
        width: `${el.offsetWidth}px`,
        height: `${el.offsetHeight}px`,
      });
      return at;
    };
    const to = place();
    const from = was.current;
    was.current = to;
    mark.toggleAttribute('data-on', !!to);
    if (to && !calm())
      play(
        mark,
        from
          ? [
              {
                transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)`,
              },
              { transform: 'none' },
            ]
          : [
              { opacity: 0, transform: 'scale(0.86)' },
              { opacity: 1, transform: 'none' },
            ],
        { duration: from ? 320 : 220, easing: from ? GLIDE : OUT },
      );
    const see = new ResizeObserver(place);
    see.observe(row);
    return () => see.disconnect();
  }, [key]);
  return box;
}
type Choice = {
  key: string;
  text: string;
  n: number;
  art: ReactNode;
  /** Said before the word, where the drawing already shows it. */
  said?: string;
  /** What is seen where the whole word has no room. */
  short?: string;
};
/** One question. Its answers are drawn as what they are; each says how many links it leaves, and lets go when pressed again. */
function Group({
  kind,
  label,
  i,
  wide,
  value,
  choices,
  onPick,
  onNear,
}: {
  kind: 'pay' | 'place' | 'coin' | 'span';
  label: string;
  i: number;
  wide?: boolean;
  value: string;
  choices: Choice[];
  onPick: (key: string) => void;
  /** Pointed at: what it would show is read already. */
  onNear?: (key: string) => void;
}) {
  const box = useGlide(value || null);
  return (
    <div
      role="group"
      aria-label={label}
      className="rx-fgroup"
      data-wide={wide || undefined}
      style={css({ '--i': i })}
    >
      <p>{label}</p>
      <div
        ref={box}
        className="rx-opts"
        data-kind={kind}
        style={css({ '--n': choices.length })}
      >
        <i className="rx-glide" aria-hidden />
        {choices.map((x) => (
          <button
            key={x.key}
            type="button"
            className="rx-opt"
            aria-pressed={value === x.key}
            disabled={!x.n && value !== x.key}
            onPointerEnter={() => onNear?.(value === x.key ? '' : x.key)}
            onClick={() => onPick(value === x.key ? '' : x.key)}
          >
            {x.art}
            <span>
              {x.said ? <span className="sr-only">{`${x.said} `}</span> : null}
              {x.short && x.short !== x.text ? (
                <>
                  <span className="sr-only">{x.text}</span>
                  <span aria-hidden>{x.short}</span>
                </>
              ) : (
                x.text
              )}
            </span>
            <small>{x.n}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------- the drawings */

const Tick = () => (
  <svg className="rx-tick" viewBox="0 0 18 18" aria-hidden>
    <circle cx="9" cy="9" r="8" />
    <path d="m5.700 9.200 2.200 2.200 4.300-4.700" pathLength={1} />
  </svg>
);
/** One amount in one piece, or the same amount in three. */
const Amount = ({ cut }: { cut?: boolean }) => (
  <span className="rx-amount" data-cut={cut || undefined} aria-hidden>
    {[0, 1, 2].slice(cut ? 0 : 2).map((k) => (
      <i key={k} />
    ))}
    <Tick />
  </span>
);
const Egypt = () => (
  <span className="rx-round" data-of="egypt" aria-hidden>
    <svg viewBox="0 0 28 28">
      <path d="M0 0h28v9.300H0z" />
      <path d="M0 9.300h28v9.400H0z" />
      <path d="M0 18.700h28V28H0z" />
      <path d="M14 11.200c.9 0 1.300.7 1.200 1.400l2.300-.8-.5 3.900-1.700.6.500 1h-3.600l.5-1-1.700-.6-.5-3.900 2.300.8c-.1-.7.300-1.400 1.200-1.400z" />
    </svg>
  </span>
);
const World = () => (
  <span className="rx-round" data-of="world" aria-hidden>
    <svg viewBox="0 0 28 28">
      <path d="M0 14h28M3 6.500h22M3 21.500h22" />
      <g>
        <ellipse cx="14" cy="14" rx="6" ry="13" />
        <ellipse cx="42" cy="14" rx="6" ry="13" />
      </g>
    </svg>
  </span>
);
const COIN: Record<string, readonly [string, string]> = {
  EGP: ['E£', 'ج.م'],
  SAR: ['SR', 'ر.س'],
  AED: ['Dh', 'د.إ'],
  KWD: ['KD', 'د.ك'],
  QAR: ['QR', 'ر.ق'],
  USD: ['$', '$'],
  EUR: ['€', '€'],
  GBP: ['£', '£'],
};
/** It turns over when it is chosen. */
const Coin = ({ of, locale }: { of: string; locale: Locale }) => (
  <span className="rx-coin" aria-hidden>
    <b>{COIN[of]?.[locale === 'ar' ? 1 : 0] ?? of[0]}</b>
    <b>
      <Tick />
    </b>
  </span>
);
/** A leaf for each month it runs, up to three. */
const Leaves = ({ days, months }: { days: number; months?: number }) => {
  const n = Math.min(3, Math.max(1, months ?? Math.round(days / 30)));
  return (
    <span className="rx-stack" aria-hidden>
      {Array.from({ length: n }, (_, k) => (
        <i key={k} style={css({ '--k': n - 1 - k })} />
      ))}
      <b data-long={(months ?? days) > 99 || undefined}>{months ?? days}</b>
      <Tick />
    </span>
  );
};

/** The days links were made on: this week as leaves, or a whole month. A day without links has nothing to show. */
function Days({ find, c, i }: { find: Finding; c: Copy; i: number }) {
  const { t, locale } = useWords();
  const now = useNow();
  const today = dayKey(now);
  const { q, set, warm } = find;
  const data = find.data!;
  const box = useRef<HTMLDivElement>(null);
  /* The day under the pointer or the focus is read out in words above the leaves. */
  const [peek, setPeek] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(() =>
    q.createdOn && noon(q.createdOn) < noon(today) - 6 * DAY
      ? q.createdOn.slice(0, 7)
      : null,
  );
  const [way, setWay] = useState(0);
  const first = data.first_day ?? today;
  const days = useMemo(() => {
    if (!month)
      return Array.from({ length: 7 }, (_, k) =>
        dayKey(noon(today) - (6 - k) * DAY),
      );
    const [y, m] = month.split('-').map(Number) as [number, number];
    const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return Array.from(
      { length: n },
      (_, k) => `${month}-${String(k + 1).padStart(2, '0')}`,
    );
  }, [month, today]);
  /* The week starts on Saturday in Egypt. */
  const lead = month ? (new Date(noon(days[0]!)).getUTCDay() + 1) % 7 : 0;
  const week = names(locale, { weekday: 'short' });
  const full = names(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const show = (to: string | null, dir = 0) => {
    const el = box.current;
    const was = el?.offsetHeight ?? 0;
    setWay(dir);
    setMonth(to);
    if (!el || calm()) return;
    requestAnimationFrame(() => {
      const h = el.offsetHeight;
      /* In a short window the month is brought into view, not left below the edge. */
      const see = () =>
        to &&
        el
          .closest('.rx-pop, .dk-sheet')
          ?.scrollTo({ top: 9999, behavior: 'smooth' });
      if (h === was) return see();
      play(el, [{ blockSize: `${was}px` }, { blockSize: `${h}px` }], {
        duration: 300,
        easing: OUT,
      }).onfinish = see;
    });
  };
  const step = (by: 1 | -1) => {
    const [y, m] = month!.split('-').map(Number) as [number, number];
    show(new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7), by);
  };
  const said = peek
    ? c.linksOn(full.format(noon(peek)), data.days[peek] ?? 0)
    : '';
  const glide = useGlide(`${month}${q.createdOn}`);
  return (
    <div
      role="group"
      aria-label={t.fCreated}
      className="rx-fgroup"
      data-wide
      style={css({ '--i': i })}
    >
      <p>
        <span className="rx-peek" data-on={!!said || undefined}>
          <span>{t.fCreated}</span>
          <span aria-hidden>{said}</span>
        </span>
        {month ? (
          <span className="rx-month">
            <button
              type="button"
              aria-label={c.prevMonth}
              disabled={month <= first.slice(0, 7)}
              onClick={() => step(-1)}
            >
              <ChevronLeft size={16} className="dk-flip" aria-hidden />
            </button>
            <b>
              {names(locale, { month: 'long', year: 'numeric' }).format(
                noon(days[0]!),
              )}
            </b>
            <button
              type="button"
              aria-label={c.nextMonth}
              disabled={month >= today.slice(0, 7)}
              onClick={() => step(1)}
            >
              <ChevronRight size={16} className="dk-flip" aria-hidden />
            </button>
            <button type="button" data-text onClick={() => show(null)}>
              {c.lastWeek}
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="rx-month-open"
            onClick={() => show((q.createdOn || today).slice(0, 7))}
          >
            {c.wholeMonth}
            <ChevronDown size={15} aria-hidden />
          </button>
        )}
      </p>
      <div
        ref={box}
        className="rx-days-box"
        onPointerLeave={() => setPeek(null)}
        onBlur={() => setPeek(null)}
      >
        <div
          ref={glide}
          key={month ?? 'week'}
          className={month ? 'rx-cal' : 'rx-leaves'}
          style={css({ '--way': way })}
        >
          <i className="rx-glide" aria-hidden />
          {month
            ? Array.from({ length: 7 }, (_, k) => (
                <u key={`w${k}`} aria-hidden>
                  {names(locale, { weekday: 'narrow' }).format(
                    /* A Saturday, and the six days after it. */
                    noon('2026-12-26') + k * DAY,
                  )}
                </u>
              ))
            : null}
          {days.map((d, k) => {
            const n = data.days[d] ?? 0;
            const on = q.createdOn === d;
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                disabled={!n && !on}
                data-today={d === today || undefined}
                aria-current={d === today ? 'date' : undefined}
                style={css({
                  '--i': month ? Math.floor((k + lead) / 7) : k,
                  ...(month && !k ? { gridColumnStart: lead + 1 } : {}),
                } as Record<`--${string}`, string | number>)}
                data-heat={n > 4 ? 4 : n > 2 ? 3 : n}
                onPointerEnter={() => {
                  setPeek(d);
                  if (n) warm({ createdOn: on ? '' : d });
                }}
                onFocus={() => setPeek(d)}
                onClick={() => set({ createdOn: on ? '' : d })}
              >
                {month ? null : (
                  <span aria-hidden>
                    {d === today ? c.today : week.format(noon(d))}
                  </span>
                )}
                <b aria-hidden>{Number(d.slice(8))}</b>
                <small className="sr-only">
                  {c.linksOn(full.format(noon(d)), n)}
                </small>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const SORTS = [
  ['newest', CalendarArrowDown],
  ['oldest', CalendarArrowUp],
  ['expiry', Hourglass],
] as const;
/** Only drawn while it is open, and kept until it has left. */
function Choices({ find, onDone }: { find: Finding; onDone: () => void }) {
  const { t, locale } = useWords();
  const c = copyFor(locale);
  const { q, set, warm, on } = find;
  const data = find.data!;
  const { facets } = data;
  const all = data.pool;
  const money = data.currencies.length > 1;
  const spans = data.durations.length > 1;
  /* What is searched for stays; only the filter lets go. */
  const clear = () => set({ ...EVERYTHING, tab: q.tab, search: q.search });
  return (
    <div className="rx-filter lrs">
      <div
        role="group"
        aria-label={t.fSort}
        className="rx-fgroup"
        data-wide
        style={css({ '--i': 0 })}
      >
        <p>{t.fSort}</p>
        <Seg<LinkSort>
          calm
          fill
          label={t.fSort}
          value={q.sort}
          options={SORTS.map(([key, Icon]) => ({
            key,
            text: key === 'expiry' ? c.endsFirst : t.sort[key],
            glyph: <Icon size={16} aria-hidden />,
          }))}
          onChange={(sort) => set({ sort })}
        />
      </div>
      <Group
        kind="pay"
        label={t.fPayment}
        i={1}
        value={q.payment ?? ''}
        choices={(['single', 'installments'] as const).map((k) => ({
          key: k,
          text: t[k],
          n: facets.payment[k] ?? 0,
          art: <Amount cut={k === 'installments'} />,
        }))}
        onPick={(k) => set({ payment: k as typeof q.payment })}
        onNear={(k) => warm({ payment: k as typeof q.payment })}
      />
      <Group
        kind="place"
        label={t.fMarket}
        i={2}
        value={q.market ?? ''}
        choices={(['Egypt', 'International'] as const).map((k) => ({
          key: k,
          text: t.market[k]!,
          n: facets.market[k] ?? 0,
          art: k === 'Egypt' ? <Egypt /> : <World />,
        }))}
        onPick={(k) => set({ market: k as typeof q.market })}
        onNear={(k) => warm({ market: k as typeof q.market })}
      />
      {money ? (
        <Group
          kind="coin"
          label={t.fCurrency}
          i={3}
          wide={!spans || data.currencies.length > 4}
          value={q.currency}
          choices={data.currencies.map((k) => ({
            key: k,
            text: k,
            n: facets.currency[k] ?? 0,
            art: <Coin of={k} locale={locale} />,
          }))}
          onPick={(currency) => set({ currency })}
          onNear={(currency) => warm({ currency })}
        />
      ) : null}
      {spans ? (
        <Group
          kind="span"
          label={t.fDuration}
          i={4}
          wide={!money || data.durations.length > 4}
          value={q.duration ? String(q.duration) : ''}
          choices={data.durations.map((d) => {
            const n = facets.duration[d] ?? 0;
            const months = data.months?.[d];
            return {
              key: String(d),
              text: months ? t.monthWord(months) : t.dayWord(d),
              short: months ? t.monthShort(months) : undefined,
              said: String(months ?? d),
              n,
              art: <Leaves days={d} months={months} />,
            };
          })}
          onPick={(k) => set({ duration: k ? Number(k) : null })}
          onNear={(k) => warm({ duration: k ? Number(k) : null })}
        />
      ) : null}
      <Days find={find} c={c} i={5} />
      <div className="rx-filter-end">
        <p role="status">
          <NumberFlow value={data.total} locales="en-US" /> {c.outOf(all)}
        </p>
        <button
          type="button"
          className="rx-text-btn"
          disabled={!on}
          onClick={clear}
        >
          {t.clear}
        </button>
        <button type="button" className="rx-btn" data-main onClick={onDone}>
          {c.seeThem(data.total)}
        </button>
      </div>
    </div>
  );
}

export function Filter({ find }: { find: Finding }) {
  const { t } = useWords();
  const [open, setOpen] = useState(false);
  const { on } = find;
  return (
    <Panel
      open={open}
      onOpenChange={setOpen}
      label={t.filters}
      className="rx-pop"
      trigger={
        <button
          type="button"
          className="rx-tool"
          data-on={on > 0 || undefined}
          data-open={open || undefined}
          aria-label={on ? t.filterOn(on) : t.filters}
          data-tour="sales-links-filter"
        >
          {/* Its two knobs move when something is set. */}
          <svg
            className="rx-knobs"
            viewBox="0 0 20 20"
            width="20"
            height="20"
            aria-hidden
          >
            <path d="M3 6.500h14M3 13.500h14" />
            <circle cx="7" cy="6.500" r="2.300" />
            <circle cx="13" cy="13.500" r="2.300" />
          </svg>
          <span>{t.filters}</span>
          {on ? <b key={on}>{on}</b> : null}
        </button>
      }
    >
      {find.data ? <Choices find={find} onDone={() => setOpen(false)} /> : null}
    </Panel>
  );
}
