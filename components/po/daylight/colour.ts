/** Colour in the terms a person moves it by (hue, strength, light), and the colours a logo already has. */
import { parseHex, type Hex } from '../../../lib/design/color';

export type Hsv = { h: number; s: number; v: number };
export function toHsv(hex: string): Hsv {
  const c = parseHex(hex) ?? '#0071E3';
  const [r, g, b] = [1, 3, 5].map(
    (i) => parseInt(c.slice(i, i + 2), 16) / 255,
  ) as [number, number, number];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const h = !d
    ? 0
    : max === r
      ? ((g - b) / d) % 6
      : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max };
}
export function toHex({ h, s, v }: Hsv): Hex {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(5)}${f(3)}${f(1)}`.toUpperCase() as Hex;
}
/** Up to five colours that carry a picture. Paper, ink and near doubles are left out unless there is nothing else. */
export async function coloursOf(src: string): Promise<Hex[]> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const n = 72;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, n, n);
  const { data } = ctx.getImageData(0, 0, n, n);
  const bins = new Map<
    string,
    { n: number; r: number; g: number; b: number }
  >();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 160) continue;
    const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
    const key = `${r >> 4},${g >> 4},${b >> 4}`;
    const bin = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    bin.n++;
    bin.r += r;
    bin.g += g;
    bin.b += b;
    bins.set(key, bin);
  }
  const all = [...bins.values()]
    .map((x) => {
      const hex = `#${[x.r, x.g, x.b]
        .map((v) =>
          Math.round(v / x.n)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')}`.toUpperCase() as Hex;
      const { s, v } = toHsv(hex);
      return { hex, s, v, weight: x.n * (0.15 + s) * (v > 0.12 ? 1 : 0.3) };
    })
    .sort((a, b) => b.weight - a.weight);
  const out: Hex[] = [];
  const far = (a: Hex, b: Hex) =>
    [1, 3, 5].reduce(
      (d, i) =>
        d +
        Math.abs(
          parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16),
        ),
      0,
    ) > 90;
  for (const pass of [
    (x: (typeof all)[0]) => x.s > 0.18 && x.v > 0.15,
    () => true,
  ])
    for (const x of all)
      if (
        out.length < (out.length && pass(all[0]!) ? 5 : 4) &&
        pass(x) &&
        out.every((o) => far(o, x.hex))
      )
        out.push(x.hex);
  return out.slice(0, 5);
}
