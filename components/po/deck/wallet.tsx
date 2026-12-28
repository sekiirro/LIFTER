'use client';

/**
 * One wallet. Every workspace card exists once and is only ever moved: tucked in the stack, fanned out, at the
 * head of the sidebar while you are inside it, resting on the phone's tab bar, or laid out in the selector.
 * Each place is a pose; springs run from wherever the card is now to the pose it should have, so any change of
 * mind mid-flight simply gives it a new destination. Nothing is copied, measured mid-air or handed over.
 */
import { Check, ChevronUp, Layers, Pin, Search, X } from 'lucide-react';
import {
  animate,
  motion,
  motionValue,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type MotionValue,
  type Transition,
} from 'motion/react';
import {
  memo,
  startTransition,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { fill } from '../../../lib/platform-owner/copy';
import { useCompactViewport } from '../../shell/wo/hooks';
import { initialsOf } from '../../shell/wo/types';
import { clientsText, workspacesText, type DeckCopy } from './copy';
import { fold, platformPlace, type DeckWorkspace, type Waiting } from './core';
import { useFarWorkspaces, WsTile } from './shared';
import { skin } from './skin';
import type { Deck } from './useDeck';

/* ------------------------------------------------------------- places */

const CARD_W = 264;
const CARD_H = 160;
const RAIL_W = 48;
const POCKET_H = 60;
/** Sidebar geometry, shared with deck.css. */
const HERO_Y = 92;
const HERO_H = 100;
/** The row that leads back to the platform, above the card. */
const BACK_H = 36;
const EDGE = 7;
const STEP = 50;
const DOCK_H = 48;

const START = { x: 0, y: 0, w: CARD_W, h: CARD_H, o: 0 };
/** Where a card is, and how much of its face that place has room for. */
type Pose = {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Opacity of the whole card. */
  o: number;
  /** Top of the name. */
  by: number;
  /** The line under the name; the foot of the card; the count; the initials that stand in for a name. */
  info: number;
  foot: number;
  tag: number;
  mark: number;
};
type Rig = { [K in keyof Pose]: MotionValue<number> };
const KEYS = [
  'x',
  'y',
  'w',
  'h',
  'o',
  'by',
  'info',
  'foot',
  'tag',
  'mark',
] as const;
const makeRig = (): Rig => {
  const zero = { ...START, by: 0, info: 0, foot: 0, tag: 0, mark: 0 };
  return Object.fromEntries(
    KEYS.map((k) => [k, motionValue(zero[k])]),
  ) as unknown as Rig;
};

function rigIn(rigs: Map<string, Rig>, id: string) {
  const had = rigs.get(id);
  if (had) return had;
  const rig = makeRig();
  rigs.set(id, rig);
  return rig;
}

/** RC2 candidate springs: snappy inside the stack, smooth over distance. */
const FAN = { type: 'spring', visualDuration: 0.3, bounce: 0.08 } as const;
const TRAVEL = { type: 'spring', visualDuration: 0.44, bounce: 0.06 } as const;
const HOME = { type: 'spring', visualDuration: 0.4, bounce: 0 } as const;
/** The page slides on this same curve when the sidebar folds: one movement, two edges. */
export const FOLD = { duration: 0.28, ease: [0.23, 1, 0.32, 1] } as const;

/** Own workspaces often share the start of their names: a long one is set smaller, a very long one on two lines. */
const LONG = 20;
const TWO_LINES = 32;
const nameHeight = (locale: Locale) => (locale === 'ar' ? 27 : 21);
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Our gesture, not a browser fling: without this Chrome spends the next tap on stopping one. */
const claimTouch = (e: TouchEvent) => {
  if (e.cancelable) e.preventDefault();
};
export function track(
  move: (e: PointerEvent) => void,
  end: (e: PointerEvent) => void,
) {
  const done = (e: PointerEvent) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('touchmove', claimTouch);
    window.removeEventListener('pointerup', done);
    window.removeEventListener('pointercancel', done);
    end(e);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('touchmove', claimTouch, { passive: false });
  window.addEventListener('pointerup', done);
  window.addEventListener('pointercancel', done);
}

function useViewport() {
  const [size, set] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const read = () =>
      set({
        /* The page's own width: `clientWidth` counts the room kept for a scrollbar until there is one, and in Arabic
           every card would then stand that much beside the menu. */
        w: document.documentElement.getBoundingClientRect().width,
        h: window.innerHeight,
      });
    read();
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, []);
  return size;
}

/* --------------------------------------------------------------- card */

function CardFace({
  w,
  shell,
  rig,
  compact,
  open,
  active,
}: {
  w: DeckWorkspace;
  shell: Deck;
  rig: Rig;
  compact: boolean;
  open: boolean;
  active: boolean;
}) {
  const waiting = shell.waits.get(w.id);
  const { n = 0, why } = waiting ?? {};
  const named = useTransform(rig.mark, (v) => 1 - v);
  /* The count shares the name's line, wherever that is. */
  const tagY = useTransform(
    rig.by,
    (v) => v - ((compact ? DOCK_H : STEP) - nameHeight(shell.locale)) / 2,
  );
  /* The light stays in the room: as the card travels, the reflection slides across it. */
  const sheen = useTransform(() => (rig.y.get() + rig.x.get() * 0.35) * -0.16);
  return (
    <span className="dk-card-in">
      <motion.span className="dk-card-sheen" aria-hidden style={{ x: sheen }} />
      <motion.span
        className="dk-card-mono"
        aria-hidden
        style={{ opacity: named }}
      >
        <bdi>{initialsOf(w.label)}</bdi>
      </motion.span>{' '}
      <motion.span
        className="dk-card-mark"
        aria-hidden
        style={{ opacity: rig.mark }}
      >
        <bdi>{initialsOf(w.label)}</bdi>
        {n ? <i /> : null}
      </motion.span>
      <motion.span
        className="dk-card-txt"
        style={{ y: rig.by, opacity: named }}
      >
        <bdi
          className="dk-card-name"
          data-long={
            shell.plan.whole || w.label.length <= LONG
              ? undefined
              : w.label.length > TWO_LINES
                ? 'two'
                : 'one'
          }
        >
          {w.label}
        </bdi>
        {compact && !open ? null : (
          <motion.span className="dk-card-line" style={{ opacity: rig.info }}>
            {shell.plan.line(w, waiting, shell.c, shell.locale)}
          </motion.span>
        )}
      </motion.span>
      <motion.span
        className="dk-card-tag"
        aria-hidden
        style={{ y: tagY, opacity: rig.tag }}
      >
        {open && active && !shell.plan.whole ? (
          <Check size={20} />
        ) : compact && !open && active && shell.several ? (
          <ChevronUp size={20} />
        ) : compact && !open ? null : n ? (
          <b>{n}</b>
        ) : null}
      </motion.span>
      {compact && !open ? null : (
        <motion.span
          className="dk-card-foot"
          aria-hidden
          style={{ opacity: rig.foot }}
        >
          <span>
            {why && w.clients !== null
              ? clientsText(w.clients, shell.locale)
              : null}
          </span>
          <span>{w.since ? fill(shell.c.since, { year: w.since }) : null}</span>
        </motion.span>
      )}
    </span>
  );
}

function PinButton({
  c,
  w,
  on,
  onToggle,
}: {
  c: DeckCopy;
  w: DeckWorkspace;
  on: boolean;
  onToggle: (id: string) => void;
}) {
  return (
    <button
      type="button"
      className="dk-pin"
      aria-pressed={on}
      aria-label={fill(on ? c.unpin : c.pin, { name: w.label })}
      onClick={() => onToggle(w.id)}
    >
      <Pin size={16} aria-hidden fill={on ? 'currentColor' : 'none'} />
    </button>
  );
}

/* ---------------------------------------------------------- directory */

type LineOf = Deck['plan']['line'];

const Row = memo(function Row({
  c,
  locale,
  w,
  waiting,
  line,
  first,
  current,
  pinned,
  onToggle,
  onChoose,
}: {
  c: DeckCopy;
  locale: Locale;
  w: DeckWorkspace;
  waiting?: Waiting;
  line: LineOf;
  /** The row Enter would open. */
  first: boolean;
  current: boolean;
  pinned: boolean;
  onToggle: (id: string) => void;
  onChoose: (w: DeckWorkspace, from: HTMLElement) => void;
}) {
  return (
    <li>
      <button
        type="button"
        className="dk-sel-row"
        data-pick
        data-first={first || undefined}
        aria-current={current ? 'true' : undefined}
        onClick={(e) => onChoose(w, e.currentTarget)}
      >
        <WsTile w={w} size={36} />
        <span>
          <bdi>{w.label}</bdi>
          <span data-why={waiting ? '' : undefined}>
            {line(w, waiting, c, locale)}
          </span>
        </span>
      </button>
      <PinButton c={c} w={w} on={pinned} onToggle={onToggle} />
    </li>
  );
});

/** Everyone, by name. Built once while the browser is idle and kept, so opening the selector builds nothing. */
const Directory = memo(function Directory({
  c,
  locale,
  rows,
  waits,
  line,
  grouped,
  first,
  current,
  pins,
  onToggle,
  onChoose,
}: {
  c: DeckCopy;
  locale: Locale;
  rows: readonly DeckWorkspace[];
  waits: ReadonlyMap<string, Waiting>;
  line: LineOf;
  grouped: boolean;
  /** The row Enter would open. */
  first: boolean;
  current?: string;
  pins: readonly string[];
  onToggle: (id: string) => void;
  onChoose: (w: DeckWorkspace, from: HTMLElement) => void;
}) {
  const groups = useMemo(() => {
    if (!grouped) return [['', rows] as const];
    const by = new Map<string, DeckWorkspace[]>();
    for (const w of rows) {
      const letter = fold(w.label).charAt(0).toUpperCase() || '#';
      by.set(letter, [...(by.get(letter) ?? []), w]);
    }
    return [...by];
  }, [rows, grouped]);
  return groups.map(([letter, list]) => (
    <div
      key={letter}
      className="dk-sel-group"
      data-letter={letter || undefined}
    >
      {letter ? <h3>{letter}</h3> : null}
      <ul>
        {list.map((w, i) => (
          <Row
            key={w.id}
            c={c}
            locale={locale}
            w={w}
            waiting={waits.get(w.id)}
            line={line}
            first={first && i === 0}
            current={current === w.id}
            pinned={pins.includes(w.id)}
            onToggle={onToggle}
            onChoose={onChoose}
          />
        ))}
      </ul>
    </div>
  ));
});

/** Nothing to choose from yet, or nothing that could be read: what to do about it. */
function NoneYet({ shell }: { shell: Deck }) {
  const { c } = shell;
  return (
    <div className="dk-sel-none">
      {shell.unreadable ? null : <p>{c.noWsYetHint}</p>}
      <button
        type="button"
        className="dk-main-btn"
        onClick={() => {
          shell.setSelecting(null);
          if (shell.unreadable) shell.reload();
          else shell.visit({ key: 'workspaces', href: '/workspaces?new=1' });
        }}
      >
        {shell.unreadable ? c.retry : c.newWs}
      </button>
    </div>
  );
}

/* ------------------------------------------------------------- wallet */

export function Wallet({ shell }: { shell: Deck }) {
  const { c, locale, ws, workspaces, deck, pins, selecting, rail } = shell;
  const { setSelecting, step, waits, total, byId, plan } = shell;
  const { altitude } = plan.find;
  const pageLabel = plan.label;
  const compact = useCompactViewport();
  /** On the phone the card rests in the header, folded to its mark, instead of above the tabs. */
  const inHead = compact && plan.phone === 'header';
  const reduced = useReducedMotion();
  const view = useViewport();
  const rtl = shell.dir === 'rtl';
  const open = !!selecting;
  const intent = selecting?.intent;

  const root = useRef<HTMLElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const status = useId();
  const [fan, setFan] = useState(false);
  const [q, setQ] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [warm, setWarm] = useState(false);
  const listing = open && (!!q || waiting);

  /* A workspace that leaves the deck slips behind the stack instead of vanishing. */
  const [dealt, setDealt] = useState(deck);
  const [left, setLeft] = useState<readonly string[]>([]);
  if (dealt !== deck) {
    setDealt(deck);
    const now = new Set(deck.map((w) => w.id));
    const out = dealt.filter((w) => !now.has(w.id)).map((w) => w.id);
    /* New counts on the same cards are not a new hand. */
    if (out.length || left.some((id) => now.has(id))) setLeft(out);
  }
  const gone = left.flatMap((id) => byId.get(id) ?? []);
  if (!open && (q || waiting)) {
    setQ('');
    setWaiting(false);
  }
  const cards = [...deck, ...gone];

  /* A handful is laid out whole. Past that, your own few in front and everyone else findable below. */
  const few = total <= 8;
  const room = compact
    ? view.h < 720
      ? 3
      : 5
    : Math.max(2, Math.floor((view.w - 48 + 16) / (CARD_W + 16)));
  const rest = deck.filter((w) => w.id !== ws?.id);
  /** Two workspaces and nothing above them: the other one needs no pocket, its card simply lies there. */
  const pair = !plan.whole && total === 2;
  const alone = !shell.several;
  const heroY = plan.whole ? HERO_Y : HERO_Y - BACK_H;
  const front = useMemo(() => {
    const all = few
      ? [...deck, ...workspaces.filter((w) => !deck.includes(w))]
      : deck;
    if (compact) {
      // The dock shows the card in use on top, so the selector stacks it the same way round.
      const order = [
        ...all.filter((w) => w.id !== ws?.id),
        ...(ws ? [ws] : []),
      ];
      return few ? order : order.slice(-room);
    }
    if (few) return all;
    const at = ws ? deck.indexOf(ws) : -1;
    return at < room ? deck.slice(0, room) : [...deck.slice(0, room - 1), ws!];
  }, [few, deck, workspaces, compact, ws, room]);
  /* With few workspaces some may not be in the deck; they are cards too, waiting behind it. */
  const extra = front.filter((w) => !cards.includes(w));
  const all = [...cards, ...extra];

  /* -------------------------------------------------- poses */

  /* Motion values outlive renders and are only ever read by motion. */
  const [rigs] = useState(() => new Map<string, Rig>());
  const [pocket] = useState(makeRig);
  const rigOf = (id: string) => rigIn(rigs, id);
  const shade = useMotionValue(0);
  const poses = useRef({
    home: new Map<string, Pose>(),
    out: new Map<string, Pose>(),
  });
  const placed = useRef(new Set<string>());
  const depth = useRef(new Map<string, number>());
  const origin = useRef<{ id: string; box: DOMRect } | null>(null);
  const dragging = useRef(false);
  const last = useRef({
    open: false,
    rail,
    compact,
    fan: false,
    rtl,
    w: 0,
    h: 0,
  });

  /** Paint order. The card in use is always in front of the ones it left behind. */
  const layer = (id: string) =>
    id === ws?.id
      ? 30
      : open && compact
        ? 2 + front.findIndex((w) => w.id === id)
        : deck.findIndex((w) => w.id === id) + 2;

  const arrange = () => {
    const el = root.current!;
    const left = el.getBoundingClientRect().left;
    const { w: W, h: H } = view;
    const nameH = nameHeight(locale);
    const lineH = locale === 'ar' ? 22 : 18;
    /** Room for the second line, taken above the first. */
    const second = (w: DeckWorkspace) =>
      !plan.whole && w.label.length > TWO_LINES ? 17 : 0;
    const full = compact ? W - 16 : CARD_W;
    const x0 = compact ? 8 : rtl ? W - 12 - CARD_W : 12;
    const home = new Map<string, Pose>();
    const out = new Map<string, Pose>();
    const face = {
      o: 1,
      by: (STEP - nameH) / 2,
      info: 0,
      foot: 0,
      tag: 0,
      mark: 0,
    };
    const folded = !compact && rail;
    /** A box measured from the sidebar's outer edge, whichever side that is. */
    const edge = (y: number, w: number, h: number, inset = 0) => ({
      x: rtl && !compact ? x0 + full - w + inset : x0 + inset,
      y,
      w: w - inset * 2,
      h,
    });

    if (inHead) {
      /* The header holds this card, small. The card itself is unseen until it grows out of it. */
      const r = document
        .querySelector('.dk-head-room')
        ?.getBoundingClientRect();
      const at = {
        x: (r?.left ?? 0) - left,
        y: r?.top ?? 0,
        w: r?.width ?? W,
        h: r?.height ?? 56,
        ...face,
        by: (44 - nameH) / 2,
        o: 0,
        /* It arrives without its name: the header already says it, in its own place. */
        mark: 1,
      };
      for (const w of all) home.set(w.id, at);
      home.set('all', at);
    } else if (compact) {
      const tabs = document
        .querySelector('.dk-ph-tabs')
        ?.getBoundingClientRect();
      const y = (tabs?.top ?? H - 60) - DOCK_H;
      const on = ws ? rest : deck;
      on.forEach((w, i) => {
        const back = on.length - i;
        home.set(w.id, {
          ...edge(
            y - Math.min(back, 2) * 6,
            full,
            DOCK_H,
            Math.min(back, 2) * 6,
          ),
          ...face,
          o: back > 2 ? 0 : 1,
        });
      });
      if (ws)
        home.set(ws.id, {
          ...edge(y, full, DOCK_H),
          ...face,
          by: (DOCK_H - nameH) / 2,
          tag: 1,
        });
      home.set('all', {
        ...edge(y, full, DOCK_H),
        ...face,
        o: ws ? 0 : 1,
      });
    } else {
      const y = H - 12 - POCKET_H;
      const on = pair ? [] : ws ? rest : deck;
      const narrow = folded && !fan ? RAIL_W : full;
      on.forEach((w, i) => {
        const back = on.length - i;
        const top = fan ? y - 6 - back * STEP : y - back * EDGE;
        home.set(w.id, {
          ...edge(
            top,
            narrow,
            Math.min(CARD_H, y + POCKET_H - top),
            fan ? 0 : back * (narrow === RAIL_W ? 1 : 2.5),
          ),
          ...face,
          tag: fan ? 1 : 0,
        });
      });
      if (ws)
        home.set(ws.id, {
          ...edge(
            folded ? heroY + (HERO_H - RAIL_W) / 2 : heroY,
            folded ? RAIL_W : full,
            folded ? RAIL_W : HERO_H,
          ),
          ...face,
          by: HERO_H - 12 - nameH - lineH - second(ws),
          info: 1,
          mark: folded ? 1 : 0,
        });
      if (pair)
        for (const w of ws ? rest : deck)
          home.set(w.id, {
            ...edge(
              folded ? y + POCKET_H - RAIL_W : y,
              folded ? RAIL_W : full,
              folded ? RAIL_W : POCKET_H,
            ),
            ...face,
            /* Two lines of name leave no room for a third. */
            by: second(w)
              ? (POCKET_H - 38) / 2
              : (POCKET_H - nameH - lineH) / 2,
            info: second(w) ? 0 : 1,
            mark: folded ? 1 : 0,
          });
      home.set('all', {
        ...edge(y, narrow, POCKET_H),
        ...face,
        o: pair || alone ? 0 : 1,
      });
    }
    const under = home.get('all')!;
    for (const w of all)
      if (!home.has(w.id))
        home.set(w.id, { ...under, ...face, h: Math.min(under.h, 40), o: 0 });

    const slots = el.querySelectorAll<HTMLElement>('[data-slot-ws]');
    for (const s of slots) {
      const r = s.getBoundingClientRect();
      if (!r.width) continue;
      /* On a phone the cards overlap, so a covered one keeps its name in the strip that shows. */
      const next = s.nextElementSibling?.getBoundingClientRect();
      const strip = compact && next ? next.top - r.top : 0;
      const peek = strip < CARD_H ? strip : 0;
      out.set(s.dataset.slotWs!, {
        x: r.left - left,
        y: r.top,
        w: r.width,
        h: CARD_H,
        ...face,
        ...(peek
          ? { by: (peek - nameH) / 2, tag: few ? 1 : 0 }
          : {
              by:
                CARD_H -
                14 -
                lineH -
                6 -
                lineH -
                nameH -
                second(byId.get(s.dataset.slotWs!)!),
              info: 1,
              foot: 1,
              /* Which one you are in is said by a check as well as by colour. */
              tag: !plan.whole && s.dataset.slotWs === ws?.id ? 1 : 0,
            }),
      });
    }
    for (const w of all)
      if (!out.has(w.id)) {
        // While you search, the cards step back; one the row has no room for sinks with the stack.
        const was = poses.current.out.get(w.id);
        const from = home.get(w.id)!;
        out.set(
          w.id,
          listing && was
            ? { ...was, o: 0 }
            : { ...from, w: full, x: x0, y: H + 24, o: 0 },
        );
      }
    out.set('all', { ...under, x: x0, w: full, y: H + 24, o: 0 });
    poses.current = { home, out };
  };

  const send = (id: string, rig: Rig, to: Pose, how: Transition) => {
    for (const k of KEYS) {
      const v = rig[k];
      if (v.get() === to[k] && !v.isAnimating()) continue;
      if (reduced) v.jump(to[k]);
      else if (inHead && k === 'o')
        /* Out of the header at once, and into it only on arrival: a card in between is never see-through. One that was
           not chosen stays behind. */
        animate(
          v,
          to[k],
          open
            ? { duration: 0.08 }
            : id === ws?.id
              ? { duration: 0.12, delay: 0.24 }
              : { duration: 0.1 },
        );
      else if (inHead && k === 'mark' && !open)
        /* The header says the name; two of them must not cross. */
        animate(v, to[k], { duration: 0.09 });
      else animate(v, to[k], how);
    }
  };
  const settle = (how: Transition, stagger = 0) => {
    const set = open ? poses.current.out : poses.current.home;
    let i = 0;
    for (const w of all) {
      const rig = rigOf(w.id);
      const to = set.get(w.id)!;
      if (!placed.current.has(w.id) && origin.current?.id !== w.id) {
        // First appearance: a card is simply there. Behind the stack if it was just dealt in.
        for (const k of KEYS) rig[k].jump(to[k]);
        placed.current.add(w.id);
        continue;
      }
      if (origin.current?.id === w.id) {
        // Chosen from the list: the row's own tile grows into the card.
        const b = origin.current.box;
        const at = { ...to, y: b.top, w: b.width, h: b.height, o: 1, mark: 1 };
        at.x = b.left - root.current!.getBoundingClientRect().left;
        at.info = at.tag = at.foot = 0;
        for (const k of KEYS) rig[k].jump(at[k]);
        placed.current.add(w.id);
        origin.current = null;
      }
      if (
        pair &&
        !open &&
        !compact &&
        !rail &&
        how === HOME &&
        w.id !== ws?.id &&
        rig.y.get() < to.y - 200
      ) {
        /* Of a pair only the chosen card travels. The other is simply in its place again, clear of the menu. */
        for (const k of KEYS) rig[k].jump(to[k]);
        if (!reduced) {
          rig.o.jump(0);
          animate(rig.o, 1, { duration: 0.18, delay: 0.12 });
        }
        continue;
      }
      send(w.id, rig, to, stagger ? { ...how, delay: stagger * i++ } : how);
    }
    const all0 = set.get('all')!;
    if (placed.current.has('all')) send('all', pocket, all0, how);
    else {
      for (const k of KEYS) pocket[k].jump(all0[k]);
      placed.current.add('all');
    }
    animate(
      shade,
      open ? 1 : 0,
      reduced
        ? { duration: 0.12 }
        : { ...HOME, visualDuration: open ? 0.36 : 0.3 },
    );
  };

  /* One rule for every change: work out where things belong now, and go there from here. */
  const seen = useRef('');
  const setOff = useRef(0);
  useLayoutEffect(() => {
    if (!view.w) return;
    const wasOpenBefore = last.current.open;
    arrange();
    /* A card that overtakes another shows only what was already visible of it, then grows. Nothing pops over. */
    const lidded = !open && !wasOpenBefore && !compact;
    /* Pulled off sideways, a card uncovers the one below whole. */
    const uncovered = compact && !plan.whole && !open && !wasOpenBefore;
    for (const w of uncovered ? [] : all) {
      const z = layer(w.id);
      const before = depth.current.get(w.id);
      if (before === undefined) continue;
      const r = rigOf(w.id);
      const overtaken = all
        .filter(
          (o) => (depth.current.get(o.id) ?? 0) > before && layer(o.id) < z,
        )
        .map((o) => rigOf(o.id));
      if (lidded && z === 30 && before < z) overtaken.push(pocket);
      for (const n of overtaken) {
        const apart =
          n.x.get() >= r.x.get() + r.w.get() - 1 ||
          n.x.get() + n.w.get() <= r.x.get() + 1;
        const gap = n.y.get() - r.y.get();
        if (!apart && n.o.get() > 0.5 && gap > 0 && gap < r.h.get())
          r.h.jump(gap);
      }
    }
    depth.current = new Map(all.map((w) => [w.id, layer(w.id)]));

    const now = { open, rail, compact, fan, rtl, w: view.w, h: view.h };
    const was = last.current;
    last.current = now;
    const key = JSON.stringify([
      open,
      [...(open ? poses.current.out : poses.current.home)],
    ]);
    if (dragging.current || key === seen.current) return;
    seen.current = key;
    if (
      was.w !== now.w ||
      was.h !== now.h ||
      was.compact !== compact ||
      was.rtl !== rtl
    ) {
      // The window or the reading direction changed, not the wallet.
      cancelAnimationFrame(setOff.current);
      const set = open ? poses.current.out : poses.current.home;
      for (const w of all)
        for (const k of KEYS) rigOf(w.id)[k].jump(set.get(w.id)![k]);
      for (const k of KEYS) pocket[k].jump(set.get('all')![k]);
      for (const w of all) placed.current.add(w.id);
      placed.current.add('all');
      // Already open when first laid out, as on a direct address: the words and the ground belong there too.
      shade.jump(open ? 1 : 0);
      return;
    }
    cancelAnimationFrame(setOff.current);
    /* The folding page slides from this very commit, so its cards must too. Everything else sets off once the
       commit has been painted: started before that, a spring would count the painting as time already
       travelled and leap to catch up. */
    if (was.rail !== rail) return settle(FOLD);
    const go = () => {
      if (was.open !== open) settle(open ? TRAVEL : HOME);
      else if (was.fan !== fan) settle(FAN, fan ? 0.014 : 0);
      else settle(HOME);
    };
    setOff.current = requestAnimationFrame(() => {
      setOff.current = requestAnimationFrame(go);
    });
  });
  useEffect(() => () => cancelAnimationFrame(setOff.current), []);
  useEffect(() => {
    const idle =
      window.requestIdleCallback ?? ((f) => window.setTimeout(f, 200));
    const id = idle(() => startTransition(() => setWarm(true)));
    return () => (window.cancelIdleCallback ?? window.clearTimeout)(id);
  }, []);

  /* ------------------------------------------------ gestures */

  const swallow = useRef(false);
  const hold = () => {
    cancelAnimationFrame(setOff.current);
    dragging.current = true;
    arrange();
    const { home, out } = poses.current;
    return (t: number) => {
      const p = clamp(t);
      for (const w of all) {
        const [a, b, r] = [home.get(w.id)!, out.get(w.id)!, rigOf(w.id)];
        for (const k of KEYS) r[k].set(mix(a[k], b[k], p));
      }
      const [a, b] = [home.get('all')!, out.get('all')!];
      for (const k of KEYS) pocket[k].set(mix(a[k], b[k], p));
      shade.set(p);
    };
  };
  /* Kept current for listeners that outlive a render. */
  const live = useRef({ settle, open });
  useLayoutEffect(() => {
    live.current = { settle, open };
  });
  const release = (to: boolean) => {
    dragging.current = false;
    if (to === live.current.open) live.current.settle(to ? TRAVEL : HOME);
    else {
      seen.current = '';
      setSelecting(to ? {} : null);
    }
  };

  /** Drag up from the stack or dock to open; the same finger can change its mind. Sideways steps on phones. */
  const onLift = (down: ReactPointerEvent) => {
    const on = down.target as HTMLElement;
    // A finger that dragged makes no click, so last time's promise to ignore one must not eat this tap.
    swallow.current = false;
    if (open || down.button !== 0 || alone || !on.closest('[data-lift]'))
      return;
    let drive: ((p: number) => void) | null = null;
    let y = { at: down.clientY, t: down.timeStamp };
    let speed = 0;
    let p = 0;
    const span = Math.min(420, window.innerHeight * 0.5);
    const docked = compact && !inHead && !plan.whole && !!ws;
    let aside = false;
    track(
      (e) => {
        const dx = e.clientX - down.clientX;
        const dy = e.clientY - down.clientY;
        if (!drive && dy < -8 && -dy > Math.abs(dx)) {
          swallow.current = true;
          drive = hold();
          setSelecting({ drag: true });
        }
        if (!drive && docked && (aside || Math.abs(dx) > 8)) {
          /* The card goes with the finger and shows the one it is lying on. */
          aside = true;
          rigOf(ws!.id).x.set(poses.current.home.get(ws!.id)!.x + dx);
        }
        if (!drive) return;
        const dt = e.timeStamp - y.t;
        if (dt > 0) speed = (y.at - e.clientY) / dt;
        y = { at: e.clientY, t: e.timeStamp };
        drive((p = (-dy - 8) / span));
      },
      (e) => {
        if (drive) return release(speed > 0.35 || (speed > -0.35 && p > 0.3));
        const dx = e.clientX - down.clientX;
        if (
          compact &&
          e.type === 'pointerup' &&
          Math.abs(dx) > 48 &&
          Math.abs(dx) > Math.abs(e.clientY - down.clientY) * 1.5
        ) {
          swallow.current = true;
          if (plan.whole) step(dx < 0 !== rtl ? 1 : -1);
          else {
            const own = deck.filter((w) => !w.status);
            const i = own.findIndex((w) => w.id === ws?.id);
            const by = dx < 0 !== rtl ? 1 : -1;
            if (i >= 0 && own.length > 1)
              shell.swap(own[(i + by + own.length) % own.length]!.id);
          }
        }
        /* Moved or not, it comes to rest where it now belongs. */
        if (aside) {
          swallow.current = true;
          seen.current = '';
          live.current.settle(HOME);
        }
      },
    );
  };
  /** Pull down from the top of the selector to put the cards away. */
  const onPullDown = (down: ReactPointerEvent) => {
    if (
      !open ||
      down.pointerType === 'mouse' ||
      (down.target as HTMLElement).closest('button, input')
    )
      return;
    const span = Math.min(420, window.innerHeight * 0.5);
    let y = { at: down.clientY, t: down.timeStamp };
    let speed = 0;
    let p = 1;
    const drive = hold();
    track(
      (e) => {
        const dt = e.timeStamp - y.t;
        if (dt > 0) speed = (e.clientY - y.at) / dt;
        y = { at: e.clientY, t: e.timeStamp };
        drive((p = 1 - (e.clientY - down.clientY) / span));
      },
      () => release(!(speed > 0.35 || p < 0.65)),
    );
  };

  /* ------------------------------------------------ stack */

  const timer = useRef(0);
  const spread = useCallback((on: boolean) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setFan(on), on ? 80 : 180);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!fan) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest?.('[data-lift]')) setFan(false);
    };
    const esc = (e: globalThis.KeyboardEvent) =>
      e.key === 'Escape' && setFan(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [fan]);
  if (fan && (open || compact)) setFan(false);

  /* ------------------------------------------------ choosing */

  const chose = useRef(false);
  const act = useRef<(w: DeckWorkspace, from?: HTMLElement) => void>(null);
  useLayoutEffect(() => {
    act.current = (w, from) => {
      /* Same event, same commit: the stack re-deals and the selector closes as one change. */
      const tile = from?.querySelector('.dk-tile');
      const shown = front.includes(w) && !listing;
      const box = tile && !shown ? tile.getBoundingClientRect() : null;
      setFan(false);
      if (shell.visit(shell.inWorkspace(w.id, intent))) {
        if (box) origin.current = { id: w.id, box };
        chose.current = true;
      }
      setSelecting(null);
    };
  });
  const choose = useCallback(
    (w: DeckWorkspace, from?: HTMLElement) => act.current?.(w, from),
    [],
  );
  const press = (w: DeckWorkspace, from: HTMLElement) => {
    if (open) return choose(w, from);
    if (compact && !alone) return setSelecting({});
    if (w.id === ws?.id) return shell.visit({ key: 'home', ws: w.id });
    // Closed, the stack shows only edges: the first press opens it, the second chooses.
    if (!fan && !pair) return setFan(true);
    setFan(false);
    shell.visit(shell.inWorkspace(w.id));
  };

  /* ------------------------------------------------ dialog manners */

  const opener = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open === wasOpen.current) return;
    wasOpen.current = open;
    const el = root.current!;
    if (open) {
      const on = document.activeElement as HTMLElement | null;
      opener.current = on && on !== document.body ? on : null;
      chose.current = false;
      /* When a page asked, the workspace used last is one Enter away; typing still searches.
         On touch a focused field would raise the keyboard over the cards. */
      const recent =
        intent &&
        el.querySelector<HTMLElement>(
          `[data-ws="${CSS.escape(shell.lastUsed ?? '')}"]`,
        );
      const to =
        recent ||
        (window.matchMedia('(pointer: fine)').matches && !selecting?.drag
          ? field.current
          : el);
      to?.focus({ preventScroll: true });
      if (document.activeElement === to) return;
      /* Reduced motion gives every element a hair of a transition, visibility included, so the field may only
         be focusable a frame from now. The keys still land inside meanwhile. */
      el.focus({ preventScroll: true });
      const next = requestAnimationFrame(() =>
        to?.focus({ preventScroll: true }),
      );
      return () => cancelAnimationFrame(next);
    }
    const from = opener.current;
    const back =
      from?.isConnected && !from.closest('dialog') && from !== el
        ? from
        : el.querySelector<HTMLElement>('[data-pocket], .dk-card-hit');
    (chose.current ? document.getElementById('po-content') : back)?.focus({
      preventScroll: true,
    });
  }, [open, intent, selecting?.drag, shell.lastUsed]);
  /* The page behind keeps its place. */
  useEffect(() => {
    const el = root.current;
    if (!open || !el) return;
    const stop = (e: WheelEvent) => {
      if (!(e.target as HTMLElement).closest('.dk-sel-dir')) e.preventDefault();
    };
    el.addEventListener('wheel', stop, { passive: false });
    return () => el.removeEventListener('wheel', stop);
  }, [open]);

  const matches = useMemo(() => {
    const f = fold(q);
    const collator = new Intl.Collator(locale, { sensitivity: 'base' });
    return workspaces
      .filter(
        (w) =>
          (!waiting || waits.has(w.id)) &&
          (!f || f.split(/\s+/).every((t) => fold(w.label).includes(t))),
      )
      .sort(
        (a, b) =>
          (f
            ? Number(fold(b.label).startsWith(f)) -
              Number(fold(a.label).startsWith(f))
            : 0) || collator.compare(a.label, b.label),
      );
  }, [q, waiting, waits, workspaces, locale]);
  const waitingCount = useMemo(
    () => workspaces.filter((w) => waits.has(w.id)).length,
    [workspaces, waits],
  );
  const far = useFarWorkspaces(shell, open ? q : '');
  const none = !workspaces.length;

  /* Arrows move to the nearest choice on screen; typing always returns to the field. */
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (!open || e.nativeEvent.isComposing) return;
    const on = e.target as HTMLElement;
    const inField = on === field.current;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (q) setQ('');
      else setSelecting(null);
      return;
    }
    if (inField && e.key === 'Enter' && matches[0] && listing) {
      e.preventDefault();
      choose(
        matches[0],
        root.current?.querySelector<HTMLElement>('.dk-sel-row') ?? undefined,
      );
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (!inField && e.key.length === 1 && e.key !== ' ') {
      field.current?.focus();
      return;
    }
    if (e.key === 'Tab') {
      // Everything outside is inert; this keeps Tab from leaving for the browser's own controls.
      const stops = [
        ...root.current!.querySelectorAll<HTMLElement>('button, input'),
      ].filter(
        (el) => !el.closest('[inert]') && el.checkVisibility() && !el.hidden,
      );
      const end = e.shiftKey ? stops[0] : stops.at(-1);
      if (on !== end && on !== root.current) return;
      e.preventDefault();
      (e.shiftKey ? stops.at(-1) : stops[0])?.focus();
      return;
    }
    if (!e.key.startsWith('Arrow')) return;
    if (inField && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
    const picks = [
      ...root.current!.querySelectorAll<HTMLElement>('[data-pick]'),
    ].filter((el) => !el.closest('[inert]') && el.checkVisibility());
    const a = on.getBoundingClientRect();
    const ax = inField ? (rtl ? a.right : a.left) : a.left + a.width / 2;
    const ay = a.top + a.height / 2;
    const [dx, dy] = {
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
    }[e.key] as [number, number];
    let best: HTMLElement | undefined;
    let score = Infinity;
    for (const el of picks) {
      if (el === on) continue;
      const b = el.getBoundingClientRect();
      const x = b.left + b.width / 2 - ax;
      const y = b.top + b.height / 2 - ay;
      const along = x * dx + y * dy;
      if (along < 8) continue;
      const s = along + Math.abs(x * dy + y * dx) * (dx ? 6 : 2);
      if (s < score) [best, score] = [el, s];
    }
    e.preventDefault();
    if (best) {
      best.focus({ preventScroll: true });
      best.scrollIntoView({ block: 'nearest' });
    } else if (dy < 0) field.current?.focus();
  };

  /* ------------------------------------------------ render */

  const ground = useTransform(shade, (v) => clamp(v * 1.4));
  const words = useTransform(shade, (v) => clamp((v - 0.35) / 0.65));
  const wordsY = useTransform(shade, (v) => 20 * (1 - clamp(v)));

  const missing =
    far === 'busy'
      ? c.searching
      : far === 'failed'
        ? c.searchFailed
        : fill(c.noWs, { q });
  const allowAll = plan.whole && !intent && altitude(shell.key) !== 'needs';
  const title = none
    ? shell.unreadable
      ? c.wsFailed
      : c.noWsYet
    : intent
      ? fill(c.openIn, { page: pageLabel(intent.key, locale) })
      : c.whichWs;
  const scope =
    altitude(shell.key) === 'never' && !ws ? c.wholePlatform : c.everywhere;
  const sep = locale === 'ar' ? '، ' : ', ';
  const pocketState = total
    ? workspacesText(total, locale)
    : shell.unreadable
      ? c.wsFailed
      : c.noWsYet;

  return (
    <section
      ref={root}
      className="dk-sel"
      tabIndex={-1}
      role={open ? 'dialog' : 'region'}
      aria-modal={open || undefined}
      aria-label={open ? title : c.secWs}
      data-tour={inHead ? undefined : plan.tours.scope}
      data-open={open || undefined}
      data-fan={fan || undefined}
      data-rail={rail || undefined}
      data-listing={listing || undefined}
      data-count={few ? front.length : 'many'}
      onKeyDown={onKeyDown}
      onPointerDown={onLift}
      onClickCapture={(e) => {
        if (!swallow.current) return;
        swallow.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
      onPointerOver={(e) => {
        if (e.pointerType !== 'mouse' || open || compact) return;
        const over = !!(e.target as HTMLElement).closest('[data-lift]');
        if (!pair) spread(over);
      }}
      onPointerLeave={(e) => e.pointerType === 'mouse' && spread(false)}
      onFocus={(e) =>
        !open &&
        !compact &&
        !pair &&
        e.target.matches('.dk-card-hit:focus-visible') &&
        spread(!!e.target.closest('[data-lift]'))
      }
      onBlur={(e) =>
        !e.currentTarget.contains(e.relatedTarget) && spread(false)
      }
    >
      <motion.div
        className="dk-sel-ground"
        aria-hidden
        style={{ opacity: ground }}
      />
      <div className="dk-sel-veil" aria-hidden />
      <motion.header
        className="dk-sel-head"
        inert={!open}
        style={{ opacity: words, y: wordsY }}
        onPointerDown={onPullDown}
      >
        <span className="dk-sel-grab" aria-hidden />
        <h1>{title}</h1>
        {none ? <NoneYet shell={shell} /> : null}
        {/* Three or four own ones are read faster than searched. */}
        <div
          className="dk-sel-find"
          hidden={none || (!plan.whole && total < 5)}
        >
          <label className="dk-sel-field">
            <Search size={20} aria-hidden />
            <input
              ref={field}
              type="search"
              value={q}
              placeholder={c.findWs}
              aria-label={c.findWs}
              aria-describedby={status}
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="go"
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          {allowAll ? (
            <button
              type="button"
              className="dk-sel-all"
              data-pick
              aria-pressed={!ws}
              onClick={() => {
                shell.visit(platformPlace(shell.key));
                setSelecting(null);
              }}
            >
              <Layers size={18} aria-hidden />
              {c.everywhere}
            </button>
          ) : null}
        </div>
        <button
          type="button"
          className="dk-icon dk-sel-x"
          aria-label={c.close}
          onClick={() => setSelecting(null)}
        >
          <X size={20} aria-hidden />
        </button>
        <span id={status} role="status" className="sr-only">
          {q
            ? matches[0]
              ? `${fill(c.results, { n: matches.length })}. ${fill(c.enterOpens, { name: matches[0].label })}`
              : missing
            : ''}
        </span>
      </motion.header>

      {/* Where the cards will lie. Empty: the cards themselves are never re-parented. */}
      <div className="dk-sel-slots" aria-hidden hidden={listing}>
        {front.map((w) => (
          <span key={w.id} data-slot-ws={w.id} />
        ))}
      </div>

      {all.map((w) => {
        const rig = rigOf(w.id);
        const active = w.id === ws?.id;
        const inDeck = deck.includes(w);
        const shown = open
          ? front.includes(w) && !listing
          : inHead
            ? false
            : compact
              ? active
              : inDeck;
        const initials = initialsOf(w.label);
        const cardText = initials ? `${initials} ${w.label}` : w.label;
        const own = skin(w);
        return (
          <motion.div
            key={w.id}
            className="dk-card"
            data-scope-theme={own['data-scope-theme']}
            data-finish={own['data-finish']}
            data-active={active || undefined}
            data-quiet={
              (plan.wears && !active && !(pair && rail && !open && !compact)) ||
              undefined
            }
            data-off={(!plan.whole && !!w.status) || undefined}
            data-deck-card={w.id}
            data-lift={(!open && (compact || !active)) || undefined}
            data-tip={
              !open && (active || pair) && rail && !compact
                ? w.label
                : undefined
            }
            data-tip-key={pair && !active ? ']' : undefined}
            inert={!shown}
            style={{
              ...own.style,
              x: rig.x,
              y: rig.y,
              width: rig.w,
              height: rig.h,
              opacity: rig.o,
              zIndex: layer(w.id),
            }}
          >
            <button
              type="button"
              className="dk-card-hit"
              data-pick={open || undefined}
              data-ws={w.id}
              aria-current={active ? 'true' : undefined}
              aria-disabled={(!plan.whole && !!w.status) || undefined}
              aria-label={
                compact && !open
                  ? fill(c.swipeHint, { name: cardText })
                  : undefined
              }
              aria-haspopup={compact && !open ? 'dialog' : undefined}
              onClick={(e) => press(w, e.currentTarget)}
            >
              {plan.whole || active || w.status ? null : (
                <span className="sr-only">{c.switchTo} </span>
              )}
              <CardFace
                w={w}
                shell={shell}
                rig={rig}
                compact={compact}
                open={open}
                active={active}
              />
            </button>
            {few || !open ? null : (
              <PinButton
                c={c}
                w={w}
                on={pins.includes(w.id)}
                onToggle={shell.togglePin}
              />
            )}
          </motion.div>
        );
      })}

      <motion.button
        type="button"
        className="dk-pocket"
        data-pocket
        data-lift
        data-tip={rail && !compact && !fan ? c.chooseWs : undefined}
        data-tip-key="W"
        aria-haspopup="dialog"
        aria-label={
          compact
            ? fill(c.swipeHint, { name: scope })
            : `${c.everywhere} ${pocketState}${sep}${c.chooseWs}`
        }
        inert={open || pair || alone || inHead || (compact && !!ws)}
        style={{
          x: pocket.x,
          y: pocket.y,
          width: pocket.w,
          height: pocket.h,
          opacity: pocket.o,
        }}
        onClick={() => setSelecting({})}
      >
        <span className="dk-pocket-in">
          <span className="dk-pocket-icon" aria-hidden>
            <Layers size={compact ? 18 : 20} />
          </span>
          <span className="dk-pocket-name">
            {compact ? scope : c.everywhere}{' '}
            {compact ? null : <span>{pocketState}</span>}
          </span>
          <ChevronUp size={18} aria-hidden className="dk-pocket-up" />
        </span>
      </motion.button>

      {few && !listing ? null : (
        <motion.section
          className="dk-sel-dir"
          inert={!open}
          style={{ opacity: words, y: wordsY }}
          aria-label={c.directory}
        >
          <div className="dk-sel-dir-in">
            <div className="dk-sel-dir-head">
              <h2>
                {q ? (
                  fill(c.results, { n: matches.length })
                ) : (
                  <>
                    {c.directory}{' '}
                    <span>{waiting ? matches.length : total}</span>
                  </>
                )}
              </h2>
              {waitingCount ? (
                <button
                  type="button"
                  className="dk-chip"
                  aria-pressed={waiting}
                  onClick={() => setWaiting((o) => !o)}
                >
                  {c.onlyWaiting} <span>{waitingCount}</span>
                </button>
              ) : null}
            </div>
            {warm || open ? (
              <Directory
                c={c}
                locale={locale}
                rows={matches}
                waits={waits}
                line={plan.line}
                grouped={!listing && matches.length >= 24}
                first={!!q}
                current={ws?.id}
                pins={pins}
                onToggle={shell.togglePin}
                onChoose={choose}
              />
            ) : null}
            {matches.length ? null : (
              <p className="dk-empty">{q || waiting ? missing : ''}</p>
            )}
          </div>
        </motion.section>
      )}
    </section>
  );
}
