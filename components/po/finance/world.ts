/**
 * Where everything stands. Each scene is a flat list of numbers, so one spring can carry the whole place from any scene to any
 * other and be turned round halfway: people keep their name, steps keep their slot.
 */
import type { Values } from './motion';
import type { Air, Pool, Step } from './air';

export const TREAD = 15;
/** Narrower than this, Money climbs the page and a salary has the place to itself. */
export const SLIM = 900;
export type Put = {
  x: number;
  /** The feet. */ y: number;
  /** Width of the figure. */ w: number;
  o?: number;
  /** How dark a shadow, 0 to 1. */ s?: number;
};
export type Slot = Omit<Step, 'x0' | 'x1'> & { x0: number; x1: number };
/** Every place a step can have. A scene that does not use one lets it sink into the floor. */
export const SLOTS = 48;
export const AT = {
  money: 0,
  left: 17,
  pillar: 18,
  tier: 20,
  own: 24,
  year: 0,
} as const;

export function world(o: {
  W: number;
  H: number;
  floor: number;
  rtl: boolean;
  people: Map<string, Put>;
  steps: Map<number, Partial<Slot> & { x0: number; x1: number; y: number }>;
  pool?: Pool;
  sun?: Air['sun'];
  cast?: Air['cast'];
}): Values {
  const v: Values = {},
    m = (x: number) => (o.rtl ? o.W - x : x);
  for (const [id, p] of o.people) {
    v[`p|${id}|x`] = m(p.x);
    v[`p|${id}|y`] = p.y;
    v[`p|${id}|w`] = p.w;
    v[`p|${id}|o`] = (p.o ?? 1) * 100;
    v[`p|${id}|s`] = (p.s ?? 1) * 100;
  }
  for (let i = 0; i < SLOTS; i++) {
    const s = o.steps.get(i);
    if (!s) continue;
    const a = m(s.x0),
      b = m(s.x1),
      k = `s|${i}|`;
    v[`${k}a`] = Math.min(a, b);
    v[`${k}b`] = Math.max(a, b);
    v[`${k}y`] = s.y;
    v[`${k}m`] = s.melt ?? 170;
    v[`${k}o`] = (s.a ?? 1) * 100;
    const turn = o.rtl && s.wide !== 1;
    v[`${k}l`] = (turn ? s.r : s.l) ?? 0;
    v[`${k}r`] = (turn ? s.l : s.r) ?? 0;
    v[`${k}t`] = (s.tone ?? 0) * 100;
    v[`${k}d`] = s.d ?? TREAD;
    v[`${k}w`] = (s.wide ?? 0) * 100;
  }
  const pool = o.pool ?? { x: o.W / 2, y: o.floor, r: 10, a: 0 },
    sun = o.sun ?? {
      x: o.W * 0.6,
      y: o.floor - 260,
      r: o.W * 0.5,
      a: 0.12,
      lean: 0,
      long: 1.4,
    };
  const cast = o.cast ?? { x: 0.5, y: 0.62 };
  Object.assign(v, {
    'u|f': o.floor,
    'u|cx': cast.x * 100,
    'u|cy': cast.y * 100,
    'l|x': m(pool.x),
    'l|y': pool.y,
    'l|r': pool.r,
    'l|a': pool.a * 100,
    'u|x': m(sun.x),
    'u|y': sun.y,
    'u|r': sun.r,
    'u|a': sun.a * 1000,
    'u|l': sun.lean * (o.rtl ? -1 : 1) * 100,
    'u|k': sun.long * 100,
  });
  return v;
}
/** The numbers of one frame, as the light needs them. */
export function airOf(v: Values, rtl: boolean, ids: readonly string[]): Air {
  const steps: Step[] = [];
  for (let i = 0; i < SLOTS; i++) {
    const k = `s|${i}|`,
      o = v[`${k}o`];
    if (o === undefined || o < 0.4) continue;
    steps.push({
      x0: v[`${k}a`]!,
      x1: v[`${k}b`]!,
      y: v[`${k}y`]!,
      melt: v[`${k}m`]!,
      a: o / 100,
      l: v[`${k}l`]!,
      r: v[`${k}r`]!,
      tone: v[`${k}t`]! / 100,
      d: v[`${k}d`]!,
      wide: v[`${k}w`]! / 100,
    });
  }
  const shades = ids.flatMap((id) => {
    const o = v[`p|${id}|o`];
    return o === undefined || o < 2
      ? []
      : [
          {
            x: v[`p|${id}|x`]!,
            y: v[`p|${id}|y`]!,
            w: v[`p|${id}|w`]!,
            a: (o / 100) * ((v[`p|${id}|s`] ?? 100) / 100),
          },
        ];
  });
  return {
    dir: rtl ? -1 : 1,
    floor: v['u|f']!,
    cast: {
      x: v['u|cx']! / 100,
      y: Math.abs(v['u|cy']!) < 8 ? 0.08 : v['u|cy']! / 100,
    },
    steps,
    shades,
    pool: { x: v['l|x']!, y: v['l|y']!, r: v['l|r']!, a: v['l|a']! / 100 },
    sun: {
      x: v['u|x']!,
      y: v['u|y']!,
      r: v['u|r']!,
      a: v['u|a']! / 1000,
      lean: v['u|l']! / 100,
      long: v['u|k']! / 100,
    },
  };
}
