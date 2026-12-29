/** What The Line says to somebody who runs one workspace. Only what differs from the shared words is here. */
import type { Locale } from '../../../../lib/design/preferences';
import { lineCopy, type LineCopy } from '../copy';
import { countOf, type Item, type Kind } from '../model';

const c = (n: number, one: string, two: string, few: string, many: string) => {
  if (n === 1) return one;
  if (n === 2) return two;
  const t = n % 100;
  return `${n.toLocaleString('en')} ${t >= 3 && t <= 10 ? few : many}`;
};
const e = (n: number, one: string, many: string) =>
  n === 1 ? `1 ${one}` : `${n.toLocaleString('en')} ${many}`;
type Say = Partial<Record<Kind, (n: number) => string>>;

const enSay: Say = {
  registration: (n) => e(n, 'client to approve', 'clients to approve'),
  overdue: (n) => e(n, 'late payment', 'late payments'),
  checkin: (n) => e(n, 'check-in unanswered', 'check-ins unanswered'),
  plan: (n) =>
    e(n, 'client waiting for a first plan', 'clients waiting for a first plan'),
  swap: (n) => e(n, 'food swap requested', 'food swaps requested'),
  unsent: (n) =>
    e(n, 'client hasn’t sent a check-in', 'clients haven’t sent a check-in'),
  ending: (n) =>
    e(n, 'subscription ends this week', 'subscriptions end this week'),
  ended: (n) => e(n, 'subscription ended', 'subscriptions ended'),
};
const arSay: Say = {
  registration: (n) =>
    `${c(n, 'عميل واحد مستني', 'عميلين مستنيين', 'عملاء مستنيين', 'عميل مستنيين')} الموافقة`,
  overdue: (n) =>
    c(n, 'دفعة واحدة متأخرة', 'دفعتين متأخرين', 'دفعات متأخرة', 'دفعة متأخرة'),
  checkin: (n) =>
    `${c(n, 'متابعة واحدة', 'متابعتين', 'متابعات', 'متابعة')} من غير رد`,
  plan: (n) =>
    `${c(n, 'عميل واحد مستني', 'عميلين مستنيين', 'عملاء مستنيين', 'عميل مستنيين')} أول خطة`,
  swap: (n) => `${c(n, 'طلب واحد', 'طلبين', 'طلبات', 'طلب')} تغيير أكل`,
  unsent: (n) =>
    `${c(n, 'عميل واحد لسه ما بعتش', 'عميلين لسه ما بعتوش', 'عملاء لسه ما بعتوش', 'عميل لسه ما بعتوش')} المتابعة`,
  ending: (n) =>
    `${c(n, 'اشتراك واحد بيخلص', 'اشتراكين بيخلصوا', 'اشتراكات بتخلص', 'اشتراك بيخلصوا')} خلال 7 أيام`,
  ended: (n) =>
    c(n, 'اشتراك واحد خلص', 'اشتراكين خلصوا', 'اشتراكات خلصت', 'اشتراك خلصوا'),
};

/** What ended, by kind: a name alone would not say, and Arabic needs a word that fits everybody. */
const DONE_EN: Partial<Record<Kind, string>> = {
  registration: 'registration is settled',
  overdue: 'payment is settled',
  checkin: 'check-in is answered',
  plan: 'first plan is delivered',
  swap: 'food swap is settled',
  unsent: 'check-in is in',
  ending: 'subscription has changed',
  ended: 'subscription has changed',
};
const DONE_AR: Partial<Record<Kind, readonly [string, string]>> = {
  registration: ['تسجيل', 'خلص'],
  overdue: ['دفعة', 'خلصت'],
  checkin: ['متابعة', 'اترد عليها'],
  plan: ['أول خطة لـ', 'اتسلّمت'],
  swap: ['طلب', 'خلص'],
  unsent: ['متابعة', 'اتبعتت'],
  ending: ['اشتراك', 'اتغيّر'],
  ended: ['اشتراك', 'اتغيّر'],
};
const more = {
  en: {
    you: 'Needs you',
    coaches: 'With your coaches',
    coachesN: (n: number) => `${n.toLocaleString('en')} with your coaches`,
    coachesHint:
      'They answer these. You can open any of them and see who is waiting.',
    info: 'For your information',
    noCoach: 'No coach',
    longestOf: (what: string, name: string, at: string | null) =>
      `\u2068${name}\u2069’s ${what}${at ? `, with \u2068${at}\u2069` : ''}`,
    one: {
      registration: 'registration',
      overdue: 'payment',
      checkin: 'check-in',
      plan: 'first plan',
      swap: 'food swap',
    } as Partial<Record<Kind, string>>,
    first: {
      checkin: (who: string, d: string) =>
        `${who} has waited ${d} for an answer`,
      plan: (who: string, d: string) =>
        `${who} has waited ${d} for a first plan`,
      swap: (who: string) => `${who} asks`,
    },
    sent: (d: string) => `Sent ${d}`,
    due: (d: string) => `Due ${d}`,
    asked: (d: string) => `Asked ${d}`,
    signed: (d: string) => `Signed up ${d}`,
    halves: { workout: 'Workout', nutrition: 'Nutrition' },
    settled: (who: string, kind: Kind) =>
      `\u2068${who}\u2069’s ${DONE_EN[kind] ?? 'work is settled'}`,
    out: 'delivered',
    not: 'not yet',
    unsentWhy:
      'It’s their turn: these clients haven’t sent this week’s check-in.',
    endsOn: (d: string) => `Last day ${d}`,
    endedOn: (d: string) => `Ended ${d}`,
    hot: 'Last 72 hours',
    hotN: (n: number) => `${n.toLocaleString('en')} within 72 hours`,
    left: (d: number) =>
      d === 0 ? 'ends today' : d === 1 ? 'ends tomorrow' : `${d} days left`,
    firstEnd: (d: number) =>
      d === 0
        ? 'first today'
        : d === 1
          ? 'first tomorrow'
          : `first in ${d} days`,
    whole: (n: number) => `Open all ${n.toLocaleString('en')}`,
    open: 'Open',
    moreFailed: 'The next ones didn’t load.',
    of: (n: number) => `of ${n.toLocaleString('en')}`,
    remind: (who: string, what: string) => `${who}, ${what}:`,
    andMore: (n: number) => `and ${n.toLocaleString('en')} more`,
    remindCopy: (some: number) =>
      some ? `Copy a reminder, oldest ${some}` : 'Copy a reminder',
    outOf: (n: number, all: number) =>
      `${n.toLocaleString('en')} of ${all.toLocaleString('en')}`,
    remindHint: 'Names and waits, ready to paste. Nothing is sent.',
    copied: 'Copied',
    copyFailed: 'Couldn’t copy',
    emptyTitle: 'Nothing can wait here yet',
    emptyBody: 'The first client who signs up will show up on this line.',
    emptyGo: 'Registration links',
    openFirst: { old: 'Open the oldest', next: 'Open the first to end' },
    ages: ['7 days or more', '3 to 6 days', '1 to 2 days', 'under a day'],
    waited: [
      'waiting 7 days or more',
      'waiting 3 to 6 days',
      'waiting 1 to 2 days',
      'waiting under a day',
    ],
    agesPick: 'How long each has waited. Press a part to see its clients.',
    since: (d: string) => `Waiting ${d}`,
    insteadOf: (food: string) => `Instead of \u2068${food}\u2069`,
    today: 'Today',
    endsPick: 'When they end. Press a day to see its clients.',
    fresh: 'Not opened yet',
    gone: 'That one is settled, or it has moved. Here is what’s waiting now.',
  },
  ar: {
    you: 'مطلوب منك',
    coaches: 'عند المدربين',
    coachesN: (n: number) => `${n.toLocaleString('en')} عند المدربين`,
    coachesHint:
      'المدربين هما اللي بيردوا عليها. تقدر تفتح أي واحدة وتشوف مين مستني.',
    info: 'للعلم',
    noCoach: 'من غير مدرب',
    longestOf: (what: string, name: string, at: string | null) =>
      `${what} \u2068${name}\u2069${at ? `، عند \u2068${at}\u2069` : ''}`,
    one: {
      registration: 'تسجيل',
      overdue: 'دفعة',
      checkin: 'متابعة',
      plan: 'أول خطة لـ',
      swap: 'تغيير أكل',
    } as Partial<Record<Kind, string>>,
    first: {
      checkin: (who: string, d: string) => `${who} مستني رد من ${d}`,
      plan: (who: string, d: string) => `${who} مستني أول خطة من ${d}`,
      swap: (who: string) => `${who} طلب`,
    },
    sent: (d: string) => `اتبعتت ${d}`,
    due: (d: string) => `ميعادها ${d}`,
    asked: (d: string) => `اتطلب ${d}`,
    signed: (d: string) => `سجّل ${d}`,
    halves: { workout: 'التمرين', nutrition: 'الأكل' },
    settled: (who: string, kind: Kind) => {
      const [what, done] = DONE_AR[kind] ?? ['شغل', 'خلص'];
      return `${what} \u2068${who}\u2069 ${done}`;
    },
    out: 'اتسلّم',
    not: 'لسه',
    unsentWhy: 'الدور على العملاء: لسه ما بعتوش متابعة الأسبوع ده.',
    endsOn: (d: string) => `آخر يوم ${d}`,
    endedOn: (d: string) => `خلص ${d}`,
    hot: 'آخر 72 ساعة',
    hotN: (n: number) => `${n.toLocaleString('en')} خلال 72 ساعة`,
    left: (d: number) =>
      d === 0
        ? 'بيخلص النهارده'
        : d === 1
          ? 'بيخلص بكرة'
          : `باقي ${c(d, 'يوم', 'يومين', 'أيام', 'يوم')}`,
    firstEnd: (d: number) =>
      d === 0
        ? 'أولهم النهارده'
        : d === 1
          ? 'أولهم بكرة'
          : `أولهم بعد ${c(d, 'يوم', 'يومين', 'أيام', 'يوم')}`,
    whole: (n: number) => `افتح الـ${n.toLocaleString('en')} كلهم`,
    open: 'افتح',
    moreFailed: 'الباقي ما وصلش.',
    of: (n: number) => `من ${n.toLocaleString('en')}`,
    remind: (who: string, what: string) => `${who}، ${what}:`,
    andMore: (n: number) => `و${n.toLocaleString('en')} كمان`,
    remindCopy: (some: number) =>
      some ? `انسخ تذكير بأقدم ${some}` : 'انسخ تذكير',
    outOf: (n: number, all: number) =>
      `${n.toLocaleString('en')} من ${all.toLocaleString('en')}`,
    remindHint: 'الأسماء ومدة الانتظار جاهزة للصق. مفيش حاجة بتتبعت.',
    copied: 'اتنسخ',
    copyFailed: 'ما اتنسخش',
    emptyTitle: 'لسه مفيش حاجة تستنى هنا',
    emptyBody: 'أول عميل يسجّل هيظهر على الخط ده.',
    emptyGo: 'روابط التسجيل',
    openFirst: { old: 'افتح الأقدم', next: 'افتح أول واحد بيخلص' },
    ages: ['7 أيام وأكتر', '3 لـ 6 أيام', 'يوم ويومين', 'أقل من يوم'],
    waited: [
      'مستنيين من 7 أيام وأكتر',
      'مستنيين من 3 لـ 6 أيام',
      'مستنيين من يوم أو يومين',
      'مستنيين من أقل من يوم',
    ],
    agesPick: 'كل واحد مستني من قد إيه. اضغط على جزء تشوف عملاءه.',
    since: (d: string) => `من ${d}`,
    insteadOf: (food: string) => `بدل \u2068${food}\u2069`,
    today: 'النهارده',
    endsPick: 'مواعيد الانتهاء. اضغط على يوم تشوف عملاءه.',
    fresh: 'لسه ما اتفتحتش',
    gone: 'دي خلصت أو اتنقلت. ده اللي مستني دلوقتي.',
  },
};
export type OwnerWords = (typeof more)['en'];
export const ownerWords = (l: Locale): OwnerWords =>
  l === 'ar' ? more.ar : more.en;

/** One is named by its client, several by what they are. */
const shortOf = (say: Say, base: LineCopy, one: string) => (i: Item) => {
  const n = countOf(i);
  const only =
    n === 1
      ? 'people' in i
        ? i.people[0]?.name
        : 'rows' in i
          ? i.rows[0]?.name
          : undefined
      : undefined;
  /* A name of a letter or two looks like a button on its own. */
  if (only && [...only.trim()].length <= 2) return `${one} \u2068${only}\u2069`;
  return only ?? say[i.kind]?.(n) ?? base.short(i);
};

const base = { en: lineCopy('en'), ar: lineCopy('ar') };
const words: Record<'en' | 'ar', LineCopy> = {
  en: {
    ...base.en,
    toDecide: (n) => `${n.toLocaleString('en')} need${n === 1 ? 's' : ''} you`,
    counted:
      'Registrations, late payments, and clients with no coach. Home and the menu show the same number.',
    allClear: 'Nothing needs you',
    place: 'Coach',
    kinds: {
      registration: 'Registrations',
      overdue: 'Late payments',
      checkin: 'Check-ins',
      plan: 'First plans',
      swap: 'Food swaps',
      unsent: 'Check-ins not sent',
      ending: 'Ending soon',
      ended: 'Ended',
    } as LineCopy['kinds'],
    byPlace: 'Group by who has it',
    inside: Object.fromEntries(
      Object.entries(enSay).map(([k, f]) => [k, (n: number) => f(n)]),
    ) as LineCopy['inside'],
    clear: {
      registration: 'No one is waiting for approval',
      overdue: 'No late payments',
      checkin: 'Every check-in is answered',
      plan: 'Every first plan is delivered',
      swap: 'No food swaps to answer',
      unsent: '',
      ending: 'Nobody’s subscription ends this week',
      ended: '',
    } as LineCopy['clear'],
    goTo: {
      registration: 'Open registrations',
      overdue: 'Open payments',
      checkin: 'Open follow-ups',
      plan: 'Open clients',
      swap: 'Open clients',
      unsent: 'Open follow-ups',
      ending: 'Open clients',
      ended: 'Open clients',
    } as LineCopy['goTo'],
    short: shortOf(enSay, base.en, 'Client'),
    openIt: 'Open the longest wait',
    done: () => 'All settled',
  },
  ar: {
    ...base.ar,
    toDecide: (n) => `${n.toLocaleString('en')} مطلوب منك`,
    counted:
      'التسجيلات والدفعات المتأخرة والعملاء اللي من غير مدرب. نفس الرقم في الرئيسية والقايمة.',
    allClear: 'مفيش حاجة مطلوبة منك',
    place: 'مدرب',
    kinds: {
      registration: 'التسجيلات',
      overdue: 'الدفعات المتأخرة',
      checkin: 'المتابعات',
      plan: 'أول خطة',
      swap: 'تغيير الأكل',
      unsent: 'متابعات ما اتبعتتش',
      ending: 'بتخلص قريب',
      ended: 'خلصت',
    } as LineCopy['kinds'],
    byPlace: 'حسب هي عند مين',
    inside: Object.fromEntries(
      Object.entries(arSay).map(([k, f]) => [k, (n: number) => f(n)]),
    ) as LineCopy['inside'],
    clear: {
      registration: 'مفيش حد مستني الموافقة',
      overdue: 'مفيش دفعات متأخرة',
      checkin: 'كل المتابعات اترد عليها',
      plan: 'كل العملاء استلموا أول خطة',
      swap: 'مفيش طلبات تغيير أكل',
      unsent: '',
      ending: 'مفيش اشتراكات بتخلص الأسبوع ده',
      ended: '',
    } as LineCopy['clear'],
    goTo: {
      registration: 'صفحة التسجيلات',
      overdue: 'صفحة المدفوعات',
      checkin: 'صفحة المتابعات',
      plan: 'صفحة العملاء',
      swap: 'صفحة العملاء',
      unsent: 'صفحة المتابعات',
      ending: 'صفحة العملاء',
      ended: 'صفحة العملاء',
    } as LineCopy['goTo'],
    done: () => 'خلصوا كلهم',
    short: shortOf(arSay, base.ar, 'العميل'),
  },
};
export const ownerLine = (l: Locale): LineCopy =>
  l === 'ar' ? words.ar : words.en;
