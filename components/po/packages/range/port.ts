/** What the page can ask for. The live one goes to the database, the one of the showcase to made-up records. */
import type { Market, Pack, Period, Person, Shop, Terms } from './model';

/** changed: another price is in force by now. taken: the place has a package. unsure: no answer came, so nobody knows yet. */
export type Why =
  'changed' | 'taken' | 'refused' | 'denied' | 'failed' | 'unsure';
export type Reply =
  | { ok: true; shop: Shop; offer?: string }
  | { ok: false; why: Why; shop?: Shop; offer?: string };
export type New = Omit<Pack, 'id' | 'versions' | 'people'>;
export type LevelName = { tier: 1 | 2 | 3; locale: 'en' | 'ar'; name: string };
export type Port = {
  read: () => Promise<Shop | null>;
  /** `seen` is the version the change was begun from. */
  publish: (offer: string, seen: string, terms: Terms) => Promise<Reply>;
  create: (place: New, terms: Terms) => Promise<Reply>;
  sale: (offer: string, seen: string, on: boolean) => Promise<Reply>;
  days: (market: Market, period: Period) => Promise<Reply>;
  levels: (names: LevelName[]) => Promise<Reply>;
  /** Where one of the people has a page of their own. */
  who?: (p: Person) => string | null;
};
/** An answer that never came is looked up before anything is said about it. Asking again is safe: the same thing twice is done once. */
export async function settle(
  port: Port,
  ask: () => Promise<Reply>,
  did: (s: Shop) => string | boolean,
): Promise<Reply> {
  const r = await ask().catch((): Reply => ({ ok: false, why: 'unsure' }));
  if (r.ok || r.why !== 'unsure') return r;
  const shop = await port.read().catch(() => null);
  if (!shop) return r;
  const yes = did(shop);
  return yes
    ? { ok: true, shop, offer: typeof yes === 'string' ? yes : undefined }
    : { ok: false, why: 'failed', shop };
}
