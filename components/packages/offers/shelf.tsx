'use client';

/** What is being talked about: a price list, two places with an offer in each, and the one the link is for. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LEVELS,
  differ,
  listKey,
  listsOf,
  onSale,
  opening,
  type Offer,
  type Shelf,
} from './model';

type Places = { ids: [string, string | null]; hand: 0 | 1 };

/** Which two were talked about is part of the address, so Back and a reload find them again. */
function keep(p: Places | null) {
  const url = new URL(window.location.href);
  for (const [name, id] of [
    ['link', p?.ids[p.hand]],
    ['with', p?.ids[p.hand ? 0 : 1]],
  ] as const)
    if (id) url.searchParams.set(name, id);
    else url.searchParams.delete(name);
  if (p?.hand === 0) url.searchParams.set('at', '0');
  else url.searchParams.delete('at');
  if (url.href !== window.location.href)
    window.history.replaceState(window.history.state, '', url);
}
export type Kept = { link?: string; with?: string; at?: string };

export function useShelf(shelf: Shelf, kept: Kept = {}) {
  const sold = useMemo(
    () => shelf.offers.filter((o) => onSale(o, shelf.today)),
    [shelf],
  );
  const lists = useMemo(() => listsOf(sold), [sold]);
  /* An address with something that isn't sold any more, or two price lists, opens as if it were new. */
  const [was] = useState(() => {
    const [x, y] = [kept.link, kept.with].map(
      (id) => sold.find((o) => o.id === id) ?? null,
    );
    if (!x || (kept.with && (!y || listKey(y) !== listKey(x)))) return null;
    const hand = kept.at === '0' || !y ? 0 : 1;
    return {
      key: listKey(x),
      places: {
        ids: hand ? [y!.id, x.id] : [x.id, y?.id ?? null],
        hand,
      } as Places,
    };
  });
  const [key, setKey] = useState(was?.key ?? lists[0]?.key ?? '');
  const offers = useMemo(
    () => sold.filter((o) => listKey(o) === key),
    [sold, key],
  );
  const begin = useMemo((): Places | null => {
    const first = opening(offers);
    return first
      ? { ids: [first[0].id, first[1]?.id ?? null], hand: first[1] ? 1 : 0 }
      : null;
  }, [offers]);
  const [moved, setMoved] = useState<Places | null>(was?.places ?? null);
  useEffect(() => keep(moved), [moved]);
  const places = moved ?? begin;
  const pair = [0, 1].map(
    (i) => offers.find((o) => o.id === places?.ids[i]) ?? null,
  ) as [Offer | null, Offer | null];
  const hand = places?.hand ?? 0;
  const a = pair[hand];
  const b = pair[hand ? 0 : 1];

  /* What was in hand stays where it stands; the new one comes to the other place. */
  const take = useCallback(
    (o: Offer) =>
      setMoved((was) => {
        const p = was ?? begin;
        if (!p) return was;
        const at = p.ids.indexOf(o.id);
        if (at >= 0) return { ...p, hand: at as 0 | 1 };
        const to = p.hand ? 0 : 1;
        const ids: Places['ids'] = [...p.ids];
        ids[to] = o.id;
        return { ids, hand: to };
      }),
    [begin],
  );
  /** Another price for the package that already stands there. */
  const reprice = useCallback(
    (place: 0 | 1, o: Offer) =>
      setMoved((was) => {
        const p = was ?? begin;
        if (!p) return was;
        const ids: Places['ids'] = [...p.ids];
        ids[place] = o.id;
        /* Both prices of one package may be compared, but not one with itself. */
        return ids[0] === ids[1] ? p : { ...p, ids };
      }),
    [begin],
  );
  const show = useCallback((k: string) => {
    setKey(k);
    setMoved(null);
  }, []);
  return {
    shelf,
    lists,
    key,
    show,
    offers,
    levels: LEVELS.filter((l) => offers.some((o) => o.level === l)),
    lengths: [...new Set(offers.map((o) => o.days))].sort((x, y) => x - y),
    pair,
    hand,
    a,
    b,
    diff: a && b ? differ(a, b) : null,
    take,
    reprice,
  };
}
export type Desk = ReturnType<typeof useShelf>;
