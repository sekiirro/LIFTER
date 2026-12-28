/** The drawing under the month: running totals, and one curve that never rises or falls between two days when the money did not. */
export type Point = readonly [number, number];

/** 0 at the start, then the total at the end of each day. */
export const running = (days: readonly string[]) =>
  days.reduce<number[]>((a, d) => [...a, a.at(-1)! + Number(d)], [0]);

/** Monotone cubic (Fritsch and Carlson): passes through every point and invents no peak between them. */
export function curve(p: readonly Point[]) {
  const n = p.length;
  const slope = p.slice(1).map(([x, y], i) => (y - p[i]![1]) / (x - p[i]![0]));
  const m = p.map((_, i) => {
    if (i === 0) return slope[0] ?? 0;
    if (i === n - 1) return slope[n - 2]!;
    const [a, b] = [slope[i - 1]!, slope[i]!];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  const f = (v: number) => Math.round(v * 100) / 100;
  const path = p
    .map(([x, y], i) => {
      if (!i) return `M${f(x)},${f(y)}`;
      const [px, py] = p[i - 1]!;
      const h = (x - px) / 3;
      return `C${f(px + h)},${f(py + m[i - 1]! * h)} ${f(x - h)},${f(y - m[i]! * h)} ${f(x)},${f(y)}`;
    })
    .join('');
  /** Height of the curve at any place. */
  const at = (x: number) => {
    if (x <= p[0]![0]) return p[0]![1];
    const i = p.findIndex(([px]) => px >= x);
    if (i < 0) return p[n - 1]![1];
    const [x0, y0] = p[i - 1]!;
    const [x1, y1] = p[i]!;
    const h = x1 - x0;
    const t = (x - x0) / h;
    const u = 1 - t;
    return (
      y0 * (1 + 2 * t) * u * u +
      m[i - 1]! * h * t * u * u +
      y1 * t * t * (3 - 2 * t) -
      m[i]! * h * t * t * u
    );
  };
  return { path, at };
}

/** The day this month went past a level and did not come back under it, or null. */
export function passed(total: readonly number[], level: number) {
  if (total.at(-1)! <= level) return null;
  let d = total.length - 1;
  while (d > 0 && total[d - 1]! > level) d--;
  return d;
}
