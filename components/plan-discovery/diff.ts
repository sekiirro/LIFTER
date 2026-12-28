/** Two days, meal by meal: what stays, what changes its amount, what is only here and what is only there. */
import { ORDER, stageOf, type Stage } from './hours';
import type { FoodLine, OpenDocument } from './use-document';
import type { VersionFacts } from '../../lib/plan-discovery/types';
import { shownPlates, type ShownPlate } from './figures';

export type Side = {
  plate: ShownPlate;
  hour: Stage;
  at: number;
  foods: FoodLine[] | null;
};
export type Change = {
  key: string;
  name: string;
  kind: 'same' | 'more' | 'less' | 'a' | 'b';
  a?: string;
  b?: string;
};
export type MealPair = {
  key: string;
  hour: Stage;
  a: Side | null;
  b: Side | null;
  delta: number;
  changes: Change[];
};
export type PlanDiff = {
  a: Side[];
  b: Side[];
  meals: MealPair[];
  totals: { a: number; b: number };
  count: Record<'changed' | 'a' | 'b' | 'same', number>;
  ready: boolean;
};

const sidesOf = (version: VersionFacts, doc: OpenDocument | null): Side[] => {
  const plates = shownPlates(version);
  return plates.map((plate, at) => ({
    plate,
    at,
    hour: stageOf(plates, at),
    foods: doc?.days[0]?.meals[at]?.foods ?? null,
  }));
};
function changesOf(a: Side | null, b: Side | null): Change[] {
  const left = [...(a?.foods ?? [])];
  const right = [...(b?.foods ?? [])];
  const out: Change[] = [];
  for (const food of left) {
    const at = right.findIndex((other) => other.foodId === food.foodId);
    if (at < 0) {
      out.push({ key: food.id, name: food.name, kind: 'a', a: food.amount });
      continue;
    }
    const [twin] = right.splice(at, 1);
    const kind =
      twin!.amount === food.amount
        ? 'same'
        : (twin!.kcal ?? 0) >= (food.kcal ?? 0)
          ? 'more'
          : 'less';
    out.push({
      key: food.id,
      name: food.name,
      kind,
      a: food.amount,
      b: twin!.amount,
    });
  }
  for (const food of right)
    out.push({ key: food.id, name: food.name, kind: 'b', b: food.amount });
  const rank = { less: 0, more: 0, a: 1, b: 2, same: 3 };
  return out.sort((x, y) => rank[x.kind] - rank[y.kind]);
}
/** Breakfast faces breakfast; a second snack faces the other day's second snack, or nothing. */
export function diffOf(
  first: VersionFacts,
  second: VersionFacts,
  docA: OpenDocument | null,
  docB: OpenDocument | null,
): PlanDiff {
  const a = sidesOf(first, docA);
  const b = sidesOf(second, docB);
  const meals = ORDER.flatMap((hour) => {
    const left = a.filter((s) => s.hour === hour);
    const right = b.filter((s) => s.hour === hour);
    return Array.from(
      { length: Math.max(left.length, right.length) },
      (_, i): MealPair => {
        const [x, y] = [left[i] ?? null, right[i] ?? null];
        return {
          key: `${hour}${i}`,
          hour,
          a: x,
          b: y,
          delta: (y?.plate.kcal ?? 0) - (x?.plate.kcal ?? 0),
          changes: changesOf(x, y),
        };
      },
    );
  });
  const count = { changed: 0, a: 0, b: 0, same: 0 };
  for (const meal of meals)
    for (const c of meal.changes)
      count[c.kind === 'more' || c.kind === 'less' ? 'changed' : c.kind] += 1;
  return {
    a,
    b,
    meals,
    count,
    ready: Boolean(docA && docB),
    totals: {
      a: a.reduce((s, x) => s + x.plate.kcal, 0),
      b: b.reduce((s, x) => s + x.plate.kcal, 0),
    },
  };
}
/** Where every meal starts and ends along its own day, as shares of the longer one. A meal missing on one side is a point where it would have been. */
export function spansOf(
  diff: PlanDiff,
): { key: string; hour: Stage; a: [number, number]; b: [number, number] }[] {
  const max = Math.max(diff.totals.a, diff.totals.b, 1);
  const along = (sides: Side[]) => {
    let at = 0;
    return sides.map((s): [number, number] => {
      const from = at / max;
      at += s.plate.kcal;
      return [from, at / max];
    });
  };
  const [ofA, ofB] = [along(diff.a), along(diff.b)];
  const near = (
    sides: Side[],
    spans: [number, number][],
    hour: Stage,
  ): [number, number] => {
    const next = sides.findIndex(
      (s) => ORDER.indexOf(s.hour) > ORDER.indexOf(hour),
    );
    const at = next < 0 ? (spans.at(-1)?.[1] ?? 0) : spans[next]![0];
    return [at, at];
  };
  return diff.meals.map((m) => ({
    key: m.key,
    hour: m.hour,
    a: m.a ? ofA[m.a.at]! : near(diff.a, ofA, m.hour),
    b: m.b ? ofB[m.b.at]! : near(diff.b, ofB, m.hour),
  }));
}
