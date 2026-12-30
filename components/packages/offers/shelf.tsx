'use client';

/** What is being talked about: a price list, two places with an offer in each, and the one the link is for. */
import { useEffect, useMemo, useState } from 'react';
import {
  LEVELS,
  byLength,
  differ,
  lengthOf,
  listKey,
  listsOf,
  onSale,
  opening,
  samePackage,
  type Offer,
  type Shelf,
} from './model';

/** Each place keeps the offer as it was when it was put there, so a price that changes meanwhile can be told. */
type Places = { held: [Offer, Offer | null]; hand: 0 | 1 };

/** Which two were talked about is part of the address, so Back and a reload find them again. */
function keep(p: Places | null) {
  const url = new URL(window.location.href);
  for (const [name, id] of [
    ['link', p?.held[p.hand]?.id],
    ['with', p?.held[p.hand ? 0 : 1]?.id],
  ] as const)
    if (id) url.searchParams.set(name, id);
    else url.searchParams.delete(name);
  if (p?.hand === 0) url.searchParams.set('at', '0');
  else url.searchParams.delete('at');
  if (url.href !== window.location.href)
    window.history.replaceState(window.history.state, '', url);
}
export type Kept = {
  link?: string;
  with?: string;
  at?: string;
  /** The price list to begin with, when no package is named. */
  list?: string;
};

const begin = (offers: Offer[]): Places | null => {
  const first = opening(offers);
  return first ? { held: first, hand: first[1] ? 1 : 0 } : null;
};
const inList = (offers: Offer[], key: string) =>
  offers.filter((o) => listKey(o) === key);
/** The same offer today: itself, its new version, or the regular price of the same package once a seasonal one is over. */
const nowOf = (o: Offer | null, offers: Offer[], levels: Shelf['levels']) => {
  if (!o) return null;
  const here = offers.filter(
    (x) => x.level === o.level && lengthOf(x) === lengthOf(o),
  );
  return (
    here.find((x) => x.id === o.id) ??
    here.find((x) => !x.season === !o.season) ??
    here.find((x) => !x.season && samePackage(x, o, levels[o.level])) ??
    null
  );
};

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
      places: { held: hand ? [y!, x] : [x, y ?? null], hand } as Places,
    };
  });
  const [picked, setKey] = useState(
    was?.key ?? kept.list ?? lists[0]?.key ?? '',
  );
  const key = lists.some((x) => x.key === picked)
    ? picked
    : (lists[0]?.key ?? '');
  const offers = useMemo(() => inList(sold, key), [sold, key]);
  const [stood, setStood] = useState<Places | null>(
    () => was?.places ?? begin(offers),
  );
  /* Only what somebody chose goes into the address. */
  const [chosen, setChosen] = useState(!!was);
  const places = useMemo((): Places | null => {
    const now = stood?.held.map((o) => nowOf(o, offers, shelf.levels));
    if (!now?.[0] || (stood!.held[1] && !now[1])) return begin(offers);
    return { held: now as Places['held'], hand: stood!.hand };
  }, [stood, offers, shelf.levels]);
  useEffect(() => keep(chosen ? places : null), [chosen, places]);
  const pair: [Offer | null, Offer | null] = places?.held ?? [null, null];
  const hand = places?.hand ?? 0;
  const a = pair[hand];
  const b = pair[hand ? 0 : 1];
  /** What stood there before LIFTER changed it, until something is chosen again. */
  const before = pair.map((o, i) => {
    const x = stood?.held[i];
    return o &&
      x &&
      (x.minor !== o.minor || !x.season !== !o.season) &&
      x.level === o.level &&
      lengthOf(x) === lengthOf(o) &&
      (!x.season === !o.season || samePackage(x, o, shelf.levels[o.level]))
      ? x
      : null;
  });

  const put = (next: Places) => {
    setStood(next);
    setChosen(true);
  };
  /* What was in hand stays where it stands; the new one comes to the other place. */
  const take = (o: Offer) => {
    if (!places) return;
    const at = places.held.findIndex((x) => x?.id === o.id);
    if (at >= 0) return put({ ...places, hand: at as 0 | 1 });
    const to = places.hand ? 0 : 1;
    const held: Places['held'] = [...places.held];
    held[to] = o;
    put({ held, hand: to });
  };
  /** Another price for the package that already stands there. */
  const reprice = (place: 0 | 1, o: Offer) => {
    if (!places || places.held.some((x) => x?.id === o.id)) return;
    const held: Places['held'] = [...places.held];
    held[place] = o;
    put({ ...places, held });
  };
  const show = (k: string) => {
    setKey(k);
    setStood(begin(inList(sold, k)));
    setChosen(false);
  };
  return {
    shelf,
    lists,
    key,
    show,
    offers,
    levels: LEVELS.filter((l) => offers.some((o) => o.level === l)),
    /* One of each length that is sold, shortest first. */
    lengths: [...offers]
      .sort(byLength)
      .filter(
        (o, i, all) => all.findIndex((x) => lengthOf(x) === lengthOf(o)) === i,
      ),
    pair,
    moved: chosen,
    before,
    hand,
    a,
    b,
    diff: a && b ? differ(a, b) : null,
    take,
    reprice,
  };
}
export type Desk = ReturnType<typeof useShelf>;
