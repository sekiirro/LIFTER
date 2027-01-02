import type { Rule, Why } from '../../../lib/leaderboard/month';
import type { Kind } from '../../../lib/team/work';

/** Isolates a name so it keeps its own direction inside a sentence. */
export const iso = (x: string) => `\u2068${x}\u2069`;
/** Counts of people and work, 3883 as 3,883, with the same digits in both languages. A place in the order stays a plain number. */
export const num = (n: number) => n.toLocaleString('en-US');
const ar = (n: number, one: string, two: string, few: string, many: string) =>
  n === 1
    ? one
    : n === 2
      ? two
      : `${num(n)} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`;
const en = (n: number, one: string, many: string) =>
  `${num(n)} ${n === 1 ? one : many}`;
export const firstOf = (name: string) => name.split(' ')[0]!;

const AR = {
  team: 'الفريق',
  follow: 'المتابعات',
  board: 'لوحة الصدارة',
  withCoaches: 'عند المدربين',
  wait: (h: number) =>
    h < 24
      ? ar(Math.max(1, Math.floor(h)), 'ساعة', 'ساعتين', 'ساعات', 'ساعة')
      : ar(Math.floor(h / 24), 'يوم', 'يومين', 'أيام', 'يوم'),
  things: (n: number) =>
    ar(n, 'حاجة واحدة مستنية', 'حاجتين مستنيين', 'حاجات مستنية', 'حاجة مستنية'),
  clients: (n: number) => ar(n, 'عميل واحد', 'عميلين', 'عملاء', 'عميل'),
  coaches: (n: number) => ar(n, 'مدرب واحد', 'مدربين', 'مدربين', 'مدرب'),
  kind: { checkin: 'متابعة', plan: 'خطة', swap: 'تغيير أكل' } as Record<
    Kind,
    string
  >,
  kinds: { checkin: 'متابعات', plan: 'خطط', swap: 'تغيير أكل' } as Record<
    Kind,
    string
  >,
  more: (n: number) => `و${num(n)} كمان`,
  calm: (who: string) => `${iso(who)} مخلّص كل اللي عنده`,
  /** The request is the subject, never the coach and never a guess about who the client is. */
  waitsFor: (
    kind: Kind,
    coach: string,
    h: number,
  ): [string, string, string] => [
    kind === 'swap' ? 'طلب تغيير أكل' : AR.kind[kind],
    kind === 'swap'
      ? `مستني رد ${iso(coach)}`
      : kind === 'plan'
        ? `مستنية ${iso(coach)} يبعتها`
        : `مستنية ${iso(coach)}`,
    `من ${AR.wait(h)}`,
  ],
  allKinds: 'كل الشغل',
  noKind: (kind: Kind, who: string) =>
    `مفيش ${{ checkin: 'متابعات مستنية', plan: 'خطط مستنية', swap: 'طلبات أكل مستنية' }[kind]} ${iso(who)}`,
  seeAll: (n: number) =>
    n === 1 ? 'شوف الحاجة الباقية' : `شوف كل الـ${num(n)}`,
  noCoaches: 'مفيش مدربين في الجيم ده',
  noCoachesWhy: 'أول ما مدرب ينضم، شغله هيظهر هنا.',
  failed: 'البيانات ماوصلتش',
  failedWhy: 'ده مش معناه إن مفيش شغل مستني.',
  again: 'جرّب تاني',
  trying: 'بيجرّب…',
  answerFailed: 'الإجابات ماوصلتش',
  restLate: (n: number, late: number): string =>
    late ? `كمان ${num(n)}، منهم ${num(late)} عدّت 24 ساعة` : `كمان ${num(n)}`,
  pastT: 'اتراجعت قريب',
  pastState: {
    onTime: 'في ميعادها',
    late: 'اتأخرت',
    rejected: 'LIFTER ماقبلهاش',
  } as Record<'onTime' | 'late' | 'rejected', string>,
  pastBy: (who: string, d: string) => `راجعها ${iso(who)}، ${d}`,
  whyRejected: 'السبب',
  notTaken: (n: number) =>
    ar(n, 'واحدة ماتقبلتش', 'اتنين ماتقبلوش', 'ماتقبلوش', 'ماتقبلوش'),
  jump: 'روح لمدرب',
  ask: 'ليه؟',
  askHint: 'اضغط على أي مركز وشوف اتحدد إزاي',
  orderT: 'باقي الترتيب',
  range: (a: number, b: number) => `من ${a} لـ ${b}`,
  hiddenN: (n: number) =>
    `وكمان ${ar(n, 'عميل واحد', 'عميلين', 'عملاء', 'عميل')} مش ظاهرين هنا`,
  whose: (kind: Kind | 'all', who: string) =>
    ({
      all: `كل اللي مستني ${iso(who)}`,
      checkin: `متابعات مستنية ${iso(who)}`,
      plan: `خطط مستنية ${iso(who)}`,
      swap: `طلبات أكل مستنية ${iso(who)}`,
    })[kind],
  since1: (h: number) => `أقدمها من ${AR.wait(h)}`,
  less: 'اعرض أقل',
  since: 'من',
  hiddenRow: 'مركز من غير اسم',
  hiddenWhy:
    'صاحب المركز ده اسمه مش بيظهر دلوقتي. مكانه محفوظ، والأرقام بتعدّ الأسماء اللي ظاهرة بس، زي ما العملاء شايفينها.',
  andHidden: (n: number) => `و${num(n)} من غير اسم ظاهر`,
  person: (name: string) => ([...name].length === 1 ? `العميل ${name}` : name),
  carry: (n: number, h: number) =>
    `${ar(n, 'حاجة واحدة', 'حاجتين', 'حاجات', 'حاجة')}، أقدمها من ${AR.wait(h)}`,
  free: 'مفيش حاجة مستنية',
  count: (n: number) =>
    n ? ar(n, 'حاجة واحدة', 'حاجتين', 'حاجات', 'حاجة') : 'مفيش',
  calmAll: 'مفيش حاجة مستنية عند المدربين',
  open: {
    checkin: 'افتح المتابعة',
    plan: 'افتح ملف العميل',
    swap: 'افتح ملف العميل',
  } as Record<Kind, string>,
  waitingReview: (n: number) =>
    ar(
      n,
      'متابعة واحدة مستنية مراجعة',
      'متابعتين مستنيين مراجعة',
      'متابعات مستنية مراجعة',
      'متابعة مستنية مراجعة',
    ),
  unsent: (n: number) =>
    `${ar(n, 'عميل واحد', 'عميلين', 'عملاء', 'عميل')} لسه ماجاش ميعادهم`,
  sent: (d: string) => `اتبعتت ${d}`,
  mark: 'اتراجعت',
  marking: 'بيتسجّل…',
  byYou: (time: string) => `راجعتها إنت، ${time}`,
  lost: 'النت قطع قبل ما الرد يوصل. ممكن تكون اتسجّلت.',
  check: 'اتأكد اتسجّلت ولا لأ',
  checking: 'بيتأكد…',
  nextOne: 'اللي بعدها',
  close: 'اقفل',
  back: (who: string) => `ارجع لـ ${iso(who)} في الفريق`,
  file: 'افتح ملف العميل',
  done: (n: number) =>
    `${ar(n, 'متابعة واحدة', 'متابعتين', 'متابعات', 'متابعة')} اتراجعت`,
  clear: 'مفيش متابعات مستنية مراجعة',
  last: 'آخر مركز في الشهر ده',
  outT: 'برّه الترتيب',
  outWhy: {
    checkin: 'مفيش متابعة كاملة',
    weight: 'مفيش وزن الشهر ده',
    goal: 'من غير هدف',
    days: 'أقل من 14 يوم اشتراك',
    frozen: 'الاشتراك متجمد',
    overdue: 'دفعة متأخرة',
  } as Record<Why, string>,
  alone: 'أول شهر للوحة الصدارة',
  prevOne: 'اللي قبلها',
  nobody: 'مفيش متابعة مستنية بالاسم ده.',
  overWord: 'عدّت 24 ساعة',
  reviewWord: (n: number): string =>
    n >= 3 && n <= 10 ? 'متابعات مستنية مراجعة' : 'متابعة مستنية مراجعة',
  find: 'دوّر على عميل',
  under24: 'لسه ماعدّاش 24 ساعة',
  laneLate: (late: number) =>
    late ? `${late} عدّت 24 ساعة` : 'كلها في ميعادها',
  months: 'الشهور',
  whyPlace: (n: number) => `ليه المركز ${n}؟`,
  place: (n: number) => `المركز ${n}`,
  /** Said before the number that is seen, so the name of a line begins with what stands on it. */
  placeWord: 'المركز',
  comma: '، ',
  stage: 'المنصة',
  same: 'نفس النتيجة',
  won: {
    score: 'نتيجة الشهر أعلى',
    adherence: 'إجابات المتابعات أعلى',
    date: 'بيانات الشهر كملت الأول',
    registration: 'التسجيل أقدم',
    kept: 'الاسم كان ظاهر الشهر اللي قبله',
  } as Record<Rule, string>,
  onlyOne: 'الاسم الوحيد في ترتيب الشهر ده',
  /** Who stands before whom, and what decided it, in one line. */
  because: (a: string, b: string, how: Rule) =>
    `${iso(a)} قبل ${iso(b)}: ${how === 'score' ? AR.won.score : `نفس النتيجة، بس ${AR.won[how]}`}`,
  notSaid: 'السبب مش متاح هنا',
  upNext: 'المركز اللي بعده',
  before: 'المركز اللي قبله',
  nextCoach: 'المدرب اللي بعده',
  prevCoach: 'المدرب اللي قبله',
  reading: 'الإجابات بتتفتح',
  blank: (n: number) =>
    ar(
      n,
      'سؤال واحد من غير إجابة',
      'سؤالين من غير إجابة',
      'أسئلة من غير إجابة',
      'سؤال من غير إجابة',
    ),
  byLifter: (d: string) => `راجعها فريق LIFTER، ${d}`,
  bySomebody: (d: string) => `اتراجعت، ${d}`,
  another: 'فيه متابعة أحدث لنفس العميل مستنية',
  unsaved: 'ماتسجّلتش. جرّب تاني.',
  denied: 'ماينفعش تراجع المتابعة دي دلوقتي.',
  closed: 'المتابعة دي مش مستنية مراجعة دلوقتي.',
  gone: 'المتابعة دي مش موجودة في الجيم ده.',
  noCoach: 'من غير مدرب',
  loose: (n: number) =>
    `${ar(n, 'حاجة واحدة', 'حاجتين', 'حاجات', 'حاجة')} لعملاء من غير مدرب، في الأولويات`,
  moreFailed: 'الباقي ماوصلش',
  findFailed: 'البحث ماوصلش',
  boardWhy: 'الترتيب نفسه ماتغيّرش.',
  monthFailed: (m: string) => `${m} ماوصلش`,
  off: 'لوحة الصدارة مقفولة في الجيم ده',
  offWhy: 'العملاء كمان مش شايفينها. فريق LIFTER هو اللي بيشغّلها.',
  noMonth: 'لسه مفيش ترتيب اتنشر',
  noMonthWhy: 'أول ما شهر يتنشر، هتشوف مين فيه وليه.',
  moreNames: (n: number) => `و${num(n)} كمان`,
  opening: 'الصفحة بتتفتح',
  noAccess: 'مالكش وصول للصفحة دي دلوقتي',
  noAccessWhy: 'لو ده مش مقصود، كلّم فريق LIFTER.',
};
type Words = typeof AR;
const EN: Words = {
  team: 'Team',
  follow: 'Follow-ups',
  board: 'Leaderboard',
  withCoaches: 'with your coaches',
  wait: (h) =>
    h < 24
      ? en(Math.max(1, Math.floor(h)), 'hour', 'hours')
      : en(Math.floor(h / 24), 'day', 'days'),
  things: (n) => en(n, 'task waiting', 'tasks waiting'),
  clients: (n) => en(n, 'client', 'clients'),
  coaches: (n) => en(n, 'coach', 'coaches'),
  kind: { checkin: 'Check-in', plan: 'Plan', swap: 'Food swap' },
  kinds: { checkin: 'Check-ins', plan: 'Plans', swap: 'Food swaps' },
  more: (n) => `${num(n)} more`,
  calm: (who) => `${iso(who)} has nothing waiting`,
  waitsFor: (kind, coach, h) => [
    {
      checkin: 'The check-in from',
      plan: 'The plan for',
      swap: 'A food swap for',
    }[kind],
    `has been waiting for ${iso(coach)}`,
    `for ${EN.wait(h)}`,
  ],
  allKinds: 'All work',
  noKind: (kind, who) =>
    `No ${{ checkin: 'check-ins', plan: 'plans', swap: 'food swaps' }[kind]} waiting for ${iso(who)}`,
  seeAll: (n) => (n === 1 ? 'See the one that is left' : `See all ${num(n)}`),
  noCoaches: 'No coaches in this gym',
  noCoachesWhy: 'As soon as a coach joins, their work shows here.',
  failed: 'The data did not arrive',
  failedWhy: 'It does not mean that nothing is waiting.',
  again: 'Try again',
  trying: 'Trying…',
  answerFailed: 'The answers did not arrive',
  restLate: (n, late) =>
    late ? `${num(n)} more, ${num(late)} over 24 hours` : `${num(n)} more`,
  pastT: 'Reviewed lately',
  pastState: {
    onTime: 'On time',
    late: 'Late',
    rejected: 'Not accepted by LIFTER',
  },
  pastBy: (who, d) => `Reviewed by ${iso(who)}, ${d}`,
  whyRejected: 'Why',
  notTaken: (n) => `${num(n)} not accepted`,
  jump: 'Go to a coach',
  ask: 'Why?',
  askHint: 'Press a place to see how it was decided',
  orderT: 'The rest',
  range: (a, b) => `${a} to ${b}`,
  hiddenN: (n) => `And ${en(n, 'client', 'clients')} not shown here`,
  whose: (kind, who) =>
    ({
      all: `Everything waiting for ${iso(who)}`,
      checkin: `Check-ins waiting for ${iso(who)}`,
      plan: `Plans waiting for ${iso(who)}`,
      swap: `Food swaps waiting for ${iso(who)}`,
    })[kind],
  since1: (h) => `oldest ${EN.wait(h)}`,
  less: 'Show fewer',
  since: 'since',
  hiddenRow: 'A place without a name',
  hiddenWhy:
    'The name of whoever holds this place isn’t shown now. The place is kept, and the numbers count only the names shown, as clients see them.',
  andHidden: (n) => `and ${num(n)} without a name shown`,
  person: (name) => ([...name].length === 1 ? `Client ${name}` : name),
  carry: (n, h) => `${en(n, 'task', 'tasks')}, oldest ${EN.wait(h)}`,
  free: 'Nothing waiting',
  count: (n) => (n ? en(n, 'task', 'tasks') : 'None'),
  calmAll: 'Nothing waits with your coaches',
  open: {
    checkin: 'Open the check-in',
    plan: 'Open client file',
    swap: 'Open client file',
  },
  waitingReview: (n) =>
    en(n, 'check-in waiting for review', 'check-ins waiting for review'),
  unsent: (n) => `${en(n, 'client', 'clients')} not due yet`,
  sent: (d) => `Sent ${d}`,
  mark: 'Mark reviewed',
  marking: 'Saving…',
  byYou: (time) => `You reviewed it, ${time}`,
  lost: 'The connection dropped before the answer came. It may have been saved.',
  check: 'Check whether it was saved',
  checking: 'Checking…',
  nextOne: 'Next one',
  close: 'Close',
  back: (who) => `Back to ${iso(who)} in Team`,
  file: 'Open client file',
  done: (n) => `${num(n)} reviewed`,
  clear: 'No check-ins are waiting for review',
  last: 'The last place of this month',
  outT: 'Not ranked',
  outWhy: {
    checkin: 'No complete check-in',
    weight: 'No weight this month',
    goal: 'No goal set',
    days: 'Under 14 days of subscription',
    frozen: 'Subscription frozen',
    overdue: 'Payment overdue',
  },
  alone: 'The first month of the leaderboard',
  prevOne: 'Previous one',
  nobody: 'No waiting check-in under that name.',
  overWord: 'over 24 hours',
  reviewWord: (n) => (n === 1 ? 'check-in to review' : 'check-ins to review'),
  find: 'Find a client',
  under24: 'Under 24 hours',
  laneLate: (late) => (late ? `${late} over 24 hours` : 'All in time'),
  months: 'Months',
  whyPlace: (n) => `Why place ${n}?`,
  place: (n) => `Place ${n}`,
  placeWord: 'Place',
  comma: ', ',
  stage: 'Podium',
  same: 'Same result',
  won: {
    score: 'Higher result this month',
    adherence: 'Higher check-in answers',
    date: 'Completed the month’s entries first',
    registration: 'Joined earlier',
    kept: 'Was already public the month before',
  },
  onlyOne: 'The only name in this month’s order',
  because: (a, b, how) =>
    `${iso(a)} is before ${iso(b)}: ${how === 'score' ? 'higher result this month' : `same result, but ${EN.won[how].charAt(0).toLowerCase()}${EN.won[how].slice(1)}`}`,
  notSaid: 'The reason isn’t available here',
  upNext: 'Next place',
  before: 'Place before',
  nextCoach: 'Next coach',
  prevCoach: 'Previous coach',
  reading: 'Opening the answers',
  blank: (n) =>
    en(n, 'question without an answer', 'questions without an answer'),
  byLifter: (d) => `Reviewed by the LIFTER team, ${d}`,
  bySomebody: (d) => `Reviewed, ${d}`,
  another: 'A newer check-in of theirs still waits',
  unsaved: 'It was not saved. Try again.',
  denied: 'You can’t review this check-in now.',
  closed: 'This check-in isn’t waiting for review now.',
  gone: 'This check-in isn’t in this gym.',
  noCoach: 'Without a coach',
  loose: (n) =>
    `${en(n, 'task', 'tasks')} for clients without a coach, in Priorities`,
  moreFailed: 'The rest did not arrive',
  findFailed: 'The search did not arrive',
  boardWhy: 'The order itself has not changed.',
  monthFailed: (m) => `${m} did not arrive`,
  off: 'The leaderboard is off in this gym',
  offWhy: 'Clients don’t see it either. The LIFTER team can switch it on.',
  noMonth: 'No month has been published yet',
  noMonthWhy: 'As soon as one is, you will see who is in it and why.',
  moreNames: (n) => `and ${num(n)} more`,
  opening: 'Opening the page',
  noAccess: 'You don’t have access to this page now',
  noAccessWhy: 'If that isn’t meant to be, contact the LIFTER team.',
};
export type { Words };
/** Who reviewed it. LIFTER only when it was the platform; an account that is gone has no name. */
export const whoDid = (
  t: Words,
  x: { you: boolean; by: string | null; lifter: boolean },
  day: string,
) =>
  x.you
    ? t.byYou(day)
    : x.by
      ? t.pastBy(firstOf(x.by), day)
      : x.lifter
        ? t.byLifter(day)
        : t.bySomebody(day);
export const wordsFor = (l: string): Words => (l === 'ar' ? AR : EN);
export const monthName = (m: string, l: string) =>
  new Intl.DateTimeFormat(l === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${m}-01T00:00:00Z`));
