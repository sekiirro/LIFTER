/**
 * Auto-balance: small, practical changes to the unlocked foods of a day, towards the targets.
 * Deterministic. Near-best, not guaranteed best: the interface says "suggestion", never "optimal".
 */
import type { LabFood, Macros } from './types';

export type BalanceItem = {
  id: string;
  food: LabFood;
  amount: number;
  locked: boolean;
};
export type BalanceTarget = { [K in keyof Macros]: number | null };
export type BalanceResult = {
  amounts: Record<string, number>;
  before: Macros;
  after: Macros;
  /** What is still missing per value, target minus result. Only for values with a target. */
  gap: Partial<Macros>;
  /** True when the suggestion lands inside the tolerance band. */
  reached: boolean;
};

const KEYS = ['kcal', 'protein', 'carbs', 'fat'] as const;
const WEIGHT: Macros = { kcal: 1, protein: 1, carbs: 0.5, fat: 0.5 };
/** Smallest scale, so a target of 0 g does not divide by zero. */
const FLOOR: Macros = { kcal: 500, protein: 25, carbs: 25, fat: 15 };
const KEEP = 0.02;

const stepOf = (item: BalanceItem) =>
  item.food.practical?.step ?? (item.food.per100.fat > 80 ? 1 : 5);

function totals(items: readonly BalanceItem[], q: readonly number[]): Macros {
  const out: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  items.forEach((item, i) => {
    for (const key of KEYS) out[key] += (item.food.per100[key] * q[i]!) / 100;
  });
  return out;
}

export const TOLERANCE = { kcal: 0.03, grams: 5 };
export const onTarget = (key: keyof Macros, value: number, target: number) =>
  key === 'kcal'
    ? Math.abs(value - target) <= Math.max(target * TOLERANCE.kcal, 25)
    : Math.abs(value - target) <= TOLERANCE.grams;

export function balanceDay(
  items: readonly BalanceItem[],
  target: BalanceTarget,
): BalanceResult {
  const start = items.map((item) => item.amount);
  const free = items.map((item) => !item.locked && item.amount > 0);
  const low = items.map((item, i) => {
    if (!free[i]) return item.amount;
    const s = stepOf(item);
    return Math.max(s, Math.ceil((item.amount * 0.5) / s) * s);
  });
  const high = items.map((item, i) => {
    if (!free[i]) return item.amount;
    const s = stepOf(item);
    const limit = Math.max(
      item.amount,
      Math.min(item.amount * 1.6, item.food.practical?.max ?? Infinity),
    );
    return Math.max(low[i]!, Math.floor(limit / s) * s);
  });
  const freeCount = Math.max(1, free.filter(Boolean).length);
  const cost = (q: readonly number[]) => {
    const sum = totals(items, q);
    let c = 0;
    for (const key of KEYS) {
      const t = target[key];
      if (t === null) continue;
      c += WEIGHT[key] * ((sum[key] - t) / Math.max(t, FLOOR[key])) ** 2;
    }
    let change = 0;
    items.forEach((item, i) => {
      if (free[i]) change += ((q[i]! - item.amount) / item.amount) ** 2;
    });
    return c + (KEEP * change) / freeCount;
  };

  // 1. Continuous pass: exact minimum along one food at a time of a convex quadratic.
  const q = [...start];
  for (let pass = 0; pass < 120; pass++) {
    let moved = 0;
    for (let i = 0; i < q.length; i++) {
      if (!free[i]) continue;
      const at = (v: number) => {
        const copy = [...q];
        copy[i] = v;
        return cost(copy);
      };
      const x = q[i]!;
      const a = (at(x + 1) + at(x - 1) - 2 * at(x)) / 2;
      const b = (at(x + 1) - at(x - 1)) / 2;
      const next = Math.min(
        high[i]!,
        Math.max(low[i]!, a > 0 ? x - b / (2 * a) : x),
      );
      moved = Math.max(moved, Math.abs(next - x));
      q[i] = next;
    }
    if (moved < 1e-3) break;
  }
  // 2. Practical steps, then improve one or two foods at a time.
  const s = q.map((value, i) => {
    if (!free[i]) return items[i]!.amount;
    const by = stepOf(items[i]!);
    return Math.min(high[i]!, Math.max(low[i]!, Math.round(value / by) * by));
  });
  let best = cost(s);
  const movable = s.map((_, i) => i).filter((i) => free[i]);
  for (let round = 0; round < 40; round++) {
    let improved = false;
    for (let m = 0; m < movable.length; m++)
      for (let n = m; n < movable.length; n++)
        for (const di of [-1, 0, 1])
          for (const dj of n === m ? [0] : [-1, 0, 1]) {
            if (di === 0 && dj === 0) continue;
            const i = movable[m]!;
            const j = movable[n]!;
            const next = [...s];
            next[i] = next[i]! + di * stepOf(items[i]!);
            next[j] = next[j]! + dj * stepOf(items[j]!);
            if (
              next[i]! < low[i]! ||
              next[i]! > high[i]! ||
              next[j]! < low[j]! ||
              next[j]! > high[j]!
            )
              continue;
            const c = cost(next);
            if (c < best - 1e-12) {
              best = c;
              s.splice(0, s.length, ...next);
              improved = true;
            }
          }
    if (!improved) break;
  }

  const before = totals(items, start);
  // Never hand back something worse than what the coach already had.
  const final = best < cost(start) - 1e-9 ? s : start;
  const after = totals(items, final);
  const gap: Partial<Macros> = {};
  let reached = true;
  for (const key of KEYS) {
    const t = target[key];
    if (t === null) continue;
    gap[key] = t - after[key];
    if (!onTarget(key, after[key], t)) reached = false;
  }
  return {
    amounts: Object.fromEntries(
      items.map((item, i) => [item.id, Number(final[i]!.toFixed(3))]),
    ),
    before,
    after,
    gap,
    reached,
  };
}
