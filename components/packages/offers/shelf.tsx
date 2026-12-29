'use client';

/** What is being talked about: a price list, two places with an offer in each, and the one the link is for. */
import { useCallback, useMemo, useState } from 'react';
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

export function useShelf(shelf: Shelf) {
  const sold = useMemo(
    () => shelf.offers.filter((o) => onSale(o, shelf.today)),
    [shelf],
  );
  const lists = useMemo(() => listsOf(sold), [sold]);
  const [key, setKey] = useState(lists[0]?.key ?? '');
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
  const [moved, setMoved] = useState<Places | null>(null);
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
