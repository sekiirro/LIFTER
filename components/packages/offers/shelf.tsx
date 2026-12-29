'use client';

/** What is being talked about: a price list, the offer in hand and the one it is held against. */
import { useCallback, useMemo, useState } from 'react';
import {
  LEVELS,
  differ,
  listKey,
  listsOf,
  opening,
  steps,
  type Level,
  type Offer,
  type Shelf,
} from './model';

export function useShelf(shelf: Shelf) {
  const lists = useMemo(() => listsOf(shelf.offers), [shelf]);
  const [key, setKey] = useState(lists[0]?.key ?? '');
  const offers = useMemo(
    () => shelf.offers.filter((o) => listKey(o) === key),
    [shelf, key],
  );
  const first = useMemo(() => opening(offers), [offers]);
  const [picked, setPicked] = useState<[string, string | null] | null>(null);
  const find = (id: string | null | undefined) =>
    offers.find((o) => o.id === id) ?? null;
  const a = find(picked?.[0]) ?? first?.[0] ?? null;
  const b = picked ? find(picked[1]) : (first?.[1] ?? null);
  /* What is pressed is taken in hand; what was in hand is what it is held against. */
  const take = useCallback(
    (o: Offer) =>
      setPicked((was) => {
        const [x, y] = was ?? [first?.[0].id ?? '', first?.[1]?.id ?? null];
        return o.id === x ? [x, y] : [o.id, x];
      }),
    [first],
  );
  const hold = useCallback(
    (o: Offer) =>
      setPicked((was) => {
        const x = was?.[0] ?? first?.[0].id ?? '';
        return [x, o.id === x ? null : o.id];
      }),
    [first],
  );
  const swap = useCallback(() => {
    if (a && b) setPicked([b.id, a.id]);
  }, [a, b]);
  const show = useCallback((k: string) => {
    setKey(k);
    setPicked(null);
  }, []);
  const levels = LEVELS.filter((l) => offers.some((o) => o.level === l));
  const lengths = [...new Set(offers.map((o) => o.days))].sort((x, y) => x - y);
  /** The same length one level over, or the nearest length that is sold there. */
  const across = (level: Level, from: Offer) => {
    const row = steps(offers, level);
    const all = row.length ? row : offers.filter((o) => o.level === level);
    return [...all].sort(
      (x, y) => Math.abs(x.days - from.days) - Math.abs(y.days - from.days),
    )[0]!;
  };
  return {
    shelf,
    lists,
    key,
    show,
    offers,
    levels,
    lengths,
    a,
    b,
    diff: a && b ? differ(a, b) : null,
    take,
    hold,
    swap,
    across,
  };
}
export type Desk = ReturnType<typeof useShelf>;
