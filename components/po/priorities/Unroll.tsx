'use client';

/**
 * The bar opens into its own decision. The card is laid out once, at its final size and in its final place, and a window
 * over it goes from the bar's box to the card's. The bar's own words travel to the heading. Nothing is measured or laid
 * out while it moves, and the bar underneath changes places with the card in the same frame.
 */
import { Check, ChevronDown, ChevronUp, X } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from 'react';
import { useParts } from './parts';
import { usePriorities } from './context';
import type { Item } from './model';
import type { Look } from './plan';
import { useLine } from './use';
import { fadeIn, mix, Mover, part, useScrollKeys } from './glide';

const EDGE = 16;
const ROW = 40;
/* Spring response in seconds. Leaving is quicker than arriving. */
const OPEN = 0.4;
const CLOSE = 0.25;
const MOVE = 0.36;
const WIDTH: Partial<Record<Item['kind'], number>> = {
  capacity: 560,
  smaller: 520,
  fx_pending: 520,
  release: 480,
  payroll: 660,
  ending: 560,
  swap: 560,
};

/** The window: its top on screen, both sides on screen, its height, its corners, and how far open it is. */
type Window = {
  y: number;
  l: number;
  r: number;
  h: number;
  a: number;
  b: number;
  o: number;
};
type Trip = { x: number; y: number; s: number; same: boolean };
const NONE: Trip = { x: 0, y: 0, s: 1, same: false };

const flips = (panel: HTMLElement) => {
  const tops = new Map<HTMLElement, number>();
  for (const el of panel.querySelectorAll<HTMLElement>('[data-flip]')) {
    if (!el.offsetParent) continue;
    let y = 0;
    for (
      let p: HTMLElement | null = el;
      p && p !== panel;
      p = p.offsetParent as HTMLElement | null
    )
      y += p.offsetTop;
    tops.set(el, y);
  }
  return tops;
};

/** Where a word rests inside the card: its sides on screen, its middle from the card's top. Any movement is left out. */
function resting(z: HTMLElement, host: HTMLElement, base: DOMRect) {
  const el = z.parentElement!;
  if (!el.getAnimations().length) {
    const was = el.style.transform;
    el.style.transform = 'none';
    const q = z.getBoundingClientRect();
    el.style.transform = was;
    return { x: q.left, w: q.width, y: q.top - base.top + q.height / 2 };
  }
  let x = base.left;
  let y = z.offsetHeight / 2;
  for (
    let p: HTMLElement | null = z;
    p && p !== host;
    p = p.offsetParent as HTMLElement | null
  ) {
    x += p.offsetLeft;
    y += p.offsetTop;
  }
  return { x, w: z.offsetWidth, y };
}

export function Unroll({
  item,
  origin,
  reveal,
  past,
  edge,
  tile,
  place,
  label,
  wait,
  done,
  closing,
  onClose,
  onClosed,
  onStep,
  onAim,
  first,
  last,
  there,
  children,
}: {
  item: Item;
  /** Where it came from, looked up each time because the board may have moved. */
  origin: (key: string) => HTMLElement | null;
  /** Brings that bar on screen first, when it is not. */
  reveal: (key: string) => void;
  /** Width of the past in pixels: the heading is cut from the same cloth as the bars. */
  past: number;
  /** Where "now" is on screen. */
  edge: () => number;
  tile: ReactNode;
  place: ReactNode;
  label: string;
  wait: string;
  /** What was just finished, once it is. */
  done: string | null;
  closing: boolean;
  onClose: () => void;
  onClosed: () => void;
  onStep: (by: 1 | -1) => void;
  /** Pressed on the board while this was still leaving: whatever is there may open at once. */
  onAim: (x: number, y: number) => void;
  first: boolean;
  last: boolean;
  /** The reader comes back to it: it is simply there, as they left it. */
  there?: boolean;
  children: ReactNode;
}) {
  const { t } = useLine();
  const { shell } = useParts();
  const look = usePriorities().plan.look(item);
  const rtl = shell.dir === 'rtl';
  const still = !!useReducedMotion();
  const atOnce = useRef(there);
  const dialog = useRef<HTMLDialogElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const skin = useRef<HTMLDivElement>(null);
  const cloth = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const waits = useRef<HTMLSpanElement>(null);
  const head = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const ghosts = useRef<HTMLDivElement>(null);
  const mover = useRef<Mover<Window> | null>(null);
  const trips = useRef({ title: NONE, wait: NONE });
  const box = useRef({ left: 0, right: 0, height: 0, wide: 1, tall: 1 });
  /** Words that stand beside their bar stay on the board and only fade. */
  const beside = useRef<HTMLElement | null>(null);
  const lifted = useRef<HTMLElement | null>(null);
  const shown = useRef<string | null>(null);
  const tops = useRef(new Map<HTMLElement, number>());
  const closed = useRef(onClosed);
  useEffect(() => {
    closed.current = onClosed;
  });
  useScrollKeys(dialog);

  const parts = useCallback(() => {
    const b = box.current;
    const { title: head, wait: side } = trips.current;
    const rise = (o: number, a: number, z: number) => part(o, a, z);
    const extra = (s: Window) => ({ opacity: rise(s.o, 0.35, 0.85) });
    const travel = (p: Trip) => (s: Window) => ({
      transform: `translate(${p.x * (1 - s.o)}px, ${p.y * (1 - s.o)}px) scale(${mix(p.s, 1, s.o)})`,
      opacity: p.same ? 1 : rise(s.o, 0.25, 0.75),
    });
    return [
      {
        el: host.current,
        look: (s: Window) => ({
          transform: `translateY(${s.y}px)`,
          clipPath: `inset(0px ${b.right - s.r}px ${Math.max(0, b.height - s.h)}px ${s.l - b.left}px round ${s.a}px ${s.b}px ${s.b}px ${s.a}px)`,
        }),
      },
      {
        el: shade.current,
        look: (s: Window) => ({
          /* The shadow keeps the window's own size, or it would show round the card before the card gets there. */
          transform: `translate(${s.l}px, ${s.y}px) scale(${(s.r - s.l) / b.wide}, ${s.h / b.tall})`,
          opacity: rise(s.o, 0.45, 1),
        }),
      },
      { el: veil.current, look: (s: Window) => ({ opacity: rise(s.o, 0, 1) }) },
      {
        el: beside.current,
        look: (s: Window) => ({ opacity: 1 - rise(s.o, 0, 0.3) }),
      },
      { el: title.current, look: travel(head) },
      { el: waits.current, look: travel(side) },
      ...[...(panel.current?.querySelectorAll('[data-extra]') ?? [])].map(
        (el) => ({ el, look: extra }),
      ),
      {
        el: body.current,
        look: (s: Window) => ({ opacity: rise(s.o, 0.12, 0.7) }),
      },
      {
        el: ghosts.current?.querySelector('[data-bar]'),
        look: (s: Window) => ({ opacity: 1 - rise(s.o, 0, 0.32) }),
      },
    ];
  }, []);

  /** Lays the card out for good and says where the window goes. Every read happens here, before anything moves. */
  const settle = useCallback(
    (key: string, kind: Item['kind'], gone = false) => {
      const from = origin(key);
      const h = host.current!;
      const p = panel.current!;
      const now = edge();
      const r = from?.getBoundingClientRect();
      const wide = Math.min(WIDTH[kind] ?? 600, innerWidth - EDGE * 2);
      const right = Math.min(Math.max(now, EDGE + wide), innerWidth - EDGE);
      const left = right - wide;
      const bar =
        r && !gone
          ? { l: r.left, r: r.right, y: r.top, h: r.height }
          : {
              l: now - 1,
              r: now,
              y: r ? r.top + (r.height - ROW) / 2 : innerHeight / 2,
              h: ROW,
            };
      const b = {
        left: Math.min(left, bar.l),
        right: Math.max(right, bar.r),
        height: 0,
        wide,
        tall: 1,
      };
      h.style.left = `${b.left}px`;
      h.style.width = `${b.right - b.left}px`;
      p.style.marginLeft = `${left - b.left}px`;
      p.style.width = `${wide}px`;
      p.style.maxHeight = `${innerHeight - EDGE * 2}px`;
      cloth.current!.style.right = `${b.right - now}px`;
      skin.current!.style.height = `${head.current!.offsetHeight}px`;
      const tall = p.offsetHeight;
      b.tall = tall;
      b.height = Math.max(tall, bar.h);
      h.style.height = `${b.height}px`;
      const sh = shade.current!;
      sh.style.width = `${wide}px`;
      sh.style.height = `${tall}px`;
      box.current = b;
      tops.current = flips(p);
      const open: Window = {
        y: Math.max(EDGE, Math.min(bar.y, innerHeight - EDGE - tall)),
        l: left,
        r: right,
        h: tall,
        a: 20,
        b: 20,
        o: 1,
      };
      const round = from ? getComputedStyle(from) : null;
      const shut: Window = {
        y: bar.y,
        l: bar.l,
        r: bar.r,
        h: bar.h,
        a: round
          ? Math.min(bar.h / 2, parseFloat(round.borderTopLeftRadius) || 0)
          : 12,
        b: round
          ? Math.min(bar.h / 2, parseFloat(round.borderTopRightRadius) || 0)
          : 3,
        o: 0,
      };
      /* The bar's words and the heading's are the same words. Where they are now, and where they are going. */
      const base = h.getBoundingClientRect();
      const row = from?.closest<HTMLElement>('[data-key]');
      const out = row?.querySelector<HTMLElement>(':scope > .ln-say') ?? null;
      beside.current = gone ? null : out;
      const trip = (a: Element | null | undefined, z: Element | null): Trip => {
        if (!a || !z || gone || out || a.textContent !== z.textContent)
          return NONE;
        const A = a.getBoundingClientRect();
        /* A title on two lines cannot be the same words on one. */
        if (
          (z as HTMLElement).offsetHeight >
          parseFloat(getComputedStyle(z).lineHeight) * 1.5
        )
          return NONE;
        const Z = resting(z as HTMLElement, h, base);
        return {
          x: (rtl ? A.right : A.left) - (rtl ? Z.x + Z.w : Z.x),
          y: A.top + A.height / 2 - bar.y - Z.y,
          s:
            parseFloat(getComputedStyle(a).fontSize) /
            parseFloat(getComputedStyle(z).fontSize),
          same: true,
        };
      };
      trips.current = {
        title: trip(
          row?.querySelector('[data-label]'),
          title.current!.querySelector('bdi'),
        ),
        wait: trip(
          row?.querySelector('.ln-wait'),
          waits.current!.querySelector('bdi'),
        ),
      };
      /* A copy of the bar lies on top at first, so its layers fade instead of vanishing. */
      ghosts.current!.replaceChildren();
      if (from && !gone && bar.r - bar.l > 2) {
        const copy = from.cloneNode(true) as HTMLElement;
        copy.setAttribute('data-bar', '');
        copy.style.cssText += `;position:absolute;margin:0;top:0;left:${bar.l - b.left}px;width:${bar.r - bar.l}px;clip-path:none`;
        if (trips.current.title.same)
          copy
            .querySelectorAll<HTMLElement>('[data-label], .ln-wait')
            .forEach((x) => (x.style.visibility = 'hidden'));
        ghosts.current!.append(copy);
      }
      return { open, shut };
    },
    [origin, edge, rtl],
  );
  const lift = useCallback((el: HTMLElement | null) => {
    lifted.current?.removeAttribute('data-lifted');
    lifted.current
      ?.querySelector<HTMLElement>(':scope > .ln-say')
      ?.style.removeProperty('opacity');
    lifted.current = el;
    el?.setAttribute('data-lifted', '');
  }, []);

  /* Open, or move on to the neighbour while open. */
  useLayoutEffect(() => {
    const d = dialog.current!;
    if (shown.current === item.key && d.open) return;
    const step = d.open && shown.current !== null;
    if (!d.open) d.showModal();
    shown.current = item.key;
    /* The first focus never scrolls anything. */
    title.current?.focus({ preventScroll: true });
    reveal(item.key);
    const { open, shut } = settle(item.key, item.kind);
    lift(origin(item.key)?.closest<HTMLElement>('[data-key]') ?? null);
    mover.current ??= new Mover<Window>(shut, ['y', 'l', 'r', 'h']);
    if (still || (atOnce.current && !step)) mover.current.jump(open, parts());
    else {
      /* A pointer that only happens to be in the way chooses nothing. */
      const d = dialog.current!;
      d.dataset.moving = '';
      void mover.current
        .go(open, step ? MOVE : OPEN, parts())
        .then((arrived) => arrived && delete d.dataset.moving);
      /* One set of words at a time, on a surface that stays: the old ones are gone before the new ones come.
         Asked for last, so it is on top of what the movement itself says about them. */
      if (step)
        for (const words of [
          ...head.current!.children,
          ...[...panel.current!.children].slice(1),
        ])
          words.animate(
            { opacity: [0, 0, 1] },
            { duration: 200, easing: 'ease-out' },
          );
    }
  }, [item.key, item.kind, settle, lift, origin, reveal, parts, still]);
  useEffect(
    () => () => {
      mover.current?.end();
      mover.current = null;
      shown.current = null;
      lift(null);
    },
    [lift],
  );

  /* It grows and shrinks with what it holds. What stays inside glides to its new place. */
  useEffect(() => {
    const p = panel.current!;
    const m = mover.current;
    const seen = new ResizeObserver(() => {
      if (!m || m.target.o < 1 || !p.offsetHeight) return;
      const tall = p.offsetHeight;
      const old = tops.current;
      const next = flips(p);
      tops.current = next;
      const dy = (el: HTMLElement) => {
        const was = old.get(el);
        return was === undefined ? null : was - next.get(el)!;
      };
      if (!still)
        for (const el of next.keys()) {
          const d = dy(el);
          if (d === null) {
            if (old.size) fadeIn(el);
            continue;
          }
          const up = el.parentElement?.closest<HTMLElement>('[data-flip]');
          const own = d - ((up && next.has(up) && dy(up)) || 0);
          if (Math.abs(own) < 1) continue;
          void new Mover({ d: own }, ['d']).go({ d: 0 }, MOVE, [
            { el, look: (s) => ({ transform: `translateY(${s.d}px)` }) },
          ]);
        }
      if (Math.abs(tall - m.target.h) < 1) return;
      const had = m.now();
      const b = box.current;
      /* While it shrinks, the window still shows the old height for a moment, so the cloth under it has to reach. */
      b.tall = tall;
      b.height = Math.max(tall, had.h);
      host.current!.style.height = `${b.height}px`;
      shade.current!.style.height = `${tall}px`;
      const to = {
        ...m.target,
        h: tall,
        y: Math.max(EDGE, Math.min(m.target.y, innerHeight - EDGE - tall)),
      };
      if (still) m.jump(to, parts());
      else void m.go(to, MOVE, parts());
    });
    seen.observe(p);
    for (const x of p.querySelectorAll('.ln-scroll, .ln-scroll-in, .ln-commit'))
      seen.observe(x);
    const again = () => {
      if (!shown.current || !m || m.target.o < 1) return;
      m.jump(settle(shown.current, item.kind).open, parts());
    };
    window.addEventListener('resize', again);
    return () => {
      seen.disconnect();
      window.removeEventListener('resize', again);
    };
  }, [item.key, item.kind, parts, settle, still]);

  useEffect(() => {
    if (!closing) return;
    const m = mover.current!;
    let live = true;
    const end = () => {
      if (!live) return;
      /* The bar is back and the card is gone in one and the same frame. */
      lift(null);
      shown.current = null;
      dialog.current?.close();
      closed.current();
    };
    if (still) {
      const f = dialog.current!.animate({ opacity: [1, 0] }, 120);
      f.onfinish = end;
      return () => {
        live = false;
        f.cancel();
      };
    }
    /* A finished decision has no bar to go back to: it folds into now. */
    const { shut } = settle(shown.current!, item.kind, !!done);
    void m.go(shut, CLOSE, parts()).then((arrived) => arrived && end());
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- closing starts once; what changes meanwhile is about to go
  }, [closing]);
  /* Asked for again while still closing: turn round from here. */
  const wasClosing = useRef(false);
  useEffect(() => {
    if (wasClosing.current && !closing && dialog.current?.open && !still)
      void mover.current!.go(
        settle(shown.current!, item.kind).open,
        OPEN,
        parts(),
      );
    wasClosing.current = closing;
  }, [closing, item.kind, settle, parts, still]);

  /** The one being left stays for a moment on top of the next. */
  const step = (by: 1 | -1) => {
    if (!still) {
      const copy = document.createElement('div');
      copy.className = 'ln-was';
      copy.inert = true;
      for (const el of [skin.current!, panel.current!]) {
        const c = el.cloneNode(true) as HTMLElement;
        c.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
        copy.append(c);
      }
      const h = host.current!;
      const scroll = h.querySelector('.ln-scroll')?.scrollTop ?? 0;
      copy.style.width = h.style.width;
      const at = parseFloat(h.style.left);
      requestAnimationFrame(() => {
        copy.style.left = `${at - box.current.left}px`;
      });
      h.append(copy);
      const s = copy.querySelector('.ln-scroll');
      if (s) s.scrollTop = scroll;
      copy.animate(
        { opacity: [1, 0] },
        { duration: 100, easing: 'ease-out', fill: 'forwards' },
      ).onfinish = () => copy.remove();
    }
    onStep(by);
  };

  return (
    <dialog
      ref={dialog}
      className="ln-dialog"
      data-there={there || undefined}
      aria-labelledby="ln-title"
      /* The browser lets a page keep a dialog open on Escape only once, so the key is answered before it gets there. */
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        onClose();
      }}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      /* Closed from outside (a system back gesture): there is nothing left to animate, only to tidy. */
      onClose={() => {
        if (!shown.current || dialog.current?.open) return;
        shown.current = null;
        lift(null);
        closed.current();
      }}
      onPointerDown={(e) => {
        if (panel.current?.contains(e.target as Node)) return;
        if (closing) onAim(e.clientX, e.clientY);
        else onClose();
      }}
    >
      <div ref={veil} className="ln-veil" />
      <div ref={shade} className="ln-shade" />
      <div
        ref={host}
        className="ln-surface"
        dir="ltr"
        data-look={look}
        style={{ '--past': `${past}px` } as React.CSSProperties}
      >
        <div
          ref={skin}
          className="ln-strip-skin ln-skin"
          data-look={look}
          data-scope-theme={bright(look) ? 'light' : undefined}
        >
          <i ref={cloth} className="ln-cloth" />
        </div>
        <div ref={ghosts} className="ln-ghosts" aria-hidden />
        <div
          ref={panel}
          className="ln-panel"
          dir={shell.dir}
          data-done={done ? true : undefined}
        >
          <header
            ref={head}
            className="ln-strip ln-skin"
            data-look={look}
            data-scope-theme={bright(look) ? 'light' : undefined}
          >
            <span className="ln-lead-tile" data-extra>
              {done ? (
                <span className="ln-done-tile">
                  <Check size={20} strokeWidth={3} aria-hidden />
                </span>
              ) : (
                tile
              )}
            </span>
            <span className="ln-strip-say">
              <h2 id="ln-title" ref={title} tabIndex={-1}>
                <bdi role={done ? 'status' : undefined}>{done ?? label}</bdi>
              </h2>
              <span className="ln-strip-sub" data-extra>
                {place}
              </span>
            </span>
            <span ref={waits} className="ln-strip-wait">
              <bdi>{done ? '' : wait}</bdi>
            </span>
            <span className="ln-tools" data-extra>
              <button
                type="button"
                aria-label={t.prev}
                data-hint={t.prev}
                disabled={first || !!done}
                onClick={() => step(-1)}
              >
                <ChevronUp size={18} aria-hidden />
              </button>
              <button
                type="button"
                aria-label={t.next}
                data-hint={t.next}
                disabled={last || !!done}
                onClick={() => step(1)}
              >
                <ChevronDown size={18} aria-hidden />
              </button>
              <button
                type="button"
                aria-label={t.close}
                data-hint={t.close}
                data-hint-key="Esc"
                onClick={onClose}
              >
                <X size={18} aria-hidden />
              </button>
            </span>
          </header>
          <div
            ref={body}
            key={item.key}
            className="ln-roll"
            inert={!!done || closing}
          >
            {children}
          </div>
        </div>
      </div>
    </dialog>
  );
}
/** Headings cut from the cloth carry light text in both themes. */
export const bright = (look: Look) => look === 'cloth' || look === 'other';
