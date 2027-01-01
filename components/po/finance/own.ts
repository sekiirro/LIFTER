/** One salary, from the side: the base is the floor, everything after it is a step up or down, and they stand on the total. */
import type { Group, SalaryRow } from './model';
import { AT, type Put, type Slot } from './world';

export type PartKind =
  'base' | 'points' | 'group' | 'extra' | 'cut' | 'draft' | 'add' | 'land';
export type Part = {
  id: string;
  kind: PartKind;
  /** What it adds, in the salary's own currency. */ minor: number;
  group?: Group;
  line?: string;
  x0: number;
  x1: number;
  y: number;
  /** The step before it. */ from: number;
  /** Not in the salary yet. */ drawn: boolean;
  stuck: boolean;
};
export type OwnPlan = ReturnType<typeof ownPlan>;

export function ownPlan({
  W,
  H,
  row,
  groups,
  unfold,
  price,
  draft,
  theirs,
}: {
  W: number;
  H: number;
  row: SalaryRow;
  groups: Group[];
  /** The points step shows what it is made of. */ unfold: boolean;
  price: number;
  draft: { kind: 'extra' | 'cut'; minor: number } | null;
  theirs: boolean;
}) {
  const phone = W < 640,
    x0 = 0,
    end = W,
    room = end - x0;
  const { pay, staff } = row,
    /* A coach sees what points added only once the salary is paid. */ part =
      theirs && !pay.paid ? null : row.part,
    paid = !!pay.paid,
    blocked =
      (!!part?.open.length || !!pay.clash || !!pay.running) && !paid && !theirs;
  const list: Pick<
    Part,
    'id' | 'kind' | 'minor' | 'group' | 'line' | 'drawn' | 'stuck'
  >[] = [
    {
      id: 'base',
      kind: 'base',
      minor: 0,
      drawn: pay.base === null,
      stuck: false,
    },
  ];
  if (part && (part.net !== 0 || part.open.length || groups.length)) {
    const worth = blocked ? part.later : part.minor;
    if (unfold && groups.length) {
      /* Points can fall below the base on the way, never at the end: below zero takes nothing off. */
      let sum = 0;
      const all = groups.reduce((n, g) => n + g.c, 0);
      groups.forEach((g, i) => {
        const v = Math.round((g.c * price) / 100),
          last = i === groups.length - 1;
        const add = last && all < 0 ? worth - sum : v;
        sum += add;
        list.push({
          id: `g-${g.id}`,
          kind: 'group',
          minor: add,
          group: g,
          drawn: blocked,
          stuck: blocked,
        });
      });
    } else
      list.push({
        id: 'points',
        kind: 'points',
        minor: worth,
        drawn: blocked,
        stuck: blocked,
      });
  }
  for (const l of pay.lines)
    list.push({
      id: l.id,
      kind: l.kind,
      minor: l.kind === 'extra' ? l.minor : -l.minor,
      line: l.id,
      drawn: false,
      stuck: false,
    });
  if (draft)
    list.push({
      id: 'draft',
      kind: 'draft',
      minor: draft.kind === 'extra' ? draft.minor : -draft.minor,
      drawn: true,
      stuck: false,
    });
  else if (!paid && !theirs && !unfold && pay.base !== null)
    list.push({ id: 'add', kind: 'add', minor: 0, drawn: true, stuck: false });
  list.push({
    id: 'land',
    kind: 'land',
    minor: 0,
    drawn: blocked || pay.base === null,
    stuck: blocked,
  });
  /* One scale for everybody: the same money is the same height whoever stands on it. Only a very large change is drawn smaller. */
  let up = 0,
    down = 0,
    run = 0;
  for (const p of list) {
    run += p.minor;
    up = Math.max(up, run);
    down = Math.min(down, run);
  }
  const k = Math.min(
      (staff.cur === 'EGP' ? 64 : staff.cur === 'SAR' ? 860 : 3200) / 100_000,
      190 / Math.max(up - down, 1),
    ),
    small = 8;
  const wide: Record<PartKind, number> = {
      base: 1.4,
      points: 1.4,
      group: 0.92,
      extra: 1.1,
      cut: 1.1,
      draft: 1.9,
      add: 1.2,
      land: 0,
    },
    land = phone ? 0 : Math.max(290, Math.min(440, room * 0.34)),
    sum = list.reduce((n, p) => n + wide[p.kind], 0),
    unit = Math.min(168, (room - land) / sum);
  const floor = H - 268 + Math.min(0, down * k * 0.4),
    parts: Part[] = [],
    steps = new Map<
      number,
      Partial<Slot> & { x0: number; x1: number; y: number }
    >();
  let x = x0,
    y = floor;
  /* Whatever room is left goes to the landing: that is where they stand. */
  list.forEach((p, i) => {
    const w = p.kind === 'land' ? end - x : wide[p.kind] * unit,
      rise = p.minor
        ? Math.sign(p.minor) * Math.max(small, Math.abs(p.minor) * k)
        : 0,
      from = y;
    y -= rise;
    parts.push({ ...p, x0: x, x1: x + w, y, from });
    steps.set(AT.own + i, {
      x0: x,
      x1: x + w + (p.kind === 'land' ? 60 : 0),
      y,
      melt: 700,
      a: paid ? 1 : p.drawn ? (p.stuck ? 0.14 : 0.22) : 0.34,
      l: i ? 0 : 40,
      r: p.kind === 'land' ? 90 : 0,
      tone: 0,
      d: paid ? 20 : 8,
    });
    x += w;
  });
  const last = parts[parts.length - 1]!,
    w = Math.min(208, (last.x1 - last.x0) * 0.6, (last.y - 74) / 1.2312),
    me: Put = {
      x: last.x0 + Math.min((last.x1 - last.x0) / 2, 128),
      y: last.y - 7,
      w,
    };
  return { W, H, phone, x0, floor, parts, steps, me, blocked, paid, k };
}

/** The same stair on a phone. Up to three amounts are written on it; more than that are listed under it. */
export const OWN_H = 392;
export const roomy = (o: OwnPlan) =>
  o.parts.filter((p) => p.kind !== 'add' && p.kind !== 'land').length < 4;
export function phoneOwn(o: Parameters<typeof ownPlan>[0]): OwnPlan {
  const p = ownPlan({ ...o, W: 1200, H: 700, unfold: false }),
    W = o.W,
    H = OWN_H,
    ground = H - 104,
    k = p.k * 0.62,
    list = p.parts.filter((q) => q.kind !== 'add'),
    land = 146,
    w = (W - land + 8) / Math.max(1, list.length - 1),
    steps: OwnPlan['steps'] = new Map();
  let y = ground;
  const parts = list.map((q, i) => {
    const rise = q.minor
        ? Math.sign(q.minor) * Math.max(8, Math.min(58, Math.abs(q.minor) * k))
        : 0,
      from = y;
    y -= rise;
    const x0 = i * w,
      x1 = q.kind === 'land' ? W : (i + 1) * w;
    steps.set(AT.own + i, {
      x0: i ? x0 : -16,
      x1: q.kind === 'land' ? W + 20 : x1,
      y,
      melt: 700,
      a: p.paid ? 1 : q.drawn ? 0.22 : 0.4,
      l: i ? 0 : 20,
      r: q.kind === 'land' ? 24 : 0,
      tone: 0,
      d: p.paid ? 14 : 8,
    });
    return { ...q, x0, x1, y, from };
  });
  const last = parts[parts.length - 1]!,
    w0 = Math.min(168, (last.y - 58) / 1.2312);
  return {
    ...p,
    W,
    H,
    phone: true,
    x0: 0,
    floor: ground,
    parts,
    steps,
    me: { x: W - land / 2 + 4, y: last.y - 5, w: w0 },
  };
}

/**
 * Paying makes the drawn stair solid, in its own grey. How far the hold has come is said by the button. `p` is how far the hold has come: whatever it has passed is solid, the step it is on is solid up to
 * there, and it all runs back if the hand lets go. The same numbers the stair is made of, so it lands exactly on the paid one.
 */
export function pour(
  v: Record<string, number>,
  own: OwnPlan,
  p: number,
  W: number,
  rtl: boolean,
): Record<string, number> {
  const o = { ...v },
    a0 = own.parts[0]!.x0,
    at = a0 + (W - a0) * p,
    m = (x: number) => (rtl ? W - x : x);
  own.parts
    .filter((q) => !own.phone || q.kind !== 'add')
    .forEach((q, i) => {
      const k = `s|${AT.own + i}|`;
      if (v[`${k}o`] === undefined) return;
      if (q.x1 <= at + 0.5) o[`${k}o`] = 100;
      else if (q.x0 < at) {
        const s = `s|${AT.own + own.parts.length}|`,
          x = m(at),
          z = m(q.x0);
        for (const c of ['y', 'm', 'l', 'r', 't', 'w']) o[s + c] = v[k + c]!;
        o[`${s}a`] = Math.min(x, z);
        o[`${s}b`] = Math.max(x, z);
        o[`${s}o`] = 100;
      }
    });
  return o;
}
