'use client';
/** Words, numbers and times of a coach's two queues, in both languages. Western digits everywhere (LIFTER). */
import { createContext, useContext, useMemo } from 'react';
import { useShellCopy } from '../../shell/wo/hooks';

export type Bi = { ar: string; en: string };
const few = (
  n: number,
  one: string,
  two: string,
  some: string,
  many: string,
) =>
  n === 1
    ? one
    : n === 2
      ? two
      : n % 100 >= 3 && n % 100 <= 10
        ? `${n} ${some}`
        : `${n} ${many}`;

/** Every time on these pages is minutes from one moment: the server's clock, or the preview's invented Thursday, 13:40. */
export const SAMPLE_NOW = Date.parse('2026-12-31T11:40:00Z');
export const Clock = createContext(SAMPLE_NOW);
const MIN = 60_000,
  DAY = 1440 * MIN;
const CAIRO = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Africa/Cairo',
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
/** A moment as Cairo's wall says it; `day` counts whole days, so two of them can be subtracted. */
const wall = (ms: number) => {
  const p = Object.fromEntries(
    CAIRO.formatToParts(ms).map((x) => [x.type, x.value]),
  );
  return {
    day: Date.UTC(+p.year!, +p.month! - 1, +p.day!) / DAY,
    clock: `${p.hour}:${p.minute}`,
  };
};
const named = (day: number, ar: boolean, form: 'weekday' | 'date') =>
  new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-latn' : 'en-GB', {
    timeZone: 'UTC',
    ...(form === 'weekday'
      ? { weekday: ar ? 'long' : 'short' }
      : { day: 'numeric', month: ar ? 'long' : 'short' }),
  }).format(day * DAY);

export function wordsIn(ar: boolean, now = SAMPLE_NOW) {
  const t = (a: string, e: string) => (ar ? a : e);
  const hours = (n: number) =>
    ar ? few(n, 'ساعة', 'ساعتين', 'ساعات', 'ساعة') : `${n} h`;
  const days = (n: number) =>
    ar
      ? few(n, 'يوم', 'يومين', 'أيام', 'يوم')
      : `${n} ${n === 1 ? 'day' : 'days'}`;
  /** A length of time, as short as it may be without becoming wrong: hours up to two and a half days. */
  const span = (min: number) => {
    const m = Math.abs(Math.round(min));
    if (m < 60)
      return ar ? few(m, 'دقيقة', 'دقيقتين', 'دقايق', 'دقيقة') : `${m} min`;
    const h = Math.round(m / 60);
    return h > 60 ? days(Math.round(h / 24)) : hours(h);
  };
  /** The exact moment, with its day. */
  const today = wall(now);
  const moment = (at: number) => {
    const { day, clock } = wall(now + at * MIN),
      off = day - today.day,
      name =
        off === 0
          ? t('النهارده', 'Today')
          : off === -1
            ? t('امبارح', 'Yesterday')
            : off === 1
              ? t('بكرة', 'Tomorrow')
              : named(day, ar, Math.abs(off) < 7 ? 'weekday' : 'date');
    return `${name} ${clock}`;
  };
  return {
    ar,
    t,
    span,
    moment,
    clock: today.clock,
    /** A day of the calendar, YYYY-MM-DD. */
    date: (on: string) => named(Date.parse(on) / DAY, ar, 'date'),
    /** Minutes to the full hour that lies about twenty hours ahead: the mark of the day to come. */
    ahead: (Math.floor((now + 1220 * MIN) / (60 * MIN)) * 60 * MIN - now) / MIN,
    weeks: (n: number) =>
      ar
        ? few(n, 'أسبوع', 'أسبوعين', 'أسابيع', 'أسبوع')
        : `${n} ${n === 1 ? 'week' : 'weeks'}`,
    say: (x: Bi) => (ar ? x.ar : x.en),
    first: (name: string) => name.split(' ')[0]!,
    alts: (n: number) =>
      ar
        ? few(
            n,
            'بديل واحد في الخطة',
            'بديلين في الخطة',
            'بدايل في الخطة',
            'بديل في الخطة',
          )
        : `${n} ${n === 1 ? 'option' : 'options'} in the plan`,
  };
}
export type Say = ReturnType<typeof wordsIn>;
export function useSay(): Say {
  const { locale } = useShellCopy(),
    now = useContext(Clock);
  return useMemo(() => wordsIn(locale === 'ar', now), [locale, now]);
}
/** Arabic spelling differences do not hide anybody. */
export const fold = (x: string) =>
  x
    .normalize('NFKD')
    .replace(/[\u064b-\u065f\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .replace(/^@/, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .trim();
