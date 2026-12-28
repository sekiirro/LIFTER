'use client';

/**
 * One way to read any cut bar in the studio. Pointing at a part answers at once; clicking, tapping or Enter keeps the
 * answer open with a way on. There is a single bubble for the whole page, so going from one part to the next moves it
 * instead of blinking a new one. Only the part under the pointer is lit: never its row, never its neighbours.
 */
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
} from 'motion/react';
import Link from 'next/link';
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { num } from './copy';
import { more } from './more';
import { follow, travel } from './move';
import { Chev, css } from './parts';
import type { Status } from '../../../lib/platform-owner/workspace-studio-model';
import { useStudio } from './store';
import { Roll } from './ui';

export type Say = {
  status?: Status;
  n: number;
  name: string;
  line: string;
  why?: string;
  go?: { href: string; text: string };
};
type At = {
  bar: string;
  key: string;
  el: HTMLElement;
  say: Say;
  /** Where it is, when that is already known, so nothing has to be measured again. */
  rect?: DOMRect;
  /** Kept open on purpose, and by what. */
  pin: false | 'pointer' | 'key';
};
type Lit = { bar: string; key: string } | null;

function makeStore() {
  let at: At | null = null;
  let lit: Lit = null;
  let timer = 0;
  /* Closed with Escape while the pointer is still on it: it stays closed until the pointer has left. */
  let hush: string | null = null;
  const subs = new Set<() => void>();
  const tell = () => subs.forEach((f) => f());
  return {
    subscribe: (f: () => void) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
    at: () => at,
    hush: (bar: string | null) => {
      hush = bar;
    },
    hushed: (bar: string) => hush === bar,
    lit: () => lit,
    show(next: At) {
      window.clearTimeout(timer);
      if (at?.pin && !next.pin) return;
      if (
        at &&
        at.bar === next.bar &&
        at.key === next.key &&
        at.pin === next.pin
      )
        return;
      at = next;
      lit = { bar: next.bar, key: next.key };
      tell();
    },
    /** Lights a part from somewhere else on the page, without a bubble. */
    light(next: Lit) {
      if (at?.pin || (lit?.bar === next?.bar && lit?.key === next?.key)) return;
      lit = next;
      tell();
    },
    leave(now = false) {
      window.clearTimeout(timer);
      if (!at && !lit) return;
      if (at?.pin && !now) return;
      const end = () => {
        at = null;
        lit = null;
        tell();
      };
      /* A breath, so crossing a gap between two parts does not close and open it. */
      if (now) end();
      else timer = window.setTimeout(end, 70);
    },
  };
}
type Store = ReturnType<typeof makeStore>;
const Context = createContext<Store | null>(null);

export function Glances({ children }: { children: ReactNode }) {
  const [store] = useState(makeStore);
  return (
    <Context.Provider value={store}>
      {children}
      <Bubble />
    </Context.Provider>
  );
}
export function useGlance() {
  const store = useContext(Context);
  if (!store) throw new Error('Glance outside its page');
  return store;
}
/**
 * Lights the parts of one bar, wherever they are drawn inside this element. Painted straight onto them: a pointer
 * running along a bar must not make the page think again at every part.
 */
export function useLight(bar: string) {
  const store = useGlance();
  return useCallback(
    (root: HTMLElement | null) => {
      if (!root) return;
      let last: string | null = null;
      return store.subscribe(() => {
        const l = store.lit();
        const key = l?.bar === bar ? l.key : null;
        if (key === last) return;
        last = key;
        root
          .querySelectorAll<HTMLElement>('[data-status], [data-key]')
          .forEach((el) =>
            el.toggleAttribute(
              'data-on',
              key !== null && (el.dataset.key ?? el.dataset.status) === key,
            ),
          );
        root
          .querySelectorAll(`[data-bar='${bar}']`)
          .forEach((el) => el.toggleAttribute('data-lit', key !== null));
      });
    },
    [store, bar],
  );
}

/* -------------------------------------------------------------- bubble */

const WIDE = 248;
const EDGE = 12;
function Bubble() {
  const store = useGlance();
  const at = useSyncExternalStore(store.subscribe, store.at, () => null);
  const still = useReducedMotion();
  /* Its words stay while it leaves. */
  const [kept, setKept] = useState(at);
  if (at && at !== kept) setKept(at);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const shift = useMotionValue(0);
  const was = useRef(false);
  const go = useRef<HTMLAnchorElement>(null);
  const [below, setBelow] = useState(false);

  useLayoutEffect(() => {
    if (!at) {
      was.current = false;
      return;
    }
    const r = at.rect ?? at.el.getBoundingClientRect();
    const px = (r.left + r.right) / 2;
    const under = r.top < 190;
    const py = under ? r.bottom + 4 : r.top - 4;
    const half = WIDE / 2;
    const mid = Math.max(
      half + EDGE,
      Math.min(window.innerWidth - half - EDGE, px),
    );
    // eslint-disable-next-line react-hooks/set-state-in-effect -- where it fits is only known once measured
    setBelow(under);
    const moves = [
      [x, px],
      [y, py],
      [shift, mid - px],
    ] as const;
    const glide = was.current && !still;
    was.current = true;
    if (!glide) {
      for (const [v, to] of moves) v.jump(to);
      return;
    }
    const runs = moves.map(([v, to]) => animate(v, to, follow));
    return () => runs.forEach((run) => run.stop());
  }, [at, still, x, y, shift]);

  useEffect(() => {
    if (!at) return;
    const inside = () => Boolean(document.activeElement?.closest('.st-bubble'));
    /* Whoever was reading it goes back to the part it was about, whatever closed it. */
    const close = () => {
      if (inside()) at.el.focus({ preventScroll: true });
      store.leave(true);
    };
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' && !(e.key === 'Tab' && inside())) return;
      if (e.key === 'Tab') e.preventDefault();
      else store.hush(at.bar);
      close();
    };
    const down = (e: globalThis.PointerEvent) => {
      const t = e.target as Element;
      /* A press on the same bar is that bar's to answer. */
      if (
        at.pin &&
        !t.closest('.st-bubble') &&
        !at.el.parentElement?.contains(t)
      )
        close();
    };
    window.addEventListener('scroll', close, { capture: true, passive: true });
    window.addEventListener('resize', close);
    window.addEventListener('keydown', key);
    window.addEventListener('pointerdown', down);
    if (at.pin === 'key') go.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener('scroll', close, { capture: true });
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', key);
      window.removeEventListener('pointerdown', down);
    };
  }, [at, store]);

  const s = kept?.say;
  return (
    <motion.div
      className="st-bubble"
      style={{ x, y }}
      data-open={at ? '' : undefined}
      data-pin={at?.pin ? '' : undefined}
      data-below={below || undefined}
      data-status={s?.status}
      role={at?.pin ? 'dialog' : undefined}
      aria-label={at?.pin ? s?.name : undefined}
      aria-hidden={at?.pin ? undefined : true}
      inert={!at?.pin}
    >
      <i aria-hidden />
      <motion.div style={{ x: shift, inlineSize: WIDE }}>
        {s ? (
          <>
            <p>
              <b>
                <Roll>{num(s.n)}</Roll>
              </b>
              <span>{s.name}</span>
            </p>
            <small>{s.line}</small>
            <div className="st-bubble-more">
              <div>
                {s.why ? <p>{s.why}</p> : null}
                {s.go ? (
                  <Link ref={go} href={s.go.href} prefetch={false}>
                    <span>{s.go.text}</span>
                    <Chev />
                  </Link>
                ) : null}
              </div>
            </div>
          </>
        ) : null}
      </motion.div>
    </motion.div>
  );
}

/* ----------------------------------------------------------------- bar */

export type Part = { status: Status; n: number };
export const People = memo(function People({
  id,
  parts,
  label,
  say,
  share,
  className = '',
}: {
  id: string;
  parts: Part[];
  label: string;
  say: (p: Part) => Say;
  /** The whole workspace, not one coach: the same people on every section that draws them, so they travel between. */
  share?: boolean;
  className?: string;
}) {
  const store = useGlance();
  const box = useRef<HTMLDivElement>(null);
  /* Where the parts are, read once as the pointer arrives. */
  const spots = useRef<DOMRect[]>([]);
  const measure = () => {
    spots.current = [...box.current!.children].map((el) =>
      el.getBoundingClientRect(),
    );
  };
  const [stop, setStop] = useState(0);
  const show = useCallback(
    (i: number, pin: At['pin'], rect?: DOMRect) => {
      const el = box.current?.children[i] as HTMLElement | undefined;
      const p = parts[i];
      if (el && p)
        store.show({ bar: id, key: p.status, el, say: say(p), pin, rect });
    },
    [id, parts, say, store],
  );
  /* A part too thin to hit borrows a little from the wide ones beside it. */
  const find = (x: number, half: number) => {
    let best = -1;
    let near = Infinity;
    spots.current.forEach((r, i) => {
      const off = Math.abs(x - (r.left + r.right) / 2);
      const thin = r.width / 2 < half;
      const score = thin && off <= half ? off - 1e4 : off - r.width / 2;
      if (score < near) {
        near = score;
        best = i;
      }
    });
    return best;
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || store.hushed(id)) return;
    const i = find(e.clientX, 6);
    show(i, false, spots.current[i]);
  };
  const at = Math.min(stop, parts.length - 1);
  return (
    <div
      ref={box}
      className={`st-crowd ${className}`}
      role="group"
      aria-label={label}
      data-bar={id}
      onPointerEnter={(e) => {
        measure();
        move(e);
      }}
      onPointerMove={move}
      onPointerLeave={() => {
        store.hush(null);
        store.leave();
      }}
      onClick={(e) => {
        /* detail is 0 for Enter and Space: the part itself was pressed. */
        measure();
        const i = e.detail
          ? find(e.clientX, 14)
          : [...box.current!.children].indexOf(
              (e.target as Element).closest('button')!,
            );
        const now = store.at();
        const same = now?.pin && now.bar === id && now.key === parts[i]?.status;
        store.leave(true);
        /* Pressed again, it closes. */
        if (!same) show(i, e.detail ? 'pointer' : 'key');
      }}
      onKeyDown={(e: KeyboardEvent) => {
        const rtl = getComputedStyle(box.current!).direction === 'rtl';
        const by =
          e.key === (rtl ? 'ArrowLeft' : 'ArrowRight')
            ? 1
            : e.key === (rtl ? 'ArrowRight' : 'ArrowLeft')
              ? -1
              : e.key === 'Home'
                ? -parts.length
                : e.key === 'End'
                  ? parts.length
                  : 0;
        if (!by) return;
        e.preventDefault();
        const next = Math.max(0, Math.min(parts.length - 1, at + by));
        setStop(next);
        store.hush(null);
        (box.current!.children[next] as HTMLElement).focus();
      }}
    >
      {parts.map((p, i) => {
        const s = say(p);
        return (
          <motion.button
            key={p.status}
            type="button"
            layoutId={share ? `people-${p.status}` : undefined}
            /* It travels when another section draws it (another id). While it stays, there is nothing to measure. */
            layoutDependency={`${id}-${p.n}`}
            transition={{ layout: travel }}
            tabIndex={i === at ? 0 : -1}
            data-status={p.status}
            style={css({ '--n': p.n })}
            aria-label={`${s.name}: ${num(p.n)}. ${s.line}`}
            aria-haspopup="dialog"
            onFocus={(e) => {
              setStop(i);
              if (
                e.currentTarget.matches(':focus-visible') &&
                !store.hushed(id)
              )
                show(i, false);
            }}
            onBlur={() => store.leave()}
          />
        );
      })}
    </div>
  );
});

/** What a part of the workspace says about itself, the same everywhere. */
export function useSay() {
  const { t, locale, clients } = useStudio();
  return useMemo(() => {
    const m = more(locale);
    return {
      /** A share of everybody here. */
      all:
        (of: number) =>
        ({ status, n }: Part): Say => ({
          status,
          n,
          name: t.status[status],
          line: m.glance.all(m.share(n, of), of),
          why: t.statusWhy[status],
          go: {
            href: clients({ status }),
            text: status === 'pending' ? m.glance.review : m.glance.open(n),
          },
        }),
      /** A share of one coach's clients, or of the people nobody follows. */
      coach:
        (who: { id: string; name: string } | null, of: number) =>
        ({ status, n }: Part): Say => ({
          status,
          n,
          name: t.status[status],
          line: who
            ? m.glance.coach(m.share(n, of), of, who.name)
            : m.glance.alone(m.share(n, of), of),
          why: t.statusWhy[status],
          go: {
            href: clients({ status, coach: who?.id ?? 'none' }),
            text: m.glance.open(n),
          },
        }),
      /** A share of the seats in use. */
      seats:
        (of: number) =>
        ({ status, n }: Part): Say => ({
          status,
          n,
          name: t.status[status],
          line: m.glance.seats(m.share(n, of), of),
          why: t.statusWhy[status],
          go: { href: clients({ status }), text: m.glance.open(n) },
        }),
    };
  }, [t, locale, clients]);
}
