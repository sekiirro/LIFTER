import { expect, it } from 'vitest';
import {
  contrastRatio,
  deriveBrand,
  type Hex,
} from '../../../lib/design/color';
import { SURFACE_TINT } from '../../../lib/platform-owner/themes';

/** What `color-mix(in oklab, …)` does, for the badge of the small Registration screen (look.css). */
const rgb = (h: string) =>
  [1, 3, 5].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
const lab = (h: string) => {
  const [r, g, b] = rgb(h);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};
const hex = (v: number[]) =>
  `#${v
    .map((x) => {
      const c = Math.min(1, Math.max(0, x));
      const s = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
      return Math.round(s * 255)
        .toString(16)
        .padStart(2, '0');
    })
    .join('')}` as Hex;
const mixLab = (a: string, b: string, part: number) => {
  const [x, y] = [lab(a), lab(b)];
  const [L, A, B] = x.map((v, i) => v * part + y[i]! * (1 - part)) as [
    number,
    number,
    number,
  ];
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return hex([
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]);
};
const over = (top: string, ground: string, alpha: number) =>
  `#${[1, 3, 5]
    .map((i) =>
      Math.round(
        parseInt(top.slice(i, i + 2), 16) * alpha +
          parseInt(ground.slice(i, i + 2), 16) * (1 - alpha),
      )
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}` as Hex;

it('keeps the badge of the small Registration screen readable in any brand colour', () => {
  const low: string[] = [];
  const steps = [0, 0x44, 0x88, 0xcc, 0xff];
  for (const r of steps)
    for (const g of steps)
      for (const b of steps) {
        const colour = `#${[r, g, b]
          .map((v) => v.toString(16).padStart(2, '0'))
          .join('')}`.toUpperCase() as Hex;
        for (const theme of ['light', 'dark'] as const) {
          const brand = deriveBrand(colour)[theme];
          const label = theme === 'light' ? '#000000' : '#ffffff';
          const text = mixLab(brand.text, label, 0.74);
          for (const ground of [
            theme === 'light' ? '#ffffff' : '#000000',
            theme === 'light' ? '#ffffff' : '#1c1c1e',
            ...Object.values(SURFACE_TINT).map((t) => t[theme]),
          ]) {
            if (!/^#[0-9a-f]{6}$/i.test(ground)) continue;
            const at = contrastRatio(text, over(brand.fill, ground, 0.1));
            if (at < 4.5)
              low.push(`${colour} ${theme} ${ground} ${at.toFixed(2)}`);
          }
        }
      }
  expect(low).toEqual([]);
});
