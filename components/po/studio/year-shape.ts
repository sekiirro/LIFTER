/** The year as geometry: one smooth line for people, one for money, joined at the months. */
import type { Month } from '../../../lib/platform-owner/workspace-studio-model';

type Pt = [number, number];
/** A smooth line that never rises above or dips below the months it joins. */
function curve(p: Pt[]): string {
  if (p.length < 2) return '';
  const n = p.length;
  const dx = p.slice(1).map((q, i) => q[0] - p[i]![0]);
  const m = p.slice(1).map((q, i) => (q[1] - p[i]![1]) / (dx[i]! || 1));
  const s = p.map((_, i) => {
    if (i === 0) return m[0]!;
    if (i === n - 1) return m[n - 2]!;
    const a = m[i - 1]!;
    const b = m[i]!;
    return a * b <= 0
      ? 0
      : (3 * (dx[i - 1]! + dx[i]!)) /
          ((2 * dx[i]! + dx[i - 1]!) / a + (dx[i]! + 2 * dx[i - 1]!) / b);
  });
  const f = (v: number) => v.toFixed(2);
  return p
    .slice(1)
    .map((q, i) => {
      const a = p[i]!;
      const d = dx[i]! / 3;
      return `C${f(a[0] + d)} ${f(a[1] + s[i]! * d)} ${f(q[0] - d)} ${f(q[1] - s[i + 1]! * d)} ${f(q[0])} ${f(q[1])}`;
    })
    .join('');
}
export function shape(
  months: Month[],
  width: number,
  up: number,
  down: number,
  gap: number,
  top: number,
  low: number,
  part = 1,
) {
  const w = width / 12;
  /* Where a month reaches its own level, as a part of its width. Narrow months turn sooner, or they would look like blocks. */
  const HOLD = w < 40 ? 0.34 : 0.27;
  const first = months.findIndex((m) => m.joined !== null);
  const line = (
    get: (m: Month) => number | null,
    size: number,
    y: (v: number) => number,
    zero: number,
  ) => {
    const pts: Pt[] = months.flatMap((m, i) => {
      const v = get(m);
      if (v === null) return [];
      /* Every month holds its own level for most of its width and turns into the next one near the edge. A lit month
         is then as tall as its number, and a month with nothing is empty. The one still running ends today. */
      const to = i === 11 ? Math.max(part, HOLD * 2) : 1 - HOLD;
      return [
        [(i + HOLD) * w, y(v * size)],
        [(i + to) * w, y(v * size)],
      ] as Pt[];
    });
    const start = first * w;
    const end = (11 + part) * w;
    /* Both ends carry on in the direction they were going, so the year is cut, not levelled off. */
    const on = (from: Pt, to: Pt | undefined, x: number) => {
      if (!to || to[0] === from[0]) return from[1];
      const y =
        from[1] + ((from[1] - to[1]) / (from[0] - to[0])) * (x - from[0]) * 0.6;
      return zero === up ? Math.min(zero, y) : Math.max(zero, y);
    };
    const all: Pt[] = [
      [start, first > 0 ? zero : on(pts[0]!, pts[1], start)],
      ...pts,
      [end, on(pts.at(-1)!, pts.at(-2), end)],
    ];
    const body = curve(all);
    const from = `${all[0]![0].toFixed(2)} ${all[0]![1].toFixed(2)}`;
    return {
      stroke: `M${from}${body}`,
      area: `M${start.toFixed(2)} ${zero}L${from}${body}L${end.toFixed(2)} ${zero}Z`,
      pts,
    };
  };
  const a = line(
    (m) => m.joined,
    up / top,
    (v) => up - v,
    up,
  );
  const base = up + gap;
  const b = line(
    (m) => m.egp,
    down / low,
    (v) => base + v,
    base,
  );
  return {
    up: a.area,
    down: b.area,
    upLine: a.stroke,
    downLine: b.stroke,
    a: a.pts,
    b: b.pts,
    first,
  };
}

/** A month in which more was given back than came in is drawn empty; its figure says the rest. */
export const drawn = (months: Month[]): Month[] =>
  months.some((m) => (m.egp ?? 0) < 0)
    ? months.map((m) => ({
        ...m,
        egp: m.egp === null ? null : Math.max(0, m.egp),
      }))
    : months;

const cairoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });
export const spot = (at: string | number) => {
  const [y, m, d] = cairoDay.format(new Date(at)).split('-').map(Number) as [
    number,
    number,
    number,
  ];
  return {
    key: `${y}-${String(m).padStart(2, '0')}`,
    part: (d - 0.5) / new Date(Date.UTC(y, m, 0)).getUTCDate(),
  };
};
