/** Every word of the page. Arabic is written on its own, in Egyptian. Numbers stay in one piece in both directions. */
import type { ReactNode } from 'react';
import { durationLabel } from '../../../lib/packages/pricing-model';
import {
  monthly,
  samePackage,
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
/** The product's own way to write a length: months only when it is sold by the month. */
type Term = Pick<Offer, 'days' | 'months'>;
const arLength = (o: Term) => durationLabel({ key: '', ...o }, 'ar');
const enLength = (o: Term) => durationLabel({ key: '', ...o }, 'en');

const ar = {
  title: 'الباقات',
  Egypt: 'مصر',
  International: 'بره مصر',
  lists: 'قايمة الأسعار',
  length: arLength,
  /** With "the", the way it is said. */
  the: (d: Term) =>
    d.months === 1
      ? 'الشهر الواحد'
      : d.months === 2
        ? 'الشهرين'
        : `الـ ${arLength(d)}`,
  aMonth: 'في الشهر',
  link: 'اعمل رابط',
  /** Begins with the words on the button, so somebody who speaks to the page can say them. */
  linkFor: (n: string, d: string, p: string) => `اعمل رابط ${p}: ${n} ${d}`,
  gets: 'اللي بياخده العميل',
  only: { ar: 'مكتوب بالعربي بس', en: 'مكتوب بالإنجليزي بس' },
  more: 'اقرا الباقي',
  less: 'اقفل',
  share: 'نصيب LIFTER',
  shareOwn: 'من السعر، ومش للعميل',
  empty: 'لسه مفيش باقات للبيع',
  emptyWhy: 'LIFTER هي اللي بتحط الباقات وأسعارها. أول ما تنزل هتلاقيها هنا.',
  off: 'روابط التسجيل مقفولة هنا',
  offWhy:
    'LIFTER قفلتها للجيم ده، والباقات بتظهر معاها. الروابط اللي اتبعتت شغالة لحد ميعادها.',
  unread: 'الباقات ما اتقرتش',
  unreadWhy: 'الاتصال قطع أو فيه عطل. جرّب تاني كمان شوية.',
  again: 'جرّب تاني',
  asking: 'بنقرا الباقات',
  linkIs: 'الرابط للباقة دي',
  heldTo: 'بتقارنها بـ',
  makeIt: 'خلّي الرابط ليها',
  forMonth: 'لشهر واحد',
  regular: 'السعر العادي',
  offerPrice: 'سعر العرض',
  offer: 'عرض',
  allYear: 'طول السنة',
  seasonal: 'موسمية',
  seasonUntil: (last: string) => `موسمية، ${last}`,
  twoPackages: 'باقتين مختلفتين',
  another: 'باقة تانية',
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
  inBoth: 'في الباقتين',
  sameText: 'نفس المميزات في الاتنين',
  swap: 'خلّي الرابط للتانية',
  close: 'اقفل',
  shareTitle: 'نصيب LIFTER من البيعة',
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
  linkFor: (n, d, p) => `Create a link ${p}: ${n} ${d}`,
  gets: 'What the client gets',
  only: { ar: 'Written in Arabic only', en: 'Written in English only' },
  more: 'Read the rest',
  less: 'Close',
  share: 'LIFTER’s share',
  shareOwn: 'Part of the price, not for clients',
  empty: 'No packages on sale yet',
  emptyWhy:
    'LIFTER sets the packages and their prices. They appear here as soon as they are out.',
  off: 'Registration links are off here',
  offWhy:
    'LIFTER switched them off for this gym, and the packages go with them. Links already sent keep working until they expire.',
  unread: 'The packages couldn’t be read',
  unreadWhy:
    'The connection broke or something is down. Try again in a moment.',
  again: 'Try again',
  asking: 'Reading the packages',
  linkIs: 'The link is for this one',
  heldTo: 'Compared with',
  makeIt: 'Link this one instead',
  forMonth: 'for one month',
  regular: 'Regular price',
  offerPrice: 'Offer price',
  offer: 'Offer',
  allYear: 'All year',
  seasonal: 'Seasonal',
  seasonUntil: (last) =>
    `Seasonal, ${last.charAt(0).toLowerCase()}${last.slice(1)}`,
  twoPackages: 'Two different packages',
  another: 'Another package',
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
  inBoth: 'In both',
  sameText: 'The same in both',
  swap: 'Link the other one',
  close: 'Close',
  shareTitle: 'LIFTER’s share of the sale',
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
  const named = (o: Offer) => <bdi>{o.name}</bdi>;
  const t = wordsFor(l);
  const oneMonth = of.months === 1;
  if (l === 'ar') {
    const way = (x: number) => (x > 0 ? 'أغلى' : 'أرخص');
    if (d.sameLength) {
      const price = d.sameLevel && !!of.season !== !!than.season;
      const [x, y] = price
        ? !samePackage(of, than, levels[of.level])
          ? [named(of), named(than)]
          : of.season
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
              في {t.the(of)}، <i>يعني {m(d.month)} كل شهر.</i>
            </>
          )}
        </>
      );
    }
    const who = d.sameLevel ? (
      t.the(of)
    ) : (
      <>
        {n(of)} {t.length(of)}
      </>
    );
    const from = d.sameLevel ? (
      t.the(than)
    ) : (
      <>
        {n(than)} {t.length(than)}
      </>
    );
    const month = !d.month ? (
      'والشهر بيطلع بنفس السعر.'
    ) : (
      <>
        {d.total > 0 === d.month > 0 ? 'والشهر كمان بيطلع ' : 'بس الشهر بيطلع '}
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
      ? !samePackage(of, than, levels[of.level])
        ? [named(of), named(than)]
        : of.season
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
            for {t.length(of)}, <i>that is {m(d.month)} a month.</i>
          </>
        )}
      </>
    );
  }
  const who = d.sameLevel ? (
    t.length(of)
  ) : (
    <>
      {n(of)}, {t.length(of)},
    </>
  );
  const from = d.sameLevel ? (
    t.length(than)
  ) : (
    <>
      {n(than)}, {t.length(than)}
    </>
  );
  const verb = d.sameLevel && of.months !== 1 ? 'cost' : 'costs';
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
      <bdi>{levels[o.level]}</bdi> {t.length(o)} بـ {m(o.minor)}
      {o.months === 1 ? (
        '.'
      ) : (
        <>
          ، <i>يعني {m(monthly(o))} كل شهر.</i>
        </>
      )}
    </>
  ) : (
    <>
      <bdi>{levels[o.level]}</bdi>, {t.length(o)}: {m(o.minor)}
      {o.months === 1 ? (
        '.'
      ) : (
        <>
          , <i>that is {m(monthly(o))} a month.</i>
        </>
      )}
    </>
  );
}
