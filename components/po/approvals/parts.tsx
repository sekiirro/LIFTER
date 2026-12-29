'use client';

import { typing } from '../deck/pageKeys';

/** What the page is made of: words, amounts, days, the bar above the list, the quiet states and the calendar. */
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Hourglass,
  Keyboard,
  Link2,
  RotateCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import Link from 'next/link';
import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent as KeyEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { shiftDay, shiftMonth } from '../../approvals/inbox/format';
import { translator } from '../../approvals/studio/model';
import type { Locale } from '../../../lib/design/preferences';
import { currencyExponent } from '../../../lib/packages/money';
import { useDeckPage, type DeckPage } from '../deck/context';
import { hrefOf } from '../deck/core';
import { useCompactViewport } from '../../shell/wo/hooks';
import { DeckDialog, Kbd, Panel } from '../deck/shared';
import { approvalsCopy, type Copy } from './copy';
import { initialsOf } from '../../shell/wo/types';
import type {
  Item,
  Query,
  Sum,
  Tab,
} from '../../../lib/platform-owner/registration-approvals';
import { reviewHref } from '../approval-detail/place';
import { useApprovals, type Queue, type Review } from './store';
import { useTwice } from './twice';

export function useWords(): {
  shell: DeckPage;
  locale: Locale;
  t: Copy;
  rtl: boolean;
} {
  const shell = useDeckPage();
  return {
    shell,
    locale: shell.locale,
    t: approvalsCopy(shell.locale),
    rtl: shell.dir === 'rtl',
  };
}

/* -------------------------------------------------------------- words */

/** Exact, from minor units, without floating point. Cents appear only when there are any. */
export function amount(minor: string, currency: string) {
  const places = currencyExponent(currency) ?? 2;
  const scale = 10n ** BigInt(places);
  const n = BigInt(minor);
  const cents = n % scale;
  return {
    whole: String(n / scale).replace(/\B(?=(\d{3})+$)/g, ','),
    cents: cents ? `.${String(cents).padStart(places, '0')}` : '',
    currency,
  };
}
export const amountText = (minor: string, currency: string) => {
  const a = amount(minor, currency);
  /* Isolated, so an Arabic sentence never swaps the number and its currency. */
  return `\u2066${a.whole}${a.cents}\u00a0${a.currency}\u2069`;
};
export function Amount({
  minor,
  currency,
}: {
  minor: string;
  currency: string;
}) {
  const a = amount(minor, currency);
  return (
    <bdi className="ap-amount" dir="ltr">
      {a.whole}
      {a.cents ? <small>{a.cents}</small> : null}
      <small> {a.currency}</small>
    </bdi>
  );
}

/** A whole sentence with things in it. Each thing keeps its own direction. */
/** What somebody is called, or anything else a person typed. An Arabic one says it is Arabic, also between English words:
    it is read out as Arabic then, and its joined letters keep their own spacing. */
export function Name({
  children,
  ...rest
}: { children: string } & Omit<ComponentProps<'bdi'>, 'children'>) {
  return (
    <bdi lang={/[\u0600-\u06FF]/.test(children) ? 'ar' : undefined} {...rest}>
      {children}
    </bdi>
  );
}

export function Say({
  text,
  with: things,
}: {
  text: string;
  with: Record<string, ReactNode>;
}) {
  return text.split(/(\{\w+\})/).map((x, i) => {
    const k = /^\{(\w+)\}$/.exec(x)?.[1];
    return (
      <Fragment key={i}>
        {k && k in things ? (
          typeof things[k] === 'string' ? (
            <Name>{things[k] as string}</Name>
          ) : (
            things[k]
          )
        ) : (
          x
        )}
      </Fragment>
    );
  });
}
/** The same sentence for a label. */
export const say = (text: string, things: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (_, k: string) => things[k] ?? '');

const tag = (l: Locale) => (l === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
/** Making a formatter is slow and using one is fast, so each is made once. */
const made = new Map<string, Intl.DateTimeFormat>();
function dates(locale: string, o: Intl.DateTimeFormatOptions) {
  const key = locale + JSON.stringify(o);
  let f = made.get(key);
  if (!f) made.set(key, (f = new Intl.DateTimeFormat(locale, o)));
  return f;
}
const cairoIso = (at: Date) =>
  dates('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
const noon = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`);
export const dayBits = (iso: string, l: Locale) => {
  const f = (o: Intl.DateTimeFormatOptions) =>
    dates(tag(l), { ...o, timeZone: 'UTC' }).format(noon(iso));
  return {
    weekday: f({ weekday: 'long' }),
    short: f({ weekday: 'short' }),
    n: f({ day: 'numeric' }),
    month: f({ month: 'long' }),
    mon: f({ month: 'short' }),
    year: iso.slice(0, 4),
  };
};
/** Tuesday 22 December, and the year when it isn't this one. */
export function fullDay(iso: string, l: Locale, weekday = true) {
  const b = dayBits(iso, l);
  const year = b.year === todayIso().slice(0, 4) ? '' : ` ${b.year}`;
  return `${weekday ? `${b.weekday} ` : ''}${b.n} ${b.month}${year}`;
}
export const todayIso = () => cairoIso(new Date());
export const daysAgo = (iso: string) =>
  Math.round(
    (Date.parse(todayIso()) - Date.parse(iso.slice(0, 10))) / 86_400_000,
  );
/** The day inside a sentence. `exact` always names the date, for anything that is being confirmed. */
export function whenText(iso: string, l: Locale, exact = false) {
  const t = approvalsCopy(l);
  const d = daysAgo(iso);
  const near = d === 0 ? t.inToday : d === 1 ? t.inYesterday : null;
  if (!near) return say(t.onDay, { day: fullDay(iso, l) });
  return exact ? `${near}${l === 'ar' ? '،' : ','} ${fullDay(iso, l)}` : near;
}
/** Yesterday, 23 Dec: in a narrow place, still a date nobody can mistake. */
export function shortDay(iso: string, l: Locale, t: Copy) {
  const b = dayBits(iso, l);
  const d = daysAgo(iso);
  const name = d === 0 ? t.today : d === 1 ? t.yesterday : b.short;
  return `${name}${l === 'ar' ? '،' : ','} ${b.n} ${b.mon}`;
}
export const signupIso = (at: string) => cairoIso(new Date(at));
export function clockText(at: number | string, l: Locale) {
  return dates(tag(l), {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Africa/Cairo',
  })
    .format(new Date(at))
    .replace(/\s/g, '\u00A0');
}
export const signedText = (at: string, l: Locale) =>
  l === 'ar'
    ? `${whenText(signupIso(at), l, true)} الساعة ${clockText(at, l)}`
    : `${whenText(signupIso(at), l, true)} at ${clockText(at, l)}`;
/** Two people with one name, told apart in a narrow place. */
export const twinText = (at: string, l: 'en' | 'ar') =>
  `${fullDay(signupIso(at), l, false)}${l === 'ar' ? '،' : ','} ${clockText(at, l)}`;
export const waitText = (at: string, l: Locale) =>
  translator(l).waited(Date.now() - Date.parse(at));
export const waitedDays = (at: string) =>
  (Date.now() - Date.parse(at)) / 86_400_000;
export const daysText = (n: number, l: Locale) => translator(l).pl(n, 'day');

/** People nobody should mix up: the same name, however it was typed, anywhere in the workspace. Rows alone cannot tell. */
export const useTwins = (queue: Queue) => {
  const twins = queue.list?.twins;
  return useMemo(() => {
    const same = new Set(twins);
    return (i: Item) => same.has(i.id);
  }, [twins]);
};

/** What deserves a second look about this day, if anything. */
export function useDoubt(item: Item, day: string | null, twin: boolean) {
  const { t, locale } = useWords();
  if (day && day < signupIso(item.signup))
    return <Say text={t.beforeSignup} with={{ name: item.name }} />;
  if (day && daysAgo(day) > 45)
    return say(t.longAgo, { n: daysText(daysAgo(day), locale) });
  if (twin)
    return (
      <Say
        text={t.twin}
        with={{ when: whenText(signupIso(item.signup), locale), pkg: item.pkg }}
      />
    );
  return null;
}

/* -------------------------------------------------------------- people */

const HUES = 5;
/** A person's mark. The tint comes from who they are, not from their name, so two people with one name differ. */
export function Face({
  id,
  name,
  badge,
}: {
  id: string;
  name: string;
  badge?: 'yes' | 'no' | 'other';
}) {
  let h = 7;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  /* Two Arabic letters side by side read like a piece of a word. One is a mark. */
  const both = initialsOf(name);
  const arabic = /[\u0600-\u06FF]/.test(both);
  const letters = arabic ? [...both][0] : both;
  return (
    <span
      className="ap-face"
      data-hue={h % HUES}
      data-badge={badge}
      data-one={arabic || undefined}
      aria-hidden
    >
      <bdi>{letters}</bdi>
      {badge ? (
        <i>
          <svg viewBox="0 0 16 16" width="12" height="12">
            <path
              pathLength={1}
              d={
                badge === 'yes'
                  ? 'M4 8.4l2.7 2.7L12 5.6'
                  : badge === 'no'
                    ? 'M5 5l6 6M11 5l-6 6'
                    : 'M8 4.4v4.4M8 11.4v.1'
              }
            />
          </svg>
        </i>
      ) : null}
    </span>
  );
}

const WEEK = 7;
/** A small clock that fills in a week, a quarter at a time. Past that the wait is long, and only then does it ask for attention. */
export function Wait({ at }: { at: string }) {
  const { locale } = useWords();
  const days = waitedDays(at);
  return (
    <span className="ap-wait" data-long={days >= WEEK || undefined}>
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
        <circle cx="8" cy="8" r="6.75" />
        <circle
          cx="8"
          cy="8"
          r="2.5"
          pathLength={1}
          strokeDasharray={`${Math.min(4, Math.round((days / WEEK) * 4)) / 4} 1`}
          transform="rotate(-90 8 8)"
        />
      </svg>
      <bdi>{waitText(at, locale)}</bdi>
    </span>
  );
}

/** A count that rolls when it changes in front of you, and never on arrival. */
export function Roll({ n }: { n: number }) {
  const [was, setWas] = useState({ now: n, before: null as number | null });
  if (was.now !== n) setWas({ now: n, before: was.now });
  useEffect(() => {
    if (was.before === null) return;
    const gone = setTimeout(() => setWas((w) => ({ ...w, before: null })), 260);
    return () => clearTimeout(gone);
  }, [was]);
  return (
    <span className="ap-roll" data-up={(was.before ?? n) < n || undefined}>
      <span key={n} data-in={was.before !== null || undefined}>
        {n}
      </span>
      {was.before === null ? null : (
        <span key={`${was.before}-`} data-out aria-hidden>
          {was.before}
        </span>
      )}
    </span>
  );
}

/* ----------------------------------------------------- segmented tabs */

/**
 * One row of words, and a coloured copy of it seen through a window that slides. The window is measured on the copy
 * itself, label by label, so it can only ever be as wide as the words it colours. Its front edge leaves first and the
 * back edge follows, which is what makes it feel like one soft thing moving.
 */
export function Seg<T extends string>({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: readonly { key: T; text: ReactNode; n?: number }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const top = useRef<HTMLDivElement>(null);
  /* While a list loads its counts are unknown. The last known ones keep their places, so nothing changes width. */
  const [known, setKnown] = useState<Partial<Record<T, number>>>({});
  const fresh = items.filter((i) => i.n !== undefined && known[i.key] !== i.n);
  if (fresh.length)
    setKnown({
      ...known,
      ...Object.fromEntries(fresh.map((i) => [i.key, i.n])),
    });
  useLayoutEffect(() => {
    const el = top.current!;
    const read = () => {
      const on = el.querySelector<HTMLElement>(`[data-c="${value}"]`);
      if (!on) return;
      const l = on.offsetLeft;
      const r = el.clientWidth - l - on.offsetWidth;
      const was = Number(el.dataset.l ?? l);
      el.dataset.way =
        l === was ? (el.dataset.way ?? '') : l > was ? 'right' : 'left';
      el.dataset.l = String(l);
      el.style.setProperty('--ap-l', `${l}px`);
      el.style.setProperty('--ap-r', `${r}px`);
    };
    read();
    /* Any label may change size: a count, a language, a font arriving late. */
    const seen = new ResizeObserver(read);
    for (const x of [el, ...el.children]) seen.observe(x);
    return () => seen.disconnect();
  }, [value]);
  useEffect(() => {
    /* From here on it may move. The first time it is simply there. */
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (top.current) top.current.dataset.live = '';
      }),
    );
    return () => cancelAnimationFrame(id);
  }, []);
  const at = items.findIndex((i) => i.key === value);
  const face = (i: (typeof items)[number]) => (
    <>
      <span>{i.text}</span>
      {known[i.key] === undefined ? null : (
        <b>
          <Roll n={known[i.key]!} />
        </b>
      )}
    </>
  );
  return (
    <div className="ap-seg">
      <div
        role="radiogroup"
        aria-label={label}
        className="ap-seg-row"
        onKeyDown={(e) => {
          const by = {
            ArrowDown: 1,
            ArrowUp: -1,
            ArrowLeft: -1,
            ArrowRight: 1,
          }[e.key];
          if (!by) return;
          e.preventDefault();
          e.stopPropagation();
          const flip =
            /Left|Right/.test(e.key) &&
            getComputedStyle(e.currentTarget).direction === 'rtl';
          const next =
            items[(at + (flip ? -by : by) + items.length) % items.length]!;
          onChange(next.key);
          e.currentTarget
            .querySelector<HTMLElement>(`[data-k="${next.key}"]`)
            ?.focus();
        }}
      >
        {items.map((i) => (
          <button
            key={i.key}
            type="button"
            role="radio"
            data-k={i.key}
            aria-checked={i.key === value}
            tabIndex={i.key === value ? 0 : -1}
            onClick={() => onChange(i.key)}
          >
            {face(i)}
          </button>
        ))}
      </div>
      <div className="ap-seg-lift" aria-hidden>
        <div ref={top} className="ap-seg-row ap-seg-top">
          {items.map((i) => (
            <span key={i.key} data-c={i.key}>
              {face(i)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- head */

export function Head({
  queue,
  mark,
  onKeys,
  onOldest,
}: {
  queue: Queue;
  mark: ReactNode;
  onKeys: () => void;
  onOldest?: (id: string) => void;
}) {
  const { t, locale } = useWords();
  const { list, stale, busy, refresh, query, filtered } = queue;
  const n = list?.totals.pending;
  const sums = list?.expected ?? [];
  const oldest =
    query.tab === 'pending' &&
    query.sort === 'oldest' &&
    list?.page === 1 &&
    !filtered &&
    list.items.length > 1
      ? list.items[0]!
      : null;
  return (
    <header className="ap-head">
      <span className="ap-mark" aria-hidden>
        {mark}
      </span>
      <div className="ap-head-says">
        <h1>{t.title}</h1>
        <div className="ap-facts">
          {queue.failed ? null : n === undefined ? (
            <span className="ap-bone" style={{ inlineSize: 180 }} />
          ) : (
            <>
              <span
                className="ap-count"
                role="status"
                data-on={filtered || undefined}
              >
                {filtered && list
                  ? t.found(list.matched, list.totals[query.tab], query.tab)
                  : n
                    ? t.waitingFact(n)
                    : t.noneWaiting}
              </span>
              {/* With one person waiting this would only repeat their card. */}
              {query.tab === 'pending' && sums.length && (n > 1 || filtered) ? (
                <span
                  className="ap-expected"
                  tabIndex={0}
                  data-tip={t.expectedTip}
                >
                  <Say
                    text={t.expected}
                    with={{
                      sums: <Sums list={sums} />,
                    }}
                  />
                  <span className="sr-only">. {t.expectedTip}</span>
                </span>
              ) : null}
              {oldest ? (
                <button
                  type="button"
                  className="ap-fact-go"
                  data-tip={t.personOpen}
                  onClick={() => onOldest?.(oldest.id)}
                >
                  <Hourglass size={14} aria-hidden />
                  <span>
                    {t.longest} <b>{waitText(oldest.signup, locale)}</b>
                  </span>
                  <ChevronRight size={14} className="dk-flip" aria-hidden />
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>
      <div className="ap-fresh" role="status">
        {stale && list ? (
          <p>
            <AlertTriangle size={16} aria-hidden />
            {say(t.staleNote, { time: clockText(list.at, locale) })}
          </p>
        ) : null}
        <button
          type="button"
          className={stale ? 'ap-quiet' : 'ap-icon'}
          data-turning={(busy && !!list) || undefined}
          aria-label={t.refresh}
          data-tip={
            stale || !list
              ? undefined
              : `${t.refresh}. ${say(t.updated, { time: clockText(list.at, locale) })}`
          }
          onClick={refresh}
        >
          <RotateCw size={16} aria-hidden />
          {stale ? t.refresh : null}
        </button>
        <KeysButton onClick={onKeys} />
      </div>
    </header>
  );
}
/** Each currency on its own. They are never added together. */
export function Sums({ list }: { list: readonly Sum[] }) {
  return (
    <span className="ap-sums">
      {list.map((s) => (
        <Amount key={s.currency} {...s} />
      ))}
    </span>
  );
}

/* ---------------------------------------------------------------- bar */

/** Finding someone: by name, by what they pay in, by what they signed up for. */
export function Tools({
  queue,
  search,
}: {
  queue: Queue;
  search: RefObject<HTMLInputElement | null>;
}) {
  const { t, shell } = useWords();
  const { query, ask } = queue;
  const [text, setText] = useState(query.q);
  const [filter, setFilter] = useState(false);
  const wait = useRef(0);
  const type = (q: string) => {
    setText(q);
    window.clearTimeout(wait.current);
    wait.current = window.setTimeout(() => ask({ q }), 160);
  };
  const [seen, setSeen] = useState(query.q);
  if (seen !== query.q) {
    setSeen(query.q);
    if (!query.q) setText('');
  }
  useEffect(() => () => window.clearTimeout(wait.current), []);
  useEffect(() => {
    const open = () => setFilter(true);
    window.addEventListener('ap:filter', open);
    return () => window.removeEventListener('ap:filter', open);
  }, []);
  /* Nobody to look for among: no field asking you to. */
  const nobody = !queue.filtered && (queue.list?.totals[query.tab] ?? 2) < 2;
  if (queue.failed || nobody) return null;
  return (
    <div className="ap-tools">
      <label className="ap-search" data-on={text ? true : undefined}>
        <Search size={18} aria-hidden />
        <input
          ref={search}
          type="search"
          value={text}
          placeholder={t.search}
          aria-label={t.search}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            e.preventDefault();
            e.stopPropagation();
            if (text) type('');
            else e.currentTarget.blur();
          }}
        />
        {text ? (
          <button
            type="button"
            aria-label={t.clearSearch}
            onClick={() => {
              type('');
              search.current?.focus();
            }}
          >
            <X size={16} aria-hidden />
          </button>
        ) : shell.single ? (
          <span className="ap-search-key" aria-hidden>
            <Kbd>/</Kbd>
          </span>
        ) : null}
      </label>
      <Panel
        open={filter}
        onOpenChange={setFilter}
        label={t.filter}
        side="bottom"
        align="end"
        className="ap-pop ap-pop-filter"
        trigger={
          <button
            type="button"
            className="ap-icon ap-filter"
            aria-label={t.filter}
            data-tip={filter ? undefined : t.filter}
            data-tip-key="F"
            data-on={query.currency || query.pkg ? true : undefined}
          >
            <SlidersHorizontal size={18} aria-hidden />
          </button>
        }
      >
        <Filters queue={queue} />
      </Panel>
    </div>
  );
}

export function Bar({
  queue,
  children,
}: {
  queue: Queue;
  children?: ReactNode;
}) {
  const { t } = useWords();
  const { query, ask, list, filtered } = queue;
  const chosen = [
    query.q ? { key: 'q' as const, text: query.q } : null,
    query.currency ? { key: 'currency' as const, text: query.currency } : null,
    query.pkg ? { key: 'pkg' as const, text: query.pkg } : null,
  ].filter((x) => x !== null);
  return (
    <div className="ap-bar">
      <Seg<Tab>
        label={t.tabsLabel}
        value={query.tab}
        onChange={(tab) => ask({ tab, q: '' })}
        items={(['pending', 'approved', 'rejected'] as const).map((key) => ({
          key,
          text: t.tabs[key],
          n: list?.totals[key],
        }))}
      />
      {children}
      {filtered ? (
        <div className="ap-chosen">
          {chosen.map((c) => (
            <button
              key={c.key}
              type="button"
              className="ap-chip"
              aria-label={say(t.remove, { x: c.text })}
              onClick={() => ask({ [c.key]: '' })}
            >
              <bdi>{c.text}</bdi>
              <X size={14} aria-hidden />
            </button>
          ))}
          <button
            type="button"
            className="ap-link"
            onClick={() => ask({ q: '', pkg: '', currency: '' })}
          >
            {t.reset}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function Filters({ queue }: { queue: Queue }) {
  const { t } = useWords();
  const { query, ask, list } = queue;
  const group = (
    name: string,
    value: string,
    options: readonly { key: string; text: ReactNode; off?: boolean }[],
    set: (v: string) => void,
    note?: string,
    quiet?: boolean,
  ) => (
    <Options
      name={name}
      value={value}
      options={options}
      onChange={set}
      note={note}
      quiet={quiet}
    />
  );
  return (
    <div className="ap-filters">
      <div>
        {group(
          t.sort,
          query.sort,
          (Object.keys(t.sorts) as (keyof Copy['sorts'])[]).map((key) => ({
            key,
            text: t.sorts[key],
            off: key.startsWith('payment') && !query.currency,
          })),
          (sort) => ask({ sort: sort as typeof query.sort }),
          t.sortNeeds,
          !!query.currency,
        )}
        {(list?.currencies.length ?? 0) > 1 || query.currency
          ? group(
              t.currency,
              query.currency,
              [
                { key: '', text: t.all },
                ...(list?.currencies ?? []).map((c) => ({
                  key: c,
                  text: <bdi>{c}</bdi>,
                })),
              ],
              (currency) => ask({ currency }),
            )
          : null}
        {(list?.packages.length ?? 0) > 1 || query.pkg
          ? group(
              t.pkg,
              query.pkg,
              [
                { key: '', text: t.all },
                ...(list?.packages ?? []).map((p) => ({
                  key: p,
                  text: <Name>{p}</Name>,
                })),
              ],
              (pkg) => ask({ pkg }),
            )
          : null}
      </div>
    </div>
  );
}
function Options({
  name,
  value,
  options,
  onChange,
  note,
  quiet,
}: {
  name: string;
  value: string;
  options: readonly { key: string; text: ReactNode; off?: boolean }[];
  onChange: (v: string) => void;
  note?: string;
  /** Nothing to explain now. The line keeps its room, so what is under the pointer never moves. */
  quiet?: boolean;
}) {
  const id = useId();
  return (
    <fieldset>
      <legend>{name}</legend>
      {options.map((o) => (
        <label key={o.key} data-off={o.off || undefined}>
          <input
            type="radio"
            name={id}
            checked={o.key === value}
            disabled={o.off}
            onChange={() => onChange(o.key)}
          />
          <span>{o.text}</span>
          <Check size={16} strokeWidth={2.5} aria-hidden />
        </label>
      ))}
      {note ? <p data-quiet={quiet || undefined}>{note}</p> : null}
    </fieldset>
  );
}

export function Pager({ queue, size }: { queue: Queue; size: number }) {
  const { t } = useWords();
  const { list, ask, query } = queue;
  if (!list || list.matched <= size) return null;
  const pages = Math.ceil(list.matched / size);
  const a = (list.page - 1) * size + 1;
  const go = (page: number) => {
    ask({ ...query, page });
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  return (
    <nav
      className="ap-pager"
      aria-label={say(t.range, { a: '', b: '', n: '' }).trim()}
    >
      <span role="status">
        {say(t.range, {
          a: String(a),
          b: String(Math.min(list.matched, a + size - 1)),
          n: String(list.matched),
        })}
      </span>
      {([-1, 1] as const).map((by) => {
        const Icon = by < 0 ? ChevronLeft : ChevronRight;
        const name = by < 0 ? t.prevPage : t.nextPage;
        const off = by < 0 ? list.page <= 1 : list.page >= pages;
        return (
          <button
            key={by}
            type="button"
            className="ap-icon"
            disabled={off}
            aria-label={name}
            data-tip={off ? undefined : name}
            onClick={() => go(list.page + by)}
          >
            <Icon size={18} className="dk-flip" aria-hidden />
          </button>
        );
      })}
    </nav>
  );
}

/* ----------------------------------------------------------- calendar */

/** The amount is another one than before, said until it is decided. */
export function DueNow({ review }: { review: Review }) {
  const { t } = useWords();
  const { was, due } = review;
  return was ? (
    <Say
      text={t.dueNow}
      with={{ was: <Amount {...was} />, now: <Amount {...due} /> }}
    />
  ) : null;
}

/** Whose money the day is for. A calendar lies over the page, so it says it itself. */
export function About({
  item,
  due,
}: {
  item: Item;
  due: { minor: string; currency: string };
}) {
  return (
    <p className="ap-about">
      <Face id={item.id} name={item.name} />
      <span>
        <Name>{item.name}</Name>
      </span>
      <Amount {...due} />
    </p>
  );
}

/** One month. Later than today cannot be chosen; the day they signed up is marked. */
export function Month({
  value,
  signup,
  mark,
  today = todayIso(),
  onPick,
}: {
  value: string | null;
  /** The day that is marked: when they signed up, or whatever `mark` calls it. */
  signup: string;
  mark?: string;
  /** Later days can't be chosen. */
  today?: string;
  onPick: (iso: string) => void;
}) {
  const { t, locale, rtl } = useWords();
  const says = mark ?? t.signupMark;
  const [at, setAt] = useState(value ?? today);
  const grid = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  /* Opened by a key, the days are what the keys are for. The panel leaves a focus that is already inside where it is. */
  useEffect(() => {
    if (document.activeElement?.matches(':focus-visible'))
      grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  }, []);
  const first = `${at.slice(0, 7)}-01`;
  /* Weeks start on Saturday, as they do in Egypt. */
  const lead = (noon(first).getUTCDay() + 1) % 7;
  const count = noon(
    shiftDay(`${shiftMonth(first, 1).slice(0, 7)}-01`, -1),
  ).getUTCDate();
  const days = Array.from({ length: count }, (_, i) => shiftDay(first, i));
  useEffect(() => {
    if (moved.current)
      grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
    moved.current = false;
  }, [at]);
  /* Where the next month comes from. Under the keyboard it is simply there. */
  const [way, setWay] = useState<'on' | 'back' | null>(null);
  const go = (to: string) => {
    moved.current = true;
    setWay(null);
    setAt(to > today ? today : to);
  };
  const keys = (e: KeyEvent) => {
    const side = rtl ? -1 : 1;
    const by: Record<string, () => string> = {
      ArrowLeft: () => shiftDay(at, -side),
      ArrowRight: () => shiftDay(at, side),
      ArrowUp: () => shiftDay(at, -7),
      ArrowDown: () => shiftDay(at, 7),
      PageUp: () => shiftMonth(at, -1),
      PageDown: () => shiftMonth(at, 1),
      Home: () => first,
      End: () => days.at(-1)!,
    };
    const to = by[e.key];
    if (!to) return;
    e.preventDefault();
    e.stopPropagation();
    go(to());
  };
  const last = at.slice(0, 7) >= today.slice(0, 7);
  const step = (by: 1 | -1) => {
    const to = shiftMonth(at, by);
    setWay(by > 0 ? 'on' : 'back');
    setAt(to > today ? today : to);
  };
  return (
    <div className="ap-month">
      <div className="ap-month-head">
        <h2 aria-live="polite">
          {dayBits(at, locale).month} <bdi>{at.slice(0, 4)}</bdi>
        </h2>
        <button
          type="button"
          className="ap-icon"
          aria-label={t.prevMonth}
          onClick={() => step(-1)}
        >
          <ChevronLeft size={18} className="dk-flip" aria-hidden />
        </button>
        <button
          type="button"
          className="ap-icon"
          aria-label={t.nextMonth}
          disabled={last}
          onClick={() => step(1)}
        >
          <ChevronRight size={18} className="dk-flip" aria-hidden />
        </button>
      </div>
      <div className="ap-week" aria-hidden>
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i}>
            {dates(tag(locale), {
              weekday: 'narrow',
              timeZone: 'UTC',
            }).format(new Date(Date.UTC(2026, 0, 3 + i, 12)))}
          </span>
        ))}
      </div>
      <div
        key={first}
        ref={grid}
        className="ap-days"
        data-way={way ?? undefined}
        role="group"
        aria-label={t.calendar}
        onKeyDown={keys}
      >
        {days.map((iso, i) => (
          <button
            key={iso}
            type="button"
            style={i ? undefined : { gridColumnStart: lead + 1 }}
            tabIndex={iso === at ? 0 : -1}
            disabled={iso > today}
            aria-pressed={iso === value}
            aria-current={iso === today ? 'date' : undefined}
            data-signup={iso === signup || undefined}
            aria-label={`${fullDay(iso, locale)}${iso === signup ? `, ${says}` : ''}`}
            onClick={() => onPick(iso)}
          >
            {i + 1}
          </button>
        ))}
      </div>
      <p className="ap-month-foot">
        <i aria-hidden />
        <span>
          {says} {fullDay(signup, locale, false)}
        </span>
      </p>
    </div>
  );
}

/** A page is got ready once. Opening a sheet afterwards is cheap for as long as the page lives. */
const settled = 900;
/**
 * The first sheet on a page costs a slow phone more than twice what the next one does: everything behind it is worked
 * out again, and the calendar is drawn for the first time. Both are done here once, while the page rests. Nothing of it
 * is ever painted, and whoever has the focus keeps it.
 */
export function CalendarReady({ item }: { item: Item | undefined }) {
  const phone = useCompactViewport();
  const box = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<'waits' | 'now' | 'done'>('waits');
  const wanted = phone && !!item && step === 'waits';
  useEffect(() => {
    if (!wanted) return;
    let idle = 0;
    const later = window.setTimeout(() => {
      const go = () => setStep('now');
      if ('requestIdleCallback' in window)
        idle = window.requestIdleCallback(go, { timeout: 3000 });
      else go();
    }, settled);
    return () => {
      window.clearTimeout(later);
      if (idle) window.cancelIdleCallback(idle);
    };
  }, [wanted]);
  useLayoutEffect(() => {
    if (step !== 'now') return;
    void box.current?.offsetHeight;
    const free =
      !document.activeElement || document.activeElement === document.body;
    if (free && !document.querySelector('dialog[open]')) {
      const sheet = document.createElement('dialog');
      sheet.style.cssText = 'opacity: 0; animation: none; transition: none';
      document.body.append(sheet);
      try {
        sheet.showModal();
        sheet.close();
      } finally {
        sheet.remove();
      }
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- gone again before anything is painted
    setStep('done');
  }, [step]);
  if (step !== 'now' || !item) return null;
  return (
    <div
      ref={box}
      className="dk-dialog dk-sheet"
      style={{
        display: 'block',
        position: 'fixed',
        inset: 0,
        visibility: 'hidden',
        animation: 'none',
        transition: 'none',
      }}
      inert
      aria-hidden
    >
      <About item={item} due={item} />
      <Month
        value={null}
        signup={signupIso(item.signup)}
        onPick={() => undefined}
      />
    </div>
  );
}

/* ------------------------------------------------------------- places */

export function usePlaces(id = '') {
  const { ws } = useApprovals();
  return {
    /** The whole registration on its own page. */
    review: (query: Query) => reviewHref(ws, id, query),
    client: `/clients/${id}?workspace=${encodeURIComponent(ws)}`,
    payments: hrefOf({ key: 'payments', ws }),
    forms: hrefOf({ key: 'forms', ws }),
    workspace: hrefOf({ key: 'home', ws }),
    links: hrefOf({ key: 'registrationLinks', ws }),
  };
}

/** What went wrong, where the action is, with the one thing that helps. */
export function TroubleNote({ review, item }: { review: Review; item: Item }) {
  const { t } = useWords();
  const go = usePlaces(item.id);
  const { ways } = useApprovals().port;
  const { trouble } = review;
  if (!trouble) return null;
  const [title, body] =
    t.problems[
      trouble === 'suspended' && !ways.resume ? 'suspendedAsk' : trouble
    ]!;
  const fix = {
    suspended: ways.resume ? go.workspace : undefined,
    missing_intake: go.client,
    invalid_translation: go.forms,
  }[trouble as string];
  return (
    <div className="ap-trouble" role="alert">
      <AlertTriangle size={20} aria-hidden />
      <p>
        <b>{title}</b>
        <span>{body}</span>
      </p>
      {fix ? (
        <Link href={fix} className="ap-quiet">
          {t.fix[trouble]}
        </Link>
      ) : trouble === 'key_conflict' ? (
        <button type="button" className="ap-quiet" onClick={review.startOver}>
          {t.again}
        </button>
      ) : trouble === 'switched' ? (
        <button
          type="button"
          className="ap-quiet"
          onClick={() => window.location.reload()}
        >
          {t.reloadPage}
        </button>
      ) : trouble === 'invalid_input' ? (
        <button type="button" className="ap-quiet" onClick={review.reload}>
          {t.again}
        </button>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------- quiet states */

export function Quiet({ queue }: { queue: Queue }) {
  const { t } = useWords();
  const go = usePlaces();
  const { failed, list, query, filtered, ask, refresh, tally, busy } = queue;
  const total = list
    ? list.totals.pending + list.totals.approved + list.totals.rejected
    : 0;
  if (failed)
    return (
      <section className="ap-calm" role="alert" data-kind="fail">
        <AlertTriangle size={28} aria-hidden />
        <h2>{t.failTitle}</h2>
        <p>{t.failBody}</p>
        <button
          type="button"
          className="ap-go"
          aria-disabled={busy}
          onClick={refresh}
        >
          {t.retry}
        </button>
      </section>
    );
  if (!list) return null;
  if (filtered)
    return (
      <section className="ap-calm" data-kind="none">
        <Search size={28} aria-hidden />
        <h2>
          {query.q ? (
            <Say text={t.noMatchName} with={{ q: query.q }} />
          ) : (
            t.noMatch
          )}
        </h2>
        <p>{t.noMatchBody}</p>
        <button
          type="button"
          className="ap-quiet"
          onClick={() => ask({ q: '', pkg: '', currency: '' })}
        >
          {t.reset}
        </button>
      </section>
    );
  if (!total)
    return (
      <section className="ap-calm" data-kind="new">
        <Link2 size={28} aria-hidden />
        <h2>{t.newTitle}</h2>
        <p>{t.newBody}</p>
        <Link href={go.links} className="ap-go">
          {t.newGo}
        </Link>
      </section>
    );
  if (query.tab !== 'pending')
    return (
      <section className="ap-calm" data-kind="none">
        <h2>{query.tab === 'approved' ? t.emptyApproved : t.emptyRejected}</h2>
        <p>
          {query.tab === 'approved' ? t.emptyApprovedBody : t.emptyRejectedBody}
        </p>
      </section>
    );
  return (
    <section className="ap-calm" data-kind="clear">
      <span className="ap-clear-mark" aria-hidden>
        <svg viewBox="0 0 48 48" width="48" height="48">
          <path d="M13 25.5l7.5 7.5L35.5 17" pathLength={1} />
        </svg>
      </span>
      <h2>{t.clearTitle}</h2>
      {tally.n ? (
        <p>
          {t.clearSession(tally.n)} <Sums list={tally.sums} />
        </p>
      ) : (
        <p>{t.clearBody}</p>
      )}
      <div>
        <button
          type="button"
          className="ap-quiet"
          onClick={() => ask({ tab: 'approved', q: '' })}
        >
          {t.seeApproved}
        </button>
        <Link href={go.links} className="ap-quiet">
          {t.links}
        </Link>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------- keyboard */

/** Keys belong to places on the keyboard, not to letters, so they work with an Arabic layout too. */
export function useKeys(
  run: (code: string, e: KeyboardEvent) => boolean | void,
  always?: (e: KeyboardEvent) => boolean | void,
) {
  const { shell } = useWords();
  const latest = useRef({ run, always });
  useEffect(() => {
    latest.current = { run, always };
  });
  const { single, hinting } = shell;
  useEffect(() => {
    /* On the document, so the page answers before the shell does. */
    const onKey = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.keyCode === 229 ||
        (e.repeat && !/Arrow/.test(e.key))
      )
        return;
      if (
        document.querySelector(
          'dialog[open]:not([data-review]), [role=menu], [role=dialog][data-state=open], .dk-sel[data-open]',
        )
      )
        return;
      if (typing(e.target) && e.key !== 'Escape') return;
      if (latest.current.always?.(e)) return e.preventDefault();
      if (!single || hinting || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement;
      if (
        el.isContentEditable ||
        el.matches(
          'input:not([type=checkbox]):not([type=radio]), textarea, select',
        )
      )
        return;
      if (latest.current.run(e.code, e)) e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [single, hinting]);
}

export function KeySheet({
  open,
  onClose,
  rows,
}: {
  open: boolean;
  onClose: () => void;
  rows: readonly [string, string[]][];
}) {
  const { t, shell } = useWords();
  const [twice, setTwice] = useTwice();
  return (
    <DeckDialog
      open={open}
      onClose={onClose}
      label={t.keysTitle}
      className="ap-dialog ap-keys"
    >
      <div className="ap-keys-head">
        <h2>{t.keysTitle}</h2>
        <button
          type="button"
          className="ap-icon"
          aria-label={t.close}
          onClick={onClose}
        >
          <X size={18} aria-hidden />
        </button>
      </div>
      <dl>
        {rows.map(([label, keys]) => (
          <div
            key={label}
            data-off={
              (!shell.single && keys.every((k) => /^[A-Z0-9/?]$/.test(k))) ||
              undefined
            }
          >
            <dt>{label}</dt>
            <dd dir="ltr">
              {keys.map((k) => (
                <Kbd key={k}>{k}</Kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <label className="dk-switch">
        <span>
          <strong>{t.keysSingle}</strong>
          <span>{t.keysSingleSub}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={shell.single}
          onChange={(e) => shell.setSingle(e.target.checked)}
        />
      </label>
      <label className="dk-switch">
        <span>
          <strong>{t.twiceTitle}</strong>
          <span>{t.twiceSub}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={twice}
          onChange={(e) => setTwice(e.target.checked)}
        />
      </label>
      <p className="ap-keys-safe">{t.keysSafe}</p>
      <button
        type="button"
        className="ap-link"
        onClick={() => {
          onClose();
          shell.setHelp(true);
        }}
      >
        {t.keysAll}
      </button>
    </DeckDialog>
  );
}
/** The key that does what the button beside it does, for whoever has a keyboard under their hands. */
export function NextKey() {
  const { shell } = useWords();
  return shell.single ? (
    <span className="ap-next-key" aria-hidden>
      <Kbd>N</Kbd>
    </span>
  ) : null;
}
function KeysButton({ onClick }: { onClick: () => void }) {
  const { t } = useWords();
  return (
    <button
      type="button"
      className="ap-icon ap-keys-btn"
      aria-label={t.keysTitle}
      data-tip={t.keysTitle}
      data-tip-key="?"
      onClick={onClick}
    >
      <Keyboard size={18} aria-hidden />
    </button>
  );
}
