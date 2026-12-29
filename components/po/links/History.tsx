'use client';

import { pageKeyAllowed } from '../deck/pageKeys';

/** Every link, newest first: what it sells, where it is, and when it ends. */
import { ChevronRight, CopyPlus, Plus, Search, X } from 'lucide-react';
import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  type PointerEvent,
  type RefObject,
} from 'react';
import { Kbd } from '../deck/shared';
import type { Link, Tab } from '../../../lib/platform-owner/registration-links';
import {
  apart,
  calm,
  clock,
  dayName,
  isOpen,
  isSoon,
  moment,
  Money,
  nameOf,
  useWords,
} from './logic';
import { play } from './motion';
import { css, Pages } from './parts';
import { useData, useNow } from './store';
import { Art } from './art';
import { copyFor } from './copy';
import { Filter } from './Filter';
import { fly, GLIDE, OUT } from './move';
import { accentOf, Empty, Face, Seg, Status, statusText, Tile } from './ui';

const Ends = memo(function Ends({ link }: { link: Link }) {
  const { t, locale } = useWords();
  const now = useNow();
  if (isOpen(link)) {
    const { h, m } = apart(link.valid_until, now);
    return (
      <span
        className="rx-until"
        data-soon={isSoon(link, now) || undefined}
        data-tip={moment(link.valid_until, now, locale, true)}
      >
        {t.left(h, m)}
      </span>
    );
  }
  const at = link.consumed_at ?? link.valid_until;
  const c = copyFor(locale);
  return (
    <span className="rx-until" data-past>
      {dayName(at, now, locale)}
      <small>{(link.consumed_at ? c.used : c.over)(clock(at, locale))}</small>
    </span>
  );
});

/** One dot for each payment, the first one full: it is due on approval. */
function Pips({ n }: { n: number }) {
  return n > 1 && n <= 6 ? (
    <span className="rx-pips" aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  ) : null;
}

const Row = memo(function Row({
  link,
  at,
  fresh,
  on,
  onOpen,
  onAgain,
}: {
  link: Link;
  at: number;
  fresh: boolean;
  /** Its story is open beside the list. */
  on: boolean;
  onOpen: (l: Link, row: HTMLElement) => void;
  onAgain?: (l: Link) => void;
}) {
  const { t, locale } = useWords();
  const now = useNow();
  const client = link.client;
  const n = link.installments.length;
  const comma = locale === 'ar' ? '،' : ',';
  return (
    <li
      className="rx-row"
      data-id={link.id}
      data-accent={accentOf(link.name_en)}
      data-fresh={fresh || undefined}
      data-on={on || undefined}
      style={css({ '--i': at })}
    >
      <Tile
        name={link.name_en}
        days={link.duration_days}
        months={link.duration_months}
      />
      <span className="rx-name">
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={(e) =>
            onOpen(link, e.currentTarget.closest<HTMLElement>('.rx-row')!)
          }
        >
          <bdi>{nameOf(link)}</bdi>
          <span className="sr-only">{`${comma} ${statusText(link, t)}`}</span>
        </button>
        <small>
          {t.term(link.duration_days, link.duration_months)}
          {link.market
            ? `${comma} ${t.market[link.market] ?? link.market}`
            : ''}
        </small>
      </span>
      <span className="rx-for" data-client={client ? true : undefined}>
        {client ? (
          <>
            <Face name={client.name} />
            <bdi>{client.name}</bdi>
          </>
        ) : link.note ? (
          <bdi>{link.note}</bdi>
        ) : null}
      </span>
      <span className="rx-cost">
        <Money minor={link.price_minor} currency={link.currency} />
        <small>
          <Pips n={n} />
          {n > 1 ? t.payments(n) : t.single}
        </small>
      </span>
      <span className="rx-state">
        <Status link={link} />
      </span>
      <Ends link={link} />
      <span className="rx-made">
        {dayName(link.created_at, now, locale)}
        <small>{clock(link.created_at, locale)}</small>
      </span>
      <span className="rx-row-end">
        {onAgain ? (
          <button
            type="button"
            className="rx-icon"
            aria-label={t.again}
            data-hint={t.again}
            onClick={() => onAgain(link)}
          >
            <CopyPlus size={17} aria-hidden />
          </button>
        ) : null}
        <ChevronRight size={17} className="dk-flip" aria-hidden />
      </span>
    </li>
  );
});

type Chip = { key: string; text: string; off: () => void };
/** Rows that stay go to their new places, rows that are new follow, and nothing blinks when the list changes. */
function useSettle(
  list: RefObject<HTMLUListElement | null>,
  skip: string | null,
) {
  const was = useRef<Map<string, number> | null>(null);
  const skipped = useRef(skip);
  useLayoutEffect(() => {
    const rows = [
      ...(list.current?.querySelectorAll<HTMLElement>('.rx-row') ?? []),
    ];
    const now = new Map(rows.map((r) => [r.dataset.id!, r.offsetTop]));
    const old = was.current;
    was.current = now;
    const arrival = skipped.current !== skip;
    skipped.current = skip;
    if (!rows.length || calm() || arrival) return;
    if (
      old &&
      old.size === now.size &&
      rows.every((r) => old.has(r.dataset.id!))
    )
      return;
    let n = 0;
    for (const r of rows) {
      const a = old?.get(r.dataset.id!);
      const b = now.get(r.dataset.id!)!;
      if (a === undefined)
        play(
          r,
          [
            { opacity: 0, transform: `translateY(${old ? 8 : 16}px)` },
            { opacity: 1, transform: 'none' },
          ],
          {
            duration: old ? 260 : 520,
            delay: Math.min(n++, 9) * (old ? 14 : 34),
            easing: OUT,
            fill: 'backwards',
          },
        );
      else if (a !== b)
        play(
          r,
          [{ transform: `translateY(${a - b}px)` }, { transform: 'none' }],
          { duration: 300, easing: OUT },
        );
    }
  });
}

export function History({
  arrived,
  on,
  onOpen,
  onAgain,
  onCreate,
}: {
  /** The link that has just been put away here, and where its tile was. */
  arrived: { id: string; from: DOMRect | null } | null;
  /** The link whose story is open. */
  on: string | null;
  onOpen: (l: Link, row: HTMLElement) => void;
  onAgain?: (l: Link) => void;
  onCreate?: () => void;
}) {
  const { t, locale } = useWords();
  const c = copyFor(locale);
  const { status, retry, retrying, blind, facts, block, find } = useData();
  const now = useNow();
  const { q, data, set, clear, narrowed, shownTab } = find;
  const items = data?.items ?? [];
  const list = useRef<HTMLUListElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const loading = status === 'loading';

  useSettle(list, arrived?.id ?? null);
  useLayoutEffect(() => {
    const el = list.current?.querySelector<HTMLElement>(
      `[data-id="${arrived?.id}"]`,
    );
    if (!arrived || !el || calm()) return;
    const h = el.offsetHeight;
    for (const row of list.current!.querySelectorAll<HTMLElement>('.rx-row'))
      if (row !== el)
        play(
          row,
          [{ transform: `translateY(${-h}px)` }, { transform: 'none' }],
          { duration: 460, delay: 40, easing: GLIDE, fill: 'backwards' },
        );
    /* Its tile comes over from the dialog; the rest of the row is written beside it. */
    for (const part of [...el.children].slice(1))
      play(
        part,
        [
          { opacity: 0, transform: 'translateY(6px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 320, delay: 300, easing: OUT, fill: 'backwards' },
      );
    fly(arrived.from, el.querySelector<HTMLElement>('.rx-tile'), {
      duration: 520,
      into: 'light',
    });
  }, [arrived]);

  /* One highlight goes with the pointer from row to row, in the colour of the package it is on. */
  const lit = useRef<HTMLSpanElement>(null);
  const follow = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const row = (e.target as HTMLElement).closest<HTMLElement>('.rx-row');
    const el = lit.current;
    if (!el || !row) return;
    const fresh = !el.dataset.on;
    if (fresh) el.style.transition = 'opacity 120ms ease-out';
    el.style.transform = `translateY(${row.offsetTop}px)`;
    el.style.blockSize = `${row.offsetHeight}px`;
    el.dataset.accent = row.dataset.accent;
    el.dataset.on = '';
    if (fresh)
      requestAnimationFrame(() =>
        requestAnimationFrame(() => (el.style.transition = '')),
      );
  };

  /* `/` goes to search, as it does everywhere else. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.shiftKey ||
        (e.code !== 'Slash' && e.key !== '/') ||
        !pageKeyAllowed(e) ||
        !field.current
      )
        return;
      e.preventDefault();
      field.current.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const count = (x: Tab) => facts?.counts[x];
  const chips: Chip[] = [
    q.sort !== 'newest' && {
      key: 'sort',
      text: q.sort === 'expiry' ? c.endsFirst : t.sort[q.sort],
      off: () => set({ sort: 'newest' }),
    },
    q.payment && {
      key: 'payment',
      text: q.payment === 'single' ? t.single : t.installments,
      off: () => set({ payment: '' }),
    },
    q.market && {
      key: 'market',
      text: t.market[q.market] ?? q.market,
      off: () => set({ market: '' }),
    },
    q.currency && {
      key: 'currency',
      text: q.currency,
      off: () => set({ currency: '' }),
    },
    q.duration && {
      key: 'duration',
      text: t.term(q.duration, find.data?.months?.[q.duration]),
      off: () => set({ duration: null }),
    },
    q.createdOn && {
      key: 'day',
      text: dayName(`${q.createdOn}T12:00:00Z`, now, locale),
      off: () => set({ createdOn: '' }),
    },
  ].filter((x): x is Chip => !!x);

  if (!loading && status !== 'failed' && facts?.counts.all === 0)
    return (
      <div className="rx-card" data-first>
        {/* What this page will tell about a link, in the signs it uses. */}
        <ol className="rx-life rs" style={css({ '--k': 1 })} aria-hidden>
          {(['valid', 'opened', 'consumed'] as const).map((is, i) => (
            <li key={is} style={css({ '--i': i })}>
              <span className="rs-art">
                <Art
                  scene={(['created', 'opened', 'registered'] as const)[i]!}
                  letter="L"
                />
              </span>
              {i ? t.status[is] : c.sCreated}
            </li>
          ))}
        </ol>
        <Empty title={t.firstTitle} hint={t.firstHint}>
          {onCreate ? (
            <button type="button" className="rx-btn" onClick={onCreate}>
              <Plus size={17} aria-hidden />
              {c.create}
            </button>
          ) : null}
        </Empty>
      </div>
    );
  const none = !loading && (status === 'failed' || !items.length);
  return (
    <section className="rx-history" aria-label={t.title}>
      <div className="rx-bar">
        <Seg<Tab>
          label={c.tabs}
          value={q.tab}
          onChange={(tab) => set({ tab })}
          options={[
            { key: 'all', text: t.all, count: count('all') },
            { key: 'open', text: c.open, count: count('open') },
            { key: 'consumed', text: t.registered, count: count('consumed') },
            { key: 'expired', text: t.expired, count: count('expired') },
          ]}
        />
        <div className="rx-tools">
          <label className="rx-find">
            <Search size={18} aria-hidden />
            <input
              ref={field}
              value={q.search}
              maxLength={100}
              aria-label={t.search}
              placeholder={t.search}
              onChange={(e) => set({ search: e.target.value })}
              onKeyDown={(e) => {
                if (e.key !== 'Escape' || !q.search) return;
                e.stopPropagation();
                set({ search: '' });
              }}
            />
            {q.search ? (
              <button
                type="button"
                aria-label={t.clearSearch}
                onClick={() => {
                  set({ search: '' });
                  field.current?.focus();
                }}
              >
                <X size={16} aria-hidden />
              </button>
            ) : (
              <span className="rx-key" aria-hidden>
                <Kbd>/</Kbd>
              </span>
            )}
          </label>
          <Filter find={find} />
        </div>
      </div>
      {chips.length ? (
        <div className="rx-chips">
          {chips.map((x) => (
            <button
              key={x.key}
              type="button"
              aria-label={c.remove(x.text)}
              onClick={x.off}
            >
              {x.text}
              <X size={14} aria-hidden />
            </button>
          ))}
        </div>
      ) : null}
      <div className="rx-head" hidden={none} aria-hidden>
        <span>{c.colPackage}</span>
        <span>{c.colFor}</span>
        <span>{c.colPrice}</span>
        <span>{c.colStatus}</span>
        <span>{c.colEnds}</span>
        <span>{c.colCreated}</span>
      </div>
      <div
        className="rx-card"
        data-busy={(find.busy && status === 'ready') || undefined}
        aria-busy={find.busy || undefined}
      >
        {loading ? (
          <div className="rx-wait" role="status" aria-label={t.loading}>
            {Array.from({ length: 7 }, (_, i) => (
              <div key={i} style={css({ '--i': i })}>
                <i />
                <b />
                <b />
                <b />
                <b />
              </div>
            ))}
          </div>
        ) : status === 'failed' ? (
          <Empty
            title={t.failed}
            hint={blind || block ? t.failedAll : t.failedHint}
          >
            <button
              type="button"
              className="rx-btn"
              data-busy={retrying || undefined}
              aria-disabled={retrying || undefined}
              onClick={() => !retrying && retry()}
            >
              {retrying ? <i className="rx-spin" aria-hidden /> : null}
              {t.retry}
            </button>
          </Empty>
        ) : items.length ? (
          <ul
            ref={list}
            className="rx-list"
            onPointerOver={follow}
            onPointerLeave={() => {
              if (lit.current) delete lit.current.dataset.on;
            }}
          >
            <span
              ref={lit}
              className="rx-lit"
              aria-hidden
              role="presentation"
            />
            {items.map((l, i) => (
              <Row
                key={l.id}
                at={i}
                link={l}
                fresh={l.id === arrived?.id}
                on={l.id === on}
                onOpen={onOpen}
                onAgain={onAgain}
              />
            ))}
          </ul>
        ) : narrowed ? (
          <Empty
            title={q.search.trim() ? c.noMatchFor(q.search.trim()) : t.noMatch}
            hint={q.search.trim() ? c.noMatchHint : t.noMatchHint}
          >
            <button
              type="button"
              className="rx-btn"
              onClick={() => (q.search ? set({ search: '' }) : clear())}
            >
              {q.search ? t.clearSearch : t.clear}
            </button>
          </Empty>
        ) : (
          <Empty
            title={
              shownTab === 'open'
                ? t.nothingOpen
                : shownTab === 'consumed'
                  ? t.nobody
                  : t.noneExpired
            }
            hint={shownTab === 'open' ? t.nothingOpenHint : c.emptyTabHint}
          />
        )}
      </div>
      {status === 'failed' ? null : <Pages find={find} />}
    </section>
  );
}
