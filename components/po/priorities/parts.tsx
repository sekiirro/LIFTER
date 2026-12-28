'use client';

import type { Locale } from '../../../lib/design/preferences';
import { useDeckContext } from '../deck/context';
import { WsTile } from '../deck/shared';
import type { Deck } from '../deck/useDeck';
import { lineCopy } from './copy';
import { DAY, type Item } from './model';

const CAIRO = 'Africa/Cairo';

export function useParts(): { shell: Deck; locale: Locale } {
  const shell = useDeckContext()!;
  return { shell, locale: shell.locale };
}
export const days = (i: Item, now: number) =>
  i.since === null ? null : Math.max(0, (now - i.since) / DAY);

/* Every date here is a day in Cairo, wherever the owner is. */
export const tag = (l: Locale) => (l === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
export const dayText = (at: number, l: Locale) =>
  new Intl.DateTimeFormat(tag(l), {
    day: 'numeric',
    month: 'long',
    timeZone: CAIRO,
  }).format(at);
export const timeText = (at: number, l: Locale) =>
  new Intl.DateTimeFormat(tag(l), {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: CAIRO,
  }).format(at);
const isoDay = new Intl.DateTimeFormat('en-CA', { timeZone: CAIRO });
/** The date in Cairo, as the database writes it. */
export const cairoDay = (at: number) => isoDay.format(at);
export const dayBefore = (day: string) =>
  new Date(Date.parse(day) - DAY).toISOString().slice(0, 10);

/** Today, tomorrow, or the date. */
export function dueDay(at: number, now: number, l: Locale) {
  const t = lineCopy(l);
  const day = cairoDay(at);
  if (day === cairoDay(now)) return t.todayAt;
  if (dayBefore(day) === cairoDay(now)) return t.tomorrow;
  return dayText(at, l);
}

export function PlaceTile({ item, size }: { item: Item; size: number }) {
  const { shell } = useParts();
  return (
    <WsTile w={item.ws ? shell.byId.get(item.ws) : undefined} size={size} />
  );
}
