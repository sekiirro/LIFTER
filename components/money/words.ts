/** The words of the Money page. Egyptian Arabic, not a translation. "LIFTER's share" is never "yours". */
import { useDeckContext } from '../po/deck/context';
import { day as dayText } from '../po/overview/command/shared';
import type { Locale } from '../../lib/design/preferences';

const L = '\u2066LIFTER\u2069';
/** One, two, a few and many are different words in Arabic. */
const count = (n: number, one: string, two: string, few: string, many: string) =>
  n === 1 ? one : n === 2 ? two : n % 100 >= 3 && n % 100 <= 10 ? `${n} ${few}` : `${n} ${many}`;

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
  unrated: (x: string) => `${x} وصلت ومستنية سعر التحويل، ومش داخلة في الأرقام`,
  more: (x: string, m: string) => `التحصيلات أكتر من ${m} كله بـ ${x}`,
  less: (x: string, m: string) => `التحصيلات أقل من ${m} كله بـ ${x}`,
  people: (n: number) => count(n, 'عميل واحد', 'عميلين', 'عملاء', 'عميل'),
  pays: (n: number) => count(n, 'دفعة واحدة', 'دفعتين', 'دفعات', 'دفعة'),
  lateBy: (n: number) =>
    n === 0 ? 'ميعادها النهارده' : `متأخرة ${count(n, 'يوم', 'يومين', 'أيام', 'يوم')}`,
  dueIn: (n: number) =>
    n === 1 ? 'بكره' : `كمان ${count(n, 'يوم', 'يومين', 'أيام', 'يوم')}`,
  part: (a: number, b: number) => `الدفعة ${a} من ${b}`,
  record: 'سجّل',
  why: (m: string) => `إيه اللي اتغيّر عن ${m}`,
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
  send: 'ابعت الشهر',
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
  unrated: (x) => `${x} received, waiting for an exchange rate, not in these numbers`,
  more: (x, m) => `Collected ${x} more than in all of ${m}`,
  less: (x, m) => `Collected ${x} less than in all of ${m}`,
  people: (n) => (n === 1 ? '1 client' : `${n} clients`),
  pays: (n) => (n === 1 ? '1 payment' : `${n} payments`),
  lateBy: (n) => (n === 0 ? 'Due today' : n === 1 ? '1 day late' : `${n} days late`),
  dueIn: (n) => (n === 1 ? 'Tomorrow' : `In ${n} days`),
  part: (a, b) => `Payment ${a} of ${b}`,
  record: 'Record',
  why: (m) => `What changed since ${m}`,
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
  send: 'Send this month',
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
    date: (iso: string) => dayText(iso, locale, { day: 'numeric', month: 'long' }),
    weekday: (iso: string) =>
      dayText(iso, locale, { weekday: 'long', day: 'numeric', month: 'long' }),
    to: (path: string) => shell.href({ key: 'home', href: path }),
  };
}
export type Words = ReturnType<typeof useWords>;
