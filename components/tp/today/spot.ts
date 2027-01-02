import type { Figure, Kind } from './model';

/** What the address says about where the coach was. Anything unknown is dropped, never an error. */
export type Spot = {
  item?: string;
  /** Two old addresses name the client and not the task. */
  client?: string;
  band?: Figure;
  kind?: Kind;
  back?: boolean;
};
const BANDS = new Set(['late', 'today', 'later', 'done']);
/* The names Priorities used (COORDINATION 1), and the page's own. */
const KIND: Record<string, Kind> = {
  followup: 'checkin',
  review: 'checkin',
  checkin: 'checkin',
  plan: 'plan',
  food: 'food',
  replacement: 'food',
};

export function spotFrom(
  query: Record<string, string | string[] | undefined>,
): Spot {
  const one = (k: string) => {
    const v = query[k];
    return typeof v === 'string' ? v : '';
  };
  const [, kind = '', dir, ref = ''] =
    /^([a-z]{1,12}):(dir:)?([\w-]{1,100})$/.exec(one('item')) ?? [];
  const known = Object.hasOwn(KIND, kind) ? KIND[kind] : undefined;
  const all = Object.hasOwn(KIND, one('kind')) ? KIND[one('kind')] : undefined;
  return {
    ...(known ? (dir ? { client: ref } : { item: `${known}:${ref}` }) : {}),
    ...(BANDS.has(one('band')) ? { band: one('band') as Figure } : {}),
    ...(all && !known ? { kind: all } : {}),
    ...(one('at') === 'back' ? { back: true } : {}),
  };
}
