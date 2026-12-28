'use client';

/**
 * Two orders of the same people: the older where reading begins, the newer where it goes, so the movement runs left to
 * right in English and right to left in Arabic. The names everyone sees arrive as ribbons; everyone else stays a
 * thread until pointed at. Both orders share one ladder of places, so a level line is a client who did not move.
 */
import { Eye, EyeOff } from 'lucide-react';
import { animate, useReducedMotion } from 'motion/react';
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { own, put, type Copy, type Words } from './copy';
import { mix, passes, type Shape } from './shape';
import { Flow, paint, reach, type Ribbon, type Thread } from './Flow';
import {
  edgeOf,
  layout,
  publicOf,
  type Entry,
  type Result,
  type Slot,
} from './model';
import type { Room } from './use';

type Range = readonly [number, number];
const FIRST = 50;
/** `off`: nobody sees anything while the leaderboard is switched off. */
type Seen = 'soon' | 'now' | 'past' | 'off' | 'never';

const T = { type: 'spring', duration: 0.62, bounce: 0 } as const;
/** Where reading begins in a box: its left edge in English, its right edge in Arabic. */
const startOf = (el: Element) => {
  const r = el.getBoundingClientRect();
  return getComputedStyle(el).direction === 'rtl' ? r.right : r.left;
};
type Moving = { complete: () => void };
/** What stood where before the last change. */
type Was = {
  now?: string;
  old?: string;
  yNow: Map<string, number>;
  yOld: Map<string, number>;
  shapes: Map<string, Shape>;
  to: number;
  seen: Seen;
  lines?: Node;
};

export function Crossing({
  now,
  old,
  nowHead,
  oldHead,
  client,
  point,
  onPick,
  w,
  c,
  room,
  seen,
  dim,
}: {
  /** null: the month has no order yet. */
  now: Result | null;
  old: Result | undefined;
  nowHead: ReactNode;
  oldHead: ReactNode;
  client: string | null;
  /** A client named beside the orders is being pointed at there. */
  point: string | null;
  onPick: (id: string | null) => void;
  w: Words;
  c: Copy;
  room: Room;
  /** Whether everyone sees the first names, will, did, or never will. */
  seen: Seen;
  /** The order leads nowhere now: rejected, or the leaderboard is off. */
  dim?: boolean;
}) {
  const still = useReducedMotion();
  const [hover, setHover] = useState<string | null>(null);
  /** The one row of each order that Tab stops at; the arrows go through the rest. */
  const [stop, setStop] = useState<string | null>(null);
  const [opened, setOpened] = useState<Range[]>([]);
  /** The newer order's width, in hundredths of the space between the two. */
  const [wide, setWide] = useState(150);
  const phone = room === 'phone';
  const S = phone
    ? { top: 54, row: 48, line: 62, fold: 48 }
    : { top: 52, row: 40, line: 64, fold: 44 };

  const nowRank = useMemo(
    () => new Map(now?.entries.map((e) => [e.id, e.rank])),
    [now],
  );
  const oldRank = useMemo(
    () => new Map(old?.entries.map((e) => [e.id, e.rank])),
    [old],
  );
  const bare = !now,
    edge = now ? edgeOf(now) || 5 : 5;
  const count = Math.max(
    now?.entries.length ?? 0,
    now
      ? (old?.entries.length ?? 0)
      : Math.max(5, Math.min(old?.entries.length ?? 0, 12)),
  );
  /* The places around whoever was read last stay open after the reading: that is where the reader still is. */
  const reading = client
      ? (nowRank.get(client) ?? oldRank.get(client))
      : undefined,
    [at, setAt] = useState(reading);
  if (reading && reading !== at) setAt(reading);
  const open = useMemo<Range[]>(
    () => [
      [1, count <= FIRST + 10 ? count : Math.max(FIRST, edge)],
      ...opened,
      ...(at ? [[at - 4, at + 4] as const] : []),
    ],
    [opened, at, count, edge],
  );
  const {
    slots,
    at: y,
    height,
  } = useMemo(
    () => layout(count, open, S, edge, bare),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the sizes follow the room
    [count, open, room, edge, bare],
  );
  const line = slots.find((s) => s.kind === 'line');
  /* Once everyone sees them, the light runs through to the far edge. */
  const to = 100 + wide * (seen === 'now' ? 1 : phone ? 0.86 : 0.66);
  const half = phone ? 15 : 17;

  const { ribbons, threads, make } = useMemo(() => {
    const shown = new Set(
      slots.flatMap((s) => (s.kind === 'row' ? [s.rank] : [])),
    );
    const place = (m: Map<string, number>, id: string) => {
      const r = m.get(id);
      return r === undefined ? null : y.get(r)!;
    };
    const make = (id: string, tone: number, b = half): Ribbon | null => {
      const y0 = old ? place(oldRank, id) : null,
        y1 = now ? place(nowRank, id) : null;
      if (y0 === null && y1 === null) return null;
      const kind = y0 === null ? 'in' : y1 === null ? 'off' : 'full',
        a = kind === 'in' ? b * 0.7 : 3.5;
      return {
        id,
        kind,
        tone,
        shape: {
          y0: y0 ?? y1!,
          y1: y1 ?? y0!,
          a,
          b: kind === 'off' ? 6 : b,
          x0: kind === 'in' ? 48 : 0,
          x1: kind === 'off' ? 46 : 100,
          to: kind === 'off' ? 46 : to,
        },
      };
    };
    const five = publicOf(now ?? old).map((e) => e.id);
    const ribbons = old ? five.flatMap((id, i) => make(id, i) ?? []) : [];
    const threads: Thread[] = [];
    if (old) {
      for (const e of now?.entries ?? []) {
        if (!e.name || five.includes(e.id)) continue;
        const from = oldRank.get(e.id);
        if (shown.has(e.rank) || (from && shown.has(from)))
          threads.push({
            id: e.id,
            y0: from ? y.get(from)! : null,
            y1: y.get(e.rank)!,
          });
      }
      for (const e of old.entries)
        if (
          e.name &&
          !five.includes(e.id) &&
          !nowRank.has(e.id) &&
          shown.has(e.rank)
        )
          threads.push({ id: e.id, y0: y.get(e.rank)!, y1: null });
    }
    return { ribbons, threads, make };
  }, [now, old, oldRank, nowRank, slots, y, to, half]);

  /* Whoever was chosen stays lit; pointing at somebody else lights them as well. */
  const far = point ?? hover,
    lit = [client, far === client ? null : far].filter(
      (x): x is string => !!x && (nowRank.has(x) || oldRank.has(x)),
    );
  const litKey = lit.join();
  const one = useMemo(
    () =>
      old
        ? litKey
            .split(',')
            .flatMap((id) =>
              id && !ribbons.some((r) => r.id === id)
                ? (make(id, 5, 12) ?? [])
                : [],
            )
        : [],
    [litKey, ribbons, make, old],
  );

  const field = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    const read = () => {
      const l = el.querySelector<HTMLElement>('.lb-lines'),
        n = el.querySelector<HTMLElement>('.lb-now');
      if (l?.offsetWidth && n)
        setWide(Math.round((n.offsetWidth / l.offsetWidth) * 20) * 5);
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [room, old, now]);

  /* ------------------------------------------------------------ motion */
  const was = useRef<Was | null>(null),
    moving = useRef<Moving[]>([]),
    /** How far the current step between two months has got, and which way. */
    step = useRef<{ way: 1 | -1; t: number } | null>(null);
  /** Light runs once along the ribbons, from the older order into the newer. */
  const sweep = (delay = 0) => {
    const el = field.current?.querySelector('.lb-light');
    if (el && !still)
      moving.current.push(
        animate(
          el,
          { '--sweep': ['-45%', '145%'] },
          { duration: 0.9, delay, ease: [0.45, 0, 0.3, 1] },
        ),
      );
  };
  useLayoutEffect(() => {
    const el = field.current,
      p = was.current;
    if (!el) return;
    const rows = (r?: Result | null) =>
      new Map(r?.entries.map((e) => [e.id, y.get(e.rank)!]));
    const lines = el.querySelector<HTMLElement>('.lb-lines');
    was.current = {
      now: now?.id,
      old: old?.id,
      yNow: rows(now),
      yOld: rows(old),
      shapes: new Map(ribbons.map((r) => [r.id, r.shape])),
      to,
      seen,
      lines: lines?.cloneNode(true),
    };
    if (still) return;
    const same = p && p.now === now?.id && p.old === old?.id;
    /* A new width or another shade is not a change of orders. */
    if (same && (p.seen === seen || seen !== 'now' || !lines)) return;
    const turning = step.current;
    moving.current.forEach((m) => m.complete());
    moving.current = [];
    /** Whatever ends it, the next change included, its traces go with it. */
    const go = (
      m: Moving & { finished: Promise<unknown> },
      after?: () => void,
    ) => {
      moving.current.push({
        complete: () => {
          m.complete();
          after?.();
        },
      });
      if (after) void m.finished.then(after);
    };
    const veil = lines?.querySelector<HTMLElement>('.lb-veil');

    /* The first look is drawn by the styles, from the first paint on. */
    if (!p) return;
    if (same) {
      /* Only what clients see changed. */
      go(
        animate(p.to, to, {
          duration: 0.9,
          /* The names light up as the eye arrives above them. */
          delay: 0.62,
          ease: [0.32, 0.72, 0, 1],
          onUpdate: (v) => {
            reach(lines!, v);
            for (const r of ribbons)
              if (r.kind !== 'off') paint(lines!, r.id, { ...r.shape, to: v });
          },
        }),
      );
      sweep(0.62);
      return;
    }

    const all = (q: string) => [...el.querySelectorAll<HTMLElement>(q)],
      oldList = all('.lb-old')[0],
      nowList = all('.lb-now')[0]!,
      onward = !!old && p.now === old.id,
      back = !!now && p.old === now.id;
    const show = (q: string, delay: number, duration = 0.28) =>
      all(q).forEach((n) =>
        go(animate(n, { opacity: [0, 1] }, { duration, delay })),
      );
    if (p.lines && lines) {
      const ghost = p.lines as HTMLElement;
      lines.after(ghost);
      go(animate(ghost, { opacity: [1, 0] }, { duration: 0.14 }), () =>
        ghost.remove(),
      );
    }
    if (!(oldList && now && (onward || back))) {
      /* Months that are not neighbours have no way between them to show. */
      if (oldList && onward) {
        const gap = startOf(nowList) - startOf(oldList);
        all('.lb-old, .lb-head-old').forEach((n) =>
          go(animate(n, { x: [gap, 0] }, T)),
        );
        show('.lb-now, .lb-head-now, .lb-lines', 0.2);
      } else show('.lb-old, .lb-now, .lb-head, .lb-lines', 0, 0.22);
      return;
    }
    /* One step in time. The order both months share slides across, the other one unfolds out of it with every name
       starting from the place it had, and the ribbons open only in the space between the two. One number moves all of
       it, so turning round half way goes on from where everything stands. */
    const O = oldList.getBoundingClientRect(),
      gap = startOf(nowList) - startOf(oldList),
      between = Math.abs(gap) - O.width,
      sliding = all(onward ? '.lb-old, .lb-head-old' : '.lb-now, .lb-head-now'),
      opening = all(onward ? '.lb-now, .lb-head-now' : '.lb-old, .lb-head-old'),
      from = onward ? p.yNow : p.yOld,
      target = onward ? was.current.yNow : was.current.yOld,
      top = el.querySelector('.lb-body')!.getBoundingClientRect().top,
      near = (v: number) => top + v > -260 && top + v < innerHeight + 260,
      rows2 = all(onward ? '.lb-now li' : '.lb-old li').flatMap((li) => {
        const a = from.get(li.dataset.row!),
          b = target.get(li.dataset.row!);
        return a !== undefined &&
          b !== undefined &&
          a !== b &&
          (near(a) || near(b))
          ? [{ li, by: a - b }]
          : [];
      }),
      pairs = ribbons.map((r) => ({
        r,
        a: onward
          ? { ...r.shape, y1: r.shape.y0, b: r.shape.a }
          : { ...r.shape, y0: r.shape.y1 },
      }));
    /* Two names on their way past each other: the one that climbs goes in front. */
    const notes = all('.lb-now .lb-note');
    for (const { li, by } of rows2) li.dataset.goes = by > 0 ? 'up' : 'down';
    if (veil) veil.style.transformOrigin = onward ? '16.6667% 50%' : '0 50%';
    const place = (t: number) => {
      step.current = { way: onward ? 1 : -1, t };
      for (const n of sliding)
        n.style.transform = `translateX(${(onward ? 1 : -1) * gap * (1 - t)}px)`;
      /* Nothing opens before the order that leaves has cleared the place. */
      const open = (Math.abs(gap) * t - O.width) / between,
        seen = Math.min(1, Math.max(0, open * 2.5));
      for (const n of opening) n.style.opacity = String(seen);
      for (const n of notes) n.style.opacity = t > 0.96 ? '' : '0';
      for (const { li, by } of rows2)
        li.style.transform = `translateY(${by * (1 - t)}px)`;
      if (veil) {
        veil.style.transform = `scaleX(${Math.min(1, Math.max(0.0001, open))})`;
      }
      if (lines)
        pairs.forEach(({ r, a }) => paint(lines, r.id, mix(a, r.shape, t)));
    };
    const first =
      turning && turning.way === (onward ? -1 : 1) ? 1 - turning.t : 0;
    place(first);
    go(
      animate(first, 1, {
        type: 'spring',
        duration: 0.62,
        bounce: 0,
        onUpdate: place,
      }),
      () => {
        step.current = null;
        for (const n of [...sliding, ...opening, ...rows2.map((r) => r.li)]) {
          n.style.transform = '';
          n.style.opacity = '';
        }
        for (const { li } of rows2) delete li.dataset.goes;
        for (const n of notes) n.style.opacity = '';
        if (veil) veil.style.transform = '';
        if (lines) ribbons.forEach((r) => paint(lines, r.id, r.shape));
      },
    );
    show('.lb-quiet, .lb-glow', 0.36);
    sweep(0.35);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- it answers a change of orders or of who sees them
  }, [now, old, to, still, slots, seen]);
  /* The light follows whoever is pointed at. */
  useLayoutEffect(() => {
    const ids = litKey.split(','),
      el = field.current;
    for (const g of el?.querySelectorAll<SVGElement>('[data-ribbon]') ?? [])
      g.toggleAttribute('data-on', ids.includes(g.dataset.ribbon!));
    for (const g of el?.querySelectorAll<SVGElement>('[data-part="light"]') ??
      [])
      g.toggleAttribute('data-off', !!litKey && !ids.includes(g.dataset.of!));
  }, [litKey, ribbons, one]);
  useLayoutEffect(() => {
    if (litKey) sweep();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each client
  }, [litKey]);

  /* -------------------------------------------------------------- rows */
  const walk = (e: KeyboardEvent<HTMLElement>) => {
    const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    const end = e.key === 'Home' ? 0 : e.key === 'End' ? -1 : null;
    if (!by && end === null) return;
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button')];
    const i = all.indexOf(document.activeElement as HTMLElement);
    const next = end === null ? all[i + by] : all.at(end);
    if (!next) return;
    e.preventDefault();
    next.focus();
  };
  const stops = {
    now:
      [stop, client].find((x) => x && nowRank.has(x)) ??
      now?.entries.find((e) => e.name)?.id,
    old:
      [stop, client].find((x) => x && oldRank.has(x) && !nowRank.has(x)) ??
      old?.entries.find((e) => e.name && !nowRank.has(e.id))?.id,
  };
  const row = (
    e: Entry | undefined,
    slot: { y: number; h: number; rank: number },
    side: 'now' | 'old',
  ) => {
    if (!e) return null;
    const next = side === 'now' ? now!.entries[e.rank] : undefined;
    const join =
      /* Across the public boundary the note says it; a bracket would cut through the line. */
      e.tie && next && side === 'now' && e.rank !== edge
        ? (y.get(e.rank + 1) ?? 0) - (slot.y + slot.h / 2)
        : 0;
    const other = side === 'now' ? oldRank.get(e.id) : nowRank.get(e.id);
    const kept = side === 'now' && e.tie === 'kept';
    const note =
      side !== 'now' || !e.name
        ? null
        : kept
          ? put(c.kept, { n: w.nth(e.rank + 1) })
          : old && other === undefined && now
            ? c.fresh
            : null;
    return (
      <li
        key={slot.rank}
        data-row={e.id}
        style={{ top: slot.y, blockSize: slot.h }}
      >
        {join ? (
          <i className="lb-join" style={{ blockSize: join }} aria-hidden />
        ) : null}
        {e.name ? (
          <button
            type="button"
            data-id={side === 'now' || other === undefined ? e.id : undefined}
            data-top={e.rank <= edge || undefined}
            data-lit={lit.includes(e.id) || undefined}
            aria-pressed={client === e.id}
            tabIndex={stops[side] === e.id ? 0 : -1}
            onFocus={() => setStop(e.id)}
            onClick={() => onPick(client === e.id ? null : e.id)}
            onPointerMove={(ev) => {
              /* The page sliding under a resting pointer is not pointing. */
              if (
                ev.pointerType === 'mouse' &&
                (ev.movementX || ev.movementY) &&
                hover !== e.id
              )
                setHover(e.id);
            }}
            onPointerLeave={() => setHover(null)}
          >
            <span className="lb-n">{e.rank}</span> <bdi>{e.name}</bdi>
            {side === 'now' && old && now && other !== undefined ? (
              <span className="sr-only">
                {put(c.was, { n: w.nth(other), month: w.month(old.month) })}
              </span>
            ) : null}
            {side === 'old' && now && other === undefined ? (
              <span className="lb-goneword">{c.goneNote}</span>
            ) : null}
            {note ? (
              <span className="lb-note">
                {kept ? (
                  <>
                    <span className="lb-long">{note}</span>
                    <span className="lb-short">{c.keptShort}</span>
                  </>
                ) : (
                  note
                )}
              </span>
            ) : null}
          </button>
        ) : (
          <span className="lb-gone">
            <span className="lb-n">{e.rank}</span>
            <span className="lb-left">{c.hidden}</span>
          </span>
        )}
      </li>
    );
  };
  return (
    <div
      ref={field}
      className="lb-cross"
      data-alone={!old || undefined}
      data-open={!now || undefined}
      data-dim={dim || undefined}
      data-seen={seen}
      onPointerLeave={() => setHover(null)}
    >
      {old ? <div className="lb-head lb-head-old">{oldHead}</div> : null}
      <div className="lb-head lb-head-now">{nowHead}</div>
      <div className="lb-body" style={{ blockSize: height }}>
        {line && now && seen !== 'never' ? (
          <Threshold
            slot={line}
            five={publicOf(now)}
            seen={seen}
            lit={
              lit.length
                ? now.entries.find((e) => e.id === lit.at(-1) && e.name)
                : undefined
            }
            cross={
              old
                ? ribbons.flatMap((r) =>
                    r.kind === 'full'
                      ? (passes(r.shape, line.y + LINE) ?? [])
                      : [],
                  )
                : []
            }
            c={c}
          />
        ) : null}
        {old ? (
          <ol className="lb-old" onKeyDown={walk}>
            {slots.map(
              (s) => s.kind === 'row' && row(old.entries[s.rank - 1], s, 'old'),
            )}
          </ol>
        ) : null}
        {old ? (
          <Flow
            height={height}
            ribbons={ribbons}
            threads={threads}
            one={one}
            to={to}
            lit={!!lit.length}
          />
        ) : null}
        {now ? (
          <ol className="lb-now" onKeyDown={walk}>
            {slots.map(
              (s) => s.kind === 'row' && row(now.entries[s.rank - 1], s, 'now'),
            )}
          </ol>
        ) : (
          /* Five places nobody has yet. */
          <ol className="lb-now" aria-hidden>
            {slots.map((s) =>
              s.kind === 'row' && s.rank <= 5 ? (
                <li key={s.rank} data-free style={{ top: s.y, blockSize: s.h }}>
                  <span className="lb-gone">
                    <span className="lb-n">{s.rank}</span>
                    <i />
                  </span>
                </li>
              ) : null,
            )}
          </ol>
        )}
        {slots.map((s) =>
          s.kind === 'fold' ? (
            <button
              key={`f${s.from}`}
              type="button"
              className="lb-fold"
              style={{ top: s.y, blockSize: s.h }}
              onClick={() =>
                setOpened((o) => [
                  ...o,
                  [s.from, Math.min(s.to, s.from + FIRST - 1)],
                ])
              }
            >
              {put(c.fold, {
                a: s.from,
                b: Math.min(s.to, s.from + FIRST - 1),
              })}
            </button>
          ) : null,
        )}
      </div>
    </div>
  );
}

/** How far below the fifth row the surface lies. */
const LINE = 16;
/**
 * Where the public part of the order ends: a surface the ribbons rise through. It answers whoever is pointed at by
 * saying who sees them.
 */
function Threshold({
  slot,
  five,
  seen,
  lit,
  cross,
  c,
}: {
  slot: Extract<Slot, { kind: 'line' }>;
  five: Entry[];
  seen: Exclude<Seen, 'never'>;
  lit?: Entry;
  /** Where ribbons pass through it, in hundredths of the space between the orders. */
  cross: number[];
  c: Copy;
}) {
  const text =
    seen === 'off'
      ? c.edgeOff
      : lit
        ? put(
            five.some((e) => e.id === lit.id)
              ? c.edgeAll[seen]
              : c.edgeOwn[seen],
            { name: own(lit.name!) },
          )
        : c.edge[seen][five.length]!;
  return (
    <div
      className="lb-edge"
      data-seen={seen}
      data-own={(lit && !five.some((e) => e.id === lit.id)) || undefined}
      style={{ marginBlockStart: slot.y, blockSize: slot.h }}
    >
      <i className="lb-surface" aria-hidden>
        {cross.map((x, i) => (
          <i key={i} style={{ insetInlineStart: `${x}%` }} />
        ))}
      </i>
      <p>
        <span className="lb-eye">
          {seen === 'off' ? (
            <EyeOff size={15} aria-hidden />
          ) : (
            <Eye size={15} aria-hidden />
          )}
        </span>
        <span key={text} className="lb-edge-t">
          {text}
        </span>
      </p>
    </div>
  );
}
