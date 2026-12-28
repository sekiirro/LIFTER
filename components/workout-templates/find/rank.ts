/* Which programs answer, and in what order. A condition is either kept or not; only programs that keep all of them are
   shown. Order is worked out from numbers that are on the page, so every place in the list can be explained. */
import { fold } from '../../../lib/exercise-catalog/search';
import {
  PARTS,
  gearWays,
  keyOf,
  waysOf,
  type Cond,
  type Order,
  type Span,
} from './conds';
import { sumOf, type Fact, type Sum, type Use } from './facts';

const within = (n: number, s: Span) =>
  (s.min === null || n >= s.min) && (s.max === null || n <= s.max);
export const half = (n: number) => Math.round(n * 2) / 2;
export const sum = (f: Fact, m: string): Sum => {
  const s = sumOf(f, PARTS[m]?.codes ?? []);
  return { ...s, sets: half(s.sets) };
};
const says = (f: Fact, v: string) => {
  const words = fold(v).split(' ');
  return words.every((w) => f.text.includes(w));
};
const named = (f: Fact, v: string) => {
  const words = fold(v).split(' ');
  return f.uses.some((u) => words.every((w) => u.names.includes(w)));
};
const calls = (u: Use, ways: readonly string[]) =>
  ways.some((w) => ` ${u.names} `.includes(` ${w} `));

export function keeps(f: Fact, c: Cond): boolean {
  switch (c.k) {
    case 'split':
      return c.v.some((s) => f.splits.has(s)) !== Boolean(c.not);
    case 'days':
      return within(f.days, c.v);
    case 'total':
      return within(f.sets, c.v);
    case 'saved':
      return Date.now() - Date.parse(f.p.savedAt) <= c.v * 864e5;
    case 'time':
      return (
        f.longest > 0 && within(c.per === 'each' ? f.longest : f.average, c.v)
      );
    case 'muscle': {
      const s = sum(f, c.m);
      return (
        (c.level === 'low' || s.direct > 0) &&
        (c.sets === null || within(s.sets, c.sets)) &&
        (c.times === null || within(Math.round(s.times), c.times))
      );
    }
    case 'skip':
      return sum(f, c.m).direct === 0;
    case 'exercise':
      return (
        f.uses.some(
          (u) => c.ids.includes(u.ex) || (u.own && calls(u, waysOf(c.said))),
        ) !== c.not
      );
    case 'gear': {
      if (c.how === 'with') return c.v.every((g) => f.equipment.has(g));
      if (c.how === 'not')
        return c.v.every(
          (g) =>
            !f.equipment.has(g) &&
            !f.uses.some((u) => !u.equipment.length && calls(u, gearWays(g))),
        );
      /* The body itself is always there. An exercise nobody knows the equipment of cannot be promised. */
      return (
        f.uses.some((u) => u.equipment.some((g) => c.v.includes(g))) &&
        f.uses.every(
          (u) =>
            u.equipment.length > 0 &&
            u.equipment.every((g) => g === 'bodyweight' || c.v.includes(g)),
        )
      );
    }
    case 'text':
      return (says(f, c.v) || named(f, c.v)) !== c.not;
    case 'by':
      return f.p.by === c.v;
    case 'unfinished':
      return f.p.empty.length > 0 || !f.p.training;
    case 'order':
      return true;
  }
}

export type Scale = ReadonlyMap<string, number>;
/** What much is here: nine in ten of this workspace's own programs do less. Never a claim about what is good. */
const manyOf = (all: readonly Fact[], m: string) => {
  const n = all.map((f) => sum(f, m).sets).sort((a, b) => a - b);
  return n.length ? Math.max(1, n[Math.floor((n.length - 1) * 0.9)]!) : 1;
};
export type Found = { f: Fact; score: number };
const newest = (a: Fact, b: Fact) =>
  b.p.savedAt.localeCompare(a.p.savedAt) || a.p.id.localeCompare(b.p.id);

export type Answer = {
  found: Found[];
  /** Words nothing in this workspace says. They are shown as not found and filter nothing. */ unsaid: Set<string>;
  order: Order | 'match';
};
export function answer(all: readonly Fact[], conds: readonly Cond[]): Answer {
  const unsaid = new Set(
    conds
      .filter(
        (c): c is Extract<Cond, { k: 'text' }> =>
          c.k === 'text' && !all.some((f) => says(f, c.v) || named(f, c.v)),
      )
      .map(keyOf),
  );
  const real = conds.filter((c) => !unsaid.has(keyOf(c)));
  const left = all.filter((f) => real.every((c) => keeps(f, c)));
  const muscles = real.filter((c) => c.k === 'muscle');
  const wantsEmpty = real.some((c) => c.k === 'unfinished');
  const asked = real.find((c) => c.k === 'order')?.v;
  const many = new Map(muscles.map((c) => [c.m, manyOf(all, c.m)]));
  const range = (of: (f: Fact) => number) => {
    let lo = Infinity,
      hi = -Infinity;
    for (const f of left) {
      const n = of(f);
      lo = Math.min(lo, n);
      hi = Math.max(hi, n);
    }
    return (f: Fact) => (hi > lo ? (of(f) - lo) / (hi - lo) : 0.5);
  };
  const time = range((f) => f.average),
    volume = range((f) => f.sets);
  const texts = real.filter(
    (c): c is Extract<Cond, { k: 'text' }> => c.k === 'text' && !c.not,
  );
  /* A muscle that only helps cannot carry a program that was asked to train it. */
  const work = (f: Fact, m: string) => {
    const s = sum(f, m);
    return Math.min(s.sets, s.direct * 2);
  };
  const scored = left.map((f): Found => {
    /* The harmonic mean: a mountain of chest does not make up for hardly any back. */
    let under = 0;
    for (const c of muscles) {
      const part = work(f, c.m) / many.get(c.m)!;
      const is =
        c.level === 'low'
          ? 1.02 - Math.min(1, part)
          : c.level === 'high'
            ? part
            : Math.min(1, part);
      under += 1 / Math.max(0.02, is);
    }
    let score = muscles.length ? muscles.length / under : 1;
    /* Time and volume decide between programs that do the work, never instead of it. */
    if (asked === 'short' || asked === 'long') {
      const t = f.longest ? time(f) : 1;
      score *= 0.72 + 0.28 * (asked === 'short' ? 1 - t : t);
    }
    if (asked === 'high' || asked === 'low') {
      const v = volume(f);
      score *= 0.72 + 0.28 * (asked === 'high' ? v : 1 - v);
    }
    if (texts.length) {
      const named = texts.filter((c) =>
        fold(c.v)
          .split(' ')
          .every((w) => f.title.includes(w)),
      ).length;
      score *= 0.8 + (0.2 * named) / texts.length;
    }
    return { f, score };
  });
  const amount = (f: Fact) => muscles.reduce((n, c) => n + work(f, c.m), 0);
  /* A program with empty days is not an answer yet. */
  const holes = (f: Fact) =>
    wantsEmpty || !real.some((c) => c.k !== 'order')
      ? 0
      : Number(f.p.empty.length > 0 || !f.p.training);
  const order: Answer['order'] =
    asked === 'new' || asked === 'name'
      ? asked
      : muscles.length || texts.length
        ? 'match'
        : (asked ?? 'new');
  scored.sort((a, b) =>
    order === 'name'
      ? a.f.p.title.localeCompare(b.f.p.title) || newest(a.f, b.f)
      : order === 'new'
        ? holes(a.f) - holes(b.f) || newest(a.f, b.f)
        : holes(a.f) - holes(b.f) ||
          b.score - a.score ||
          amount(b.f) - amount(a.f) ||
          newest(a.f, b.f),
  );
  return { found: scored, unsaid, order };
}

/* ------------------------------------------------------------ no answer */
export type Relax = { key: string; to: Cond | null; count: number };
/** When nothing fits: what each condition costs, and the smallest step that would help. Offered, never taken. */
export function relax(all: readonly Fact[], conds: readonly Cond[]): Relax[] {
  const out: Relax[] = [];
  const count = (c: Cond[]) =>
    all.reduce((n, f) => n + Number(c.every((x) => keeps(f, x))), 0);
  conds.forEach((c, i) => {
    if (c.k === 'order') return;
    const rest = conds.filter((_, j) => j !== i);
    const left = all.filter((f) => rest.every((x) => keeps(f, x)));
    if (!left.length) return;
    const near = (to: Cond | null) =>
      to && out.push({ key: keyOf(c), to, count: count([...rest, to]) });
    if (c.k === 'time' && c.v.max !== null) {
      const at = Math.min(
        ...left
          .map((f) => (c.per === 'each' ? f.longest : f.average))
          .filter((n) => n > c.v.max!),
      );
      if (Number.isFinite(at))
        near({ ...c, v: { min: null, max: Math.ceil(at / 5) * 5 } });
    } else if (c.k === 'total') {
      const all = left.map((f) => f.sets).filter((n) => n > 0);
      const far = (n: number) =>
        c.v.max !== null && n > c.v.max ? n - c.v.max : (c.v.min ?? 0) - n;
      const at = all.sort((a, b) => far(a) - far(b))[0];
      if (at !== undefined)
        near({
          k: 'total',
          v:
            c.v.max !== null && at > c.v.max
              ? { ...c.v, max: Math.ceil(at / 5) * 5 }
              : { ...c.v, min: Math.floor(at / 5) * 5 },
        });
    } else if (c.k === 'days') {
      const mid = c.v.min ?? c.v.max!;
      const at = [...new Set(left.map((f) => f.days))].sort(
        (a, b) => Math.abs(a - mid) - Math.abs(b - mid),
      )[0]!;
      near({ k: 'days', v: { min: at, max: at } });
    } else if (c.k === 'muscle' && (c.sets || c.times)) {
      if (c.sets) {
        const all = left.map((f) => sum(f, c.m).sets).filter((n) => n > 0);
        const top = Math.floor(Math.max(0, ...all)),
          low = Math.ceil(Math.min(...all));
        if (c.sets.min !== null && top > 0 && top < c.sets.min)
          near({ ...c, sets: { min: top, max: null } });
        else if (
          c.sets.max !== null &&
          Number.isFinite(low) &&
          low > c.sets.max
        )
          near({ ...c, sets: { min: null, max: low } });
      }
      if (c.times) near({ ...c, times: null });
    }
    out.push({ key: keyOf(c), to: null, count: left.length });
  });
  /* The smallest step first. Taking the condition away is offered as well when it brings more. */
  const small = new Map(
    out.flatMap((r) => (r.to && r.count ? [[r.key, r.count] as const] : [])),
  );
  return out
    .filter((r) => r.count > (r.to ? 0 : (small.get(r.key) ?? 0)))
    .sort(
      (a, b) =>
        Number(b.to !== null) - Number(a.to !== null) || b.count - a.count,
    )
    .slice(0, 5);
}

/** How many would be left: said beside every choice before it is made. */
export const wouldKeep = (left: readonly Found[], c: Cond) =>
  left.reduce((n, x) => n + Number(keeps(x.f, c)), 0);

/** The numbers two programs differ in, of those that were asked about. */
export type Gap = { m: string | 'time' | 'days' | 'sets'; by: number };
export function gaps(from: Fact, to: Fact, conds: readonly Cond[]): Gap[] {
  const out: Gap[] = [];
  const put = (m: Gap['m'], by: number) => by && out.push({ m, by: half(by) });
  for (const c of conds)
    if (c.k === 'muscle') put(c.m, sum(to, c.m).sets - sum(from, c.m).sets);
  put('time', to.average - from.average);
  put('days', to.days - from.days);
  if (!out.some((g) => g.m !== 'time' && g.m !== 'days'))
    put('sets', to.sets - from.sets);
  return out;
}
