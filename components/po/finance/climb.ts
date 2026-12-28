/** Money, seen from the side: what came in on the left, one step for each salary, and what is left at the top. */
import type { SalaryRow, View } from './model';
import { AT, TREAD, type Put, type Slot } from './world';

export type Tread = {
  id: string;
  rows: SalaryRow[];
  minor: number;
  /** All salaries up to and with this one. */ sum: number;
  x0: number;
  x1: number;
  y: number;
  on: 'solid' | 'part' | 'drawn';
};
export type Pour = {
  id: string;
  name: string;
  minor: number;
  y0: number;
  y1: number;
  more?: number;
};
export type MoneyPlan = ReturnType<typeof moneyPlan>;

export function moneyPlan({
  W,
  H,
  rows,
  apart,
  view,
  level,
  most,
}: {
  W: number;
  H: number;
  rows: SalaryRow[];
  apart: SalaryRow[];
  view: View;
  /** How much of the month's share is there, in the picture. */ level: number;
  /** The highest the picture must reach, so nothing jumps while a day or a rate is tried. */ most: number;
}) {
  const phone = false,
    floor = H - 60,
    total = rows.reduce((n, r) => n + r.net!, 0);
  const tall = Math.max(total, most, 1),
    high = Math.max(
      190,
      Math.min(430, H * 0.56, floor - (view.ws ? 300 : 316)),
    ),
    k = high / tall;
  const post = 0,
    pillar = 24,
    xs = W < 1000 ? 218 : 262,
    end = Math.max(178, W * 0.16),
    xe = W - end;
  const fit = Math.max(3, Math.min(16, Math.floor((xe - xs) / 50))),
    per = Math.max(1, Math.ceil(rows.length / fit)),
    w = (xe - xs) / Math.max(1, Math.ceil(rows.length / per));
  const treads: Tread[] = [];
  let sum = 0;
  for (let i = 0; i < rows.length; i += per) {
    const some = rows.slice(i, i + per),
      minor = some.reduce((n, r) => n + r.net!, 0),
      from = sum;
    sum += minor;
    const at = treads.length;
    treads.push({
      id: some[0]!.staff.id,
      rows: some,
      minor,
      sum,
      x0: xs + at * w,
      x1: xs + (at + 1) * w,
      y: floor - sum * k,
      on: sum <= level ? 'solid' : from < level ? 'part' : 'drawn',
    });
  }
  const y = (minor: number) => floor - minor * k,
    over = level - total;
  /* The figures: as large as the tread allows, but never larger than they are on the Team page. */
  const size = Math.min(78, w * (per > 1 ? 0.8 : 0.96));
  const people = new Map<string, Put>(),
    steps = new Map<
      number,
      Partial<Slot> & { x0: number; x1: number; y: number }
    >();
  treads.forEach((t, i) => {
    const n = t.rows.length,
      pitch = n > 1 ? Math.min(size * 0.5, (w - size * 0.72) / (n - 1)) : 0;
    t.rows.forEach((r, j) =>
      people.set(r.staff.id, {
        x: (t.x0 + t.x1) / 2 + (j - (n - 1) / 2) * pitch,
        y: t.y - TREAD * 0.42,
        w: size,
      }),
    );
    /* What is not covered has no body. A half covered step is solid up to where the money reaches. */
    const top = Math.max(t.y, y(level)),
      lit = level > t.sum - t.minor;
    /* Where the money ends the last solid step runs on as a level, and the people above it stand on steps that are only drawn. */
    const last = level < total && lit && !(level > t.sum);
    steps.set(AT.money + i, {
      x0: t.x0,
      x1: last ? W + 40 : t.x1,
      y: lit ? top : level > 0 ? y(level) : floor,
      melt: Math.max(60, floor + 20 - (lit ? top : y(level))),
      a: lit ? 1 : 0,
      l: i ? 0 : 14,
      r: last ? 150 : 0,
      tone: 0,
      d: t.on === 'solid' ? TREAD : 0.6,
    });
  });
  const left =
    over > 0 && rows.length
      ? { x0: xe, x1: W, y: y(level), minor: over }
      : null;
  if (level > 0)
    steps.set(AT.pillar, {
      x0: post,
      x1: pillar,
      y: y(level),
      melt: Math.max(1, floor - y(level)),
      a: 1,
      tone: 0,
      d: TREAD,
      wide: 0.8,
    });
  if (left)
    steps.set(AT.left, {
      x0: left.x0,
      x1: left.x1 + 40,
      y: left.y,
      melt: Math.max(60, floor + 20 - left.y),
      a: 1,
      r: 130,
      tone: 0,
      d: TREAD,
    });
  const spare = Math.min(70, size * 0.86);
  if (rows.length)
    apart.forEach((r, i) =>
      people.set(r.staff.id, {
        x: W - spare * 0.62 - i * Math.max(spare * 1.14, 76),
        y: floor + 6,
        w: spare,
      }),
    );
  else if (apart.length) {
    /* Nobody has a salary yet, so there is no stair. They stand on its first step, which is only drawn. */
    const from = xs + 30,
      gap = Math.min(170, (W - from) / apart.length),
      big = Math.min(118, gap * 0.94),
      mid = (from + W) / 2;
    apart.forEach((r, i) =>
      people.set(r.staff.id, {
        x: mid + (i - (apart.length - 1) / 2) * gap,
        y: floor - 6,
        w: big,
      }),
    );
    steps.set(AT.money, {
      x0: from - 30,
      x1: W + 40,
      y: floor,
      melt: 60,
      a: 0.34,
      l: 40,
      r: 60,
      tone: 0,
      d: 74,
      wide: 1,
    });
  }
  /* The pillar. Very small ones share a place, so that every name can be read. */
  const pours: Pour[] = [];
  let at = floor,
    small = 0,
    count = 0;
  const list = view.byWs
    .filter((q) => q.share > 0)
    .sort((p, q) => q.share - p.share);
  /* One small one keeps its name; from two on they share a place. */
  const tiny = new Set(
    list.filter((q, i) => i > 0 && q.share * k < 20).map((q) => q.ws.id),
  );
  if (tiny.size < 2) tiny.clear();
  list.forEach((q) => {
    if (tiny.has(q.ws.id)) {
      small += q.share;
      count += 1;
      return;
    }
    const h = q.share * k;
    pours.push({
      id: q.ws.id,
      name: q.ws.name,
      minor: q.share,
      y0: at - h,
      y1: at,
    });
    at -= h;
  });
  if (small)
    pours.push({
      id: 'more',
      name: '',
      minor: small,
      y0: at - small * k,
      y1: at,
      more: count,
    });
  return {
    W,
    H,
    phone,
    floor,
    k,
    post,
    pillar,
    xs,
    xe,
    w,
    per,
    treads,
    left,
    short: over < 0 ? -over : 0,
    total,
    level,
    pours,
    people,
    steps,
    size,
    spare,
    y,
  };
}

/**
 * On a phone the stair turns and climbs the whole page. The first to be paid stands at the bottom and what is left is at the top,
 * right under the number, so the answer is on the first screen and the people are a walk down.
 */
export function phoneMoney({
  W,
  rows,
  apart,
  view,
  level,
  most,
  cap,
}: {
  W: number;
  rows: SalaryRow[];
  apart: SalaryRow[];
  view: View;
  level: number;
  most: number;
  /** How tall the words above it are. */ cap: number;
}): MoneyPlan {
  const per = Math.max(1, Math.ceil(rows.length / 14)),
    groups: SalaryRow[][] = [];
  for (let i = 0; i < rows.length; i += per)
    groups.push(rows.slice(i, i + per));
  const sums = groups.map((g) => g.reduce((n, r) => n + r.net!, 0)),
    total = sums.reduce((n, s) => n + s, 0),
    mid = [...sums].sort((a, b) => a - b)[Math.floor(sums.length / 2)] ?? 1,
    k = 64 / Math.max(1, mid),
    over = Math.max(0, most - total),
    rise = (m: number) => Math.max(58, Math.min(104, m * k));
  /* From the top down: the words of what is left, the landing, everybody, the floor. */
  const spare =
      over > 0 && rows.length ? Math.max(78, Math.min(132, over * k)) : 0,
    head = cap + (rows.length ? (total > level ? 104 : 82) : 20),
    low = head + spare + sums.reduce((n, s) => n + rise(s), 0),
    floor = rows.length ? low : cap + 118;
  /* What an amount is on this stair. Small steps are drawn a little taller than they are worth, so it follows the steps and not a ruler. */
  const marks: [number, number][] = [[0, floor]];
  let sum = 0,
    y0 = floor;
  for (const s of sums) {
    sum += s;
    y0 -= rise(s);
    marks.push([sum, y0]);
  }
  if (spare) marks.push([total + over, y0 - spare]);
  const y = (m: number) => {
    if (marks.length < 2)
      return floor - Math.min(1, m / Math.max(1, most)) * 74;
    for (let i = 1; i < marks.length; i++) {
      const [a, p] = marks[i - 1]!,
        [b, q] = marks[i]!;
      if (m <= b || i === marks.length - 1)
        return p + ((Math.min(m, b) - a) / Math.max(1, b - a)) * (q - p);
    }
    return floor;
  };
  const lead = 22,
    n = groups.length,
    dx = Math.min(56, (W - lead - (W < 640 ? 158 : 250)) / Math.max(1, n + 1)),
    size = Math.min(58, 40 + dx * 0.4),
    treads: Tread[] = [];
  sum = 0;
  groups.forEach((g, i) => {
    const minor = sums[i]!,
      from = sum;
    sum += minor;
    treads.push({
      id: g[0]!.staff.id,
      rows: g,
      minor,
      sum,
      x0: lead + i * dx,
      x1: lead + (i + 1) * dx,
      y: y(sum),
      on: sum <= level ? 'solid' : from < level ? 'part' : 'drawn',
    });
  });
  const people = new Map<string, Put>(),
    steps = new Map<
      number,
      Partial<Slot> & { x0: number; x1: number; y: number }
    >();
  treads.forEach((t, i) => {
    const last =
        i === treads.length - 1 ||
        treads[i + 1]!.sum - treads[i + 1]!.minor >= level,
      m = t.rows.length,
      w = m > 1 ? 34 : size,
      pitch = m > 1 ? Math.min(17, 60 / (m - 1)) : 0,
      lit = level > t.sum - t.minor,
      top = Math.max(t.y, y(level));
    t.rows.forEach((r, j) =>
      people.set(r.staff.id, {
        x: t.x0 + 5 + w / 2 + j * pitch,
        y: t.y - 3,
        w,
      }),
    );
    /* The highest solid step carries on to the edge, so the stair never ends in a cut. */
    steps.set(AT.money + i, {
      x0: t.x0,
      x1: last && !(level > total) ? W + 40 : t.x1,
      y: lit ? top : level > 0 ? y(level) : floor,
      melt: 1600,
      a: lit ? 1 : 0,
      l: 0,
      r: last && !(level > total) ? 30 : 0,
      tone: 0,
      d: t.on === 'solid' ? 8 : 0.6,
    });
  });
  const more = level - total,
    left =
      more > 0 && rows.length
        ? { x0: lead + n * dx, x1: W, y: y(level), minor: more }
        : null;
  if (left)
    steps.set(AT.left, {
      x0: left.x0,
      x1: W + 40,
      y: left.y,
      melt: 1600,
      a: 1,
      r: 30,
      tone: 0,
      d: 8,
    });
  if (level > 0)
    steps.set(AT.pillar, {
      x0: 0,
      x1: 10,
      y: y(level),
      melt: Math.max(1, floor - y(level)),
      a: 1,
      tone: 0,
      d: 0.6,
      wide: 0.8,
    });
  if (rows.length)
    apart.forEach((r, i) =>
      people.set(r.staff.id, { x: W - 20 - i * 30, y: floor + 6, w: 40, o: 0 }),
    );
  else if (apart.length) {
    const gap = Math.min(88, (W - 24) / apart.length);
    apart.forEach((r, i) =>
      people.set(r.staff.id, {
        x: W / 2 + 8 + (i - (apart.length - 1) / 2) * gap,
        y: floor - 6,
        w: Math.min(70, gap * 0.94),
      }),
    );
    steps.set(AT.money, {
      x0: 18,
      x1: W + 20,
      y: floor,
      melt: 56,
      a: 0.34,
      l: 10,
      r: 30,
      tone: 0,
      d: 60,
      wide: 1,
    });
  }
  const pours: Pour[] = [];
  let at = 0;
  view.byWs
    .filter((q) => q.share > 0)
    .sort((p, q) => q.share - p.share)
    .forEach((q) => {
      pours.push({
        id: q.ws.id,
        name: q.ws.name,
        minor: q.share,
        y0: y(at + q.share),
        y1: y(at),
      });
      at += q.share;
    });
  return {
    W,
    H: floor + (rows.length ? 26 : 70),
    phone: true,
    floor,
    k,
    post: 0,
    pillar: 10,
    xs: lead,
    xe: lead + n * dx,
    w: dx,
    per,
    treads,
    left,
    short: more < 0 ? -more : 0,
    total,
    level,
    pours,
    people,
    steps,
    size,
    spare: 40,
    y,
  };
}
