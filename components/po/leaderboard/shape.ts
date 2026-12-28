/** The drawing between two orders. Across: 0 is the older order, 100 the newer. Down: pixels. */
export type Shape = {
  y0: number;
  y1: number;
  /** Half its height where it leaves and where it arrives. */
  a: number;
  b: number;
  x0: number;
  x1: number;
  /** How far it runs on under the name. */
  to: number;
};
export const n = (v: number) => Math.round(v * 100) / 100;

export const curve = (y0: number, y1: number, x0 = 0, x1 = 100) => {
  const m = (x0 + x1) / 2;
  return `M${n(x0)},${n(y0)}C${n(m)},${n(y0)} ${n(m)},${n(y1)} ${n(x1)},${n(y1)}`;
};
/** The whole ribbon, `k` of its height (1: all of it), `lift` of its height off centre. */
export const ribbon = (s: Shape, k = 1, lift = 0) => {
  const a = s.a * k,
    b = s.b * k,
    y0 = s.y0 + s.a * lift,
    y1 = s.y1 + s.b * lift,
    m = n((s.x0 + s.x1) / 2),
    [x0, x1, to] = [n(s.x0), n(s.x1), n(s.to)];
  return `M${x0},${n(y0 - a)}C${m},${n(y0 - a)} ${m},${n(y1 - b)} ${x1},${n(y1 - b)}H${to}V${n(y1 + b)}H${x1}C${m},${n(y1 + b)} ${m},${n(y0 + a)} ${x0},${n(y0 + a)}Z`;
};
/** One of its two sides, as a line. */
export const side = (s: Shape, up: 1 | -1) => {
  const m = n((s.x0 + s.x1) / 2),
    y0 = n(s.y0 - s.a * up),
    y1 = n(s.y1 - s.b * up);
  return `M${n(s.x0)},${y0}C${m},${y0} ${m},${y1} ${n(s.x1)},${y1}H${n(s.to)}`;
};
export const mix = (p: Shape, q: Shape, t: number): Shape => {
  const f = (k: keyof Shape) => p[k] + (q[k] - p[k]) * t;
  return {
    y0: f('y0'),
    y1: f('y1'),
    a: f('a'),
    b: f('b'),
    x0: f('x0'),
    x1: f('x1'),
    to: f('to'),
  };
};
/** How far across the ribbon is when it passes a height; null: it never does. */
export function passes(s: Shape, y: number): number | null {
  if ((s.y0 - y) * (s.y1 - y) >= 0) return null;
  let lo = 0,
    hi = 1;
  const at = (t: number) => {
    const e = 3 * t * t - 2 * t * t * t;
    return s.y0 + (s.y1 - s.y0) * e;
  };
  for (let i = 0; i < 18; i++) {
    const t = (lo + hi) / 2;
    if ((at(t) - y) * (s.y0 - y) > 0) lo = t;
    else hi = t;
  }
  const t = (lo + hi) / 2,
    u = 1 - t;
  return s.x0 + (s.x1 - s.x0) * (1.5 * u * u * t + 1.5 * u * t * t + t * t * t);
}
