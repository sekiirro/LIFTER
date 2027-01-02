'use client';
/**
 * The clients a coach ticked, gone through one after another with the file's own previous and next. It opens nothing a press on each
 * row would not open. Only ids are kept, in this tab; names stay in memory. The list's address carries `picked=1` and nobody's id.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ListPort } from '../../clients-table/port';
import type { Place } from '../../po/clients/port';
import { useShellCopy } from '../../shell/wo/hooks';

/** As many as "select all" can find at once. */
export const MOST = 300;
const KEY = 'clients:chosen',
  names = new Map<string, string>();
type Kept = [id: string, ws: string];
const read = (raw: string | null): Kept[] => {
  try {
    const x: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(x) ? (x as Kept[]) : [];
  } catch {
    return [];
  }
};
export const chosen = (
  locale: 'ar' | 'en',
): NonNullable<ListPort['chosen']> => ({
  label: (many) =>
    many === 1
      ? locale === 'ar'
        ? 'افتح'
        : 'Open'
      : many > MOST
        ? locale === 'ar'
          ? `افتح أول ${MOST} واحد واحد`
          : `Open the first ${MOST} one by one`
        : locale === 'ar'
          ? 'افتح واحد واحد'
          : 'Open one by one',
  keep: (who) => {
    const some = who.slice(0, MOST);
    for (const x of some) names.set(x.id, x.name);
    sessionStorage.setItem(KEY, JSON.stringify(some.map((x) => [x.id, x.ws])));
    return 'picked=1';
  },
});
const never = () => () => undefined;

/** Where this client stands among the chosen ones, or in the list as before. */
export function useChosenPlace(
  list: string,
  id: string,
  place: Place | null,
): Place | null {
  const { locale } = useShellCopy(),
    kept = useSyncExternalStore(
      never,
      () => sessionStorage.getItem(KEY),
      () => null,
    );
  if (!kept || !new URLSearchParams(list).has('picked')) return place;
  const who = read(kept),
    i = who.findIndex(([x]) => x === id),
    at = (n: number) => {
      const x = who[n];
      return x
        ? {
            id: x[0],
            ws: x[1],
            name: names.get(x[0]) || (locale === 'ar' ? 'عميل' : 'client'),
          }
        : null;
    };
  return i < 0
    ? place
    : {
        me: null,
        cursors: [],
        ...place,
        chosen: true,
        position: i + 1,
        total: who.length,
        prev: at(i - 1),
        next: at(i + 1),
      };
}

/** Somebody who can no longer be opened leaves the chosen ones. Gives who comes now. */
export function skip(id: string): Kept | null {
  const who = read(sessionStorage.getItem(KEY)),
    i = who.findIndex(([x]) => x === id);
  if (i < 0) return null;
  who.splice(i, 1);
  sessionStorage.setItem(KEY, JSON.stringify(who));
  skipped = names.get(id) ?? '';
  return who[i] ?? who[i - 1] ?? null;
}
let skipped: string | null = null;
export const goneWords = (name: string | null, ar: boolean) =>
  ar
    ? `عدّينا ${name ? `\u2068${name}\u2069` : 'عميل'}: مابقاش ينفع يتفتح من الجيم ده.`
    : `Skipped ${name ? `\u2068${name}\u2069` : 'a client'}: they can no longer be opened in this gym.`;
/** Said once, on the file that came instead. */
export function useSkipped(): string | null {
  const { locale } = useShellCopy(),
    [who, setWho] = useState<string | null>(null);
  useEffect(() => {
    if (skipped === null) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser knows it
    setWho(skipped);
    skipped = null;
  }, []);
  return who === null ? null : goneWords(who, locale === 'ar');
}
