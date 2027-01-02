import {
  brandTextGrounds,
  contrastRatio,
  deriveBrand,
  DEFAULT_BRAND,
  fromOklch,
  nearest,
  parseHex,
  toOklch,
  type Hex,
} from './color';
import { modes } from './tokens';

/**
 * One published workspace colour, seen as light and as material (W02-A-frame, CONTRACT.md v2).
 *
 * deriveBrand() answers "which fill, which text"; it stays the only source of buttons and links. This adds the rest of
 * the family. A colour does not only get paler or blacker: lit, it leans to the nearest warm or cool light, and in the
 * shade the other way. So orange runs from amber to copper, blue from clear water to indigo, never to pink or grey.
 */
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => ((r * 180) / Math.PI + 360) % 360;
const WHITE: Hex = '#FFFFFF';
const INK: Hex = '#0B0C0E';
/** Where a hue goes when lit and when in the shade, and how far at most. Judged by eye on real gym colours. */
const TURNS: readonly (readonly [
  below: number,
  lit: number,
  far: number,
  shade: number,
])[] = [
  [30, 44, 16, 18], // red: ember, wine
  [75, 78, 40, 44], // orange: amber, copper
  [125, 90, 14, 62], // yellow: sunlight, bronze
  [215, 190, 30, 172], // green: mint, bottle green
  [285, 212, 34, 272], // blue: clear water, indigo
  [345, 322, 18, 282], // violet: orchid, ink
  [361, 372, 18, 362], // rose: coral, plum
];

const apart = (from: number, to: number) => ((to - from + 540) % 360) - 180;
function toward(h: number, to: number, most: number) {
  const by = apart(h, to);
  return h + Math.sign(by) * Math.min(Math.abs(by), most);
}

/** The strongest colour of this hue that the screen can show at this lightness: hue is kept, chroma gives way. */
function shown(l: number, c: number, h: number): Hex {
  let lo = 0,
    hi = c;
  const fits = (x: number) => {
    const back = toOklch(fromOklch({ l, c: x, h: rad(h) }));
    return Math.abs(back.c - x) < 0.006 && Math.abs(back.l - l) < 0.006;
  };
  if (!fits(c)) {
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
  } else lo = c;
  return fromOklch({ l, c: lo, h: rad(h) });
}

export type GymMode = {
  /** Words in the colour, also on both washes, on every page tone and on the gym's own chips. */
  text: Hex;
  /** Barely there: a selected or lit surface. */
  wash: Hex;
  washStrong: Hex;
  line: Hex;
  /** The one mark a chart is about; 3:1 on the page and on a card. */
  data: Hex;
  /** Five steps, 1 nearest to the surface. 3 to 5 stand alone (3:1); 1 and 2 need a neighbour or a label. */
  ramp: readonly [Hex, Hex, Hex, Hex, Hex];
  /** Colour of the light behind something. Always used thinned. */
  glow: Hex;
};
export type GymLight = {
  /** The gym's card and mark, one object in both themes. `ink` is readable on `mid` and `deep`. */
  material: { lit: Hex; mid: Hex; deep: Hex; ink: Hex };
  light: GymMode;
  dark: GymMode;
};

export function deriveGymLight(input: string | null | undefined): GymLight {
  const source =
    (typeof input === 'string' ? parseHex(input) : null) ?? DEFAULT_BRAND;
  const lch = toOklch(source);
  const brand = deriveBrand(source);
  const h = deg(lch.h);
  /* Black, white and grey have no hue worth turning. */
  const plain = lch.c < 0.035;
  const c = plain ? Math.min(lch.c, 0.012) : lch.c;
  const [, sun, far, dusk] = TURNS.find(([below]) => h < below)!;
  const lit = plain ? h : toward(h, sun, far);
  const shade = plain ? h : toward(h, dusk, 14);
  /** The hue at a lightness: lit above, itself in the middle, shade below. */
  const hue = (l: number) => {
    const turn = (to: number, t: number) =>
      h + apart(h, to) * Math.max(0, Math.min(1, t));
    return l > 0.62
      ? turn(lit, (l - 0.62) / 0.22)
      : turn(shade, (0.62 - l) / 0.26);
  };
  const at = (l: number, k = 1) => shown(l, c * k, hue(l));

  const pale = lch.l >= 0.75;
  const mid = pale
    ? source
    : nearest(source, (x) => contrastRatio(x, WHITE) >= 4.6).hex;
  const m = toOklch(mid).l;
  const material = plain
    ? pale
      ? { lit: at(0.99), mid, deep: at(Math.max(0.72, m - 0.12)), ink: INK }
      : { lit: at(0.56), mid: at(0.3), deep: at(0.19), ink: WHITE }
    : pale
      ? { lit: at(0.95, 0.7), mid, deep: at(m - 0.09, 1.25), ink: INK }
      : {
          lit: at(Math.max(0.72, m + 0.16)),
          mid,
          deep: at(m - 0.17, 0.82),
          ink: WHITE,
        };

  const forMode = (mode: 'light' | 'dark'): GymMode => {
    const day = mode === 'light';
    const { bg, card } = modes[mode];
    const wash = day ? at(0.967, 0.13) : at(0.258, 0.22);
    /* The chips the shared pages make of the gym's fill, on every tone of page. */
    const chips = brandTextGrounds(brand[mode].fill, mode);
    const washStrong = day ? at(0.93, 0.3) : at(0.32, 0.4);
    const over = (x: Hex, on: readonly Hex[], min: number) =>
      on.every((s) => contrastRatio(x, s) >= min);
    const step = (l: number, k: number, min = 0) =>
      nearest(at(l, k), (x) => over(x, [bg, card], min)).hex;
    return {
      wash,
      washStrong,
      line: day ? at(0.86, 0.5) : at(0.42, 0.55),
      text: nearest(
        day ? at(Math.min(0.5, lch.l)) : at(Math.max(0.78, lch.l)),
        (x) =>
          over(x, [bg, card, wash, washStrong], 4.6) && over(x, chips, 4.5),
      ).hex,
      data: nearest(source, (x) => over(x, [bg, card], 3.05)).hex,
      ramp: day
        ? [
            step(0.9, 0.42),
            step(0.79, 0.85),
            step(0.65, 1, 3.05),
            step(0.51, 1, 4.5),
            step(0.36, 0.8, 7),
          ]
        : [
            step(0.36, 0.6),
            step(0.47, 0.85),
            step(0.61, 1, 3.05),
            step(0.75, 1, 4.5),
            step(0.89, 0.6, 7),
          ],
      glow: day ? at(0.8, 1.05) : at(0.66, 1),
    };
  };
  return { material, light: forMode('light'), dark: forMode('dark') };
}

const rule = (g: GymLight, mode: 'light' | 'dark') => {
  const v = g[mode];
  return [
    `--gym-lit:${g.material.lit}`,
    `--gym-mid:${g.material.mid}`,
    `--gym-deep:${g.material.deep}`,
    `--gym-ink:${g.material.ink}`,
    `--gym-text:${v.text}`,
    `--gym-wash:${v.wash}`,
    `--gym-wash-strong:${v.washStrong}`,
    `--gym-line:${v.line}`,
    `--gym-data:${v.data}`,
    ...v.ramp.map((x, i) => `--gym-ramp-${i + 1}:${x}`),
    `--gym-glow:${v.glow}`,
  ].join(';');
};

/** The card's own spring (visual duration 0.34 s, no bounce), for a page that moves with the frame. */
export const GYM_SETTLE = {
  type: 'spring',
  visualDuration: 0.34,
  bounce: 0,
} as const;
const SPRING =
  'linear(0.0, 0.079, 0.236, 0.403, 0.551, 0.671, 0.764, 0.833, 0.883, 0.919, 0.945, 0.962, 0.974, 0.983, 0.988, 0.992, 1)';

/** Ready-made light and movement. Built only from the names above, so they follow the colour, the theme and the side. */
const lighting = (turn: number) =>
  `--gym-surface:linear-gradient(${turn}deg,var(--gym-deep),var(--gym-mid) 72%,var(--gym-lit) 160%)`;
const thin = (name: string, much: number) =>
  `color-mix(in oklab,var(--gym-${name}) ${much}%,transparent)`;
const LIGHTING = [
  /* Order matters: the side and the theme come after the plain rule. */
  `html:root{${lighting(118)};--gym-lift:0 1px 2px ${thin('deep', 16)},0 12px 28px -8px ${thin('deep', 26)};--gym-halo:radial-gradient(closest-side,${thin('glow', 34)},transparent);--gym-shine:${thin('ink', 14)}}`,
  `html:root[data-theme='dark']{--gym-lift:0 0 0 0.5px ${thin('ink', 14)},0 12px 32px -12px ${thin('glow', 20)};--gym-halo:radial-gradient(closest-side,${thin('glow', 26)},transparent)}`,
  `html:root[dir='rtl']{${lighting(242)}}`,
  `html:root{--gym-quick:150ms;--gym-move:480ms;--gym-ease:cubic-bezier(0.32,0.72,0,1);--gym-settle:${SPRING}}`,
  `@media (prefers-reduced-motion:reduce){html:root{--gym-quick:0ms;--gym-move:0ms}}`,
].join('');

/** At the root, like brandPageCss: menus, dialogs and SVG drawn outside the page read the same family. */
export function gymPageCss(g: GymLight): string {
  return [
    `html:root{${rule(g, 'light')}}`,
    `html:root[data-theme='dark']{${rule(g, 'dark')}}`,
    `@media (prefers-color-scheme:dark){html:root:not([data-theme='light']){${rule(g, 'dark')}}}`,
    LIGHTING,
  ].join('');
}
