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
  const turn = useSpring(0, { stiffness: 90, damping: 7, mass: 0.8 });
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

  useEffect(() => {
    if (still) return;
    x.set(lean * 22);
    y.set(drop * 14);
    turn.set(lean * 7);
  }, [lean, drop, still, x, y, turn]);

  const over = (e: PointerEvent) => {
    if (still || e.pointerType !== 'mouse') return;
    size.set(1.1);
    y.set(-10);
    turn.setVelocity(120);
  };
  const out = () => {
    size.set(1);
    x.set(lean * 22);
    y.set(drop * 14);
    turn.set(lean * 7);
  };
  /* A touch tips it away from the finger; it finds its balance by itself. */
  const tap = (e: PointerEvent<HTMLElement>) => {
    if (still) return;
    const r = e.currentTarget.getBoundingClientRect();
    const side = (e.clientX - r.left) / r.width - 0.5;
    turn.setVelocity(side * -900);
    x.setVelocity(side * -500);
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

const REST = 0;
/**
 * The return arrow with its break. The light runs the ring and never gets past the break: that is the failure. Pressed,
 * it runs again from where it is; failed again, it comes to rest at the break; when the page is back the break closes.
 */
export function Ring({ state }: { state: 'open' | 'trying' | 'whole' }) {
  const still = useReducedMotionPref();
  const turn = useMotionValue(REST);
  useEffect(() => {
    if (still) return;
    if (state === 'trying') {
      const from = turn.get();
      const go = animate(turn, from + 3600, { duration: 9, ease: 'linear' });
      return () => go.stop();
    }
    const now = turn.get();
    if (now === REST) return;
    /* On to the break, never back. */
    const rest = Math.ceil((now + 90) / 360) * 360;
    const go = animate(turn, rest, {
      duration: 0.35 + (rest - now) / 900,
      ease: [0.22, 0.6, 0.2, 1],
      onComplete: () => turn.set(REST),
    });
    return () => go.stop();
  }, [state, still, turn]);
  return (
    <div className="sy-form sy-ring" data-state={state} aria-hidden="true">
      <span className="sy-ring-arc">
        <motion.span className="sy-ring-light" style={{ rotate: turn }} />
      </span>
      <span className="sy-ring-gap">
        <span className="sy-ring-light" />
      </span>
      <span className="sy-ring-head" />
    </div>
  );
}

/** Two bars with the light still on behind them. Access back: they part, and the light is the way in. */
export function Bars({ state }: { state: 'still' | 'asking' | 'open' }) {
  return (
    <div className="sy-form sy-bars" dir="ltr" data-state={state} aria-hidden="true">
      <i className="sy-between" />
      <span data-side="left" />
      <span data-side="right" />
    </div>
  );
}

/** The gym's card, punched and blank: the place for its mark and its two lines are open. A gym found fills it. */
export function Blank({ state }: { state: 'still' | 'asking' | 'full' }) {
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
      <span className="sy-blank-full" />
    </div>
  );
}
