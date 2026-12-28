'use client';

/* The four apps, standing in one light. The open one faces you, the others turn away beside it and show a part of
   themselves, all in their own colours. The light reaches only the apps that get the update. Drag, swipe, press or use the keys: the hand decides
   how far, and it can be caught at any moment. Looking never changes who gets it. */
import {
  animate,
  useReducedMotion,
  type AnimationPlaybackControls,
} from 'motion/react';
import {
  startTransition,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { PORTALS, type Portal } from '../../../lib/platform-owner/releases';
import type { Lang } from '../../../lib/releases/model';
import {
  borrowLight,
  giveBack,
  SCENE,
  warmLight,
  type Light,
} from '../../releases/light/shader';
import { between, cut, EYE, lineUp, type Size } from './line-up';
import { useSize } from './ui';

export type StageHandle = {
  /** Sends the light from the open app into the ones that get it. */ journey: () => Promise<void>;
};
const AROUND = 40;
const four = <T,>(f: (i: number) => T) =>
  [f(0), f(1), f(2), f(3)] as [T, T, T, T];

export function Stage({
  view,
  onView,
  gets,
  lang,
  theme,
  height,
  closeUp,
  phones,
  app,
  label,
  name,
  part,
  beside,
  children,
  handle,
  held,
}: {
  view: Portal;
  onView: (p: Portal) => void;
  /** Which apps get it: where the light is. */
  gets: (p: Portal) => boolean;
  lang: Lang;
  theme: 'light' | 'dark';
  height: number;
  /** The open app is as large as it can be and the others only look in from the sides. */
  closeUp?: boolean;
  /** The apps shown as phone apps. */
  phones: (p: Portal) => boolean;
  app: (p: Portal, open: boolean, size: Size) => ReactNode;
  label: (p: Portal, open: boolean) => ReactNode;
  /** What the four of them are for: looking. */
  name: string;
  /** Where the shown part of a turned app begins: what makes it that app, or the update in it. */
  part?: (p: Portal) => number;
  /** Stands next to a name, for the page that may change who gets it. */
  beside?: (p: Portal) => ReactNode;
  children?: ReactNode;
  handle?: Ref<StageHandle>;
  /** Nothing can be pulled while words are being written. */
  held?: boolean;
}) {
  const reduced = useReducedMotion();
  const [ref, width] = useSize<HTMLDivElement>();
  const rtl = lang === 'ar';
  const small = width > 0 && width < 700;
  const open = PORTALS.indexOf(view);
  const phoneKey = PORTALS.map((p) => (phones(p) ? 1 : 0)).join('');
  const { sizes, lines } = useMemo(() => {
    const tall = height;
    const wide = Math.min(
      width * (closeUp ? 0.8 : small ? 0.8 : 0.6),
      tall * 1.78,
    );
    const sizes: Size[] = [...phoneKey].map((ph) =>
      ph === '1'
        ? {
            w: Math.min(
              Math.round(tall * 0.5),
              width - (small && !closeUp ? 84 : 96),
            ),
            h: tall,
          }
        : { w: Math.round(wide), h: tall },
    );
    const o = {
      margin: small ? 8 : 0,
      gap: small ? 14 : closeUp ? 20 : 26,
      peek: Boolean(closeUp),
      middle: small,
    };
    return {
      sizes,
      lines: width ? sizes.map((_, i) => lineUp(sizes, i, width, o)) : [],
    };
  }, [width, height, small, closeUp, phoneKey]);

  /* Painting ----------------------------------------------------------------------------------------- */
  const root = useRef<HTMLDivElement>(null);
  const hold = useCallback(
    (n: HTMLDivElement | null) => {
      root.current = n;
      ref(n);
    },
    [ref],
  );
  const at = useRef(open);
  const lit = useRef(four<number>((i) => (gets(PORTALS[i]!) ? 1 : 0)));
  const near = useRef(four<number>(() => 0));
  const wide = useRef(four<number>(() => 0));
  const starts0 = useRef(four<number>(() => 0));
  const amp = useRef(1);
  const roll = useRef(0);
  const light = useRef<Light | null>(null);
  const frame = useRef(0);
  const paint = useCallback(() => {
    frame.current = 0;
    const host = root.current;
    if (!host || !lines.length) return;
    const places = between(lines, sizes, at.current, width);
    // A name starts where its app starts; where the apps are close, the names keep out of each other's way.
    const starts = places.map((pl) => pl.from);
    const names = wide.current;
    for (let i = 1; i < 4; i++)
      starts[i] = Math.max(starts[i]!, starts[i - 1]! + names[i - 1]! + 8);
    for (let i = 3; i >= 0; i--)
      starts[i] = Math.max(
        0,
        Math.min(
          starts[i]!,
          (i === 3 ? width : starts[i + 1]! - 8) - names[i]!,
        ),
      );
    places.forEach((pl, i) => {
      const w = host.querySelector<HTMLElement>(`[data-app="${i}"]`);
      const fall = host.querySelector<HTMLElement>(`[data-fall="${i}"]`);
      const l = host.parentElement?.querySelector<HTMLElement>(
        `[data-label="${i}"]`,
      );
      const lean = near.current[i]!;
      const turn =
        Math.abs(pl.turn) < 1 ? pl.turn : pl.turn * (1 - 0.12 * lean);
      const away = Math.min(1, Math.abs(pl.turn) / 40);
      if (w) {
        const full = sizes[i]!.w;
        const off = cut(full, pl.w, starts0.current[i]!);
        const l0 = rtl ? off.to : off.from;
        const r0 = rtl ? off.from : off.to;
        const seen = rtl ? width - pl.left - pl.w : pl.left;
        const hinge = (rtl ? pl.side !== 1 : pl.side === 1) ? 0 : pl.w;
        const move = `translate3d(X,0,${(26 * lean * away).toFixed(1)}px) rotateY(${(rtl ? -turn : turn).toFixed(2)}deg)`;
        w.style.transformOrigin = `${(l0 + hinge).toFixed(1)}px 50%`;
        w.style.transform = move.replace('X', `${(seen - l0).toFixed(2)}px`);
        w.style.clipPath =
          l0 + r0 < 0.5
            ? 'none'
            : `inset(0 ${r0.toFixed(1)}px 0 ${l0.toFixed(1)}px round var(--round))`;
        w.style.zIndex = String(40 - Math.round(Math.abs(i - at.current) * 10));
        if (fall) {
          // Its shadow, as wide as what is shown of it.
          fall.style.transformOrigin = `${hinge ? '100%' : '0%'} 50%`;
          fall.style.transform = `${move.replace('X', `${(hinge ? seen + pl.w - full : seen).toFixed(2)}px`)} scaleX(${(pl.w / full).toFixed(4)})`;
        }
        w.style.setProperty('--away', (away * (1 - 0.6 * lean)).toFixed(3));
      }
      if (l && !closeUp) {
        l.style.transform = `translate3d(${(rtl ? width - starts[i]! : starts[i]!).toFixed(1)}px,0,0)`;
        l.style.setProperty(
          '--open',
          String(Math.max(0, 1 - Math.abs(i - at.current)).toFixed(3)),
        );
      }
    });
    const g = light.current;
    if (g) {
      const mid = four((i) => (places[i]!.from + places[i]!.to) / 2 / width);
      const here = mid.reduce(
        (s, m, i) => s + m * Math.max(0, 1 - Math.abs(i - at.current)),
        0,
      );
      // The light is a little wider than the line of apps, so it can stand around the first and the last one.
      const over = width / (width + 2 * AROUND);
      g.v.at = four((i) => 0.5 + ((rtl ? 1 - mid[i]! : mid[i]!) - 0.5) * over);
      g.v.reach = four(
        (i) =>
          (((places[i]!.to - places[i]!.from) / 2 / width) * 0.92 + 0.014) *
          over,
      );
      g.v.quiet = small
        ? [2, 3, 2, 3]
        : rtl
          ? [0.6, 1.3, 0.76, 1.3]
          : [-0.3, 0.4, 0.76, 1.3];
      g.v.on = four(
        (i) => lit.current[i]! * (Math.abs(i - at.current) < 1 ? 1.15 : 0.95),
      );
      g.v.core = [rtl ? 1 - (0.12 + here * 0.76) : 0.12 + here * 0.76, 0.5];
      g.v.tilt = (rtl ? -1 : 1) * SCENE.stage.tilt!;
      g.v.t = 3 + at.current * 1.7 + roll.current;
      g.v.amp = SCENE.stage.amp! * amp.current;
      g.draw();
    }
  }, [lines, sizes, width, rtl, closeUp, small]);
  const ask = useCallback(() => {
    if (!frame.current) frame.current = requestAnimationFrame(paint);
  }, [paint]);
  useLayoutEffect(() => {
    starts0.current = four((i) => part?.(PORTALS[i]!) ?? 0);
    paint();
  });
  /* Measured when something here changes its size, never while something else is being worked out. */
  useLayoutEffect(() => {
    const line = root.current;
    const all = line?.parentElement;
    if (!line || !all) return;
    const names = [...all.querySelectorAll<HTMLElement>('[data-label]')];
    const measure = () => {
      // The light stands around the apps, however tall the words above them are.
      all.style.setProperty('--cap', `${line.offsetTop}px`);
      all.style.setProperty(
        '--foot',
        `${all.offsetHeight - line.offsetTop - line.offsetHeight}px`,
      );
      for (const l of names)
        wide.current[Number(l.dataset.label)] = l.offsetWidth;
      paint();
    };
    measure();
    const ro = new ResizeObserver(measure);
    for (const el of [all, line, ...names]) ro.observe(el);
    return () => ro.disconnect();
  }, [paint]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  /* The light ------------------------------------------------------------------------------------------ */
  const lit0 = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  const latest = useRef(ask);
  useLayoutEffect(() => {
    latest.current = ask;
  }, [ask]);
  useEffect(() => {
    const box = lit0.current;
    if (!box || !width) return;
    const made = borrowLight(
      { ...SCENE.stage, light: theme === 'dark' ? 0 : 1 },
      box,
      0.42,
    );
    // Where it cannot be drawn, each app that gets the update has a light of its own.
    const never = () => box.setAttribute('data-none', '');
    if (!made) return never();
    let go: AnimationPlaybackControls | null = null;
    let forget: (() => void) | null = null;
    let warm = 0;
    made.onSize = () => {
      if (forget) return latest.current();
      light.current = made;
      // Drawn dark at first, so it can come up from there.
      made.v.amp = 0;
      forget = made.ready(() => {
        if (first.current && !reduced) {
          amp.current = 0;
          go = animate(0, 1, {
            duration: 1.2,
            ease: [0.23, 1, 0.32, 1],
            onUpdate: (k) => {
              amp.current = k;
              roll.current = (k - 1) * 3;
              latest.current();
            },
          });
        }
        first.current = false;
        latest.current();
        warm = window.setTimeout(() => warmLight(2), 600);
      }, never);
    };
    return () => {
      window.clearTimeout(warm);
      forget?.();
      go?.stop();
      giveBack(made);
      amp.current = 1;
      light.current = null;
    };
    // One canvas for as long as the page is there; the theme is a value in it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(width)]);
  useEffect(() => {
    if (!light.current) return;
    light.current.v.light = theme === 'dark' ? 0 : 1;
    latest.current();
  }, [theme]);
  const wants = PORTALS.map((p) => (gets(p) ? 1 : 0)).join('');
  const busy = useRef(false);
  useEffect(() => {
    if (busy.current) return;
    const from = [...lit.current];
    const to = [...wants].map(Number);
    if (from.every((v, i) => v === to[i])) return;
    const set = (k: number) => {
      lit.current = four((i) => from[i]! + (to[i]! - from[i]!) * k);
      latest.current();
    };
    if (reduced) return set(1);
    const go = animate(0, 1, {
      type: 'spring',
      duration: 0.8,
      bounce: 0,
      onUpdate: set,
    });
    return () => go.stop();
  }, [wants, reduced]);

  /* Going from one to another ----------------------------------------------------------------------------- */
  const hand = useRef<{
    x: number;
    y: number;
    id: number;
    from: number;
    live: boolean;
    last: number;
    lastAt: number;
    speed: number;
  } | null>(null);
  const move = useRef<AnimationPlaybackControls | null>(null);
  const goal = useRef(open);
  const glide = useCallback(
    (to: number, speed = 0) => {
      goal.current = to;
      move.current?.stop();
      if (reduced) {
        at.current = to;
        return latest.current();
      }
      move.current = animate(at.current, to, {
        type: 'spring',
        stiffness: 170,
        damping: 25,
        mass: 1,
        velocity: speed,
        restDelta: 0.0005,
        onUpdate: (v) => {
          at.current = v;
          latest.current();
        },
      });
    },
    [reduced],
  );
  useEffect(() => {
    if (!hand.current?.live && goal.current !== open) glide(open);
  }, [open, glide]);
  /** The apps move at once; what else follows from it is worked out in between, so the movement never waits. */
  const pick = useCallback(
    (to: number, speed = 0) => {
      glide(to, speed);
      startTransition(() => onView(PORTALS[to]!));
    },
    [glide, onView],
  );
  useEffect(() => () => move.current?.stop(), []);

  const pulled = useRef(false);
  const flow = rtl ? 1 : -1;
  // On a phone the apps go exactly with the finger.
  const reach =
    small && sizes[0] ? sizes[0].w + 14 : Math.max(220, width * 0.4);
  const down = (e: PointerEvent) => {
    pulled.current = false;
    const t = e.target as HTMLElement;
    if (
      e.button !== 0 ||
      t.closest(
        'input,select,textarea,video[controls],[contenteditable],[role="slider"]:not([data-draw]),[data-hold]',
      )
    )
      return;
    // On a picture that is being written, a hand draws the box around what changed.
    const draw = t.closest('[data-draw]');
    if (draw && (e.pointerType === 'mouse' || draw.closest('[data-on]')))
      return;
    // An update with several parts is pulled by its picture, or anywhere with a finger; all the rest pulls the apps.
    if (
      t.closest('[data-swipes]') &&
      (e.pointerType !== 'mouse' || t.closest('.ms-media')) &&
      !t.closest('[inert]')
    )
      return;
    hand.current = {
      x: e.clientX,
      y: e.clientY,
      id: e.pointerId,
      from: at.current,
      live: false,
      last: e.clientX,
      lastAt: performance.now(),
      speed: 0,
    };
  };
  const over = (e: PointerEvent) => {
    const h = hand.current;
    if (!h || h.id !== e.pointerId || held) return;
    const dx = e.clientX - h.x;
    if (!h.live) {
      if (Math.abs(dx) < 6) return;
      if (Math.abs(e.clientY - h.y) > Math.abs(dx) * 1.2)
        return void (hand.current = null);
      h.live = true;
      pulled.current = true;
      move.current?.stop();
      h.from = at.current;
      h.x = e.clientX;
      root.current?.setPointerCapture(e.pointerId);
      root.current?.setAttribute('data-pulling', '');
      return;
    }
    const now = performance.now();
    const v = ((e.clientX - h.last) / Math.max(1, now - h.lastAt)) * 1000;
    h.speed = h.speed * 0.6 + v * 0.4;
    h.last = e.clientX;
    h.lastAt = now;
    const raw = h.from + (flow * dx) / reach;
    const end = PORTALS.length - 1;
    at.current =
      raw < 0 ? raw * 0.25 : raw > end ? end + (raw - end) * 0.25 : raw;
    ask();
  };
  const up = (e: PointerEvent) => {
    const h = hand.current;
    hand.current = null;
    root.current?.removeAttribute('data-pulling');
    if (!h?.live) return;
    const speed =
      performance.now() - h.lastAt > 90 ? 0 : (flow * h.speed) / reach;
    const goal = at.current + speed * 0.22;
    const base = Math.round(h.from);
    const aim =
      Math.abs(speed) > 1.1 && Math.round(goal) === base
        ? base + Math.sign(speed)
        : Math.round(goal);
    // One throw goes to the next one; only a hand that really pulls that far goes further.
    const far = Math.max(1, Math.round(Math.abs(at.current - h.from)));
    const to = Math.min(
      PORTALS.length - 1,
      Math.max(0, Math.min(base + far, Math.max(base - far, aim))),
    );
    if (e.type === 'pointercancel') return glide(open);
    if (to !== open) pick(to, speed);
    else glide(to, speed);
  };
  /* A trackpad pushes sideways: the same movement, settling when it stops. */
  const rest = useRef(0);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (
        held ||
        Math.abs(e.deltaX) < Math.abs(e.deltaY) * 1.4 ||
        Math.abs(e.deltaX) < 2
      )
        return;
      e.preventDefault();
      move.current?.stop();
      const end = PORTALS.length - 1;
      at.current = Math.min(
        end + 0.15,
        Math.max(-0.15, at.current - (flow * e.deltaX) / (reach * 1.1)),
      );
      ask();
      window.clearTimeout(rest.current);
      rest.current = window.setTimeout(() => {
        const to = Math.min(end, Math.max(0, Math.round(at.current)));
        pick(to);
      }, 110);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [ask, pick, flow, reach, held]);

  /** The app a place on the line belongs to. Between two of them it is the nearer one, so no point does nothing. */
  const whose = (clientX: number) => {
    const box = root.current?.getBoundingClientRect();
    if (!box || !lines.length) return -1;
    const x = rtl ? box.right - clientX : clientX - box.left;
    const far = between(lines, sizes, at.current, width).map((pl) =>
      Math.max(pl.from - x, x - pl.to, 0),
    );
    return far.indexOf(Math.min(...far));
  };
  const leaning = useRef(-1);
  const hover = (i: number) => {
    if (leaning.current === i) return;
    if (leaning.current >= 0) lean(leaning.current, 0);
    leaning.current = i;
    if (i >= 0) lean(i, 1);
  };
  const lean = (i: number, to: number) => {
    if (reduced || small) return;
    animate(near.current[i]!, to, {
      type: 'spring',
      duration: 0.45,
      bounce: 0,
      onUpdate: (v) => {
        near.current[i] = v;
        latest.current();
      },
    });
  };
  const keys = (e: KeyboardEvent, i: number) => {
    const side = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    const to =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? PORTALS.length - 1
          : side
            ? i + (rtl ? -side : side)
            : -1;
    if (!PORTALS[to]) return;
    e.preventDefault();
    pick(to);
    root.current?.parentElement
      ?.querySelector<HTMLElement>(`[data-label="${to}"] [data-see]`)
      ?.focus({ preventScroll: true });
  };

  /* It goes out: in every app that gets it the update closes to one line of light, and opens again on the same beat.
     The apps that do not get it stay as they are. */
  useImperativeHandle(handle, () => ({
    journey: async () => {
      const goal = four<number>((i) => (gets(PORTALS[i]!) ? 1 : 0));
      const host = root.current;
      if (reduced || !host) return;
      busy.current = true;
      const theirs = goal.flatMap((g, i) => {
        const app = g
          ? host.querySelector<HTMLElement>(`[data-app="${i}"]`)
          : null;
        const body = app?.querySelector<HTMLElement>(
          '.wn-still:not(.wn-dim), .ms-hold',
        );
        return app && body ? [{ app, body }] : [];
      });
      const line = theirs.map(({ app, body }) => {
        const a = app.getBoundingClientRect();
        const b = body.getBoundingClientRect();
        const d = document.createElement('span');
        d.className = 'sg-cut';
        // Parts of the app's own box, so a turned one is right too.
        d.style.left = `${((b.left - a.left) / a.width) * 100}%`;
        d.style.width = `${(b.width / a.width) * 100}%`;
        d.style.top = `${((b.top + b.height / 2 - a.top) / a.height) * 100}%`;
        app.append(d);
        return d;
      });
      const shut = (k: number) => {
        const q = `${(49.7 * k).toFixed(2)}%`;
        theirs.forEach(({ body }) => {
          body.style.clipPath =
            k === 0 ? '' : `inset(${q} 0 ${q} 0 round 24px)`;
        });
      };
      const glow = (k: number, wide: number) =>
        line.forEach((d) => {
          d.style.opacity = String(k);
          d.style.transform = `translateY(-50%) scaleX(${wide})`;
        });
      await animate(0, 1, {
        duration: 0.24,
        ease: [0.4, 0, 1, 1],
        onUpdate: (k) => {
          shut(k);
          glow(k, 1);
          lit.current = four((i) => goal[i]! * (1 - 0.86 * k));
          roll.current = -k * 1.2;
          latest.current();
        },
      });
      await animate(0, 1, {
        duration: 0.16,
        onUpdate: (k) => glow(1, 1 - 0.3 * Math.sin(Math.PI * k)),
      });
      theirs.forEach(({ app }) => app.setAttribute('data-hit', ''));
      await animate(0, 1, {
        duration: 0.62,
        ease: [0.32, 0.72, 0, 1],
        onUpdate: (k) => {
          shut(1 - k);
          glow(Math.max(0, 1 - k * 1.6), 1 + 0.1 * k);
          lit.current = four((i) => goal[i]! * (0.14 + 1.5 * k - 0.24 * k * k));
          roll.current = -1.2 + 3.4 * k;
          latest.current();
        },
      });
      shut(0);
      line.forEach((d) => d.remove());
      const [from, roll0] = [[...lit.current], roll.current];
      await animate(0, 1, {
        duration: 0.7,
        ease: [0.23, 1, 0.32, 1],
        onUpdate: (k) => {
          lit.current = four((i) => from[i]! + (goal[i]! - from[i]!) * k);
          roll.current = roll0 * (1 - k);
          latest.current();
        },
      });
      theirs.forEach(({ app }) => app.removeAttribute('data-hit'));
      busy.current = false;
    },
  }));

  return (
    <div
      className="sg"
      data-small={small || undefined}
      data-close-up={closeUp || undefined}
      data-held={held || undefined}
      style={{ '--h': `${height}px`, '--eye': `${EYE}px` } as CSSProperties}
    >
      <div className="sg-sky" aria-hidden>
        <div ref={lit0} className="lt sg-lt" data-scene="stage" />
      </div>
      {children}
      <div
        ref={hold}
        className="sg-line"
        onPointerDown={down}
        onPointerMove={(e) => {
          over(e);
          if (e.pointerType !== 'mouse') return;
          const i =
            hand.current?.live ||
            (e.target as HTMLElement).closest('.sg-app[data-open]')
              ? -1
              : whose(e.clientX);
          hover(i === open ? -1 : i);
        }}
        onPointerLeave={() => hover(-1)}
        onPointerUp={up}
        onPointerCancel={up}
        onClickCapture={(e) => {
          if (!pulled.current) return;
          // The end of a pull is not a press.
          pulled.current = false;
          e.stopPropagation();
          e.preventDefault();
        }}
        onClick={(e) => {
          const on = (e.target as HTMLElement).closest<HTMLElement>('.sg-app');
          const i = on ? Number(on.dataset.app) : whose(e.clientX);
          if (PORTALS[i] && i !== open) pick(i);
        }}
      >
        {width
          ? PORTALS.map((p, i) => (
              <span
                key={`f${p}`}
                className="sg-fall"
                data-gets={gets(p) || undefined}
                data-fall={i}
                data-device={phones(p) ? 'phone' : undefined}
                aria-hidden
                style={{ inlineSize: sizes[i]!.w, blockSize: sizes[i]!.h }}
              />
            ))
          : null}
        {width
          ? PORTALS.map((p, i) => (
              <div
                key={p}
                className="sg-app"
                data-app={i}
                data-open={p === view || undefined}
                data-gets={gets(p) || undefined}
                data-round={phones(p) ? 'phone' : undefined}
                style={{ inlineSize: sizes[i]!.w, blockSize: sizes[i]!.h }}
              >
                {app(p, p === view, sizes[i]!)}
                <span className="sg-shade" aria-hidden />
              </div>
            ))
          : null}
      </div>
      <div
        className="sg-labels"
        role={beside ? 'group' : 'tablist'}
        aria-label={name}
      >
        {PORTALS.map((p, i) => (
          <div
            key={p}
            className="sg-label"
            data-label={i}
            data-gets={gets(p) || undefined}
            data-open={p === view || undefined}
          >
            <button
              type="button"
              {...(beside
                ? { 'aria-pressed': p === view }
                : {
                    role: 'tab',
                    'aria-selected': p === view,
                    tabIndex: p === view ? 0 : -1,
                  })}
              data-see
              onClick={() => pick(i)}
              onKeyDown={(e) => keys(e, i)}
            >
              {label(p, p === view)}
            </button>
            {beside?.(p)}
          </div>
        ))}
      </div>
    </div>
  );
}
