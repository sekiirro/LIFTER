'use client';

/**
 * One idea per moment, drawn by one hand: the ghost's. Ink line, white body, one flat shade, short broken strokes, and one
 * piece in the gym's colour. What moves shows what happens: it comes loose, comes apart, comes down, or answers a touch.
 * The ghost is xubohuah's (21st.dev, demo 2119; see components/vendor/…/PROVENANCE.md): same picture, float and sway.
 */
import {
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useSpring,
  type MotionValue,
} from 'framer-motion';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { useReducedMotionPref } from '../shell/wo/hooks';

/** Something heavy on one pin: it swings past its rest and comes back. */
const SWING = {
  type: 'spring',
  stiffness: 70,
  damping: 4.2,
  mass: 0.9,
} as const;
/** Something pushed by a hand. */
const PUSH = { type: 'spring', stiffness: 260, damping: 24 } as const;
const OUT = [0.23, 1, 0.32, 1] as const;

/** Writes a value into an attribute, frame by frame, without a render. */
function useAttr<E extends Element>(
  value: MotionValue<number>,
  name: string,
  write: (v: number) => string,
) {
  const ref = useRef<E>(null);
  useMotionValueEvent(value, 'change', (v) =>
    ref.current?.setAttribute(name, write(v)),
  );
  return ref;
}

function Drawing({
  width,
  height,
  name,
  shade = true,
  onTap,
  children,
}: {
  width: number;
  height: number;
  name: string;
  shade?: boolean;
  onTap?: (side: -1 | 1) => void;
  children: (tint: string) => ReactNode;
}) {
  const id = useId();
  const tint = `${id}tint`;
  return (
    <div
      className="sy-form"
      data-form={name}
      dir="ltr"
      aria-hidden="true"
      style={{ '--w': width, '--h': height } as React.CSSProperties}
    >
      {shade ? <span className="sy-shade" /> : null}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        onPointerDown={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          onTap?.(e.clientX - r.left < r.width / 2 ? -1 : 1);
        }}
      >
        <defs>
          <linearGradient id={tint} x1="0" y1="0" x2="0.3" y2="1">
            <stop offset="0" className="sy-tint-a" />
            <stop offset="1" className="sy-tint-b" />
          </linearGradient>
        </defs>
        {children(`url(#${tint})`)}
      </svg>
    </div>
  );
}

/* ---- 404 */
/** 4, ghost, 4. `lean`: a way on is under the pointer. */
export function Lost({ lean = false }: { lean?: boolean }) {
  const still = useReducedMotionPref();
  const turn = useMotionValue(0);
  const y = useSpring(0, { stiffness: 120, damping: 14, mass: 0.9 });
  const apart = useMotionValue(0);
  const left = useRef<HTMLSpanElement>(null);
  const right = useRef<HTMLSpanElement>(null);
  const [gone, setGone] = useState(false);
  useMotionValueEvent(apart, 'change', (v) => {
    if (left.current) left.current.style.transform = `translateX(${-v}px)`;
    if (right.current) right.current.style.transform = `translateX(${v}px)`;
  });
  useEffect(() => {
    if (still) return;
    y.set(lean ? 5 : 0);
    const go = animate(turn, lean ? 7 : 0, {
      type: 'spring',
      stiffness: 90,
      damping: 8,
    });
    return () => go.stop();
  }, [lean, still, turn, y]);
  const over = (e: PointerEvent) => {
    if (still || e.pointerType !== 'mouse') return;
    y.set(-7);
    animate(turn, [0, -5, 5, -5, 0], {
      duration: 2,
      ease: 'linear',
      repeat: Infinity,
      repeatType: 'reverse',
    });
  };
  const out = (e: PointerEvent) => {
    if (still || e.pointerType !== 'mouse') return;
    y.set(0);
    animate(turn, 0, { type: 'spring', stiffness: 90, damping: 8 });
  };
  /* Touched, it starts, and the fours make room for it. */
  const tap = (e: PointerEvent<HTMLElement>) => {
    if (still) return;
    const r = e.currentTarget.getBoundingClientRect();
    const from = e.clientX - r.left < r.width / 2 ? 1 : -1;
    animate(turn, 0, {
      type: 'spring',
      stiffness: 110,
      damping: 7,
      velocity: from * 240,
    });
    y.jump(-12);
    y.set(0);
    animate(apart, 0, {
      type: 'spring',
      stiffness: 220,
      damping: 11,
      velocity: 130,
    });
  };
  return (
    <div className="sy-404" dir="ltr" aria-hidden="true">
      <span className="sy-in-left">
        <span ref={left} className="sy-digit">
          4
        </span>
      </span>
      {/* No picture, no ghost: then the nought stands there itself. */}
      {gone ? (
        <span className="sy-digit">0</span>
      ) : (
        <span className="sy-ghost-place">
          <span className="sy-shade" />
          <span className="sy-float">
            <motion.span
              className="sy-ghost"
              style={{ y, rotate: turn }}
              onPointerEnter={over}
              onPointerLeave={out}
              onPointerDown={tap}
            >
              {/* 161 x 200, shown at half: sharp on dense screens, and never enlarged. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/assets/ghost-404.png"
                alt=""
                width={161}
                height={200}
                draggable={false}
                ref={(e) => {
                  if (e?.complete && !e.naturalWidth) setGone(true);
                }}
                onError={() => setGone(true)}
              />
              {/* Its own eyes, closed for a moment now and then. At rest nothing is added to the picture. */}
              <svg className="sy-blink" viewBox="0 0 161 200">
                <path
                  className="sy-b"
                  d="M61 38h13.5v24H61ZM83.5 38H97.5v24H83.5Z"
                />
                <path
                  className="sy-l"
                  d="M62.5 52q5 4 10.5 0M85 51.5q5.5 4 11 0"
                />
              </svg>
            </motion.span>
          </span>
        </span>
      )}
      <span className="sy-in-right">
        <span ref={right} className="sy-digit">
          4
        </span>
      </span>
    </div>
  );
}

/* ---- couldn't load */
const SHEET =
  'M28 10h82a5 5 0 0 1 5 5v88a5 5 0 0 1-5 5H28a5 5 0 0 1-5-5V15a5 5 0 0 1 5-5Z';
const LOOSE = 17;
/** A page that came off one of its two pins. Trying again lifts it to the pin; if it doesn't hold, it falls back. */
export function Sheet({
  state,
  lean = false,
  small = false,
}: {
  state: 'loose' | 'trying';
  lean?: boolean;
  small?: boolean;
}) {
  const still = useReducedMotionPref();
  const turn = useMotionValue(LOOSE);
  const ref = useAttr<SVGGElement>(
    turn,
    'transform',
    (v) => `rotate(${v} 38 20)`,
  );
  useEffect(() => {
    if (still) return void turn.jump(LOOSE);
    if (state === 'trying') {
      const up = animate(turn, 1.5, { duration: 0.28, ease: OUT });
      let hold: ReturnType<typeof animate> | undefined;
      void up.then(() => {
        hold = animate(turn, [1.5, 5, 1.5], {
          duration: 0.62,
          ease: 'easeInOut',
          repeat: Infinity,
        });
      });
      return () => {
        up.stop();
        hold?.stop();
      };
    }
    const go = animate(turn, lean ? 11 : LOOSE, lean ? PUSH : SWING);
    return () => go.stop();
  }, [state, lean, still, turn]);
  return (
    <Drawing
      width={132}
      height={128}
      name={small ? 'sheet-small' : 'sheet'}
      shade={!small}
      onTap={(side) => {
        if (!still && state === 'loose')
          animate(turn, LOOSE, { ...SWING, velocity: side * 130 });
      }}
    >
      {(tint) => (
        <>
          <circle cx="102" cy="20" r="4.2" className="sy-b sy-o" />
          <circle cx="102" cy="20" r="1.5" className="sy-ink" />
          {/* First seen: it hangs straight for a moment, then lets go. That is what happened. */}
          <g className="sy-lets-go">
            <g ref={ref} transform={`rotate(${LOOSE} 38 20)`}>
              <path d={SHEET} className="sy-b" />
              <path
                className="sy-s"
                d="M104 11h6a4 4 0 0 1 4 4v88a4 4 0 0 1-4 4H40c40-6 62-34 64-96Z"
              />
              <path d={SHEET} className="sy-o" />
              <rect
                x="36"
                y={small ? 32 : 34}
                width={small ? 44 : 36}
                height={small ? 14 : 9}
                rx={small ? 7 : 4.5}
                fill={tint}
              />
              <path
                className="sy-l"
                d={
                  small
                    ? 'M38 62h54M38 82h34'
                    : 'M36 56h50M92 56h6M36 67h38M36 88h8M50 88h40'
                }
              />
              <circle cx="102" cy="20" r="3" className="sy-ink" />
            </g>
          </g>
          <circle cx="38" cy="20" r="6.5" className="sy-o" fill={tint} />
          <path className="sy-l" d="M35.5 18a4 4 0 0 1 2.4-1.6" />
        </>
      )}
    </Drawing>
  );
}

/* ---- no internet */
const FAR = 'M4 62c22 0 22-34 48-34 18 0 14 14 28 14';
const near = (d: number) => {
  const tx = 181 - 37 * d;
  const ty = 64 - 22 * d;
  const sag = 1 - d * 0.75;
  return `M252 40C228 40 238 ${ty + 24 * sag} ${tx + 32} ${ty + 20 * sag}S${tx + 14} ${ty} ${tx} ${ty}`;
};
/** Two ends that lost each other. They meet only when the net is really back; then the colour runs through. */
export function Plug({
  state,
  lean = false,
}: {
  state: 'off' | 'trying' | 'joined';
  lean?: boolean;
}) {
  const still = useReducedMotionPref();
  const d = useMotionValue(state === 'joined' ? 1 : 0);
  const run = useMotionValue(state === 'joined' ? 0 : 1);
  const [first] = useState(() => d.get());
  const plug = useAttr<SVGGElement>(d, 'transform', (v) => place(v));
  const cable = useRef<SVGGElement>(null);
  const far = useAttr<SVGPathElement>(run, 'stroke-dashoffset', String);
  useMotionValueEvent(d, 'change', (v) => {
    for (const p of cable.current?.children ?? []) p.setAttribute('d', near(v));
  });
  const seen = useRef(false);
  useLayoutEffect(() => {
    const goal = state === 'joined' ? 1 : 0;
    if (still) {
      d.jump(goal);
      run.jump(1 - goal);
      return;
    }
    if (state === 'joined') {
      seen.current = true;
      const a = animate(d, 1, { type: 'spring', stiffness: 320, damping: 24 });
      const b = animate(run, 0, { duration: 0.42, delay: 0.16, ease: OUT });
      return () => {
        a.stop();
        b.stop();
      };
    }
    run.jump(1);
    if (state === 'trying') {
      seen.current = true;
      const a = animate(d, [d.get(), 0.6, 0.5, 0.6], {
        duration: 0.7,
        ease: 'easeInOut',
      });
      return () => a.stop();
    }
    if (!seen.current) d.jump(1);
    const go = animate(d, lean ? 0.14 : 0, {
      type: 'spring',
      stiffness: 120,
      damping: 13,
      delay: seen.current ? 0 : 0.35,
    });
    const t = setTimeout(() => (seen.current = true), 360);
    return () => {
      go.stop();
      clearTimeout(t);
    };
  }, [state, lean, still, d, run]);
  return (
    <Drawing
      width={256}
      height={100}
      name="plug"
      shade={false}
      onTap={() => {
        if (!still && state === 'off')
          animate(d, 0, {
            type: 'spring',
            stiffness: 120,
            damping: 9,
            velocity: 3.4,
          });
      }}
    >
      {(tint) => (
        <>
          <g ref={cable}>
            <path className="sy-tube-i" d={near(first)} />
            <path className="sy-tube-c" d={near(first)} />
          </g>
          <path className="sy-tube-i" d={FAR} />
          <path className="sy-tube-w" d={FAR} />
          <path
            ref={far}
            className="sy-tube-c"
            d={FAR}
            pathLength={1}
            strokeDasharray="1 1"
            strokeDashoffset={first === 1 ? 0 : 1}
            style={{ strokeLinecap: 'butt' }}
          />
          <g ref={plug} transform={place(first)}>
            {/* A net cable, not a mains plug: in Egypt that one says the power is out. */}
            <path className="sy-b sy-o" d="M151 57h-12v14h12" />
            <path
              className="sy-l sy-thin"
              d="M139 60.5h6M139 64h6M139 67.5h6"
            />
            <path className="sy-b sy-o" d="M168 51l-19-6-2 3 9 4Z" />
            <path className="sy-b" d={HEAD} />
            <path
              className="sy-s"
              d="M151 71h29v1a5 5 0 0 1-5 5h-20a4 4 0 0 1-4-4Z"
            />
            <path
              fill={tint}
              d="M169 50h6a6 6 0 0 1 6 6v16a6 6 0 0 1-6 6h-6Z"
            />
            <path className="sy-o" d={HEAD} />
            <path className="sy-o sy-thin" d="M169 50v28" />
          </g>
          <path className="sy-b" d={SOCKET} />
          <path
            className="sy-s"
            d="M79 48h33v1a6 6 0 0 1-6 6H84a5 5 0 0 1-5-5Z"
          />
          <path className="sy-o" d={SOCKET} />
          <path className="sy-ink" d="M101 34h12v16h-12Z" />
          <path className="sy-l" d="M85 35h8" />
        </>
      )}
    </Drawing>
  );
}
const HEAD =
  'M155 50h20a6 6 0 0 1 6 6v16a6 6 0 0 1-6 6h-20a5 5 0 0 1-5-5V55a5 5 0 0 1 5-5Z';
const SOCKET =
  'M84 28h22a7 7 0 0 1 7 7v14a7 7 0 0 1-7 7H84a6 6 0 0 1-6-6V34a6 6 0 0 1 6-6Z';
const place = (v: number) =>
  `translate(${-37 * v} ${-22 * v}) rotate(${12 * (1 - v)} 181 64)`;

/* ---- access stopped */
/** One roller shutter. `up` is how far it is rolled into its box. */
function Shutter({
  x = 0,
  w,
  h,
  up,
  slats,
  sign,
  inside,
  enter,
}: {
  x?: number;
  w: number;
  h: number;
  up: MotionValue<number>;
  slats: number;
  sign?: string;
  inside: string;
  enter?: string;
}) {
  const id = useId();
  const top = 21;
  const H = h - top - 1;
  const step = H / slats;
  const roll = useAttr<SVGGElement>(
    up,
    'transform',
    (v) => `translate(0 ${-v})`,
  );
  const first = up.get();
  return (
    <g transform={`translate(${x} 0)`}>
      <rect
        x="6"
        y={top}
        width={w - 12}
        height={H + 1}
        className="sy-b"
        data-inside
      />
      {/* Looking in: back wall, floor, and the light that falls out of it. */}
      <g data-room>
        <rect x="6" y={top} width={w - 12} height={H + 1} className="sy-b" />
        <path
          d={`M6 ${top + H + 1}l14 -15h${w - 40}l14 15Z`}
          fill={inside}
          opacity="0.6"
        />
        <rect
          x="6"
          y={top}
          width={w - 12}
          height={H + 1}
          fill={inside}
          opacity="0.2"
        />
        <path
          className="sy-l sy-thin"
          d={`M20 ${top}v${H - 14}h${w - 40}v-${H - 14}M20 ${top + H - 14}l-14 15M${w - 20} ${top + H - 14}l14 15`}
        />
      </g>
      <clipPath id={id}>
        <rect x="4" y={top} width={w - 8} height={H + 2} />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <g className={enter}>
          <g ref={roll} transform={`translate(0 ${-first})`} data-roll={H}>
            <rect x="6" y={top} width={w - 12} height={H} className="sy-b" />
            {Array.from({ length: slats }, (_, k) => (
              <g key={k}>
                <rect
                  x="6"
                  y={top + k * step + step * 0.62}
                  width={w - 12}
                  height={step * 0.38}
                  className="sy-s"
                />
                <path
                  className="sy-l sy-thin"
                  d={`M6 ${top + (k + 1) * step}h${w - 12}`}
                />
              </g>
            ))}
            <path
              d={`M6 ${top + H - 0.6}h${w - 12}`}
              className="sy-o"
              style={{ strokeWidth: 3.4 }}
            />
            <path className="sy-l" d={`M${w / 2 - 7} ${top + H - 6}h14`} />
          </g>
        </g>
      </g>
      <path
        className="sy-o"
        d={`M6 ${top}v${H + 1}M${w - 6} ${top}v${H + 1}`}
      />
      <rect x="1" y="2" width={w - 2} height="19" rx="4" className="sy-b" />
      {sign ? (
        <rect x="1" y="2" width={w - 2} height="19" rx="4" fill={sign} />
      ) : (
        <path
          className="sy-s"
          d={`M2 15h${w - 4}v2a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3Z`}
        />
      )}
      <rect x="1" y="2" width={w - 2} height="19" rx="4" className="sy-o" />
      <path
        className={sign ? 'sy-l sy-on' : 'sy-l'}
        d={`M10 9h${Math.round(w * 0.28)}M${16 + Math.round(w * 0.28)} 9h5`}
      />
    </g>
  );
}

const thud = (up: MotionValue<number>) =>
  animate(up, [up.get(), 0, 4, 0, 1.2, 0], {
    duration: 0.62,
    times: [0, 0.36, 0.56, 0.76, 0.88, 1],
    ease: ['easeIn', 'easeOut', 'easeIn', 'easeOut', 'easeIn'],
  });

/** Closed for now, and everything behind it still there: asking lifts it a hand's breadth, no further unless it's open. */
export function Closed({
  state,
  lean = false,
}: {
  state: 'down' | 'asking';
  lean?: boolean;
}) {
  const still = useReducedMotionPref();
  const up = useMotionValue(0);
  useEffect(() => {
    if (still) return void up.jump(state === 'asking' ? 30 : 0);
    if (state === 'asking') {
      const a = animate(up, 30, { duration: 0.36, ease: OUT });
      let b: ReturnType<typeof animate> | undefined;
      void a.then(() => {
        b = animate(up, [30, 35, 30], {
          duration: 0.5,
          ease: 'easeInOut',
          repeat: Infinity,
        });
      });
      return () => {
        a.stop();
        b?.stop();
      };
    }
    if (lean) {
      const go = animate(up, 6, { duration: 0.24, ease: OUT });
      return () => go.stop();
    }
    const go = up.get() > 0 ? thud(up) : null;
    return () => go?.stop();
  }, [state, lean, still, up]);
  return (
    <Drawing
      width={146}
      height={117}
      name="closed"
      onTap={() => {
        if (still || state !== 'down') return;
        up.jump(6);
        thud(up);
      }}
    >
      {(tint) => (
        <g transform="translate(3 0)">
          <Shutter
            w={140}
            h={114}
            up={up}
            enter="sy-comes-down"
            slats={7}
            sign={tint}
            inside={tint}
          />
          <path className="sy-o" d="M-1 114.5h142" />
        </g>
      )}
    </Drawing>
  );
}

/** Two of the reader's own doors: one is down, the next one is open. */
export function NextDoor({
  state,
  lean = false,
}: {
  state: 'down' | 'asking';
  lean?: boolean;
}) {
  const still = useReducedMotionPref();
  const shut = useMotionValue(0);
  const open = useMotionValue(62);
  useEffect(() => {
    if (still) return void shut.jump(state === 'asking' ? 26 : 0);
    const go =
      state === 'asking'
        ? animate(shut, [shut.get(), 26, 22, 26, 22, 26], { duration: 1.6 })
        : shut.get() > 0
          ? thud(shut)
          : null;
    return () => go?.stop();
  }, [state, still, shut]);
  useEffect(() => {
    if (still) return void open.jump(62);
    const go = animate(open, lean ? 81 : 62, {
      type: 'spring',
      stiffness: 150,
      damping: 20,
    });
    return () => go.stop();
  }, [lean, still, open]);
  return (
    <Drawing
      width={226}
      height={105}
      name="next-door"
      onTap={(side) => {
        if (still || side > 0 || state !== 'down') return;
        shut.jump(4);
        thud(shut);
      }}
    >
      {(tint) => (
        <g transform="translate(3 0)">
          <g data-shut>
            <Shutter w={100} h={102} up={shut} slats={6} inside="#9aa09a" />
          </g>
          <g data-door>
            <Shutter
              x={120}
              w={100}
              h={102}
              up={open}
              enter="sy-goes-up"
              slats={6}
              sign={tint}
              inside={tint}
            />
          </g>
          <path className="sy-o" d="M-1 102.5h222" />
        </g>
      )}
    </Drawing>
  );
}

/* ---- not open to this account */
const front = (v: number, y: number) =>
  `translate(58 ${y + 13.5 + v * 17}) scale(${1 + v * 0.08}) translate(-58 ${-(y + 13.5)})`;
/** One drawer has a lock: pulled, it comes as far as the bolt and goes back, twice. The one below is the reader's, and it is already a little open. */
export function Drawers({ lean = false }: { lean?: boolean }) {
  const still = useReducedMotionPref();
  const out = useMotionValue(0.62);
  const shake = useMotionValue(0);
  const drawer = useAttr<SVGGElement>(out, 'transform', (v) => front(v, 42.5));
  const file = useAttr<SVGGElement>(
    out,
    'transform',
    (v) => `translate(0 ${3 - v * 5})`,
  );
  const lock = useAttr<SVGGElement>(shake, 'transform', (v) => front(v, 10));
  useEffect(() => {
    if (still) return void out.jump(0.62);
    const go = animate(out, lean ? 1.15 : 0.62, {
      type: 'spring',
      stiffness: 190,
      damping: 20,
    });
    return () => go.stop();
  }, [lean, still, out]);
  return (
    <Drawing
      width={116}
      height={116}
      name="drawers"
      onTap={() => {
        if (!still)
          animate(shake, [0, 0.36, 0, 0.26, 0], {
            duration: 0.5,
            times: [0, 0.2, 0.46, 0.66, 1],
            ease: 'easeOut',
          });
      }}
    >
      {(tint) => (
        <>
          <path
            className="sy-b"
            d="M12 3h92a5 5 0 0 1 5 5v100H7V8a5 5 0 0 1 5-5Z"
          />
          <path className="sy-s" d="M98 4h6a4 4 0 0 1 4 4v99H98Z" />
          <path
            className="sy-o"
            d="M12 3h92a5 5 0 0 1 5 5v100H7V8a5 5 0 0 1 5-5ZM16 108v5M100 108v5"
          />
          <g ref={lock}>
            <Front y={10} />
            <rect
              x="47"
              y="12.5"
              width="22"
              height="20"
              rx="4"
              className="sy-inside"
            />
            <circle cx="58" cy="20" r="4.4" className="sy-ink" />
            <path className="sy-ink" d="M56.1 21h3.8l1.6 9h-7Z" />
          </g>
          <Front y={75} handle />
          <rect
            x="16"
            y="42.5"
            width="84"
            height="27"
            rx="2"
            className="sy-inside"
          />
          <g>
            <g ref={file} transform="translate(0 0)">
              <path
                className="sy-b sy-o"
                d="M24 68V38a2 2 0 0 1 2-2h17l4 4h25V68Z"
              />
              <path
                className="sy-o"
                fill={tint}
                d="M34 68V47.5a2.5 2.5 0 0 1 2.5-2.5H62l4-4h23.5a2.5 2.5 0 0 1 2.5 2.5V68Z"
              />
            </g>
          </g>
          <g className="sy-slides-out">
            <g ref={drawer} transform={front(0.62, 42.5)}>
              <Front y={42.5} handle />
            </g>
          </g>
        </>
      )}
    </Drawing>
  );
}
function Front({ y, handle }: { y: number; handle?: boolean }) {
  return (
    <>
      <rect x="16" y={y} width="84" height="27" rx="3" className="sy-b" />
      <path
        className="sy-s"
        d={`M17 ${y + 20}h82v4a2 2 0 0 1-2 2H19a2 2 0 0 1-2-2Z`}
      />
      <rect x="16" y={y} width="84" height="27" rx="3" className="sy-o" />
      {handle ? (
        <path
          className="sy-o"
          d={`M47 ${y + 9}v3a4 4 0 0 0 4 4h14a4 4 0 0 0 4-4v-3`}
        />
      ) : null}
    </>
  );
}

/* ---- no gym yet */
const CARD =
  'M29 40h72a6 6 0 0 1 6 6v66a6 6 0 0 1-6 6H29a6 6 0 0 1-6-6V46a6 6 0 0 1 6-6Z';
/** The reader's own pass. They are on it; the gym's place is still empty. */
export function Pass({
  state,
  lean = false,
}: {
  state: 'blank' | 'asking';
  lean?: boolean;
}) {
  const still = useReducedMotionPref();
  const turn = useMotionValue(0);
  const ref = useAttr<SVGGElement>(
    turn,
    'transform',
    (v) => `rotate(${v} 65 0)`,
  );
  useEffect(() => {
    if (still) return void turn.jump(0);
    /* Held up to be looked at, and turned a little. */
    const go =
      state === 'asking'
        ? animate(turn, [turn.get(), -5, 4, -4, 4, -5], { duration: 2.4 })
        : animate(turn, lean ? 3.5 : 0, lean ? PUSH : SWING);
    return () => go.stop();
  }, [lean, state, still, turn]);
  return (
    <Drawing
      width={130}
      height={122}
      name="pass"
      onTap={(side) => {
        if (!still) animate(turn, 0, { ...SWING, velocity: side * -110 });
      }}
    >
      {(tint) => (
        <g className="sy-swings-in">
          <g ref={ref}>
            <path
              className="sy-tube-i"
              d="M62 34C30 16 38 4 65 4S100 16 68 34"
            />
            <path
              className="sy-tube-w"
              d="M62 34C30 16 38 4 65 4S100 16 68 34"
            />
            <path className="sy-b sy-o" d="M59 28h12v12H59Z" />
            <path className="sy-b" d={CARD} />
            <path
              className="sy-s"
              d="M98 41h3a5 5 0 0 1 5 5v66a5 5 0 0 1-5 5H40c40-6 60-30 58-76Z"
            />
            <path className="sy-o" d={CARD} />
            <path className="sy-ink" d="M58 47h14v3H58Z" />
            <circle cx="45" cy="65" r="10" className="sy-s" />
            <circle cx="45" cy="62" r="3.4" className="sy-ink" />
            <path className="sy-ink" d="M39 71a6 5 0 0 1 12 0Z" />
            <circle cx="45" cy="65" r="10" className="sy-o" />
            <path className="sy-l" d="M63 61h26M63 69h14M82 69h3" />
            <rect
              x="31"
              y="84"
              width="68"
              height="25"
              rx="4"
              className="sy-b"
            />
            <rect
              x="31"
              y="84"
              width="68"
              height="25"
              rx="4"
              fill={tint}
              className="sy-strip"
              data-strip
            />
            <rect
              x="31"
              y="84"
              width="68"
              height="25"
              rx="4"
              className="sy-o sy-dash"
              data-asking={state === 'asking' || undefined}
            />
          </g>
        </g>
      )}
    </Drawing>
  );
}

/* ---- nothing here yet, and nothing wrong */
const BOARD =
  'M27 16h72a6 6 0 0 1 6 6v84a6 6 0 0 1-6 6H27a6 6 0 0 1-6-6V22a6 6 0 0 1 6-6Z';
/** A form with its first line free, and a pen lying ready. Nothing is lost here: it just hasn't begun. */
export function Log() {
  const still = useReducedMotionPref();
  const turn = useMotionValue(0);
  const ref = useAttr<SVGGElement>(
    turn,
    'transform',
    (v) => `rotate(${v} 108 62)`,
  );
  return (
    <Drawing
      width={132}
      height={114}
      name="log"
      onTap={(side) => {
        if (!still)
          animate(turn, 0, {
            type: 'spring',
            stiffness: 140,
            damping: 8,
            velocity: side * 200,
          });
      }}
    >
      {(tint) => (
        <>
          <path className="sy-b" d={BOARD} />
          <path
            className="sy-s"
            d="M97 17h2a5 5 0 0 1 5 5v84a5 5 0 0 1-5 5H40c36-8 57-34 57-94Z"
          />
          <path className="sy-o" d={BOARD} />
          <path className="sy-b sy-o" d="M50 9h26v14H50Z" />
          <circle cx="63" cy="9" r="4" className="sy-b sy-o" />
          <rect
            x="31"
            y="35"
            width="56"
            height="17"
            rx="4"
            className="sy-b sy-o"
          />
          {[66, 86].map((v) => (
            <rect
              key={v}
              x="32"
              y={v}
              width="9"
              height="9"
              rx="2.5"
              className="sy-b sy-o"
            />
          ))}
          <path className="sy-l" d="M48 70.5h24M77 70.5h4M48 90.5h16" />
          <g className="sy-lies-down">
            <g ref={ref}>
              <g transform="rotate(24 108 62)">
                <path className="sy-b sy-o" d="M102 88h12l-6 13Z" />
                <path className="sy-ink" d="M106.2 97h3.6l-1.8 4Z" />
                <path className="sy-o" fill={tint} d="M102 34h12v54h-12Z" />
                <path className="sy-l sy-on" d="M106 40v26M106 72v6" />
                <path
                  className="sy-b sy-o"
                  d="M102 34v-5a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v5Z"
                />
              </g>
            </g>
          </g>
        </>
      )}
    </Drawing>
  );
}
