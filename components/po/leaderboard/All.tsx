'use client';

import { usePageSearch } from '../deck/pageKeys';

/** No workspace chosen: where every workspace stands with this month, the ones that wait for the owner first. */
import { ChevronRight, Search } from 'lucide-react';
import { animate, useReducedMotion } from 'motion/react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Answer } from './Board';
import { put, type Copy, type Words } from './copy';
import { Mark } from './Mark';
import {
  daysLeft,
  lastDay,
  monthOf,
  type Kind,
  type Look,
  type Moves,
  type Out,
} from './model';
import { Tide } from './Tide';
import { useCalm } from './use';

export type Row = Look & { label: string; tile: ReactNode };
const GROUPS = ['wait', 'open', 'done', 'off'] as const;
const FEW: Record<Kind, number> = { wait: 60, open: 12, done: 8, off: 8 };

/** The public five of two months, small: who stays, who comes in from below, who drops out. */
export function Five({ moves, kind }: { moves: Moves; kind: Kind }) {
  const rows = Math.max(moves.from.length, moves.had) || 5,
    y = (i: number) => 18 + (i - (rows - 1) / 2) * 7,
    out = kind === 'open' || kind === 'off',
    line = (a: number, b: number) => `M5,${a}C44,${a} 44,${b} 83,${b}`;
  return (
    <svg
      className="lb-mini"
      viewBox="0 0 88 40"
      width="123"
      height="56"
      aria-hidden
    >
      {out
        ? Array.from({ length: moves.from.length || 5 }, (_, i) => (
            <path
              key={i}
              d={`M5,${y(i)}H${kind === 'off' ? 83 : 40}`}
              data-line={moves.from.length ? 'half' : 'none'}
            />
          ))
        : null}
      {out
        ? null
        : moves.lost.map((i) => (
            <path key={`l${i}`} d={line(y(i), 46)} data-line="lost" />
          ))}
      {out
        ? null
        : moves.from.map((f, i) => (
            <path
              key={i}
              pathLength={1}
              d={line(f === null ? 46 : y(f), y(i))}
              data-line="on"
            />
          ))}
      {Array.from({ length: out ? moves.from.length : moves.had }, (_, i) => (
        <circle key={`o${i}`} cx="4" cy={y(i)} r="1.75" data-dot="old" />
      ))}
      {out
        ? null
        : moves.from.map((_, i) => (
            <circle key={`n${i}`} cx="84" cy={y(i)} r="2" data-dot="new" />
          ))}
    </svg>
  );
}

export function All({
  rows,
  today,
  before,
  href,
  onOpen,
  onPrepare,
  c,
  w,
}: {
  rows: Row[];
  today: string;
  before?: ReadonlyMap<string, Kind>;
  href: (id: string) => string;
  onOpen: (id: string) => void;
  onPrepare: (id: string) => Promise<{ answer: Answer; out?: Out[] }>;
  c: Copy;
  w: Words;
}) {
  const [q, setQ] = useState(''),
    [full, setFull] = useState<readonly Kind[]>([]),
    [busy, setBusy] = useState<readonly string[]>([]),
    [news, setNews] = useState(''),
    [said, setSaid] = useState<Readonly<Record<string, string>>>({});
  const find = usePageSearch(c.title, c.wsFind);
  const here = monthOf(today),
    left = daysLeft(today),
    month = w.month(here),
    term = q.trim().toLowerCase(),
    field = useRef<HTMLDivElement>(null),
    calm = useCalm(),
    still = useReducedMotion();
  /* Whoever waited longest stands first. */
  const list = rows
    .filter((r) => r.label.toLowerCase().includes(term))
    .sort((a, b) =>
      (a.waiting?.prepared ?? '').localeCompare(b.waiting?.prepared ?? ''),
    );

  /* A workspace that changes group goes there in front of the reader, and the others make room. */
  const were = useRef<{ kinds: Map<string, Kind>; tops: Map<string, number> }>({
    kinds: new Map(),
    tops: new Map(),
  });
  const kinds = rows.map((r) => r.id + r.kind).join();
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    const base = el.getBoundingClientRect().top,
      items = [...el.querySelectorAll<HTMLElement>('[data-ws-row]')],
      tops = new Map(
        items.map((i) => [
          i.dataset.wsRow!,
          i.getBoundingClientRect().top - base,
        ]),
      ),
      old = were.current;
    were.current = {
      kinds: new Map(rows.map((r) => [r.id, r.kind])),
      tops,
    };
    const moved = rows.filter(
      (r) => old.kinds.has(r.id) && old.kinds.get(r.id) !== r.kind,
    );
    if (still || !moved.length) return;
    for (const i of items) {
      const id = i.dataset.wsRow!,
        a = old.tops.get(id),
        b = tops.get(id)!;
      if (a === undefined || a === b) continue;
      if (Math.min(a, b) + base > innerHeight || Math.max(a, b) + base < 0)
        continue;
      const it = moved.some((m) => m.id === id);
      if (it) i.dataset.moved = '';
      void animate(
        i,
        { y: [a - b, 0] },
        { type: 'spring', duration: it ? 0.7 : 0.5, bounce: 0 },
      ).then(() => {
        i.style.transform = '';
        if (it) setTimeout(() => delete i.dataset.moved, 900);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key says when a workspace moved
  }, [kinds, still]);

  const reasons = (out: Out[] = []) =>
    [...Map.groupBy(out, (o) => o.why)]
      .map(([why, l]) => `${c.why[why][0]} (${l.length})`)
      .join(c.comma);
  const prepare = async (id: string) => {
    setBusy((b) => [...b, id]);
    setSaid((s) => ({ ...s, [id]: '' }));
    const { answer: a, out } = await onPrepare(id);
    /* Until the row has gone its button goes on saying what it did. */
    setTimeout(
      () => setBusy((b) => b.filter((x) => x !== id)),
      a === 'done' ? 900 : 0,
    );
    if (a === 'done') {
      setNews(
        `${rows.find((r) => r.id === id)?.label}: ${put(c.donePrep, { month })}`,
      );
      /* The button is gone with the group; the workspace itself takes the focus. */
      requestAnimationFrame(() => {
        const at = field.current?.querySelector<HTMLElement>(
          `[data-ws-row="${CSS.escape(id)}"] a`,
        );
        at?.focus({ preventScroll: true });
        at?.scrollIntoView({
          block: 'nearest',
          behavior: still ? 'auto' : 'smooth',
        });
      });
    }
    if (a !== 'done' && a !== 'taken')
      setSaid((s) => ({
        ...s,
        [id]:
          a === 'nobody'
            ? [c.nobody, reasons(out)].filter(Boolean).join(' ')
            : a === 'off'
              ? c.isOff
              : put(a === 'lost' ? c.prepLost : c.prepFail, { month }),
      }));
  };
  const middle = (r: Row) => {
    const m = r.moves,
      a = m.from.filter((f) => f === null).length,
      b = m.lost.length;
    if (r.kind !== 'wait' && r.kind !== 'done') return '';
    return !m.had
      ? c.movesFirst
      : a || b
        ? put(c.moves, { a, b })
        : c.movesNone;
  };
  const about: Record<Kind, string> = {
    wait: c.aboutWait,
    open: put(left ? c.aboutOpen : c.aboutOpen0, {
      month,
      day: w.day(lastDay(here)),
    }),
    done: put(c.aboutDone, { month }),
    off: c.aboutOff,
  };
  return (
    <main className="lb lb-all" ref={calm}>
      <header className="lb-top">
        <Mark />
        <div>
          <h1>{c.title}</h1>
          <p className="lb-facts">
            {put(left ? c.monthLeft : c.monthLast, {
              month,
              left: w.left(left),
            })}
          </p>
        </div>
        <div className="lb-find">
          <Search size={17} aria-hidden />
          <input
            type="text"
            ref={find}
            inputMode="search"
            aria-label={c.wsFind}
            placeholder={c.wsFind}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </header>
      <Tide
        all={rows}
        before={before}
        c={c}
        onGo={(k) => {
          setQ('');
          requestAnimationFrame(() => {
            const h = field.current?.querySelector<HTMLElement>(
              `[data-kind="${k}"] h2`,
            );
            h?.focus({ preventScroll: true });
            h?.scrollIntoView({
              block: 'start',
              behavior: still ? 'auto' : 'smooth',
            });
          });
        }}
      />
      <p className="sr-only" role="status">
        {news}
      </p>
      <div className="lb-field" ref={field}>
        {GROUPS.map((k) => {
          const mine = list.filter((r) => r.kind === k),
            shown = full.includes(k) || term ? mine : mine.slice(0, FEW[k]);
          return mine.length ? (
            <section key={k} className="lb-group" data-kind={k}>
              <header>
                <i className="lb-state" aria-hidden />
                <h2 tabIndex={-1}>{c.group[k]}</h2>
                <p>{about[k]}</p>
              </header>
              <ul>
                {shown.map((r) => (
                  <li key={r.id} data-ws-row={r.id}>
                    <a
                      href={href(r.id)}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
                          return;
                        e.preventDefault();
                        onOpen(r.id);
                      }}
                    >
                      {r.tile}
                      <span className="lb-ws">
                        <bdi>{r.label}</bdi>
                        <span>
                          {r.kind === 'off'
                            ? c.seeOff
                            : r.seen
                              ? put(c.see, { month: w.month(r.seen) })
                              : c.seeNone}
                        </span>
                      </span>
                      <span className="lb-ws-mid">
                        <Five moves={r.moves} kind={r.kind} />
                        <span>{middle(r)}</span>
                      </span>
                      <span className="lb-ws-side">
                        {r.kind === 'wait'
                          ? put(c.wsReady, { day: w.day(r.waiting!.prepared) })
                          : r.kind === 'off' && r.waiting
                            ? put(c.offWait, {
                                month: w.month(r.waiting.month),
                              })
                            : ''}
                      </span>
                      {k === 'open' ? null : (
                        <ChevronRight
                          size={18}
                          aria-hidden
                          className="lb-flip"
                        />
                      )}
                    </a>
                    {k === 'open' ? (
                      <button
                        type="button"
                        className="lb-btn"
                        aria-disabled={busy.includes(r.id)}
                        aria-label={`${put(c.prepare, { month })}, ${r.label}`}
                        onClick={() =>
                          !busy.includes(r.id) && void prepare(r.id)
                        }
                      >
                        {busy.includes(r.id)
                          ? c.preparing
                          : put(c.prepare, { month })}
                      </button>
                    ) : null}
                    {said[r.id] ? (
                      <p className="lb-row-said" role="alert">
                        {said[r.id]}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
              {shown.length < mine.length ? (
                <button
                  type="button"
                  className="lb-all-of"
                  onClick={() => setFull((f) => [...f, k])}
                >
                  {put(c.showAll, { n: mine.length })}
                </button>
              ) : null}
            </section>
          ) : null;
        })}
        <p role="status" className="lb-soft">
          {rows.length
            ? list.length
              ? ''
              : put(c.wsNone, { q: q.trim() })
            : c.noWs}
        </p>
      </div>
    </main>
  );
}
