/** Every word of the page. Arabic is written on its own, in Egyptian. Numbers stay in one piece in both directions. */
import type { ReactNode } from 'react';
import { monthly, type Diff, type Locale, type Offer } from './model';

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2 });
export const num = (minor: number) =>
  (minor % 100 ? cents : whole).format(minor / 100);
const ltr = (s: string) => `\u2066${s}\u2069`;
export const money = (minor: number, currency: string) =>
  ltr(`${num(minor)} ${currency}`);
export function Money({
  minor,
  currency,
}: {
  minor: number;
  currency: string;
}) {
  return (
    <bdi className="of-money" dir="ltr">
      {num(minor)} <small>{currency}</small>
    </bdi>
  );
}
const day = {
  ar: new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }),
  en: new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }),
};
const arLength = (days: number) => {
  if (days % 30) return days <= 10 ? `${days} أيام` : `${days} يوم`;
  const n = days / 30;
  return n === 1
    ? 'شهر'
    : n === 2
      ? 'شهرين'
      : n <= 10
        ? `${n} شهور`
        : `${n} شهر`;
};
const enLength = (days: number) =>
  days % 30 ? `${days} days` : days === 30 ? '1 month' : `${days / 30} months`;

const ar = {
  title: 'الباقات',
  Egypt: 'مصر',
  International: 'بره مصر',
  lists: 'قايمة الأسعار',
  length: arLength,
  /** With "the", the way it is said. */
  the: (d: number) =>
    d === 30 ? 'الشهر' : d === 60 ? 'الشهرين' : `الـ ${arLength(d)}`,
  aMonth: 'في الشهر',
  link: 'اعمل رابط',
  linkFor: (n: string, d: string, p: string) => `اعمل رابط ${n}، ${d}، ${p}`,
  gets: 'اللي بياخده العميل',
  getsBoth: 'نفس الكلام في الاتنين',
  only: { ar: 'مكتوب بالعربي بس', en: 'مكتوب بالإنجليزي بس' },
  more: 'اقرا الباقي',
  less: 'اقفل',
  share: 'نصيب LIFTER',
  shareOwn: 'ليك انت بس، مش للعميل',
  against: 'قصاد',
  season: (last: string | null, today: string) =>
    !last
      ? 'عرض'
      : last === today
        ? 'آخر يوم النهارده'
        : `لحد ${day.ar.format(new Date(last))}`,
  offer: (last: string | null, today: string): string =>
    !last ? 'عرض' : `عرض ${ar.season(last, today)}`,
  pick: (o: Offer) =>
    `${o.name}، ${arLength(o.days)}، ${money(o.minor, o.currency)}`,
  empty: 'لسه مفيش باقات للبيع',
  emptyWhy: 'LIFTER هي اللي بتحط الباقات وأسعارها. أول ما تنزل هتلاقيها هنا.',
  start: 'البداية',
  extra: (d: string) => `${d} زيادة`,
  shot: 'المدة في السعر الشهري',
};
const en: typeof ar = {
  title: 'Packages',
  Egypt: 'Egypt',
  International: 'Abroad',
  lists: 'Price list',
  length: enLength,
  the: (d) => enLength(d),
  aMonth: 'a month',
  link: 'Create a link',
  linkFor: (n, d, p) => `Create a link for ${n}, ${d}, ${p}`,
  gets: 'What the client gets',
  getsBoth: 'The same in both',
  only: { ar: 'Written in Arabic only', en: 'Written in English only' },
  more: 'Read the rest',
  less: 'Close',
  share: 'LIFTER’s share',
  shareOwn: 'For you only, not for the client',
  against: 'against',
  season: (last, today) =>
    !last
      ? 'Seasonal'
      : last === today
        ? 'Last day today'
        : `until ${day.en.format(new Date(last))}`,
  offer: (last, today) =>
    !last
      ? 'Seasonal'
      : last === today
        ? 'Offer, last day today'
        : `Offer ${en.season(last, today)}`,
  pick: (o) => `${o.name}, ${enLength(o.days)}, ${money(o.minor, o.currency)}`,
  empty: 'No packages on sale yet',
  emptyWhy:
    'LIFTER sets the packages and their prices. They appear here as soon as they are out.',
  start: 'Start',
  extra: (d) => `${d} more`,
  shot: 'Length by monthly price',
};
export type Words = typeof ar;
export const wordsFor = (l: Locale): Words => (l === 'ar' ? ar : en);

/** The difference as one would say it on the phone. Nothing here says which one is better. */
export function spoken(d: Diff, l: Locale): ReactNode {
  const c = d.of.currency;
  const m = (x: number) => <Money minor={Math.abs(x)} currency={c} />;
  const t = wordsFor(l);
  const n = (o: Offer) => <bdi>{o.name}</bdi>;
  if (l === 'ar') {
    const way = (x: number) => (x > 0 ? 'أغلى' : 'أرخص');
    const who =
      d.sameLevel && !d.sameLength && !!d.of.season === !!d.than.season ? (
        t.the(d.of.days)
      ) : d.sameLength ? (
        n(d.of)
      ) : (
        <>
          {n(d.of)} {t.length(d.of.days)}
        </>
      );
    const month =
      d.month === 0 ? (
        <>ونفس السعر في الشهر</>
      ) : d.sameLength ? (
        <>يعني {m(d.month)} في الشهر</>
      ) : (
        <>
          {d.total && d.total > 0 === d.month > 0 ? 'وكمان ' : 'و'}
          {way(d.month)} بـ {m(d.month)} في الشهر
        </>
      );
    if (!d.total)
      return (
        <>
          {who} بنفس السعر بالظبط، {month}.
        </>
      );
    return (
      <>
        {who} {way(d.total)} بـ {m(d.total)}
        {d.sameLength ? '، ' : ' على بعضها، '}
        {month}.
      </>
    );
  }
  const way = (x: number) => (x > 0 ? 'more' : 'less');
  const who =
    d.sameLevel && !d.sameLength && !!d.of.season === !!d.than.season ? (
      t.length(d.of.days)
    ) : d.sameLength ? (
      n(d.of)
    ) : (
      <>
        {n(d.of)}, {t.length(d.of.days)}
      </>
    );
  if (!d.total)
    return (
      <>
        {who}: the same total, {m(d.month)} {way(d.month)} a month.
      </>
    );
  return (
    <>
      {who} {d.sameLevel && !d.sameLength ? 'cost' : 'costs'} {m(d.total)}{' '}
      {way(d.total)}
      {d.sameLength ? ', that is ' : ' in total, '}
      {d.month === 0 ? (
        'and the same a month'
      ) : d.sameLength ? (
        <>{m(d.month)} a month</>
      ) : (
        <>
          and {m(d.month)} {way(d.month)} a month
        </>
      )}
      .
    </>
  );
}
export { monthly };
