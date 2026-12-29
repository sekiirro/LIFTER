/** Every word of the page. Arabic is written on its own, in Egyptian. Numbers stay in one piece in both directions. */
import type { ReactNode } from 'react';
import {
  monthly,
  type Diff,
  type Level,
  type Locale,
  type Offer,
} from './model';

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
  shareOwn: 'من السعر، ومش للعميل',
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
  linkIs: 'الرابط للباقة دي',
  heldTo: 'بتقارنها بـ',
  makeIt: 'خلّي الرابط ليها',
  forMonth: 'لشهر واحد',
  regular: 'السعر العادي',
  offerPrice: 'سعر العرض',
  offer: 'عرض',
  comma: '،',
  priceMoved: (was: string): ReactNode => (
    <>
      السعر اتغيّر دلوقتي، كان <b dir="ltr">{was}</b>
    </>
  ),
  offerOver: 'العرض خلص، ده السعر العادي',
  lastDay: (last: string | null, today: string): string =>
    !last
      ? 'من غير آخر يوم'
      : last === today
        ? 'آخر يوم للشرا النهارده'
        : `آخر يوم للشرا ${day.ar.format(new Date(last))}`,
  choose: 'كل الباقات',
  notSold: 'مش متاحة',
  hasOffer: 'عرض',
  inBoth: 'في الباقتين',
  swap: 'خلّي الرابط للتانية',
  close: 'اقفل',
  shareTitle: 'نصيب LIFTER من البيعة',
  shareFrom: (p: string) => `من ${p}`,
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
  shareOwn: 'Part of the price, not for clients',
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
  linkIs: 'The link is for this one',
  heldTo: 'Compared with',
  makeIt: 'Link this one instead',
  forMonth: 'for one month',
  regular: 'Regular price',
  offerPrice: 'Offer price',
  offer: 'Offer',
  comma: ',',
  priceMoved: (was) => (
    <>
      The price just changed from <b dir="ltr">{was}</b>
    </>
  ),
  offerOver: 'The offer ended. This is the regular price',
  lastDay: (last, today) =>
    !last
      ? 'No last day set'
      : last === today
        ? 'Buy by today'
        : `Buy by ${day.en.format(new Date(last))}`,
  choose: 'All packages',
  notSold: 'Not sold',
  hasOffer: 'offer',
  inBoth: 'In both',
  swap: 'Link the other one',
  close: 'Close',
  shareTitle: 'LIFTER’s share of the sale',
  shareFrom: (p) => `of ${p}`,
  start: 'Start',
  extra: (d) => `${d} more`,
  shot: 'Length by monthly price',
};
export type Words = typeof ar;
export const wordsFor = (l: Locale): Words => (l === 'ar' ? ar : en);

/** The money as it is said, not as it is written on a price. */
const COIN: Record<string, string> = { EGP: 'جنيه', USD: 'دولار', SAR: 'ريال' };
const Say = ({ minor, c, l }: { minor: number; c: string; l: Locale }) => (
  <b className="of-say-money">
    <span dir="ltr">{num(Math.abs(minor))}</span>{' '}
    {l === 'ar' ? (COIN[c] ?? c) : c}
  </b>
);
/** The difference as one says it on the phone. It is always about the one the link is for, and never says which is better. */
export function spoken(
  d: Diff,
  l: Locale,
  levels: Record<Level, string>,
): ReactNode {
  const { of, than } = d;
  const m = (x: number) => <Say minor={x} c={of.currency} l={l} />;
  const n = (o: Offer) => <bdi>{levels[o.level]}</bdi>;
  const t = wordsFor(l);
  const oneMonth = of.days === 30;
  if (l === 'ar') {
    const way = (x: number) => (x > 0 ? 'أغلى' : 'أرخص');
    if (d.sameLength) {
      const price = d.sameLevel && !!of.season !== !!than.season;
      const [x, y] = price
        ? of.season
          ? ['سعر العرض', 'السعر العادي']
          : ['السعر العادي', 'سعر العرض']
        : [n(of), n(than)];
      if (!d.total)
        return (
          <>
            {x} بنفس سعر {y} بالظبط.
          </>
        );
      return (
        <>
          {x} {way(d.total)} من {y} بـ {m(d.total)}{' '}
          {oneMonth ? (
            'للشهر.'
          ) : (
            <>
              في {t.the(of.days)}، <i>يعني {m(d.month)} كل شهر.</i>
            </>
          )}
        </>
      );
    }
    const who = d.sameLevel ? (
      t.the(of.days)
    ) : (
      <>
        {n(of)} {t.length(of.days)}
      </>
    );
    const from = d.sameLevel ? (
      t.the(than.days)
    ) : (
      <>
        {n(than)} {t.length(than.days)}
      </>
    );
    const month = !d.month ? (
      'والشهر بنفس السعر.'
    ) : (
      <>
        {d.total > 0 === d.month > 0 ? 'والشهر كمان ' : 'بس الشهر '}
        {way(d.month)} بـ {m(d.month)}.
      </>
    );
    return d.total ? (
      <>
        {who} {way(d.total)} من {from} بـ {m(d.total)} على بعضها، <i>{month}</i>
      </>
    ) : (
      <>
        {who} و{from} بنفس السعر على بعضهم، <i>{month}</i>
      </>
    );
  }
  const way = (x: number) => (x > 0 ? 'more' : 'less');
  if (d.sameLength) {
    const price = d.sameLevel && !!of.season !== !!than.season;
    const [x, y] = price
      ? of.season
        ? ['The offer', 'the regular price']
        : ['The regular price', 'the offer']
      : [n(of), n(than)];
    if (!d.total)
      return (
        <>
          {x} costs exactly the same as {y}.
        </>
      );
    return (
      <>
        {x} costs {m(d.total)} {way(d.total)} than {y}{' '}
        {oneMonth ? (
          'a month.'
        ) : (
          <>
            for {t.length(of.days)}, <i>that is {m(d.month)} a month.</i>
          </>
        )}
      </>
    );
  }
  const who = d.sameLevel ? (
    t.length(of.days)
  ) : (
    <>
      {n(of)}, {t.length(of.days)},
    </>
  );
  const from = d.sameLevel ? (
    t.length(than.days)
  ) : (
    <>
      {n(than)}, {t.length(than.days)}
    </>
  );
  const verb = d.sameLevel && of.days > 30 ? 'cost' : 'costs';
  return (
    <>
      {who} {verb}{' '}
      {d.total ? (
        <>
          {m(d.total)} {way(d.total)} than {from}
        </>
      ) : (
        <>the same as {from}</>
      )}{' '}
      in total,{' '}
      <i>
        {d.month ? (
          <>
            {d.total > 0 === d.month > 0 ? 'and' : 'but'} {m(d.month)}{' '}
            {way(d.month)} each month.
          </>
        ) : (
          'and the same each month.'
        )}
      </i>
    </>
  );
}
/** One offer and nothing to hold it against. */
export function alone(
  o: Offer,
  l: Locale,
  levels: Record<Level, string>,
): ReactNode {
  const t = wordsFor(l);
  const m = (x: number) => <Say minor={x} c={o.currency} l={l} />;
  return l === 'ar' ? (
    <>
      <bdi>{levels[o.level]}</bdi> {t.length(o.days)} بـ {m(o.minor)}
      {o.days === 30 ? (
        '.'
      ) : (
        <>
          ، <i>يعني {m(monthly(o))} كل شهر.</i>
        </>
      )}
    </>
  ) : (
    <>
      <bdi>{levels[o.level]}</bdi>, {t.length(o.days)}: {m(o.minor)}
      {o.days === 30 ? (
        '.'
      ) : (
        <>
          , <i>that is {m(monthly(o))} a month.</i>
        </>
      )}
    </>
  );
}
