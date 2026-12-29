/**
 * How this page gathers what waits. The order of the kinds is the plan's; for the Platform Owner it is the product's own,
 * `lib/platform-owner/priority-order.ts`, shared with the Dashboard. Nothing here decides it again.
 */
import type { LinePlan } from './plan';
import type { Item } from './model';

/** By kind, then the longest wait first. An unknown start goes last in its own kind, and a release or an ending stands by its day. */
export const byPriority = (items: readonly Item[], plan: LinePlan): Item[] => {
  const start = (i: Item) => plan.comes(i) ?? i.since ?? Infinity;
  return [...items].sort((a, b) => {
    const kind = plan.order.indexOf(a.kind) - plan.order.indexOf(b.kind);
    if (kind) return kind;
    const [x, y] = [start(a), start(b)];
    return x === y ? (a.key < b.key ? -1 : 1) : x < y ? -1 : 1;
  });
};

export type By = 'kind' | 'place';
export type Group = { key: string; items: Item[] };
/**
 * One order, two ways to gather it. By kind: the approved order as is. By place: a place stands where its most important
 * item stands, so the first row is the same row in both, unless the plan has an order of its own for places.
 */
export function gather(
  items: readonly Item[],
  by: By,
  plan: LinePlan,
): Group[] {
  const groups = new Map<string, Item[]>();
  for (const i of byPriority(items, plan)) {
    const key = by === 'kind' ? i.kind : (i.ws ?? 'platform');
    const had = groups.get(key);
    if (had) had.push(i);
    else groups.set(key, [i]);
  }
  const list = [...groups].map(([key, items]) => ({ key, items }));
  if (by === 'kind') return list;
  if (plan.oldestFirst) {
    /* What still comes stands before what is only told about the past. */
    const at = (i: Item) =>
      plan.look(i) === 'ahead' ? -Infinity : (i.since ?? Infinity);
    for (const g of list)
      g.items.sort((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b)));
  }
  return plan.places ? list.sort(plan.places) : list;
}
