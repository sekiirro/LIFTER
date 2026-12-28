/**
 * How this page gathers what waits. The order itself is the product's own: `lib/platform-owner/priority-order.ts`,
 * shared with the Dashboard. Nothing here decides it again.
 */
import {
  inPriorityOrder,
  PRIORITY_ORDER,
} from '../../../lib/platform-owner/priority-order';
import type { Item, Kind } from './model';

export const ORDER: readonly Kind[] = PRIORITY_ORDER;
/** The five the owner filters by. A release is not waiting for anyone. */
export const CATEGORIES = ORDER.filter((k) => k !== 'release');

const iso = (at: number | null) =>
  at === null ? null : new Date(at).toISOString();
/** In the feed's own names. An unknown start stays unknown, and a release is placed by the day it goes out. */
export const byPriority = (items: readonly Item[]): Item[] =>
  inPriorityOrder(
    items.map((item) => ({
      item,
      eventKey: item.key,
      kind: item.kind,
      createdAt: '',
      waitingSince: iso(item.kind === 'release' ? item.at : item.since),
    })),
  ).map((x) => x.item);

export type By = 'kind' | 'place';
export type Group = { key: string; items: Item[] };
/**
 * One order, two ways to gather it. By kind: the approved order as is. By workspace: a workspace stands where its most
 * important item stands, so the first row is the same row in both.
 */
export function gather(items: readonly Item[], by: By): Group[] {
  const groups = new Map<string, Item[]>();
  for (const i of byPriority(items)) {
    const key = by === 'kind' ? i.kind : (i.ws ?? 'platform');
    const had = groups.get(key);
    if (had) had.push(i);
    else groups.set(key, [i]);
  }
  return [...groups].map(([key, list]) => ({ key, items: list }));
}
