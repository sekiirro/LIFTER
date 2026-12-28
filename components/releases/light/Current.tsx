'use client';

/* The light behind an update. It gathers when the update opens and moves on with every part, until it stands at the
   button. Without WebGL, with reduced motion or in a small picture, a still of the same light is shown. */
import { animate, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import {
  borrowLight,
  giveBack,
  QUIET,
  SCENE,
  type Light,
  type SceneName,
} from './shader';
import './light.css';

export const isDark = (el: Element | null) => {
  const t = el?.closest<HTMLElement>('[data-scope-theme],[data-theme]');
  const own = t?.dataset.scopeTheme ?? t?.dataset.theme;
  return own
    ? own === 'dark'
    : typeof window !== 'undefined' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
};

export function Current({
  scene,
  along = 0,
  live,
  long,
  here,
  dawn,
  className = '',
  form = 'wide',
}: {
  /** It was read and confirmed: the light rises until it is all there is. */ dawn?: boolean;
  /** Many words stand on it, so it keeps to the top. */ long?: boolean;
  /** It was already seen as a still: it takes over without rising again. */ here?: boolean;
  /** The still for it: words beside, words under, or a cover without words. */ form?:
    'wide' | 'tall' | 'cover';
  scene: SceneName;
  /** 0 at the first part, 1 at the last one. */ along?: number;
  live?: boolean;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const light = useRef<Light | null>(null);
  /** `not`: it cannot be drawn here, so the still picture stays. */
  const [drawn, setDrawn] = useState<'yes' | 'not' | null>(null);
  const moving = Boolean(live) && !reduced;
  const first = useRef({ scene, along });
  const standing = useRef(Boolean(here));
  useEffect(() => {
    const on = box.current;
    if (!moving || !on) return;
    const own = SCENE[first.current.scene];
    const made = borrowLight({ ...own, light: isDark(on) ? 0 : 1 }, on);
    // No light at all: said a moment later, as everything else about it is.
    if (!made) {
      const t = window.setTimeout(() => setDrawn('not'));
      return () => window.clearTimeout(t);
    }
    let go: ReturnType<typeof animate> | null = null;
    let forget: (() => void) | null = null;
    made.onSize = () => {
      const { scene: s, along: a } = first.current;
      const room = on.clientWidth / Math.max(1, on.clientHeight);
      const wide = room > 1.15;
      made.v.quiet = wide ? next(on, s) : under(on, long);
      // A phone is too narrow to show the ground around it.
      made.v.full = wide ? (SCENE[s].full ?? 0) : 0.8;
      if (forget) return made.draw();
      made.v.core = toward(wide ? own.core! : TALL, a, !wide);
      made.v.amp = standing.current ? (own.amp ?? 1) : 0;
      light.current = made;
      forget = made.ready(
        () => {
          setDrawn('yes');
          if (standing.current) return;
          go = animate(0, 1, {
            duration: 1.1,
            ease: [0.23, 1, 0.32, 1],
            onUpdate: (k) => {
              made.v.amp = (own.amp ?? 1) * k;
              made.v.t = 3 - (1 - k) * 5;
              made.draw();
            },
          });
        },
        () => setDrawn('not'),
      );
    };
    return () => {
      forget?.();
      go?.stop();
      giveBack(made);
      light.current = null;
      setDrawn(null);
    };
  }, [moving, long]);
  useEffect(() => {
    const l = light.current;
    if (!l || (first.current.scene === scene && first.current.along === along))
      return;
    const back = along < first.current.along ? -1 : 1;
    first.current = { scene, along };
    const from = structuredClone(l.v);
    const goal = SCENE[scene];
    const tall = l.v.full > 0.7;
    const core = toward(tall ? TALL : goal.core!, along, tall);
    const quiet = !box.current
      ? from.quiet
      : tall
        ? under(box.current, long)
        : next(box.current, scene);
    const mix = (a: number, b: number, k: number) => a + (b - a) * k;
    const go = animate(0, 1, {
      type: 'spring',
      duration: 0.9,
      bounce: 0,
      onUpdate: (k) => {
        l.v.core = [
          mix(from.core[0], core[0], k),
          mix(from.core[1], core[1], k),
        ];
        l.v.tilt = mix(from.tilt, goal.tilt!, k);
        if (!tall) l.v.full = mix(from.full, goal.full ?? 0, k);
        l.v.wide = mix(from.wide, goal.wide!, k);
        l.v.seed = mix(from.seed, goal.seed!, k);
        l.v.amp =
          mix(from.amp, goal.amp ?? 1, k) *
          (1 + 0.25 * Math.sin(Math.PI * Math.min(1, k)));
        l.v.quiet = [
          quiet[0],
          mix(from.quiet[1], quiet[1], k),
          mix(from.quiet[2], quiet[2], k),
          mix(from.quiet[3], quiet[3], k),
        ];
        l.v.t = from.t + back * 2.2 * k;
        l.draw();
      },
      onComplete: () => {
        l.v.amp = goal.amp ?? 1;
      },
    });
    return () => go.stop();
  }, [scene, along, long]);
  useEffect(() => {
    const l = light.current;
    if (!l || !dawn) return;
    const from = structuredClone(l.v);
    const mix = (a: number, b: number, k: number) => a + (b - a) * k;
    const go = animate(0, 1, {
      duration: 0.62,
      ease: [0.23, 1, 0.32, 1],
      onUpdate: (k) => {
        l.v.core = [mix(from.core[0], 0.5, k), mix(from.core[1], 0.62, k)];
        l.v.wide = mix(from.wide, 5, k);
        l.v.amp = mix(from.amp, 6, k * k);
        l.v.full = mix(from.full, 1, k);
        l.v.quiet = [
          from.quiet[0],
          from.quiet[1],
          mix(from.quiet[2], 1.6, k),
          mix(from.quiet[3], 3, k),
        ];
        l.v.t = from.t + 1.6 * k;
        l.draw();
      },
    });
    return () => go.stop();
  }, [dawn]);
  return (
    <div
      ref={box}
      className={`lt ${className}`}
      data-scene={scene}
      data-form={form}
      data-live={drawn === 'yes' || (moving && !here && !drawn) || undefined}
      aria-hidden
    />
  );
}
type Four = [number, number, number, number];
const wordsIn = (el: HTMLElement) => {
  const all = el.closest('.ms-card')?.querySelectorAll('.ms-words > *');
  return all?.[all.length - 1]?.getBoundingClientRect();
};
/** Where words stand beside the light: as far as they really reach. The light is mirrored with the page. */
function next(el: HTMLElement, scene: SceneName): Four {
  const box = el.getBoundingClientRect();
  const words = wordsIn(el);
  if (!words || !box.width) return [...QUIET.wide] as Four;
  // Words alone have the whole card. The light is their horizon, and it begins below the last line.
  if (scene === 'words' || scene === 'notice')
    return [
      -0.3,
      1.3,
      Math.min(
        0.5,
        Math.max(0.1, (box.bottom - words.bottom) / box.height - 0.08),
      ),
      1.3,
    ];
  const rtl = getComputedStyle(el).direction === 'rtl';
  const end =
    (rtl ? box.right - words.left : words.right - box.left) / box.width;
  return [
    QUIET.wide[0],
    Math.min(0.7, Math.max(QUIET.wide[1], end + 0.03)),
    QUIET.wide[2],
    QUIET.wide[3],
  ];
}
/** Where words stand under the light: it steps back from the first line down, however many there are. */
function under(el: HTMLElement, long?: boolean): Four {
  const still = long ? QUIET.long : QUIET.tall;
  const words = wordsIn(el);
  const box = el.getBoundingClientRect();
  if (!words || !box.height) return [...still] as Four;
  const top = (box.bottom - Math.max(box.top, words.top)) / box.height;
  return [
    still[0],
    still[1],
    still[2],
    Math.min(0.9, Math.max(still[3], top - 0.02)),
  ] as Four;
}
const TALL: [number, number] = [0.55, 0.74];
/** Every part brings it nearer to the button, at the start of the foot. */
function toward(
  core: [number, number],
  along: number,
  tall: boolean,
): [number, number] {
  const k = along * (tall ? 0.86 : 0.62);
  const end = tall ? [0.5, 0.04] : [0.2, 0.1];
  return [core[0] + (end[0]! - core[0]) * k, core[1] + (end[1]! - core[1]) * k];
}
