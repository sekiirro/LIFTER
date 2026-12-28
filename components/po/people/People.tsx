'use client';

import { pageKeyAllowed, tellPageKeys } from '../deck/pageKeys';

/**
 * The Portraits: the team, drawn. Everybody stands in a frame with their head over the edge. Choose one and they
 * step forward; the rest sink behind their frames and come up again shoulder to shoulder on one bar, where whoever stepped
 * out keeps their place: in their own frame, a little higher than the others, looking where the large portrait looks. Somebody new starts as an outline in the first frame, and is drawn there.
 */
import {
  ChevronLeft,
  ChevronRight,
  Hourglass,
  Mail,
  Palette,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { flushSync } from 'react-dom';
import { agoText, count, dateText, put } from './copy';
import {
  clientsOf,
  LINK_MINUTES,
  ROLES,
  standing,
  type Person,
  type Role,
} from '../../../lib/platform-owner/people';
import { EMPTY, useTeam, type Draft } from './store';
import {
  Find,
  fits,
  minutesLeft,
  NoteBar,
  Pop,
  Reading,
  Segments,
  useWaiting,
  WsTile,
} from './ui';
import { About } from './About';
import { Compose } from './Compose';
import { anyone, figureFor, type Figure, type Grounds } from './figure';
import { hueOf, Peep } from './Peep';
import { Sign } from './Sign';
import { Surprise, Wardrobe, type Part } from './Wardrobe';
import { moreFor } from './words';
import { Views } from './work/Views';
import './people.css';
import './profile.css';

type Tab = 'all' | Role | 'waiting';
/** The whole drawing against the width of its frame: the rest is room for the head. */
const RISE = 932 / 757;
const GLIDE =
  'linear(0, 0.053, 0.168, 0.302, 0.432, 0.549, 0.647, 0.728, 0.792, 0.843, 0.882, 0.912, 0.934, 0.952, 0.964, 0.974, 0.981, 0.986, 0.99, 0.993, 0.995, 0.996, 0.997, 0.998, 1)';
const BAR = 46,
  NOBODY: Figure = {
    head: 'No Hair 1',
    face: 'Smile',
    body: 'Tee 1',
    skin: 0,
    hair: 0,
    wear: 0,
    ground: 0,
  };

/** The largest group that can keep its order, so it may walk. Everybody else would have to pass somebody. */
function inStep(a: string[], b: string[]) {
  const seq = b.map((id) => a.indexOf(id)),
    best = seq.map(() => 1),
    prev = seq.map(() => -1);
  let end = -1;
  seq.forEach((v, i) => {
    if (v < 0) return;
    for (let j = 0; j < i; j++)
      if (seq[j]! >= 0 && seq[j]! < v && best[j]! + 1 > best[i]!) {
        best[i] = best[j]! + 1;
        prev[i] = j;
      }
    if (end < 0 || best[i]! > best[end]!) end = i;
  });
  const set = new Set<string>();
  for (; end >= 0; end = prev[end]!) set.add(b[end]!);
  return set;
}

type Spot = { x: number; y: number; on: boolean };
/** Where everybody stands on the wall, on the bar and in front. The size depends on how many they are, never on a filter. */
function lay(
  W: number,
  room: number,
  shown: string[],
  stand: string[],
  all: string[],
  open: string | null,
  words: number,
  lift: number,
) {
  const phone = W < 640,
    n = all.length,
    gap = phone ? 14 : 22,
    foot = words + (phone ? 14 : 20);
  let size = 0,
    cols = 1;
  if (phone) {
    cols = n <= 4 ? 2 : 3;
    size = Math.floor((W - gap * (cols - 1)) / cols);
  } else if (n < 8) size = Math.min(172, Math.floor((W - gap * (n - 1)) / n));
  else
    for (size = 172; size > 108; size -= 1) {
      cols = Math.floor((W + gap) / (size + gap));
      if (Math.ceil(n / cols) * (size * RISE + foot) <= room) break;
    }
  cols = Math.max(1, phone ? cols : Math.floor((W + gap) / (size + gap)));
  const between = !phone && n > cols ? (W - cols * size) / (cols - 1) : gap,
    row = size * RISE + foot;
  const at = (i: number): Omit<Spot, 'on'> => ({
    x: (i % cols) * (size + between),
    y: Math.floor(i / cols) * row,
  });
  const wall = new Map<string, Spot>();
  all.forEach((id, i) => wall.set(id, { ...at(i), on: false }));
  stand.forEach((id, i) => wall.set(id, { ...at(i), on: true }));
  /* The bar */
  const bust = phone ? 54 : 60,
    top = 24 - lift,
    foot2 = top + BAR,
    room2 = W - (phone ? 128 : 146);
  let step = Math.min(54, (room2 - 40) / shown.length),
    first = 0,
    seats = shown.length;
  if (step < 36) {
    step = phone ? 42 : 44;
    seats = Math.max(3, Math.floor((room2 - 40) / step));
    first = Math.max(
      0,
      Math.min(
        shown.length - seats,
        shown.indexOf(open ?? '') - Math.floor(seats / 2),
      ),
    );
  }
  const seat = new Map<string, Spot>();
  const me = open ? shown.indexOf(open) : -1;
  shown.forEach((id, i) => {
    const d = i - first,
      by = me < 0 ? 0 : i - me,
      room = Math.sign(by) * ([0, 8, 3][Math.abs(by)] ?? 0);
    seat.set(id, {
      x: 20 + (Math.max(-1, Math.min(seats, d)) + 0.5) * step - bust / 2 + room,
      y: foot2 - bust * RISE,
      on: d >= 0 && d < seats,
    });
  });
  const wide = W >= 900,
    hero = wide ? 288 : phone ? 168 : 200,
    heroTop = foot2 + (wide ? 6 : 10);
  return {
    size,
    cols,
    wall,
    seat,
    bust,
    step,
    top,
    strip: seats * step + 40,
    hero,
    heroTop,
    heroX: wide ? 0 : (W - hero) / 2,
    wide,
    height: Math.ceil(stand.length / cols) * row,
  };
}

/** The owner's choice: ink on soft hues. */
const grounds: Grounds = 'hues';

export function People({
  onPerformance,
}: {
  /** The way to the Performance view, which stands beside this one in the same header. */
  onPerformance?: () => void;
} = {}) {
  const team = useTeam();
  const {
    t,
    locale,
    rtl,
    people,
    workspaces,
    wsOf,
    now,
    status,
    gone,
    arrived: joining,
  } = team;
  const m = moreFor(locale);
  const { waiting } = useWaiting();
  const [tab, setTab] = useState<Tab>('all');
  const [ws, setWs] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  /** Who stands in front. A step behind `open` when one person takes the place of another. */
  const [front, setFront] = useState<string | null>(null);
  const [from, setFrom] = useState<string | null>(null);
  const [swap, setSwap] = useState<[string, string] | null>(null);
  const [fresh, setFresh] = useState(true);
  const [jump, setJump] = useState(false);
  const [enter, setEnter] = useState(true);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [asking, setAsking] = useState<(() => void) | null>(null);
  const [ghost, setGhost] = useState<{
    p: Person;
    at: number;
    shut: boolean;
  } | null>(null);
  const [got, setGot] = useState<Record<string, number>>({});
  const [picker, setPicker] = useState<HTMLElement | null>(null);
  const [seek, setSeek] = useState('');
  const [box, setBox] = useState({ W: 0, room: 600 });
  const [calm, setCalm] = useState(true);
  const [lift, setLift] = useState(58);
  /* Drawings */
  const [firsts] = useState(() => new Map<string, Figure>());
  const base = useMemo(() => {
    const all = [...people, ...gone].sort(
      (a, b) => a.added.localeCompare(b.added) || (a.id < b.id ? -1 : 1),
    );
    return new Map(
      all.map((p, i) => {
        const f = p.look ?? firsts.get(p.id) ?? figureFor(p.id, i);
        if (!p.look) firsts.set(p.id, f);
        return [p.id, f];
      }),
    );
  }, [people, gone, firsts]);
  /* Whoever was never drawn is kept as they are first seen here. */
  const { keepLooks } = team,
    sent = useRef(new Set<string>());
  useEffect(() => {
    const fresh = [...people, ...gone].filter(
      (p) => !p.look && !sent.current.has(p.id),
    );
    if (!fresh.length) return;
    for (const p of fresh) sent.current.add(p.id);
    keepLooks(Object.fromEntries(fresh.map((p) => [p.id, base.get(p.id)!])));
  }, [people, gone, base, keepLooks]);
  const [drawn, setDrawn] = useState<Record<string, Figure>>({});
  const [part, setPart] = useState<Part | null>(null);
  const [trial, setTrial] = useState<Figure | null>(null);
  const [post, setPost] = useState<{
    id: string;
    n: number;
    held: boolean;
  } | null>(null);
  const [born, setBorn] = useState<string | null>(null);
  /** Whoever is in front, in their place on the bar. Whoever was there before stays until they themselves are back in it. */
  const [minis, setMinis] = useState<
    { id: string; on: boolean; rise: boolean }[]
  >([]);
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    setMinis((l) => [
      ...l.filter((x) => x.id !== open).map((x) => ({ ...x, on: false })),
      ...(open ? [{ id: open, on: true, rise: !was || open === born }] : []),
    ]);
  }
  useEffect(() => {
    if (!minis.some((x) => !x.on)) return;
    const x = setTimeout(() => setMinis((l) => l.filter((y) => y.on)), 840);
    return () => clearTimeout(x);
  }, [minis]);
  /* Points */
  const [linked, setLinked] = useState<{ id: string; month: string } | null>(
    null,
  );
  const figure = useCallback(
    (id: string) => drawn[id] ?? base.get(id) ?? NOBODY,
    [drawn, base],
  );
  const bar = useRef<HTMLDivElement>(null),
    stage = useRef<HTMLDivElement>(null);
  const saved = useRef(0),
    jumping = useRef(0),
    swapping = useRef(0);
  const W = box.W,
    linkedTo = useRef(false);

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    let quiet = 0;
    const read = () => {
      setCalm(true);
      setBox({
        W: el.clientWidth,
        room:
          window.innerHeight -
          (el.getBoundingClientRect().top + window.scrollY) -
          28,
      });
      setLift(bar.current ? bar.current.offsetHeight + 18 : 0);
      clearTimeout(quiet);
      quiet = window.setTimeout(() => setCalm(false), 60);
    };
    read();
    const o = new ResizeObserver(() => {
      if (el.clientWidth !== W) read();
    });
    o.observe(el);
    return () => {
      o.disconnect();
      clearTimeout(quiet);
    };
  }, [status, W]);
  useEffect(() => {
    if (status !== 'ready') return;
    const x = setTimeout(() => setEnter(false), 1500);
    return () => clearTimeout(x);
  }, [status]);

  const roles = useMemo(
    () => ({ owner: t.owner, coach: t.coach, sales: t.sales }),
    [t],
  );
  const ordered = useMemo(() => {
    /* Whoever has just joined is drawn first, and only then takes their place among the others. */
    const rank = (p: Person) =>
      p.invite || p.id === joining
        ? 0
        : p.places.length
          ? 1 + ROLES.indexOf(p.role)
          : 5;
    const list = [...people].sort((a, b) => rank(a) - rank(b));
    if (ghost && !list.some((p) => p.id === ghost.p.id))
      list.splice(ghost.at, 0, ghost.p);
    return list;
  }, [people, ghost, joining]);
  const shown = ordered.filter(
    (p) =>
      !(ghost?.shut && ghost.p.id === p.id) &&
      (tab === 'all' || (tab === 'waiting' ? p.invite : p.role === tab)) &&
      (!ws || p.places.some((x) => x.ws === ws)) &&
      fits(p, q, roles, (id) => wsOf(id).name),
  );
  const ids = ['new', ...shown.map((p) => p.id)],
    all = ['new', ...ordered.map((p) => p.id)];
  /**
   * A change on the wall has two beats. First whoever leaves, or has far to go, goes down where they stand. Then the
   * places change: those with a few steps to go walk, and the others come up where they now belong. Nobody crosses anybody.
   */
  const key = ids.join();
  const [stand, setStand] = useState(ids);
  const [back, setBack] = useState<string[]>([]);
  const now_ = open ? ids : stand;
  const g = lay(
    W || 1000,
    box.room,
    ids,
    now_,
    all,
    open,
    locale === 'ar' ? 58 : 50,
    lift,
  );
  const walk = inStep(now_, ids);
  const moved = (id: string) => {
    if (!walk.has(id)) return true;
    const a = now_.indexOf(id),
      b = ids.indexOf(id);
    return (
      a < 0 ||
      b < 0 ||
      Math.floor(a / g.cols) !== Math.floor(b / g.cols) ||
      Math.abs(a - b) > 3
    );
  };
  const down = now_.filter((id) => moved(id));
  useEffect(() => {
    if (stand.join() === key) return;
    const x = setTimeout(
      () => {
        setBack(ids.filter(moved));
        setStand(ids);
      },
      !open && down.length ? 265 : 0,
    );
    return () => clearTimeout(x);
  }, [key, stand, open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!back.length) return;
    const x = setTimeout(() => setBack([]), 760);
    return () => clearTimeout(x);
  }, [back]);
  const who =
    open && open !== 'new' ? people.find((p) => p.id === open) : undefined;
  const dirty =
    open === 'new' &&
    !!(draft.name.trim() || draft.email.trim() || draft.amount);

  /** The page scrolls to where they are going, and they start from where the eye last saw them. */
  const travel = useCallback(
    (next: string | null) => {
      const y0 = window.scrollY,
        still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!open && next) saved.current = y0;
      clearTimeout(jumping.current);
      clearTimeout(swapping.current);
      const reset = () => {
        setCalm(false);
        setEnter(false);
        setPart(null);
        setTrial(null);
        setBack([]);
        setFresh(!open);
      };
      if (open) setLinked(null);
      if (open && next) {
        /* One takes the place of the other inside the same frame: both go down, the frame changes colour, both come up. */
        if (still || !front) {
          setOpen(next);
          setFront(next);
          reset();
        } else {
          setSwap([front, next]);
          setFrom(null);
          setJump(false);
          setOpen(next);
          reset();
          swapping.current = window.setTimeout(() => {
            setFront(next);
            swapping.current = window.setTimeout(() => setSwap(null), 560);
          }, 215);
        }
        if (y0)
          window.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
        return;
      }
      flushSync(() => {
        setFrom(front);
        setOpen(next);
        setFront(next);
        setSwap(null);
        setJump(true);
        reset();
      });
      jumping.current = window.setTimeout(() => setJump(false), 900);
      const y1 = next ? 0 : open ? saved.current : y0;
      if (y1 === y0) return;
      window.scrollTo(0, y1);
      const moved = window.scrollY - y0;
      if (moved && !still)
        stage.current?.animate(
          [{ transform: `translateY(${moved}px)` }, { transform: 'none' }],
          { duration: 560, easing: GLIDE },
        );
    },
    [open, front, setPart, setTrial, setBack],
  );
  const go = useCallback(
    (next: string | null) => {
      if (next === open) next = null;
      if (dirty) {
        setAsking(() => () => {
          setDraft(EMPTY);
          travel(next);
        });
        return;
      }
      travel(next);
    },
    [open, dirty, travel, setDraft, setAsking],
  );
  const step = useCallback(
    (by: number) => {
      const list = shown.map((p) => p.id),
        i = list.indexOf(open ?? '');
      if (list.length) go(list[(i + by + list.length) % list.length]!);
    },
    [shown, open, go],
  );
  const start = useCallback(
    (preset?: Partial<Draft>) => {
      const id = crypto.randomUUID();
      setDraft({
        ...EMPTY,
        key: id,
        ...(ws ? { places: [ws] } : {}),
        ...preset,
      });
      setDrawn((d) => ({ ...d, [id]: { ...anyone(), ...FIRST } }));
      travel('new');
    },
    [travel, ws, setDraft],
  );

  useEffect(() => {
    if (!open) return;
    const on = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Escape') return part ? setPart(null) : go(null);
      if (
        e.target instanceof HTMLElement &&
        e.target.closest(
          'input, textarea, select, [role="radiogroup"], [popover]',
        )
      )
        return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        step((e.key === 'ArrowRight') !== rtl ? 1 : -1);
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [open, go, step, rtl, part]);
  useLife(stage, open, rtl, status === 'ready' && !!W);
  /* On a phone a message lies over the page, so good news leaves sooner. The page has shown it by then. */
  const { note, hush } = team;
  useEffect(() => {
    if (!note || note.bad || g.wide) return;
    const x = setTimeout(hush, 2600);
    return () => clearTimeout(x);
  }, [note]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Addresses that open somebody: ?person=<id>&month=YYYY-MM&show=points (Financials comes back this way), and ?new=1. */
  const ready = status === 'ready' && !!W;
  useEffect(() => {
    if (!ready || open) return;
    const clear = tellPageKeys(t.people, [
      [t.find, ['/']],
      [t.add, ['N']],
    ]);
    const on = (e: KeyboardEvent) => {
      if (e.code !== 'KeyN' || e.shiftKey || !pageKeyAllowed(e)) return;
      const button = document.querySelector<HTMLButtonElement>(
        '.ptr-pp-new .ptr-pp-hit',
      );
      if (!button) return;
      e.preventDefault();
      button.click();
    };
    document.addEventListener('keydown', on);
    return () => {
      clear();
      document.removeEventListener('keydown', on);
    };
  }, [ready, open, t]);
  useEffect(() => {
    if (!ready || linkedTo.current) return;
    const q = new URLSearchParams(window.location.search),
      id = q.get('person'),
      at = q.get('workspace');
    const x = setTimeout(() => {
      linkedTo.current = true;
      if (at && workspaces.some((w) => w.id === at) && !id) setWs(at);
      if (id && people.some((p) => p.id === id)) {
        if (q.get('show') === 'points')
          setLinked({ id, month: q.get('month') ?? '' });
        travel(id);
      } else if (q.get('new') === '1')
        start(
          at && workspaces.some((w) => w.id === at && w.open)
            ? { places: [at] }
            : undefined,
        );
    }, 700);
    return () => clearTimeout(x);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  /* And the address follows whoever is in front, so a reload or the way back from Financials ends at the same person. */
  useEffect(() => {
    if (!linkedTo.current) return;
    const to = new URL(window.location.href);
    to.searchParams.delete('new');
    if (open && open !== 'new') to.searchParams.set('person', open);
    else
      for (const k of ['person', 'month', 'show', 'from'])
        to.searchParams.delete(k);
    if (to.href !== window.location.href)
      window.history.replaceState(null, '', to);
  }, [open]);
  /* Removed or taken over from somewhere else while they stood in front: back to everybody. */
  const lost = !!open && open !== 'new' && !who && !ghost;
  useEffect(() => {
    if (!lost) return;
    const x = setTimeout(() => travel(null), 0);
    return () => clearTimeout(x);
  }, [lost, travel]);

  const arrows = (e: React.KeyboardEvent) => {
    if (open) return;
    const by = {
      ArrowRight: rtl ? -1 : 1,
      ArrowLeft: rtl ? 1 : -1,
      ArrowDown: g.cols,
      ArrowUp: -g.cols,
    }[e.key];
    if (!by) return;
    const hits = [
      ...(stage.current?.querySelectorAll<HTMLElement>(
        '.ptr-pp-one:not([data-away]) > .ptr-pp-hit',
      ) ?? []),
    ];
    const next = hits[hits.indexOf(document.activeElement as HTMLElement) + by];
    if (next) {
      e.preventDefault();
      next.focus();
    }
  };
  const place = (id: string, i: number): CSSProperties => {
    const w = g.wall.get(id)!,
      s = g.seat.get(id) ?? { x: w.x, y: w.y, on: false };
    const left = (x: number, size: number) => (rtl ? W - x - size : x);
    const far =
      open || from
        ? Math.abs(ids.indexOf(id) - ids.indexOf(open ?? from ?? ''))
        : 0;
    return {
      inlineSize: g.size,
      '--size': `${g.size}px`,
      '--wx': left(w.x, g.size),
      '--wy': w.y,
      '--sx': left(s.x, g.bust),
      '--sy': s.y,
      '--sk': g.bust / g.size,
      '--hx': left(g.heroX, g.hero),
      '--hy': g.heroTop,
      '--hk': g.hero / g.size,
      '--late': `${Math.min(far * 6, 60)}ms`,
      '--n': Math.min(i, 26),
      zIndex:
        front === id
          ? 60
          : from === id
            ? 50
            : open
              ? 1 + Math.max(0, Math.min(34, Math.round(s.x / g.step)))
              : i + 1,
    } as CSSProperties;
  };
  const kind = (id: string) => ({
    'data-hero': front === id || undefined,
    'data-mover': front === id || from === id || undefined,
    'data-swap': swap?.includes(id) || undefined,
    'data-down':
      (swap && front !== open && (id === front || id === open)) || undefined,
    'data-away':
      (!open && (!g.wall.get(id)!.on || down.includes(id))) ||
      (open && !ids.includes(id)) ||
      undefined,
    'data-back': back.includes(id) || undefined,
    'data-far': (open && front !== id && !g.seat.get(id)?.on) || undefined,
  });

  /** The email is with them: it lands, they take it, their eyes open and the hour starts again. */
  const posts = useRef(0);
  const arrive = (id: string, first = false) => {
    const n = ++posts.current;
    setPost({ id, n, held: !first });
    setTimeout(
      () => setPost((x) => (x?.n === n ? { ...x, held: false } : x)),
      640,
    );
    setTimeout(() => setPost((x) => (x?.n === n ? null : x)), 1400);
    stage.current
      ?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"] .ptr-pk`)
      ?.dispatchEvent(
        new CustomEvent('pp-glance', {
          bubbles: true,
          detail: { x: 0.2, y: 1, ms: 1000 },
        }),
      );
  };
  const leave = async (p: Person, keep: boolean) => {
    const at = ordered.findIndex((x) => x.id === p.id);
    const by = await team.remove(p.id, keep);
    if (!by || keep) return !!by;
    /* Nothing of them flies home: the others come back with their place open, and then it closes. */
    setGhost({ p, at, shut: false });
    travel(null);
    setTimeout(() => {
      setGhost({ p, at, shut: true });
      setGot(by);
    }, 560);
    setTimeout(() => setGhost(null), 1140);
    setTimeout(() => setGot({}), 6000);
    return true;
  };
  const made = (p: Person) => {
    if (window.scrollY)
      window.scrollTo({
        top: 0,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
      });
    setCalm(true);
    flushSync(() => {
      setDrawn((d) => ({ ...d, [p.id]: d[draft.key] ?? base.get(p.id)! }));
      setOpen(p.id);
      setFront(p.id);
      setFrom(null);
      setFresh(false);
      setPart(null);
      setTrial(null);
      setBorn(p.id);
      setDraft(EMPTY);
    });
    requestAnimationFrame(() => setCalm(false));
    setTimeout(() => arrive(p.id, true), 560);
    setTimeout(() => setBorn(null), 1240);
  };
  /* On a phone the person and their choices have to share one screen. */
  const dress = () => {
    setPart('head');
    const top = stage.current
      ? stage.current.getBoundingClientRect().top +
        window.scrollY +
        g.heroTop -
        74
      : 0;
    if (!g.wide && top > window.scrollY)
      window.scrollTo({
        top,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
      });
  };
  const editing = open === 'new' ? draft.key : open;
  const save = (f: Figure) => {
    if (editing) {
      setDrawn((d) => ({ ...d, [editing]: f }));
      if (open !== 'new') team.saveLook(editing, f);
    }
    setTrial(null);
  };
  const heroFigure = editing ? (trial ?? figure(editing)) : NOBODY;

  const tabs = [
    { id: 'all' as Tab, label: t.all, n: people.length },
    ...ROLES.map((r) => ({
      id: r as Tab,
      label: { owner: t.owners, coach: t.coaches, sales: t.salesAll }[r],
      n: people.filter((p) => p.role === r).length,
    })),
    ...(waiting.length || tab === 'waiting'
      ? [{ id: 'waiting' as Tab, label: t.waitingTab, n: waiting.length }]
      : []),
  ];

  return (
    <main
      className="ptr-tm ptr-pp"
      data-open={open ? '' : undefined}
      data-paint="mono"
      lang={locale}
    >
      <header className="ptr-tm-top">
        <Sign />
        <div className="ptr-tm-top-says">
          <h1>{t.people}</h1>
          <div className="ptr-tm-facts">
            {status === 'ready' && people.length ? (
              <span>
                {put(t.facts, {
                  p: count(
                    locale,
                    Math.max(team.total, people.length),
                    'person',
                  ),
                  w: count(locale, workspaces.length, 'ws'),
                })}
              </span>
            ) : status === 'loading' ? (
              <span
                className="ptr-tm-bone"
                style={{ inlineSize: 190, blockSize: 16 }}
              />
            ) : null}
            {status === 'ready' && team.total > people.length ? (
              <span>{put(m.newest, { n: people.length })}</span>
            ) : null}
            {status === 'ready' &&
            waiting.length &&
            tab !== 'waiting' &&
            !open ? (
              <button
                type="button"
                className="ptr-tm-fact"
                onClick={() => setTab('waiting')}
              >
                <Hourglass size={14} aria-hidden />
                {waiting.length === 1
                  ? t.waitingFact1
                  : put(t.waitingFact, { n: waiting.length })}
                <ChevronRight size={14} className="ptr-pp-flip" aria-hidden />
              </button>
            ) : null}
          </div>
        </div>
        {onPerformance ? <Views at="people" onChange={onPerformance} /> : null}
      </header>

      <Reading>
        {people.length ? (
          <div
            ref={bar}
            className="ptr-tm-bar ptr-pp-bar"
            inert={open ? true : undefined}
          >
            <Segments
              label={t.show}
              value={tab}
              items={tabs}
              onChange={setTab}
            />
            <span className="ptr-tm-gap" />
            {workspaces.length > 1 ? (
              <button
                type="button"
                className="ptr-tm-btn"
                aria-haspopup="dialog"
                aria-label={ws ? wsOf(ws).name : t.everywhere}
                onClick={(e) => setPicker(e.currentTarget)}
              >
                {ws ? (
                  <WsTile ws={wsOf(ws)} small />
                ) : (
                  <span className="ptr-pp-stack" aria-hidden>
                    {workspaces.slice(0, 3).map((w) => (
                      <WsTile key={w.id} ws={w} small />
                    ))}
                  </span>
                )}
                <span className="ptr-pp-cut" data-all={!ws || undefined}>
                  {ws ? <bdi>{wsOf(ws).name}</bdi> : t.everywhere}
                </span>
              </button>
            ) : null}
            <Find value={q} onChange={setQ} hint={t.find} />
          </div>
        ) : null}

        <div
          ref={stage}
          className="ptr-pp-stage"
          data-calm={calm || undefined}
          onKeyDown={arrows}
          data-wide={g.wide || undefined}
          style={vars({
            '--hero': `${g.hero}px`,
            '--hero-top': `${g.heroTop}px`,
            '--strip-top': `${g.top}px`,
            '--strip': `${g.strip}px`,
            '--bar': `${BAR}px`,
            ...(open
              ? { minBlockSize: g.heroTop + g.hero * RISE + 70 }
              : { blockSize: Math.max(g.height, 300) }),
          })}
        >
          <div className="ptr-pp-strip" aria-hidden />
          <span
            className="ptr-pp-glow ptr-pk-vars"
            aria-hidden
            data-pale={who?.invite ? '' : undefined}
            style={vars({ '--h': hueOf(open ? heroFigure : NOBODY, grounds) })}
          />
          <span className="ptr-pp-veil" aria-hidden />
          {minis.map(({ id, on, rise }) => {
            const s = g.seat.get(id),
              p = people.find((x) => x.id === id);
            if (!s?.on || (id !== 'new' && !p)) return null;
            const st = p?.invite
              ? post?.id === id && post.held
                ? 'ended'
                : standing(p, now)
              : 'in';
            return (
              <span
                key={id}
                className="ptr-pp-mini"
                aria-hidden
                data-who={id}
                data-on={on || undefined}
                data-shut={!open || undefined}
                data-rise={rise || undefined}
                style={vars({
                  inlineSize: g.bust,
                  '--x': rtl ? W - s.x - g.bust : s.x,
                  '--y': s.y,
                })}
              >
                <span>
                  <Peep
                    f={on ? heroFigure : figure(id === 'new' ? draft.key : id)}
                    tone={st === 'in' ? 'full' : 'line'}
                    grounds={grounds}
                    asleep={st === 'ended'}
                    blank={id === 'new' && !on}
                    left={
                      p?.invite
                        ? st === 'ended'
                          ? 0
                          : Math.max(
                              0,
                              1 -
                                (now - p.invite.sentAt) /
                                  (LINK_MINUTES * 60_000),
                            )
                        : undefined
                    }
                  />
                </span>
              </span>
            );
          })}
          {swap ? (
            <span
              className="ptr-pp-stand ptr-pk-vars"
              aria-hidden
              data-pale={who?.invite ? '' : undefined}
              style={vars({
                '--h': hueOf(
                  front === open
                    ? heroFigure
                    : figure(front === 'new' ? draft.key : (front ?? '')),
                  grounds,
                ),
                left: rtl ? W - g.heroX - g.hero : g.heroX,
              })}
            />
          ) : null}
          {W ? (
            <ul
              className="ptr-pp-wall"
              data-open={open ? '' : undefined}
              data-jump={jump || undefined}
              data-many={people.length > 120 || undefined}
              data-enter={enter || undefined}
            >
              <li
                className="ptr-pp-one ptr-pp-new"
                data-id="new"
                {...kind('new')}
                data-dress={part ? '' : undefined}
                style={place('new', 0)}
              >
                <button
                  type="button"
                  className="ptr-pp-hit"
                  aria-expanded={open === 'new'}
                  aria-label={t.add}
                  tabIndex={open === 'new' ? -1 : undefined}
                  onClick={(e) =>
                    open === 'new'
                      ? setPart(partAt(e) ?? part)
                      : dirty
                        ? go('new')
                        : start()
                  }
                >
                  <Peep
                    f={open === 'new' ? heroFigure : NOBODY}
                    tone={open === 'new' ? 'full' : 'line'}
                    grounds={open === 'new' ? grounds : 'hues'}
                    blank={open !== 'new'}
                    live={open === 'new'}
                  />
                  <span className="ptr-pp-says">
                    <b>{t.add}</b>
                  </span>
                </button>
              </li>
              {ordered.map((p, i) => (
                <One
                  key={p.id}
                  p={p}
                  f={open === p.id ? heroFigure : figure(p.id)}
                  grounds={grounds}
                  flags={{
                    ...kind(p.id),
                    'data-gone': ghost?.p.id === p.id || undefined,
                    'data-shut':
                      (ghost?.shut && ghost.p.id === p.id) || undefined,
                    'data-dress': open === p.id && part ? '' : undefined,
                  }}
                  style={place(p.id, i + 1)}
                  hero={open === p.id}
                  at={ws}
                  got={open ? 0 : (got[p.id] ?? 0)}
                  post={post?.id === p.id ? post.n : 0}
                  held={post?.id === p.id && post.held}
                  born={born === p.id}
                  live={open === p.id && !!part}
                  onOpen={(e) => {
                    if (open === p.id) {
                      if (part) setPart(partAt(e) ?? part);
                    } else go(p.id);
                  }}
                  onSent={() => arrive(p.id)}
                />
              ))}
            </ul>
          ) : null}
          {open ? (
            <Tip
              key="tip"
              stage={stage}
              nameOf={(id) => {
                const at = g.seat.get(id);
                return id === open || !at?.on
                  ? null
                  : {
                      x: rtl ? W - at.x - g.bust / 2 : at.x + g.bust / 2,
                      says:
                        id === 'new'
                          ? t.add
                          : (ordered.find((p) => p.id === id)?.name ?? ''),
                    };
              }}
            />
          ) : null}
          {open ? (
            <div className="ptr-pp-tools">
              <button
                type="button"
                className="ptr-tm-ico"
                aria-label={t.prev}
                onClick={() => step(-1)}
              >
                <ChevronLeft size={19} className="ptr-pp-flip" aria-hidden />
              </button>
              <button
                type="button"
                className="ptr-tm-ico"
                aria-label={t.next}
                onClick={() => step(1)}
              >
                <ChevronRight size={19} className="ptr-pp-flip" aria-hidden />
              </button>
              <button
                type="button"
                className="ptr-tm-ico"
                aria-label={t.close}
                onClick={() => go(null)}
              >
                <X size={19} aria-hidden />
              </button>
            </div>
          ) : null}
          {who && !part ? (
            <div className="ptr-pp-look" key={open}>
              <button type="button" aria-label={m.look} onClick={dress}>
                <Palette size={18} aria-hidden />
                <span>{m.look}</span>
              </button>
            </div>
          ) : open ? (
            <div className="ptr-pp-change" key={`${open}-dress`}>
              {editing ? (
                <>
                  <Surprise f={figure(editing)} onChange={save} />
                  {part ? null : (
                    <button
                      type="button"
                      className="ptr-tm-btn"
                      onClick={dress}
                    >
                      <Palette size={16} aria-hidden />
                      {m.own}
                    </button>
                  )}
                </>
              ) : null}
            </div>
          ) : null}
          <AnimatePresence mode="popLayout" initial={false}>
            {open === 'new' || who ? (
              <motion.div
                key={`${open}${part ? '-look' : ''}`}
                className="ptr-pp-beside"
                data-first={(fresh && !part && !born) || undefined}
                data-step={fresh ? undefined : ''}
                exit={{
                  opacity: 0,
                  transition: swap
                    ? { duration: 0.24, ease: [0.5, 0, 0.9, 0.6] }
                    : { duration: 0.11 },
                }}
              >
                {part && editing ? (
                  <Wardrobe
                    name={who?.name ?? draft.name}
                    f={figure(editing)}
                    part={part}
                    grounds={grounds}
                    paint="mono"
                    onPart={setPart}
                    onTry={setTrial}
                    onChange={save}
                    onDone={() => {
                      setPart(null);
                      setTrial(null);
                    }}
                  />
                ) : who ? (
                  <About
                    p={who}
                    figure={figure}
                    grounds={grounds}
                    start={linked?.id === who.id ? linked.month : null}
                    onLeave={leave}
                    onSink={(n) => sink(stage.current, n)}
                    onSent={() => arrive(who.id)}
                    onAddOwner={(w) => start({ role: 'owner', places: [w] })}
                  />
                ) : open === 'new' ? (
                  <Compose
                    draft={draft}
                    setDraft={setDraft}
                    f={figure(draft.key)}
                    taken={people.map((p) => figure(p.id))}
                    grounds={grounds}
                    onFigure={save}
                    onTry={setTrial}
                    onCancel={() => go(null)}
                    onMade={made}
                  />
                ) : null}
              </motion.div>
            ) : null}
          </AnimatePresence>
          {!open && status === 'ready' && !shown.length ? (
            <div
              className="ptr-tm-state ptr-pp-none"
              style={{ insetInlineStart: g.size + 34 }}
            >
              <h2>
                {!people.length
                  ? t.emptyTitle
                  : tab === 'waiting' && !q
                    ? t.noneWaiting
                    : t.none}
              </h2>
              <p>
                {!people.length
                  ? t.emptyHelp
                  : tab === 'waiting' && !q
                    ? ''
                    : t.noneHelp}
              </p>
              {people.length ? (
                <button
                  type="button"
                  className="ptr-tm-btn"
                  onClick={() => {
                    setTab('all');
                    setQ('');
                    setWs(null);
                  }}
                >
                  {t.all}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        {!open && gone.length && tab === 'all' && !q && !ws ? (
          <Former figure={figure} />
        ) : null}
      </Reading>

      {status === 'loading' ? (
        <div className="ptr-pp-bones" aria-hidden>
          {Array.from({ length: 16 }, (_, i) => (
            <span key={i}>
              <span
                className="ptr-tm-bone"
                style={{ animationDelay: `${i * 60}ms` }}
              />
            </span>
          ))}
        </div>
      ) : null}
      {picker ? (
        <Pop
          anchor={picker}
          onClose={() => {
            setPicker(null);
            setSeek('');
          }}
          label={t.chooseWs}
        >
          <ul className="ptr-pp-pick">
            <li>
              <button
                type="button"
                data-on={!ws || undefined}
                onClick={() => {
                  setWs(null);
                  setPicker(null);
                }}
              >
                <span className="ptr-pp-stack" aria-hidden>
                  {workspaces.slice(0, 3).map((w) => (
                    <WsTile key={w.id} ws={w} small />
                  ))}
                </span>
                {t.everywhere}
                <i>{people.length}</i>
              </button>
            </li>
            {workspaces.length > 8 ? (
              <li className="ptr-pp-seek">
                <Find value={seek} onChange={setSeek} hint={t.findWs} />
              </li>
            ) : null}
            {workspaces
              .filter((w) =>
                w.name.toLowerCase().includes(seek.trim().toLowerCase()),
              )
              .map((w) => (
                <li key={w.id}>
                  <button
                    type="button"
                    data-first={ws === w.id || undefined}
                    data-on={ws === w.id || undefined}
                    onClick={() => {
                      setWs(w.id);
                      setPicker(null);
                    }}
                  >
                    <WsTile ws={w} />
                    <bdi>{w.name}</bdi>
                    <i>
                      {
                        people.filter((p) =>
                          p.places.some((x) => x.ws === w.id),
                        ).length
                      }
                    </i>
                  </button>
                </li>
              ))}
          </ul>
        </Pop>
      ) : null}
      {asking ? (
        <Unsaved
          onLeave={() => {
            const f = asking;
            setAsking(null);
            f();
          }}
          onStay={() => setAsking(null)}
        />
      ) : null}
      <NoteBar />
    </main>
  );
}
const vars = (x: Record<string, string | number>) => x as CSSProperties;
/** Whoever is offered first looks straight at you. */
const FIRST: Partial<Figure> = { face: 'Smile', ground: 0 };
const partAt = (e: React.MouseEvent) =>
  (e.target as Element).closest?.('[data-part]')?.getAttribute('data-part') as
    Part | null | undefined;

/** They sink behind the frame while the button is held, and their frame goes with them at the end. Let go, and up they come, relieved. */
function sink(stage: HTMLElement | null, n: number) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const one of stage?.querySelectorAll<HTMLElement>(
    ':is(.ptr-pp-one[data-hero], .ptr-pp-mini[data-on])',
  ) ?? []) {
    const el = one.querySelector<HTMLElement>('.ptr-pk-duck');
    if (!el) continue;
    if (
      !n &&
      el.hasAttribute('data-held') &&
      !still &&
      !one.hasAttribute('data-gone')
    )
      el.animate(
        [
          { translate: '0 0' },
          { translate: '0 -3.4%', easing: 'ease-in-out' },
          { translate: '0 0' },
        ],
        { duration: 460, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    one.toggleAttribute('data-sinks', n > 0);
    el.toggleAttribute('data-held', n > 0);
    if (n) {
      el.style.setProperty('--pp-off', String(n * 0.86));
      one.style.setProperty('--out', String(Math.max(0, (n - 0.58) / 0.42)));
    } else {
      el.style.removeProperty('--pp-off');
      one.style.removeProperty('--out');
    }
  }
}

/**
 * What keeps them alive without ever asking for attention: whoever is pointed at looks back, the person in front follows what you
 * are doing, and now and then one of them blinks. Nothing runs while the page is hidden or motion is reduced.
 */
function useLife(
  stage: React.RefObject<HTMLDivElement | null>,
  open: string | null,
  rtl: boolean,
  on: boolean,
) {
  useEffect(() => {
    const root = stage.current;
    if (!root || !on || matchMedia('(prefers-reduced-motion: reduce)').matches)
      return;
    let busy = 0,
      frame = 0,
      until = 0;
    /* Whatever the person in front does, their small portrait on the bar does too. */
    const twin = (pk: HTMLElement) =>
      pk.closest('[data-hero]')
        ? root.querySelector<HTMLElement>('.ptr-pp-mini[data-on] .ptr-pk')
        : null;
    const aim = (pk: HTMLElement | null, x: number, y: number) => {
      if (!pk) return;
      for (const el of [pk, twin(pk)]) {
        el?.style.setProperty('--gx', (rtl ? -x : x).toFixed(2));
        el?.style.setProperty('--gy', y.toFixed(2));
      }
    };
    const at = (
      pk: HTMLElement | null,
      x: number,
      y: number,
      reach: number,
    ) => {
      if (!pk) return;
      const b = pk.getBoundingClientRect(),
        cx = b.left + b.width * (rtl ? 0.44 : 0.56),
        cy = b.top + b.height * 0.42,
        k = (v: number) => Math.max(-1, Math.min(1, v));
      aim(pk, k((x - cx) / reach), k((y - cy) / reach));
    };
    const front = () =>
      root.querySelector<HTMLElement>('.ptr-pp-one[data-hero] .ptr-pk');
    let last: HTMLElement | null = null;
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const pk =
          (e.target as Element)
            .closest?.<HTMLElement>('.ptr-pp-one, .ptr-pk-meet')
            ?.querySelector<HTMLElement>('.ptr-pk') ?? null;
        if (last && last !== pk) aim(last, 0, 0);
        last = pk && !pk.closest('[data-hero]') ? pk : null;
        if (last) at(last, e.clientX, e.clientY, last.offsetWidth * 0.7);
        if (open && performance.now() > until)
          at(front(), e.clientX, e.clientY, 420);
      });
    };
    /* Writing: they read along. */
    const read = (e: Event) => {
      const el = e.target as HTMLElement;
      if (!open || !el.closest?.('.ptr-pp-beside')) return;
      const b = el.getBoundingClientRect(),
        n =
          el instanceof HTMLInputElement
            ? Math.min(b.width - 10, 14 + el.value.length * 11)
            : b.width / 2;
      until = performance.now() + 900;
      at(
        front(),
        getComputedStyle(el).direction === 'rtl' ? b.right - n : b.left + n,
        b.top + b.height / 2,
        420,
      );
    };
    const glance = (e: Event) => {
      const { x, y, ms } = (
          e as CustomEvent<{ x: number; y: number; ms: number }>
        ).detail,
        pk = e.target as HTMLElement;
      until = performance.now() + ms;
      aim(pk, x, y);
      setTimeout(() => aim(pk, 0, 0), ms);
    };
    const nod = () =>
      front()
        ?.querySelector('.ptr-pk-top')
        ?.animate(
          [
            { translate: '0 0' },
            { translate: '0 17px', offset: 0.36 },
            { translate: '0 -3px', offset: 0.72 },
            { translate: '0 0' },
          ],
          { duration: 520, easing: 'ease-in-out' },
        );
    const blink = () => {
      busy = window.setTimeout(blink, 2600 + Math.random() * 3600);
      if (document.hidden) return;
      const list = [
        ...root.querySelectorAll<HTMLElement>(
          '.ptr-pp-one:not([data-away], [data-far]) .ptr-pk:not([data-asleep], [data-tone="flat"])',
        ),
      ].filter((x) => {
        const b = x.getBoundingClientRect();
        return b.bottom > 0 && b.top < innerHeight;
      });
      const pk =
        Math.random() < 0.6
          ? (front() ?? list[Math.floor(Math.random() * list.length)])
          : list[Math.floor(Math.random() * list.length)];
      if (!pk || pk.dataset.asleep) return;
      const both = [pk, twin(pk)].filter((x) => !!x);
      for (const x of both) x.dataset.blink = '';
      setTimeout(() => {
        for (const x of both) delete x.dataset.blink;
      }, 210);
    };
    busy = window.setTimeout(blink, 2400);
    window.addEventListener('pointermove', move, { passive: true });
    root.addEventListener('focusin', read);
    root.addEventListener('input', read);
    root.addEventListener('pp-glance', glance);
    root.addEventListener('pp-nod', nod);
    return () => {
      clearTimeout(busy);
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      root.removeEventListener('focusin', read);
      root.removeEventListener('input', read);
      root.removeEventListener('pp-glance', glance);
      root.removeEventListener('pp-nod', nod);
    };
  }, [stage, open, rtl, on]);
}

/** On the bar a name appears only when asked for. It keeps its own state, so pointing at people never redraws the page. */
function Tip({
  stage,
  nameOf,
}: {
  stage: React.RefObject<HTMLDivElement | null>;
  nameOf: (id: string) => { x: number; says: string } | null;
}) {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const root = stage.current;
    if (!root) return;
    const over = (e: Event) => {
      const el = (e.target as Element).closest?.<HTMLElement>('.ptr-pp-one');
      setId(
        e.type === 'focusin' && !(e.target as Element).matches(':focus-visible')
          ? null
          : (el?.dataset.id ?? null),
      );
    };
    const out = () => setId(null);
    root.addEventListener('pointerover', over);
    root.addEventListener('pointerleave', out);
    root.addEventListener('focusin', over);
    root.addEventListener('focusout', out);
    return () => {
      root.removeEventListener('pointerover', over);
      root.removeEventListener('pointerleave', out);
      root.removeEventListener('focusin', over);
      root.removeEventListener('focusout', out);
    };
  }, [stage]);
  const at = id ? nameOf(id) : null;
  return at ? (
    <span
      className="ptr-pp-tip"
      aria-hidden
      style={{ transform: `translateX(${at.x}px)` }}
    >
      <span>
        <bdi>{at.says}</bdi>
      </span>
    </span>
  ) : null;
}

const Envelope = () => (
  <svg viewBox="0 0 48 34" aria-hidden>
    <path d="M6 1.500h36a4.500 4.500 0 0 1 4.500 4.500v22a4.500 4.500 0 0 1-4.500 4.500H6A4.500 4.500 0 0 1 1.500 28V6A4.500 4.500 0 0 1 6 1.500z" />
    <path d="M4 5l16.500 13.500a5.500 5.500 0 0 0 7 0L44 5" />
  </svg>
);

/** The first word, when it says enough by itself. */
export const useShort = () => {
  const { workspaces } = useTeam();
  return (name: string) => {
    const [w = ''] = name.split(/\s+/);
    return workspaces.filter((x) => x.name.startsWith(w)).length === 1 &&
      w.length > 3
      ? w
      : name;
  };
};

type OneProps = {
  p: Person;
  f: Figure;
  grounds: Grounds;
  flags: Record<string, unknown>;
  style: CSSProperties;
  hero: boolean;
  /** The one workspace being looked at. */ at: string | null;
  got: number;
  post: number;
  held: boolean;
  born: boolean;
  live: boolean;
  onOpen: (e: React.MouseEvent) => void;
  onSent: () => void;
};
function One({
  p,
  f,
  grounds,
  flags,
  style,
  hero,
  at,
  got,
  post,
  held,
  born,
  live,
  onOpen,
  onSent,
}: OneProps) {
  const { t, locale, now, wsOf, send, waitFor, points } = useTeam();
  const m = moreFor(locale),
    short = useShort();
  const st = held ? 'ended' : standing(p, now);
  const [sending, setSending] = useState(false);
  const near = () => {
    if (p.role !== 'owner' && !p.invite) points.load(p.id);
  };
  const here = at ? p.places.find((x) => x.ws === at) : undefined,
    first = p.places[0];
  const state =
    st === 'waiting'
      ? put(t.mins, { n: minutesLeft(p, now) })
      : st === 'ended' && !p.invite?.times
        ? m.noLink
        : st === 'ended'
          ? put(t.ended, { ago: agoText(p.invite?.sentAt ?? now, locale, now) })
          : '';
  /* What is read out begins with the words that are seen, so a voice can press them. */
  const seen =
    st === 'waiting'
      ? put(m.minLeft, { n: minutesLeft(p, now) })
      : st === 'ended'
        ? p.invite?.times
          ? t.endedShort
          : m.noLink
        : !first && !here
          ? t.nowhere
          : [
              t[p.role],
              here
                ? p.role === 'coach'
                  ? count(locale, here.clients, 'client')
                  : ''
                : first
                  ? `${short(wsOf(first.ws).name)}${p.places.length > 1 ? ` +${p.places.length - 1}` : ''}`
                  : '',
            ]
              .filter(Boolean)
              .join(' ');
  const says = [
    seen,
    st === 'in' ? '' : t[p.role],
    state,
    ...p.places.map((x) => wsOf(x.ws).name),
    p.role === 'coach' && st === 'in'
      ? count(locale, clientsOf(p), 'client')
      : '',
  ]
    .filter(Boolean)
    .join(', ');
  const left = p.invite
    ? born
      ? 0.0001
      : held || st === 'ended'
        ? 0
        : Math.max(0, 1 - (now - p.invite.sentAt) / (LINK_MINUTES * 60_000))
    : undefined;
  return (
    <li
      className="ptr-pp-one"
      data-id={p.id}
      {...flags}
      inert={
        flags['data-away'] || flags['data-far'] || flags['data-gone']
          ? true
          : undefined
      }
      style={style}
    >
      <button
        type="button"
        className="ptr-pp-hit"
        aria-expanded={hero}
        aria-label={`${p.name}, ${says}`}
        tabIndex={hero ? -1 : undefined}
        onClick={onOpen}
        onPointerEnter={near}
        onPointerDown={near}
        onFocus={near}
      >
        <Peep
          f={f}
          tone={p.invite ? 'line' : 'full'}
          grounds={grounds}
          asleep={!!p.invite && st === 'ended'}
          left={left}
          born={born}
          live={live}
        >
          {post ? (
            <span key={post} className="ptr-pk-hold">
              <span className="ptr-pk-post">
                <Envelope />
              </span>
            </span>
          ) : null}
        </Peep>
        <span className="ptr-pp-says">
          <b dir="auto">{p.name}</b>
          {st === 'waiting' ? (
            <span data-soon>{put(m.minLeft, { n: minutesLeft(p, now) })}</span>
          ) : st === 'ended' ? (
            <span data-late>{p.invite?.times ? t.endedShort : m.noLink}</span>
          ) : !first && !here ? (
            <span>{t.nowhere}</span>
          ) : (
            <span>
              {t[p.role]}
              {here ? (
                p.role === 'coach' ? (
                  <>
                    <i />
                    {count(locale, here.clients, 'client')}
                  </>
                ) : null
              ) : first ? (
                <>
                  <i />
                  <bdi title={p.places.map((x) => wsOf(x.ws).name).join(', ')}>
                    {short(wsOf(first.ws).name)}
                  </bdi>
                  {p.places.length > 1 ? (
                    <span dir="ltr">+{p.places.length - 1}</span>
                  ) : null}
                </>
              ) : null}
            </span>
          )}
        </span>
        {got ? (
          <span className="ptr-pp-more" dir="ltr">
            +{got}
          </span>
        ) : null}
      </button>
      {st === 'ended' && !hero && !post ? (
        <button
          type="button"
          className="ptr-pp-quick"
          data-busy={sending || undefined}
          aria-label={`${t.send}: ${p.name}`}
          title={t.send}
          onClick={() => {
            if (waitFor(p.id) || sending) return;
            setSending(true);
            void send([p.id]).then((ok) => {
              setSending(false);
              if (ok) onSent();
            });
          }}
        >
          <Mail size={16} aria-hidden />
        </button>
      ) : null}
    </li>
  );
}

/** Whoever left stands without a face and without a colour, out of the way until asked for. */
function Former({ figure }: { figure: (id: string) => Figure }) {
  const { gone, t, locale, now } = useTeam();
  const m = moreFor(locale);
  const [open, setOpen] = useState(false);
  return (
    <section className="ptr-pp-former">
      <button
        type="button"
        className="ptr-tm-btn"
        data-quiet
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="ptr-pp-former-few" aria-hidden>
          {gone.slice(0, 3).map((x) => (
            <Peep key={x.id} f={figure(x.id)} tone="flat" />
          ))}
        </span>
        {put(m.former, { n: gone.length })}
        <ChevronRight size={15} className="ptr-pp-turn" aria-hidden />
      </button>
      <div
        className="ptr-pp-fold"
        data-open={open || undefined}
        inert={open ? undefined : true}
      >
        <ul>
          {gone.map((x, i) => (
            <li key={x.id} style={{ '--n': i } as CSSProperties}>
              <Peep f={figure(x.id)} tone="flat" />
              <b>
                <bdi>{x.name}</bdi>
              </b>
              <span>{t[x.role]}</span>
              <span>{dateText(x.removed, locale, now)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Unsaved({
  onLeave,
  onStay,
}: {
  onLeave: () => void;
  onStay: () => void;
}) {
  const { t } = useTeam();
  const box = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    box.current?.showModal();
  }, []);
  return (
    <dialog
      ref={box}
      className="ptr-pp-ask"
      onCancel={(e) => {
        e.preventDefault();
        onStay();
      }}
    >
      <h2>{t.leaveUnsaved}</h2>
      <div>
        <button type="button" className="ptr-tm-btn" onClick={onStay}>
          {t.stay}
        </button>
        <button
          type="button"
          className="ptr-tm-btn"
          data-main
          onClick={onLeave}
        >
          {t.leave}
        </button>
      </div>
    </dialog>
  );
}
