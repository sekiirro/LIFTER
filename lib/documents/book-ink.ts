/**
 * The colours a book is printed in, made from the workspace's one colour. Every tone keeps that colour's hue; lightness is
 * chosen for the job and every pair that carries words is measured, so a pale, a black or a neon brand stays readable.
 */
import { contrastRatio, parseHex, type Hex } from '../design/color';

type Lch = { l: number; c: number; h: number };
const lin = (v: number) =>
  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const gam = (v: number) =>
  v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;

export function toLch(hex: Hex): Lch {
  const [r, g, b] = [1, 3, 5].map((i) =>
    lin(parseInt(hex.slice(i, i + 2), 16) / 255),
  ) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    c: Math.hypot(a, bb),
    h: Math.atan2(bb, a),
  };
}
function channels({ l, c, h }: Lch) {
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
}
/** Gives up vividness, never hue or lightness, when a screen cannot show the colour. */
export function fromLch({ l, c, h }: Lch): Hex {
  let lo = 0;
  let hi = c;
  const fits = (x: number) =>
    channels({ l, c: x, h }).every((v) => v > -0.0005 && v < 1.0005);
  if (!fits(c))
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
  else lo = c;
  return `#${channels({ l, c: lo, h })
    .map((v) =>
      Math.round(Math.max(0, Math.min(1, gam(Math.max(0, v)))) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase()}` as Hex;
}
/** The nearest lightness, in one direction, at which this colour can be read on `on`. */
function readable(from: Lch, on: Hex, ratio: number, to: 0 | 1): Hex {
  let c = { ...from };
  for (let i = 0; i <= 100 && contrastRatio(fromLch(c), on) < ratio; i++)
    c = { ...c, l: to ? Math.min(1, c.l + 0.01) : Math.max(0, c.l - 0.01) };
  return fromLch(c);
}
export const inkOn = (field: Hex): Hex => {
  if (contrastRatio('#FFFFFF', field) >= 4.5) return '#FFFFFF';
  /* Between the two there is a narrow band of greys that only true black can be read on. */
  return contrastRatio('#101114', field) >= 4.5 ? '#101114' : '#000000';
};

export type BookInk = Record<string, string>;
export type BookStyle = 'pulse' | 'spectrum' | 'elite';

/** A book asks for the same few colours on every line. */
function once<T>(make: (brand: Hex, n: number) => T) {
  const known = new Map<string, T>();
  return (brand: Hex, n: number) => {
    const key = `${brand}${n}`;
    let it = known.get(key);
    if (!it) {
      if (known.size > 60) known.clear();
      known.set(key, (it = make(brand, n)));
    }
    return it;
  };
}
/** One hue from light to deep, one step per chapter. The brand itself sits where its own lightness puts it. */
export const ramp = once(
  (brand: Hex, n: number): { field: Hex; ink: Hex }[] => {
    const b = toLch(brand);
    const c = Math.min(b.c, 0.19);
    return Array.from({ length: n }, (_, i) => {
      /* One alone is the brand's own colour. */
      if (n === 1) {
        const field = fromLch({
          l: Math.min(0.88, Math.max(0.3, b.l)),
          c: b.c,
          h: b.h,
        });
        return { field, ink: inkOn(field) };
      }
      const t = i / (n - 1);
      const l = 0.86 - t * 0.46;
      /* Vivid in the middle, quiet at both ends, as printed inks are. */
      const field = fromLch({
        l,
        c: c * (0.62 + 0.38 * Math.sin(Math.PI * t)),
        h: b.h,
      });
      return { field, ink: inkOn(field) };
    });
  },
);

/**
 * Pale steps of the same hue, one per meal or exercise, light to deep: what each stands on. Everything written on a step is
 * measured against that step.
 */
export const steps = once((brand: Hex, n: number): BookInk[] => {
  const b = toLch(brand);
  const c = b.c < 0.02 ? 0 : b.c;
  const by = Math.min(0.026, 0.12 / Math.max(1, n - 1));
  return Array.from({ length: n }, (_, i) => {
    const l = 0.962 - by * i;
    const band = fromLch({
      l,
      c: Math.min(c * 0.5, 0.014 + (0.962 - l) * 0.5),
      h: b.h,
    });
    return {
      band,
      lift: fromLch({
        l: l + (1 - l) * 0.55,
        c: Math.min(c * 0.25, 0.008 + (0.962 - l) * 0.2),
        h: b.h,
      }),
      soft: readable({ l: 0.46, c: Math.min(c, 0.03), h: b.h }, band, 4.8, 0),
      strong: readable(
        { l: Math.min(b.l, 0.54), c: Math.min(c, 0.19), h: b.h },
        band,
        4.8,
        0,
      ),
    };
  });
});

/** `onPaper`: Pulse is light on dark for a phone in a dim gym. Through a printer that is a sheet of black, so there it is ink on white. */
export function bookInk(
  hex: string,
  style: BookStyle,
  onPaper = false,
): BookInk {
  const brand = parseHex(hex) ?? ('#0071E3' as Hex);
  const b = toLch(brand);
  /* Greys stay grey: no hue is invented for a brand that has none. */
  const c = b.c < 0.02 ? 0 : b.c;
  if (style === 'pulse' && onPaper)
    return {
      paper: '#FFFFFF',
      raise: '#FFFFFF',
      glow: '#FFFFFF',
      ink: fromLch({ l: 0.2, c: Math.min(c, 0.02), h: b.h }),
      soft: fromLch({ l: 0.46, c: Math.min(c, 0.02), h: b.h }),
      faint: fromLch({ l: 0.82, c: Math.min(c, 0.02), h: b.h }),
      beat: readable(
        { l: Math.min(b.l, 0.56), c: Math.min(c, 0.17), h: b.h },
        '#FFFFFF',
        4.8,
        0,
      ),
      mark: brand,
      onMark: inkOn(brand),
    };
  if (style === 'pulse') {
    const paper = fromLch({ l: 0.175, c: Math.min(c, 0.02), h: b.h });
    return {
      paper,
      raise: fromLch({ l: 0.235, c: Math.min(c, 0.03), h: b.h }),
      glow: fromLch({ l: 0.42, c: Math.min(c, 0.15), h: b.h }),
      ink: fromLch({ l: 0.965, c: Math.min(c, 0.006), h: b.h }),
      soft: fromLch({ l: 0.76, c: Math.min(c, 0.02), h: b.h }),
      faint: fromLch({ l: 0.42, c: Math.min(c, 0.03), h: b.h }),
      beat: readable(
        { l: Math.max(b.l, 0.68), c: Math.min(c, 0.17), h: b.h },
        paper,
        5,
        1,
      ),
      mark: brand,
      onMark: inkOn(brand),
    };
  }
  if (style === 'spectrum')
    return {
      paper: '#FFFFFF',
      ink: fromLch({ l: 0.22, c: Math.min(c, 0.025), h: b.h }),
      soft: fromLch({ l: 0.47, c: Math.min(c, 0.03), h: b.h }),
      tint: fromLch({ l: 0.965, c: Math.min(c, 0.016), h: b.h }),
      tint2: fromLch({ l: 0.925, c: Math.min(c, 0.034), h: b.h }),
      strong: readable(
        { l: Math.min(b.l, 0.56), c: Math.min(c, 0.19), h: b.h },
        '#F3F4F6',
        4.6,
        0,
      ),
      mark: brand,
      onMark: inkOn(brand),
    };
  const paper = fromLch({ l: 0.972, c: Math.min(c, 0.007), h: b.h });
  const plate = fromLch({ l: 0.31, c: Math.min(c * 0.62, 0.085), h: b.h });
  return {
    paper,
    ink: fromLch({ l: 0.255, c: Math.min(c * 0.5, 0.06), h: b.h }),
    soft: fromLch({ l: 0.46, c: Math.min(c * 0.5, 0.055), h: b.h }),
    line: fromLch({ l: 0.8, c: Math.min(c * 0.35, 0.03), h: b.h }),
    plate,
    onPlate: fromLch({ l: 0.95, c: Math.min(c, 0.012), h: b.h }),
    mid: fromLch({ l: 0.62, c: Math.min(c * 0.7, 0.09), h: b.h }),
    mark: brand,
    onMark: inkOn(brand),
  };
}
