'use client';

/**
 * One weight. Every state is one mark as heavy as the fours of the 404, cut on the slope of the 4. What can still move
 * in it says what can still happen. The ghost is xubohuah's (21st.dev, demo 2119; see components/vendor/…/PROVENANCE.md):
 * same picture, same float, same sway.
 */
import {
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useSpring,
} from 'framer-motion';
import { useEffect, useRef, type PointerEvent } from 'react';
import { useReducedMotionPref } from '../shell/wo/hooks';

const SPRING = { stiffness: 120, damping: 14, mass: 0.9 };

/** Drawn, not set: this page must look right before a font has come, and without a network. */
function Four({ side }: { side: 'left' | 'right' }) {
  const id = `sy-four-${side}`;
  return (
    <svg className="sy-four" viewBox="0 0 252 300">
      <defs>
        <radialGradient
          id={id}
          gradientUnits="userSpaceOnUse"
          cx={side === 'left' ? 330 : -78}
          cy="150"
          r="340"
        >
          <stop offset="0.12" className="sy-s-hot" />
          <stop offset="0.5" className="sy-s-day" />
          <stop offset="1" className="sy-s-deep" />
        </radialGradient>
      </defs>
      <path
        d="M126 0h84v184h42v58h-42v58h-70v-58H0v-60Zm14 78L66 184h74Z"
        fillRule="evenodd"
        fill={`url(#${id})`}
      />
    </svg>
  );
}

/** 4, ghost, 4. `lean`: where the way on is, seen from the ghost (-1 left, 1 right, 0 none). */
export function Trio({ lean = 0, drop = 0 }: { lean?: number; drop?: number }) {
  const still = useReducedMotionPref();
  const box = useRef<HTMLDivElement>(null);
  const x = useSpring(0, SPRING);
  const y = useSpring(0, SPRING);
  const turn = useMotionValue(0);
  const size = useSpring(1, SPRING);

  /* The light is the ghost's: it moves on the fours exactly as far as the ghost does, and rests when it rests. */
  const shine = () => {
    for (const light of box.current?.querySelectorAll('radialGradient') ?? [])
      light.setAttribute(
        'gradientTransform',
        `translate(${x.get() * 1.6} ${y.get() * 1.6})`,
      );
  };
  useMotionValueEvent(x, 'change', shine);
  useMotionValueEvent(y, 'change', shine);

  /** Back to balance, leaning towards the way on. */
  const settle = (velocity = turn.getVelocity()) =>
    animate(turn, lean * 7, {
      type: 'spring',
      stiffness: 90,
      damping: 7,
      mass: 0.8,
      velocity,
    });
  useEffect(() => {
    if (still) return;
    x.set(lean * 22);
    y.set(drop * 14);
    const go = animate(turn, lean * 7, {
      type: 'spring',
      stiffness: 90,
      damping: 9,
    });
    return () => go.stop();
  }, [lean, drop, still, x, y, turn]);

  const over = (e: PointerEvent) => {
    if (still || e.pointerType !== 'mouse') return;
    size.set(1.1);
    y.set(-10);
    animate(turn, [0, -5, 5, -5, 0], {
      duration: 2,
      ease: 'linear',
      repeat: Infinity,
      repeatType: 'reverse',
    });
  };
  const out = (e: PointerEvent) => {
    if (still || e.pointerType !== 'mouse') return;
    size.set(1);
    y.set(drop * 14);
    settle();
  };
  /* A touch tips it away from the finger; it finds its balance by itself. */
  const tap = (e: PointerEvent<HTMLElement>) => {
    if (still || e.pointerType === 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    const from = (e.clientX - r.left) / r.width - 0.5;
    settle(from < 0 ? 260 : -260);
  };

  return (
    <div ref={box} className="sy-trio" dir="ltr" aria-hidden="true">
      <Four side="left" />
      <span className="sy-ghost-place">
        <span className="sy-halo" />
        <span className="sy-shadow" />
        <motion.span
          className="sy-ghost"
          style={{ x, y, rotate: turn, scale: size }}
          onPointerEnter={over}
          onPointerLeave={out}
          onPointerDown={tap}
        >
          {/* The picture is 161 x 200 and stays the picture it is. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/assets/ghost-404.png"
            alt=""
            width={161}
            height={200}
            draggable={false}
          />
        </motion.span>
      </span>
      <Four side="right" />
    </div>
  );
}

/** One closed slab. The light is behind it: the page is real, and shut. Nothing here moves, because nothing can. */
export function Shut() {
  return (
    <div className="sy-form sy-shut" aria-hidden="true">
      <svg viewBox="0 0 264 300">
        <defs>
          <radialGradient
            id="sy-key"
            gradientUnits="userSpaceOnUse"
            cx="132"
            cy="146"
            r="190"
          >
            <stop offset="0.12" className="sy-s-hot" />
            <stop offset="0.24" className="sy-s-mid" />
            <stop offset="0.72" className="sy-s-slab" />
          </radialGradient>
        </defs>
        <circle cx="132" cy="146" r="68" className="sy-behind" />
        <path
          d="M12 0h240a12 12 0 0 1 12 12v276a12 12 0 0 1-12 12H12a12 12 0 0 1-12-12V12A12 12 0 0 1 12 0Zm96 206h48l-9-52a34 34 0 1 0-30 0Z"
          fillRule="evenodd"
          fill="url(#sy-key)"
        />
      </svg>
    </div>
  );
}

/**
 * The return arrow with its break. The light runs the ring and never gets past the break: that is the failure. Pressed,
 * it runs again from where it is; failed again, it goes on to the break and rests there. No net: no light.
 */
export function Ring({ state }: { state: 'open' | 'trying' | 'dark' }) {
  const light = useRef<HTMLSpanElement>(null);
  const met = useRef(false);
  /* On the compositor: the light goes on running while the page behind it is being built. */
  useEffect(() => {
    const el = light.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const first = !met.current;
    met.current = true;
    const m = new DOMMatrix(getComputedStyle(el).transform);
    const now = ((Math.atan2(m.b, m.a) * 180) / Math.PI + 360) % 360;
    const at = (deg: number) => ({ transform: `rotate(${deg}deg)` });
    if (state === 'trying') {
      const run = el.animate([at(now), at(now + 360)], {
        duration: 900,
        iterations: Infinity,
      });
      return () => {
        /* Where it is now is where the next movement begins. */
        if (el.isConnected) run.commitStyles();
        run.cancel();
      };
    }
    el.style.transform = '';
    /* Seen for the first time: once round to the break, so it is plain where it ended. */
    const from = first ? 90 : now;
    if (from < 1 || from > 359) return;
    const rest = el.animate([at(from), at(360)], {
      duration: first ? 800 : 260 + (360 - from) * 1.7,
      easing: 'cubic-bezier(0.23, 0.62, 0.32, 1)',
    });
    return () => rest.cancel();
  }, [state]);
  return (
    <div className="sy-form sy-ring" data-state={state} aria-hidden="true">
      <span className="sy-ring-arc">
        <span ref={light} className="sy-ring-light" />
      </span>
      <span className="sy-ring-gap">
        <span className="sy-ring-light" />
      </span>
      <span className="sy-ring-head" />
    </div>
  );
}

/** Two bars with the light still on behind them. Access back: they part (open.ts). */
export function Bars({ state }: { state: 'still' | 'asking' }) {
  return (
    <div
      className="sy-form sy-bars"
      dir="ltr"
      data-state={state}
      aria-hidden="true"
    >
      <i className="sy-between" />
      <span data-side="left" />
      <span data-side="right" />
    </div>
  );
}

/** The gym's card, punched and blank: the place for its mark and its two lines are open. A gym found fills it. */
export function Blank({ state }: { state: 'still' | 'asking' }) {
  return (
    <div className="sy-form sy-blank" data-state={state} aria-hidden="true">
      <span className="sy-blank-behind">
        <i />
      </span>
      <svg viewBox="0 0 440 268">
        <path
          d="M40 0h360a40 40 0 0 1 40 40v188a40 40 0 0 1-40 40H40a40 40 0 0 1-40-40V40A40 40 0 0 1 40 0Zm16 40a12 12 0 0 0-12 12v52a12 12 0 0 0 12 12h52a12 12 0 0 0 12-12V52a12 12 0 0 0-12-12Zm-4 122a8 8 0 0 0-8 8v14a8 8 0 0 0 8 8h180a8 8 0 0 0 8-8v-14a8 8 0 0 0-8-8Zm-1 46a7 7 0 0 0-7 7v4a7 7 0 0 0 7 7h94a7 7 0 0 0 7-7v-4a7 7 0 0 0-7-7Z"
          fillRule="evenodd"
        />
      </svg>
    </div>
  );
}
