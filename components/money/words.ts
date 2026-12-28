/** The words of the Money page. Egyptian Arabic, not a translation. "LIFTER's share" is never "yours". */
import { useDeckContext } from '../po/deck/context';
import { day as dayText } from '../po/overview/command/shared';
import type { Locale } from '../../lib/design/preferences';

const L = '\u2066LIFTER\u2069';
/** One, two, a few and many are different words in Arabic. */
const count = (
  n: number,
  one: string,
  two: string,
  few: string,
  many: string,
) =>
  n === 1
    ? one
    : n === 2
      ? two
      : n % 100 >= 3 && n % 100 <= 10
        ? `${n} ${few}`
        : `${n} ${many}`;

const ar = {
  money: 'الفلوس',
  upTo: (d: number, m: string) => (d === 1 ? `1 ${m}` : `من 1 لـ ${d} ${m}`),
  gym: 'نصيب الجيم قبل المصاريف',
  before: 'الإيجار والمرتبات مش مخصومين',
  fee: `نصيب ${L}`,
  feeOf: (p: string) => `${p}% من التحصيلات`,
  net: (m: string) => `تحصيلات ${m} بعد الاستردادات`,
  paid: 'العملاء دفعوا',
  back: 'رجع للعملاء',
  out: 'لسه ماوصلش',
  outSay: 'برّه أرقام الشهر',
  late: 'متأخر',
  coming: 'جاي',
  undated: 'من غير ميعاد',
  cut: 'قسّم الشهر',
  whole: 'الشهر كله',
  packs: 'بالباقات',
  days: 'بالأيام',
  unrated: 'وصلت ومستنية سعر الصرف، ومش داخلة في الأرقام',
  more: (p: number, m: string, now: boolean) =>
    `${now ? 'لحد النهارده أعلى' : 'أعلى'} بـ${p}% من ${m} كله`,
  less: (p: number, m: string, now: boolean) =>
    `${now ? 'لحد النهارده أقل' : 'أقل'} بـ${p}% من ${m} كله`,
  people: (n: number) => count(n, 'عميل واحد', 'عميلين', 'عملاء', 'عميل'),
  pays: (n: number) => count(n, 'دفعة واحدة', 'دفعتين', 'دفعات', 'دفعة'),
  lateBy: (n: number) =>
    n === 0
      ? 'ميعادها النهارده'
      : `متأخرة ${count(n, 'يوم', 'يومين', 'أيام', 'يوم')}`,
  dueIn: (n: number) =>
    n === 1 ? 'بكره' : `كمان ${count(n, 'يوم', 'يومين', 'أيام', 'يوم')}`,
  part: (a: number, b: number) => `الدفعة ${a} من ${b}`,
  record: 'سجّل',
  gymOn: (d: string) => `نصيب الجيم يوم ${d}`,
  gymPack: 'نصيب الجيم من الباقة',
  ofMonth: (n: string, m: string) => `من \u2066${n}\u2069 في ${m}`,
  netShort: 'التحصيلات بعد الاستردادات',
  lateN: (n: number) =>
    count(n, 'متأخر واحد', 'اتنين متأخرين', 'متأخرين', 'متأخر'),
  nobody: 'مفيش حد متأخر',
  dueToday: (n: number) =>
    n === 1 ? 'واحد ميعاده النهارده' : `${n} ميعادهم النهارده`,
  daysLate: (n: number) =>
    n === 0 ? 'النهارده' : count(n, 'يوم', 'يومين', 'أيام', 'يوم'),
  backShort: 'رجع',
  noRate: 'برّه الأرقام، مستنية سعر الصرف',
  more1: (n: number) => `وكمان ${n}`,
  soFar: (d: number, m: string) => `${m} لحد يوم ${d}`,
  diff: 'الفرق',
  monthBack: 'الشهر اللي قبله',
  monthNext: 'الشهر اللي بعده',
  whole30: (m: string) => `${m} كله`,
  openClient: 'افتح ملف العميل',
  openPay: 'افتح سجل الدفع',
  recorded: 'اتسجّلت',
  arrived: 'وصلت',
  sameDay: 'نفس اليوم',
  counts: (m: string) => `محسوبة في ${m} لأنها اتسجّلت فيه`,
  paidIt: 'العميل دفع',
  noList: 'ما قدرناش نفتح قايمة الدفعات',
  noListSay: 'الفلوس نفسها وأرقام الشهر سليمة. جرّب تاني.',
  retry: 'جرّب تاني',
  firstMonth: 'أول شهر فيه تحصيلات',
  sampleOnly: 'صفحة تجريبية، هتتعمل في جولة تانية',
  backTo: 'ارجع للفلوس',
  why: (more: boolean, m: string) => `ليه ${more ? 'أكتر' : 'أقل'} من ${m}؟`,
  most: 'أكبر باقة',
  lateHead: 'اطلب منهم النهارده',
  openAll: 'كل اللي لسه ماوصلش',
  all: (n: string) => `افتح الـ ${n} دفعة`,
  packHead: 'الباقة',
  netHead: 'التحصيلات',
  gymHead: 'نصيب الجيم',
  wasHead: (m: string) => `الفرق عن ${m}`,
  best: 'أعلى يوم',
  average: 'متوسط اليوم',
  quiet: 'مفيش فلوس دخلت',
  today: 'النهارده',
  close: 'اقفل',
  received: (d: string) => `وصلت ${d}`,
  send: 'ابعت تقرير الشهر',
  toLifter: `لـ ${L}`,
  toGym: 'للجيم',
};
const en: typeof ar = {
  money: 'Money',
  upTo: (d, m) => (d === 1 ? `1 ${m}` : `1 to ${d} ${m}`),
  gym: 'The gym’s share, before expenses',
  before: 'Rent and salaries aren’t taken off',
  fee: 'LIFTER’s share',
  feeOf: (p) => `${p}% of what was collected`,
  net: (m) => `Collected in ${m}, after refunds`,
  paid: 'Clients paid',
  back: 'Returned to clients',
  out: 'Not received yet',
  outSay: 'Not in this month’s numbers',
  late: 'Late',
  coming: 'Coming',
  undated: 'No date yet',
  cut: 'Divide the month',
  whole: 'Whole month',
  packs: 'By package',
  days: 'By day',
  unrated: 'received, waiting for an exchange rate, not in these numbers',
  more: (p, m, now) => `${p}% above all of ${m}${now ? ' so far' : ''}`,
  less: (p, m, now) => `${p}% below all of ${m}${now ? ' so far' : ''}`,
  people: (n) => (n === 1 ? '1 client' : `${n} clients`),
  pays: (n) => (n === 1 ? '1 payment' : `${n} payments`),
  lateBy: (n) =>
    n === 0 ? 'Due today' : n === 1 ? '1 day late' : `${n} days late`,
  dueIn: (n) => (n === 1 ? 'Tomorrow' : `In ${n} days`),
  part: (a, b) => `Payment ${a} of ${b}`,
  record: 'Record',
  gymOn: (d) => `The gym’s share on ${d}`,
  gymPack: 'The gym’s share of this package',
  ofMonth: (n, m) => `of ${n} in ${m}`,
  netShort: 'Collected after refunds',
  lateN: (n) => `${n} late`,
  nobody: 'Nobody is late',
  dueToday: (n) => (n === 1 ? '1 due today' : `${n} due today`),
  daysLate: (n) => (n === 0 ? 'Today' : n === 1 ? '1 day' : `${n} days`),
  backShort: 'Returned',
  noRate: 'Not counted, waiting for an exchange rate',
  more1: (n) => `and ${n} more`,
  soFar: (d, m) =>
    `${m} up to the ${d}${d % 10 === 1 && d !== 11 ? 'st' : d % 10 === 2 && d !== 12 ? 'nd' : d % 10 === 3 && d !== 13 ? 'rd' : 'th'}`,
  diff: 'Difference',
  monthBack: 'Month before',
  monthNext: 'Month after',
  whole30: (m) => `All of ${m}`,
  openClient: 'Open client file',
  openPay: 'Open payment record',
  recorded: 'Recorded',
  arrived: 'Received',
  sameDay: 'same day',
  counts: (m) => `Counts in ${m}, the month it was recorded`,
  paidIt: 'Client paid',
  noList: 'The list of payments didn’t open',
  noListSay: 'The money and the month’s figures are fine. Try again.',
  retry: 'Try again',
  firstMonth: 'The first month with collections',
  sampleOnly: 'Sample page, drawn in another round',
  backTo: 'Back to Money',
  why: (more, m) => `Why ${more ? 'more' : 'less'} than ${m}?`,
  most: 'Largest package',
  lateHead: 'Ask them today',
  openAll: 'Everything not received yet',
  all: (n) => `Open all ${n} payments`,
  packHead: 'Package',
  netHead: 'Collected',
  gymHead: 'Gym’s share',
  wasHead: (m) => `Against ${m}`,
  best: 'Best day',
  average: 'Daily average',
  quiet: 'No money came in',
  today: 'Today',
  close: 'Close',
  received: (d) => `Received ${d}`,
  send: 'Send month report',
  toLifter: 'to LIFTER',
  toGym: 'to the gym',
};

export const whole = (minor: number) =>
  new Intl.NumberFormat('en').format(Math.round(minor / 100));
/** The number and its currency stay together and never swap places in an Arabic sentence. */
export const amount = (minor: number, currency = 'EGP') =>
  `\u2066${whole(minor)}\u00a0${currency}\u2069`;
export const percent = (part: number, all: number) =>
  all ? String(Math.round((part / all) * 1000) / 10) : '0';

export function useWords() {
  const shell = useDeckContext()!;
  const locale = shell.locale as Locale;
  return {
    shell,
    locale,
    rtl: locale === 'ar',
    t: locale === 'ar' ? ar : en,
    monthName: (m: string) => dayText(`${m}-01`, locale, { month: 'long' }),
    date: (iso: string) =>
      dayText(iso, locale, { day: 'numeric', month: 'long' }),
    weekday: (iso: string) =>
      dayText(iso, locale, { weekday: 'long', day: 'numeric', month: 'long' }),
    to: (path: string) => shell.href({ key: 'home', href: path }),
  };
}
export type Words = ReturnType<typeof useWords>;
