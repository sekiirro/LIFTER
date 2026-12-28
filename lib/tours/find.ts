/*
 * Where a new tour can begin: every page a tour can visit, and every named part of it, found by what people call them.
 * Used by "New tour". Works on words only; the pictures are the studio's business.
 */
import {
  PORTALS,
  type Bilingual,
  type Portal,
} from '../platform-owner/releases';
import { TOUR_PAGES } from '../platform-owner/tour-pages';
import type { Rect } from './engine';
import type { Device, Known } from './health';
import { PLACES, PORTAL_NAMES, placeName } from './places';

export type Dest = {
  /** Unique, also when two roles have a page with the same address. */
  id: string;
  portal: Portal;
  path: string;
  name: Bilingual;
};
export type Role = { id: string; name: Bilingual; pages: readonly Dest[] };

/** Every role with the pages a tour can visit today, in the order the product shows them. */
export const ROLES: readonly Role[] = PORTALS.map((portal) => ({
  id: portal,
  name: PORTAL_NAMES[portal],
  pages: TOUR_PAGES.filter((p) => p.portal === portal && p.preview).map(
    (p) => ({
      id: `${portal}:${p.path}`,
      portal,
      path: p.path,
      name: p.name,
    }),
  ),
}));

/** The same word however it is typed: no marks, one alef, one ya, one ta. */
export const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u064B-\u065F\u0300-\u036f\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');

/** A menu is on every page, so its parts say nothing about where to begin. */
export const inMenu = (anchor: string) =>
  /^([a-z][a-z0-9]*-nav|tab)-/.test(anchor) ||
  anchor === 'bell' ||
  anchor === 'account';

/** "The whole Clients page" is the page itself. */
export const isWhole = (anchor: string) =>
  /^The whole /.test(PLACES[anchor]?.name.en ?? '');

export type Found = {
  role: Role;
  page: Dest;
  /** A part of the page, when that is what was found. */
  anchor: string | null;
  name: string;
};

/** What is typed, among pages first and parts after them; a name that starts with it before one that only holds it. */
export function find(
  q: string,
  roles: readonly Role[],
  known: Known,
  device: (portal: Portal) => Device,
  locale: 'en' | 'ar',
  /** What is written on a part that has no name of its own yet. */
  written: (
    portal: Portal,
    path: string,
    anchor: string,
  ) => Bilingual | null = () => null,
): Found[] {
  const words = plain(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out: (Found & { rank: number })[] = [];
  const met = new Set<string>();
  const rank = (names: Bilingual, around: string) => {
    const own = [plain(names.en), plain(names.ar)];
    const all = `${own.join(' ')} ${plain(around)}`;
    if (!words.every((w) => all.includes(w))) return null;
    // At least one word is about the thing itself, not only about where it is.
    if (!words.some((w) => own.some((n) => n.includes(w)))) return 4;
    const whole = words.join(' ');
    if (own.some((n) => n === whole)) return 0;
    if (own.some((n) => n.startsWith(words[0]!))) return 1;
    return own.some((n) => n.split(' ').some((w) => w.startsWith(words[0]!)))
      ? 2
      : 3;
  };
  for (const role of roles) {
    const who = `${role.name.en} ${role.name.ar}`;
    for (const page of role.pages) {
      const r = rank(page.name, who);
      if (r !== null)
        out.push({
          role,
          page,
          anchor: null,
          name: page.name[locale],
          rank: r,
        });
      // Two names for one address: its parts are listed once.
      const address = `${page.portal}:${page.path}`;
      if (met.has(address)) continue;
      met.add(address);
      const parts = known(page.portal, page.path, device(page.portal)) ?? {};
      for (const [anchor, n] of Object.entries(parts)) {
        const names =
          PLACES[anchor]?.name ?? written(page.portal, page.path, anchor);
        if (!n || !names || inMenu(anchor) || isWhole(anchor)) continue;
        const p = rank(names, `${page.name.en} ${page.name.ar} ${who}`);
        // A part that only matches by its page adds nothing to the page itself.
        if (p !== null && p < 4)
          out.push({
            role,
            page,
            anchor,
            name: placeName(anchor, locale, names[locale]),
            rank: p + 0.5,
          });
      }
    }
  }
  // Same rank keeps the product's own order.
  return out
    .map((f, i) => ({ f, i }))
    .sort((a, b) => a.f.rank - b.f.rank || a.i - b.i)
    .map(({ f }) => ({
      role: f.role,
      page: f.page,
      anchor: f.anchor,
      name: f.name,
    }));
}

export type Part = { anchor: string; rect: Rect };

/**
 * The part that shows best what a page is: the biggest one that still leaves the page around it, and is not a column
 * down its side. A page without such a part is shown by the next bigger one.
 */
export function keyPart(
  parts: readonly Part[],
  view: { width: number; height: number },
): Part | null {
  const area = view.width * view.height;
  const sized = parts
    .filter((p) => !inMenu(p.anchor))
    .map((part) => {
      const { x, y, width, height } = part.rect;
      const w = Math.max(0, Math.min(x + width, view.width) - x);
      const h = Math.max(0, Math.min(y + height, view.height) - y);
      return { part, share: (w * h) / area, column: h > w * 1.3 };
    })
    .filter((p) => p.share > 0)
    .sort((a, b) => b.share - a.share);
  const small = sized.filter((p) => p.share <= 0.32);
  return (
    (
      small.find((p) => p.share >= 0.07 && !p.column) ??
      sized.filter((p) => p.share > 0.32).at(-1) ??
      small[0] ??
      null
    )?.part ?? null
  );
}

/** The smallest part under a point. */
export function partAt(
  parts: readonly Part[],
  x: number,
  y: number,
): Part | null {
  let best: Part | null = null;
  for (const p of parts) {
    const { rect: r } = p;
    if (x < r.x || y < r.y || x > r.x + r.width || y > r.y + r.height) continue;
    if (!best || r.width * r.height < best.rect.width * best.rect.height)
      best = p;
  }
  return best;
}
