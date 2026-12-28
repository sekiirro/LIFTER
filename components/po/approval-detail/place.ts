'use client';

/** Where a review was opened from, kept in its address, so a link, a reload and the way back all mean the same place. */
import { useRouter } from 'next/navigation';
import { createContext, useContext, useMemo } from 'react';
import {
  queryFrom,
  usualSort,
  type Query,
} from '../../../lib/platform-owner/registration-approvals';

type Get = (key: string) => string | null;

/** The list as it was left. null: opened from somewhere else, so there is no place in a list to speak of. */
export const listFrom = (get: Get): Query | null =>
  get('from') === 'list' ? queryFrom(get) : null;
const words = (q: Query): Record<string, string> => ({
  tab: q.tab === 'pending' ? '' : q.tab,
  q: q.q,
  package: q.pkg,
  currency: q.currency,
  sort: q.sort === usualSort(q.tab) ? '' : q.sort,
  page: q.page > 1 ? String(q.page) : '',
});
export function listHref(ws: string, q: Query | null, review = '') {
  const p = new URLSearchParams({ workspace: ws });
  if (q) for (const [k, v] of Object.entries(words(q))) if (v) p.set(k, v);
  if (review) {
    p.set('review', review);
    /* Back to this list, even if the person has moved to another one meanwhile. */
    if (q && !p.has('tab')) p.set('tab', q.tab);
  }
  return `/registration-approvals?${p}`;
}
export function reviewHref(ws: string, id: string, q: Query | null) {
  const p = new URLSearchParams({ workspace: ws });
  if (q) {
    p.set('from', 'list');
    for (const [k, v] of Object.entries(words(q))) if (v) p.set(k, v);
  }
  return `/registration-approvals/${id}?${p}`;
}

/* The one row that was open, how far the page was scrolled, and days chosen but not sent. This visit only. */
type Mark = { id: string; scroll: number; box: DOMRect | null };
export const trail: {
  left: Mark | null;
  drafts: Map<string, string | null>;
} = { left: null, drafts: new Map() };
export const clearTrail = () => {
  trail.left = null;
  trail.drafts.clear();
};

/** Leaving the list for one person: where they stood, and what was lit. */
export const remember = (id: string, from: Element) => {
  trail.left = {
    id,
    scroll: window.scrollY,
    box: from.closest('li')?.getBoundingClientRect() ?? null,
  };
};
/** Moving on to someone else: coming back leads to them. */
export const follow = (id: string) => {
  if (trail.left) trail.left = { ...trail.left, id };
};
/** Where the pressed row was, once. */
export const takeBox = () => {
  const box = trail.left?.box ?? null;
  if (trail.left) trail.left = { ...trail.left, box: null };
  return box;
};

/** The preview lives under an address of its own. The product has none. */
export const Base = createContext('');
export function useGo() {
  const base = useContext(Base);
  const router = useRouter();
  return useMemo(
    () => ({
      push: (href: string) => router.push(base + href),
      /* From one person to the next the page stays, so nothing has to load again and nothing blinks. */
      turn: (href: string) => {
        window.history.replaceState(null, '', base + href);
        window.scrollTo({ top: 0, behavior: 'instant' });
      },
    }),
    [base, router],
  );
}
