'use client';

import { pageKeyAllowed } from '../deck/pageKeys';

/** One workspace. Its sheet has grown until it is the page; the others wait at the side the light comes from. */
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  CirclePause,
  CirclePlay,
  Ellipsis,
  Hourglass,
  Link2,
  PanelsTopLeft,
  UsersRound,
  Wallet,
  UserRound,
} from 'lucide-react';
import Link from 'next/link';
import {
  startTransition,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  Deal,
  Sketch,
  Workspace,
} from '../../../lib/platform-owner/directory';
import { Dock } from './Dock';
import { useEdit, type Set as Put } from './edit';
import type { Geo, Row } from './List';
import { Look } from './Look';
import { Packages } from './Packages';
import { Owner, Seats } from './People';
import type { Act } from './port';
import { RISE, type Sun } from './Sky';
import { Stage } from './Stage';
import { useDay } from './store';
import { Tip } from './Tip';
import { css, Logo, still, useEscape } from './ui';
import { Uses } from './Uses';
import { arabic, monthYear, num } from './words';

/** Where the mark and the name were, and how large the name was said. */
export type From = { mark: DOMRect; name: DOMRect; size: number } | null;
export const inset = (g: Geo) => (g.phone ? g.pad : g.pad + 84);
export const sizeOf = (el: Element) =>
  parseFloat(getComputedStyle(el).fontSize) || 16;

/** Takes things from where they were to where they now are, on the light's own spring. Everything is measured before anything moves. */
export function travel(
  ...all: [
    HTMLElement | null | undefined,
    DOMRect | undefined,
    /** For words: how large they were. */ size?: number,
  ][]
) {
  if (still()) return;
  for (const [el] of all) for (const a of el?.getAnimations() ?? []) a.cancel();
  const go = all.flatMap(([el, from, size]) =>
    el && from?.width
      ? [
          {
            el,
            from,
            to: el.getBoundingClientRect(),
            by: size ? size / sizeOf(el) : 0,
          },
        ]
      : [],
  );
  const rtl = !!go[0] && document.documentElement.dir === 'rtl';
  for (const { el, from, to, by } of go) {
    const dx = rtl ? from.right - to.right : from.left - to.left;
    el.style.transformOrigin = rtl ? '100% 0' : '0 0';
    el.animate(
      [
        {
          transform: `translate(${dx}px, ${from.top - to.top}px) scale(${by || from.height / to.height})`,
        },
        { transform: 'none' },
      ],
      { duration: RISE.duration * 0.84, easing: RISE.easing },
    );
  }
}

/** The others, drawn back to where the light comes from. Each keeps its order and how far it reached. */
export function Spine({
  rows,
  id,
  geo: g,
  sun,
  at,
  top,
  later,
  onGo,
}: {
  rows: Row[];
  id: string;
  geo: Geo;
  sun: Sun;
  at: number;
  top: number;
  /** Their light moves already; what can be pressed there comes a moment after it. */
  later?: boolean;
  onGo: (id: string) => void;
}) {
  const i = rows.findIndex((x) => x.id === id);
  const most = 25;
  const a = Math.max(0, Math.min(rows.length - most, i - 12));
  const seen = useMemo(() => rows.slice(a, a + most), [rows, a]);
  const gap = 24;
  const { n } = useDay();
  const [hot, setHot] = useState<string | null>(null);
  useLayoutEffect(() => {
    const light = sun.current;
    if (!light) return;
    const here = new Set<string>([id]);
    if (!g.phone)
      seen.forEach((x, k) => {
        if (x.id === id || x.kind === 'hole') return;
        here.add(x.id);
        const v = x.kind === 'open' ? 0.7 : x.v;
        const tip = g.pad + v * 40;
        /* A row of them never just stops: the first and the last ones are fainter. */
        const edge = Math.min(
          1,
          0.34 + 0.22 * Math.min(k, seen.length - 1 - k),
        );
        light.set(
          x.id,
          {
            y: at + top + (k + 0.5) * gap + 4,
            h: 15,
            tip: hot === x.id ? tip + 14 : tip,
            reach: tip,
            hem: 1,
            gain:
              hot === x.id
                ? 1.5
                : (x.kind === 'dark' || x.kind === 'draft' ? 0.3 : 0.85) * edge,
            open: 0,
            lit: hot === x.id ? 1 : 0,
          },
          hot ? 'quick' : 'open',
        );
      });
    for (const k of light.ids())
      if (!here.has(k)) light.drop(k, 'quick', g.phone ? { h: 30 } : {});
  }, [seen, id, g, sun, at, top, hot]);
  if (g.phone) return null;
  return (
    <nav
      className="dl-spine"
      style={{ insetBlockStart: top }}
      aria-label={n.title}
      onPointerLeave={() => setHot(null)}
    >
      {(later ? [] : seen).map((x) => {
        const name = x.w?.name ?? x.s?.name ?? '';
        return (
          <button
            key={x.id}
            type="button"
            tabIndex={-1}
            disabled={!name}
            aria-current={x.id === id || undefined}
            aria-label={name}
            onPointerEnter={() => setHot(x.id)}
            onClick={() => x.id !== id && onGo(x.id)}
            style={{ blockSize: gap }}
          >
            <i />
            <span>
              <bdi>{name}</bdi>
            </span>
          </button>
        );
      })}
    </nav>
  );
}

/** What it is about stays where it is when another workspace takes the page; only what is said under it changes. */
function Part({
  of,
  title,
  note,
  children,
  className = '',
}: {
  of: string;
  title: string;
  note?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`dl-part ${className}`}>
      <h3>
        {title}
        {note ? <small>{note}</small> : null}
      </h3>
      <div className="dl-swap" key={of}>
        {children}
      </div>
    </section>
  );
}
/** Nothing is known yet, and the place it will take is already there. */
const Later = ({ rows }: { rows: number }) => (
  <div className="dl-later" aria-hidden>
    {Array.from({ length: rows }, (_, i) => (
      <i key={i} style={css({ '--i': i })} />
    ))}
  </div>
);
export function Parts({
  s,
  set,
  w,
  d,
  adding,
  upTo = 4,
  waiting,
}: {
  s: Sketch;
  set: Put;
  w?: Workspace;
  d?: Deal;
  adding?: number;
  /** They are drawn one after another, so that none of them holds up the light. */ upTo?: number;
  waiting?: boolean;
}) {
  const { n } = useDay();
  const of = `${w?.id ?? 'new'}${waiting ? '-later' : ''}`;
  return (
    <div className="dl-parts" aria-busy={waiting || undefined}>
      <Part className="dl-a" of={of} title={n.packages}>
        {waiting ? (
          <Later rows={3} />
        ) : (
          <Packages s={s} set={set} w={w} adding={adding} />
        )}
      </Part>
      {upTo > 1 ? (
        <Part className="dl-b" of={of} title={n.people}>
          {waiting ? (
            <Later rows={2} />
          ) : (
            <>
              <Owner s={s} set={set} w={w} d={d} />
              <Seats
                label={n.coaches}
                value={s.coaches}
                crew={d?.coaches}
                onChange={(coaches) => set({ coaches })}
              />
              <Seats
                label={n.sales}
                value={s.sales}
                crew={d?.sales}
                onChange={(sales) => set({ sales })}
              />
            </>
          )}
        </Part>
      ) : null}
      {upTo > 2 ? (
        <Part
          className="dl-c"
          of={of}
          title={n.uses}
          note={
            waiting
              ? undefined
              : s.off.length
                ? n.allBut(s.off.length)
                : n.allOn
          }
        >
          {waiting ? <Later rows={4} /> : <Uses s={s} set={set} />}
        </Part>
      ) : null}
      {upTo > 3 ? (
        <Part className="dl-d" of={of} title={n.look} note={n.lookWhy}>
          <Look s={s} set={set} />
        </Part>
      ) : null}
    </div>
  );
}

export function Inside({
  w,
  rows,
  geo: g,
  sun,
  at,
  from,
  way,
  onGo,
  onBack,
}: {
  w: Workspace;
  rows: Row[];
  geo: Geo;
  sun: Sun;
  at: number;
  from: From;
  way: 0 | 1 | -1;
  onGo: (id: string, way: 1 | -1) => void;
  onBack: () => void;
}) {
  const { locale, n, port, act, deal, want, lost, need } = useDay();
  const d = deal(w.id);
  const edit = useEdit(w, d);
  const { s, set, start } = edit;
  /* The light and the name leave first; what stands under them is drawn while they are on their way, a part at a time. */
  const [upTo, setUpTo] = useState(from && !still() ? 0 : 4);
  useEffect(() => {
    if (upTo >= 4) return;
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() =>
        startTransition(() => setUpTo(upTo + 1)),
      );
    });
    return () => cancelAnimationFrame(id);
  }, [upTo]);
  const mark = useRef<HTMLSpanElement>(null);
  const name = useRef<HTMLHeadingElement>(null);
  /* Counts how many have had the page since it was opened. */
  const [turn, setTurn] = useState({ id: w.id, n: 0 });
  if (turn.id !== w.id) setTurn({ id: w.id, n: turn.n + 1 });
  const [menu, setMenu] = useState(false);
  const [ask, setAsk] = useState<Act | null>(null);
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState(false);
  useEscape(true, onBack);
  useEscape(menu, () => setMenu(false));
  useEscape(menu && !!ask, () => setAsk(null));

  useLayoutEffect(() => {
    if (from)
      travel(
        [mark.current, from.mark],
        [name.current!.querySelector('bdi'), from.name, from.size],
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it arrives
  }, []);
  useEffect(() => {
    name.current?.focus({ preventScroll: true });
  }, [w.id]);
  useEffect(() => {
    if (!menu) return;
    const off = (e: PointerEvent) =>
      !(e.target as HTMLElement).closest('.dl-more') && setMenu(false);
    window.addEventListener('pointerdown', off);
    return () => window.removeEventListener('pointerdown', off);
  }, [menu]);

  const walk = rows.filter((x) => x.w || x.kind === 'hole');
  const i = walk.findIndex((x) => x.id === w.id);
  /* This one is read again if it has been a while, and the ones next to it are ready before they are asked for. */
  const near = [walk[i + 1]?.w?.id, walk[i - 1]?.w?.id].join();
  useEffect(() => {
    want(w.id);
    if (i >= 0) need(Math.max(0, i - 2), i + 2);
    const id = window.setTimeout(
      () => near.split(',').forEach((x) => x && want(x)),
      500,
    );
    return () => window.clearTimeout(id);
  }, [w.id, near, want, need, i]);
  const step = (by: 1 | -1) => {
    const next = walk[i + by];
    if (!next?.w) return;
    setMenu(false);
    onGo(next.id, by);
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        (e.target as HTMLElement).closest(
          'input, textarea, select, [role=slider], [role=radiogroup], [role=menu]',
        ) ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      )
        return;
      if (e.shiftKey || !pageKeyAllowed(e)) return;
      const by = { ArrowDown: 1, KeyJ: 1, ArrowUp: -1, KeyK: -1 }[e.code] as
        1 | -1 | undefined;
      if (!by) return;
      e.preventDefault();
      step(by);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });
  const wait = w.life === 'live' ? w.waiting[0] : undefined;
  const acts: Act[] =
    w.life === 'live'
      ? ['suspend', 'archive']
      : w.life === 'suspended'
        ? ['resume', 'archive']
        : ['unarchive'];
  const I = {
    suspend: CirclePause,
    archive: Archive,
    resume: CirclePlay,
    unarchive: ArchiveRestore,
  };
  const doit = async (a: Act) => {
    setBusy(true);
    setBad(false);
    const ok = await act(w.id, a);
    setBusy(false);
    if (!ok) return setBad(true);
    setAsk(null);
    setMenu(false);
  };
  const sells = d ? s.prices.length : w.offers;
  return (
    <div
      className="dl-in"
      style={{
        insetBlockStart: at,
        ...css({ '--inset': `${inset(g)}px`, '--way': way }),
      }}
      data-from={from ? '' : undefined}
      data-turn={turn.n || undefined}
    >
      <Spine
        rows={rows}
        id={w.id}
        geo={g}
        sun={sun}
        at={at}
        top={150}
        later={!upTo}
        onGo={(id) => onGo(id, rows.findIndex((x) => x.id === id) > i ? 1 : -1)}
      />
      <header className="dl-in-top">
        <Tip text={n.back}>
          <button
            type="button"
            className="dl-back"
            aria-label={n.back}
            onClick={onBack}
          >
            <ArrowRight
              className="wx-flip"
              size={19}
              strokeWidth={2.2}
              style={{ rotate: '180deg' }}
              aria-hidden
            />
          </button>
        </Tip>
        <div className="dl-who-in dl-swap" key={w.id}>
          <span ref={mark} className="dl-mark">
            <Logo name={w.name} mark={s} size={g.phone ? 46 : 58} />
          </span>
          <div>
            <h2
              ref={name}
              tabIndex={-1}
              data-long={w.name.length > 34 || undefined}
            >
              <bdi data-ar={arabic(w.name)} title={w.name}>
                {w.name}
              </bdi>
            </h2>
            <p>
              <span>
                {w.life === 'live' || !w.stopped
                  ? n.opened(monthYear(w.opened.slice(0, 7), locale))
                  : (w.life === 'archived' ? n.put : n.stopped)(
                      monthYear(w.stopped.slice(0, 7), locale),
                    )}
              </span>
              <bdi dir="ltr">{w.slug}</bdi>
              {wait ? (
                <Link className="dl-ask-link" href={port.to(w.id, wait.kind)}>
                  <Hourglass size={14} strokeWidth={2.4} aria-hidden />
                  {n.asks[wait.kind](wait.n)} <span>{n.since(wait.days)}</span>
                  <ArrowRight
                    className="wx-flip"
                    size={14}
                    strokeWidth={2.4}
                    aria-hidden
                  />
                </Link>
              ) : null}
            </p>
          </div>
        </div>
        <div className="dl-in-do">
          {walk.length > 1 && i >= 0 ? (
            <span className="dl-step">
              <button
                type="button"
                aria-label={n.before}
                title={n.before}
                disabled={i <= 0}
                onClick={() => step(-1)}
              >
                <ChevronUp size={19} strokeWidth={2.1} aria-hidden />
              </button>
              <button
                type="button"
                aria-label={n.next}
                title={n.next}
                disabled={i >= walk.length - 1}
                onClick={() => step(1)}
              >
                <ChevronDown size={19} strokeWidth={2.1} aria-hidden />
              </button>
            </span>
          ) : null}
          <Link className="wx-btn dl-studio" href={port.to(w.id, 'studio')}>
            <PanelsTopLeft size={17} strokeWidth={2} aria-hidden />
            <span>{n.studio}</span>
          </Link>
          <span className="dl-more">
            <button
              type="button"
              className="dl-dots3"
              aria-label={n.more}
              aria-expanded={menu}
              onClick={() => {
                setMenu(!menu);
                setAsk(null);
                setBad(false);
              }}
            >
              <Ellipsis size={20} aria-hidden />
            </button>
            <span
              className="dl-menu"
              data-on={menu || undefined}
              inert={!menu}
              data-ask={ask ?? undefined}
            >
              {ask ? (
                <span className="dl-sure" key={ask}>
                  <b>{n.act[ask]}</b>
                  <span
                    role={bad ? 'alert' : undefined}
                    data-bad={bad || undefined}
                  >
                    {bad
                      ? n.bad
                      : ask === 'suspend' || ask === 'archive'
                        ? n.actWhy[ask]
                        : null}
                  </span>
                  <span>
                    <button
                      type="button"
                      className="wx-btn"
                      data-small
                      data-heavy={ask === 'suspend' ? '' : 'archive'}
                      disabled={busy}
                      onClick={() => void doit(ask)}
                    >
                      {busy ? <i className="wx-spin" /> : null}
                      {n.act[ask]}
                    </button>
                    <button
                      type="button"
                      className="dl-quiet"
                      onClick={() => setAsk(null)}
                    >
                      {n.keepIt}
                    </button>
                  </span>
                </span>
              ) : upTo < 4 ? null : (
                <>
                  {(
                    [
                      ['clients', UsersRound],
                      ['team', UserRound],
                      ['finance', Wallet],
                      ['links', Link2],
                    ] as const
                  ).map(([k, G]) => (
                    <Link key={k} href={port.to(w.id, k)}>
                      <G size={17} strokeWidth={1.9} aria-hidden />
                      {n.go[k]}
                    </Link>
                  ))}
                  <hr />
                  {acts.map((a) => {
                    const G = I[a];
                    return (
                      <button
                        key={a}
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          a === 'resume' || a === 'unarchive'
                            ? void doit(a)
                            : setAsk(a)
                        }
                      >
                        <G size={17} strokeWidth={1.9} aria-hidden />
                        {n.act[a]}
                      </button>
                    );
                  })}
                  {bad ? (
                    <span className="dl-sure" role="alert" data-bad>
                      {n.bad}
                    </span>
                  ) : null}
                </>
              )}
            </span>
          </span>
        </div>
      </header>
      <div className="dl-in-body">
        <Stage
          id={w.id}
          s={s}
          set={set}
          w={w}
          start={start}
          geo={g}
          sun={sun}
          at={at}
          inset={inset(g)}
          dim={sells ? 1 : 0.3}
        />
        {!d && lost[w.id] ? (
          <div className="dl-lost" role="alert">
            <p>{n.rest.title}</p>
            <button
              type="button"
              className="wx-btn"
              onClick={() => want(w.id, true)}
            >
              {n.retry}
            </button>
          </div>
        ) : upTo || way ? (
          <Parts
            s={s}
            set={set}
            w={w}
            d={d}
            upTo={way ? 4 : upTo}
            waiting={!d}
          />
        ) : null}
      </div>
      <Dock edit={edit} phone={g.phone} />
      <span className="sr-only" role="status">
        {num(i + 1)} / {num(walk.length)}
      </span>
    </div>
  );
}
