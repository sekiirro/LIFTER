/**
 * Words the second-round overview directions add to `command-center.copy.ts`. Egyptian Arabic is
 * written first and is gender-neutral; digits are Western.
 */
import type { Locale } from '../design/preferences';
import type { Metric, Side } from './command-center-next';
import type { DecisionKind } from './command-center-overview';

const whole = new Intl.NumberFormat('en');
const fmt = (n: number) => whole.format(n);
const en = (n: number, one: string, many: string) =>
  `${fmt(n)} ${n === 1 ? one : many}`;
const ar = (n: number, one: string, two: string, few: string, many: string) => {
  const tail = n % 100;
  if (n === 1) return one;
  if (n === 2) return two;
  return `${fmt(n)} ${tail >= 3 && tail <= 10 ? few : many}`;
};
const spaces = (n: number) => en(n, 'workspace', 'workspaces');
const arSpaces = (n: number) =>
  ar(n, 'مساحة واحدة', 'مساحتين', 'مساحات', 'مساحة');

export type PartName =
  'clients' | 'joined' | 'due' | 'money' | 'coaches' | 'decisions' | 'roster';

/** Coaches who follow between `min` and `max` clients; `max` null has no upper end. */
export type LoadGroup = {
  min: number;
  max: number | null;
  coaches: number;
  most: number | null;
};
const enLoad = ({ min, max }: LoadGroup) =>
  max === null
    ? `more than ${fmt(min - 1)}`
    : min === max
      ? fmt(min)
      : `${fmt(min)} to ${fmt(max)}`;
const arLoad = ({ min, max }: LoadGroup) =>
  max === null
    ? `أكتر من ${fmt(min - 1)} عميل`
    : min === max
      ? ar(min, 'عميل واحد', 'عميلين', 'عملاء', 'عميل')
      : `من ${fmt(min)} لـ${ar(max, 'عميل', 'عميلين', 'عملاء', 'عميل')}`;

export type Verdict = {
  behind: number;
  /** Workspaces that can be compared; `all` is false when some are missing from them. */
  of: number;
  all: boolean;
  month: string;
  running: boolean;
};
const enVerdict = (v: Verdict, keeping: string, about: string) => {
  const where = v.all
    ? 'in every workspace'
    : `in the ${spaces(v.of)} we can compare`;
  if (v.behind === 0)
    return `${keeping} ${v.running ? 'keeping up with' : 'at or above'} ${v.month} ${where}`;
  return `${fmt(v.behind)} of ${v.all ? spaces(v.of) : `the ${spaces(v.of)} we can compare`} ${v.behind === 1 ? 'is' : 'are'} behind ${v.month} ${about}`;
};
const arVerdict = (v: Verdict, keeping: string, about: string) => {
  const where = v.all ? 'في كل المساحات' : `في ${arSpaces(v.of)} نقدر نقارنها`;
  if (v.behind === 0) return `${keeping} زي ${v.month} أو أحسن ${where}`;
  return `${arSpaces(v.behind)} من ${fmt(v.of)}${v.all ? '' : ' نقدر نقارنها'} ${v.behind === 1 ? 'متأخرة' : 'متأخرين'} عن ${v.month} في ${about}`;
};

const EN = {
  refreshAt: (time: string) => `As of ${time}, Cairo time`,
  at: (date: string, time: string) => `${date}, ${time}`,
  clientsIn: (clients: number, n: number | null) =>
    `${clients === 1 ? 'client' : 'clients'}${n === null ? '' : ` in ${spaces(n)}`}`,
  others: 'Other states',
  openThese: 'Open these clients',
  lasted: (hours: number) =>
    hours < 24
      ? en(Math.max(1, hours), 'hour', 'hours')
      : en(Math.floor(hours / 24), 'day', 'days'),
  allDecisions: (n: number) => `See all ${fmt(n)}`,
  details: 'Details',
  close: 'Close',
  back: 'All workspaces',

  joined: 'New clients',
  joinedNow: (month: string) => `so far in ${month}`,
  joinedIn: (month: string) => `in ${month}`,
  allTime: 'since the start',
  ofMonth: (pct: string, month: string) => `${pct} of ${month}`,
  partOf: (month: string) => `of ${month}’s total`,
  toGo: (n: number, month: string) => `${fmt(n)} more would match ${month}.`,
  passed: (n: number, month: string) => `${fmt(n)} more than all of ${month}.`,
  matched: (month: string) => `The same as all of ${month}.`,
  dot: (n: number) =>
    n === 1 ? 'One dot is one client.' : `One dot is up to ${fmt(n)} clients.`,
  money: 'Collections',
  notCounted: (n: number) =>
    n === 1
      ? '1 transaction isn’t counted yet'
      : `${fmt(n)} transactions aren’t counted yet`,
  notCountedShort: (n: number) => `${fmt(n)} not counted yet`,
  today: 'Today',
  byNow: (month: string) => `${month} by now`,

  due: 'Next 14 days',
  dueCount: (n: number): string => (n === 1 ? 'payment due' : 'payments due'),
  overdue: (n: number) => `${fmt(n)} overdue`,
  oldestLate: (n: number) => `oldest ${en(n, 'day', 'days')} late`,
  dayMore: (n: number) => `${fmt(n)} more that day`,

  coaches: 'Coaches',
  each: (n: number, coaches: number) =>
    coaches === 1
      ? `coach, following ${en(n, 'client', 'clients')}`
      : `follow ${en(n, 'client', 'clients')} each on average`,
  unassigned: (n: number) =>
    n === 1 ? '1 client has no coach' : `${fmt(n)} clients have no coach`,
  assign: 'Assign',

  spaces: 'Workspaces',
  seeAll: (n: number) => `See all ${fmt(n)}`,
  search: 'Search workspaces',
  noMatch: 'No workspace has that name.',
  showMore: (n: number) => `Show ${fmt(n)} more`,
  shown: (n: number, of: number) => `${fmt(n)} of ${fmt(of)}`,
  sort: 'Order',
  sorts: {
    largest: 'Most clients',
    behind: 'Furthest behind',
    ending: 'Most ending soon',
    seats: 'Fewest seats left',
  },
  clientCount: (n: number) => en(n, 'client', 'clients'),
  seats: 'Seats',
  seatsOf: (used: number, limit: number) => `${fmt(used)} of ${fmt(limit)}`,
  seatsLeft: (n: number) => (n <= 0 ? 'Full' : `${fmt(n)} left`),
  noLimit: 'No limit set',
  rowFailed: 'Didn’t load',
  noEarlier: 'No earlier month',
  openSpace: 'Open workspace',
  mark: (month: string) =>
    `The mark on each bar is where ${month} was at this day and time.`,

  metric: {
    joined: 'New clients',
    money: 'Collections',
    ending: 'Ending soon',
    seats: 'Client seats',
  } satisfies Record<Metric, string>,
  metrics: 'Compare workspaces by',
  /** One sentence that answers the question before anyone reads the chart. */
  verdict: {
    joined: (v: Verdict) => enVerdict(v, 'New clients are', 'for new clients'),
    money: (v: Verdict) => enVerdict(v, 'Collections are', 'for collections'),
    ending: ({ behind }: Verdict) =>
      behind === 0
        ? 'No workspace stands out for subscriptions ending soon'
        : `${spaces(behind)} ${behind === 1 ? 'has' : 'have'} more subscriptions ending soon than the rest`,
    seats: ({ behind: full }: Verdict) =>
      full === 0
        ? 'Every workspace has room for more clients'
        : `${spaces(full)} ${full === 1 ? 'is' : 'are'} full or nearly full`,
  } satisfies Record<Metric, (v: Verdict) => string>,
  scale: {
    joined: (month: string) => `Share of ${month}’s new clients reached`,
    money: (month: string) => `Share of ${month}’s collections reached`,
    ending: () => 'Share of clients whose subscription ends within 14 days',
    seats: () => 'Share of client seats taken',
  } satisfies Record<Metric, (month: string) => string>,
  line: {
    running: (month: string, pct: string) => `${month} by now, ${pct}`,
    closed: (month: string) => `All of ${month}`,
    ending: (pct: string) => `Platform, ${pct}`,
    seats: 'Full',
  },
  size: 'A bigger circle has more clients. Height means nothing.',
  sizeCrowd:
    'A bigger circle has more clients. In a crowd, some step slightly aside.',
  side: { ahead: 'Ahead', near: 'Level', behind: 'Behind' },
  sideRoom: { ahead: 'Has room', near: 'Filling up', behind: 'Nearly full' },
  sideEnding: { ahead: 'Fewer', near: 'Level', behind: 'More' },
  extremes: {
    joined: ['Furthest behind', 'Furthest ahead'],
    money: ['Furthest behind', 'Furthest ahead'],
    ending: ['Most ending soon', 'Fewest ending soon'],
    seats: ['Fullest', 'Most room'],
  } satisfies Record<Metric, [string, string]>,
  order: { low: 'Lowest first', high: 'Highest first' },
  notCompared: (failed: number, bare: number) =>
    [
      failed ? `${spaces(failed)} didn’t load` : '',
      bare ? `${spaces(bare)} can’t be compared yet` : '',
    ]
      .filter(Boolean)
      .join(', '),
  allTimeField:
    'All time has no earlier period to compare with. Choose a month to compare workspaces.',
  nothingField: 'There’s nothing to compare yet.',
  fullSpaces: (n: number) => (n === 0 ? 'None is full' : `${spaces(n)} full`),
  ofClients: (pct: string) => `${pct} of clients`,
  people: 'Clients and coaches',

  part: {
    clients: 'client numbers',
    joined: 'new clients',
    due: 'payments due',
    money: 'collections',
    coaches: 'coaches',
    decisions: 'what’s waiting on you',
    roster: 'workspaces',
  } satisfies Record<PartName, string>,
  lost: (names: string[]) => {
    const list = new Intl.ListFormat('en').format(names);
    return `${list[0]!.toUpperCase()}${list.slice(1)} didn’t load.`;
  },
  lostRest: 'Everything else here is up to date.',
  unknown: 'Not known',

  emptyBody:
    'Clients, collections and everything waiting on you will show here once a workspace is open.',
  zeroJoined: 'The first clients will show here.',
  zeroMoney: 'The first payments will show here.',
  byMonth: 'By month',

  /** What each open item holds back. Facts about the item, not a score. */
  /** When the seats that ran out are not the clients' own. */
  effectStaff: 'No one new can join this team',
  effect: {
    approvals: 'They can’t start until this is approved',
    capacity: 'No one new can join here',
    payroll: 'Coaches’ pay is waiting for this',
    overdue: 'Past their due date',
    smaller: 'Agreed for a day that has come',
    fx: 'Not in the collections total yet',
  } satisfies Record<DecisionKind, string>,
  /** The name of each kind, in the panel that lists them all. */
  kind: {
    approvals: 'New registrations',
    overdue: 'Overdue payments',
    smaller: 'Package changes due',
    capacity: 'Full workspaces',
    payroll: 'Payroll to approve',
    fx: 'Payments without a rate',
  } satisfies Record<DecisionKind, string>,
  stage: {
    coming: 'Coming in',
    on: 'On a subscription',
    off: 'Not active now',
  },
  pace: {
    ahead: (month: string) => `Ahead of ${month}`,
    near: (month: string) => `In step with ${month}`,
    behind: (month: string) => `Behind ${month}`,
  } satisfies Record<Side, (month: string) => string>,
  monthTotal: (month: string) => `${month}’s total`,
  payments: (n: number) => en(n, 'payment', 'payments'),
  latePayments: (n: number): string =>
    n === 1 ? 'payment overdue' : 'payments overdue',
  tomorrow: 'Tomorrow',
  coachesPart: (n: number, part: string) =>
    `${en(n, 'coach', 'coaches')}, ${part}`,
  /** One workload group in words. `most` is the busiest coach, only when it is in this group. */
  load: (g: LoadGroup) => {
    if (g.coaches === 0)
      return g.max === 0
        ? 'Every coach has clients'
        : `No coach follows ${enLoad(g)} clients`;
    const verb = g.coaches === 1 ? 'Follows' : 'Follow';
    if (g.max === 0)
      return `${g.coaches === 1 ? 'Has' : 'Have'} no clients yet`;
    if (g.coaches === 1 && g.most !== null)
      return `Follows ${fmt(g.most)} clients`;
    return `${verb} ${enLoad(g)} clients${g.coaches === 1 ? '' : ' each'}${g.most === null ? '' : `, up to ${fmt(g.most)}`}`;
  },
  noCoach: (n: number): string =>
    n === 1 ? 'client has no coach' : 'clients have no coach',
  busiest: 'Most with one coach',
  goTo: 'Go to a day',
  best: 'Best month',
};
export type NextCopy = typeof EN;

const AR: NextCopy = {
  refreshAt: (time) => `لحد ${time} بتوقيت القاهرة`,
  at: (date, time) => `${date}، ${time}`,
  clientsIn: (clients, n) =>
    `${clients % 100 >= 3 && clients % 100 <= 10 ? 'عملاء' : 'عميل'}${n === null ? '' : ` في ${arSpaces(n)}`}`,
  others: 'حالات تانية',
  openThese: 'افتح العملاء دول',
  lasted: (hours) =>
    hours < 24
      ? ar(Math.max(1, hours), 'ساعة', 'ساعتين', 'ساعات', 'ساعة')
      : ar(Math.floor(hours / 24), 'يوم', 'يومين', 'أيام', 'يوم'),
  allDecisions: (n) => `اعرض الكل، ${fmt(n)}`,
  details: 'التفاصيل',
  close: 'إغلاق',
  back: 'كل المساحات',

  joined: 'عملاء جداد',
  joinedNow: (month) => `في ${month} لحد دلوقتي`,
  joinedIn: (month) => `في ${month}`,
  allTime: 'من الأول',
  ofMonth: (pct, month) => `${pct} من ${month}`,
  partOf: (month) => `من إجمالي ${month}`,
  toGo: (n, month) => `فاضل ${fmt(n)} عشان نوصل لرقم ${month}.`,
  passed: (n, month) => `أكتر من ${month} كله بـ${fmt(n)}.`,
  matched: (month) => `زي ${month} كله بالظبط.`,
  dot: (n) =>
    n === 1
      ? 'كل نقطة عميل واحد.'
      : `كل نقطة لحد ${ar(n, 'عميل', 'عميلين', 'عملاء', 'عميل')}.`,
  money: 'التحصيل',
  notCounted: (n) =>
    `${ar(n, 'حركة واحدة', 'حركتين', 'حركات', 'حركة')} لسه مش محسوبة`,
  notCountedShort: (n) => `${fmt(n)} لسه مش محسوبة`,
  today: 'النهارده',
  byNow: (month) => `${month} لحد دلوقتي`,

  due: 'الـ14 يوم الجايين',
  dueCount: (n) =>
    n % 100 >= 3 && n % 100 <= 10 ? 'دفعات ميعادها قرّب' : 'دفعة ميعادها قرّب',
  overdue: (n) => `${fmt(n)} متأخرة`,
  oldestLate: (n) => `أقدمهم من ${ar(n, 'يوم', 'يومين', 'أيام', 'يوم')}`,
  dayMore: (n) => `${fmt(n)} كمان في اليوم ده`,

  coaches: 'المدربين',
  each: (n, coaches) => {
    const each = n ? ar(n, 'عميل واحد', 'عميلين', 'عملاء', 'عميل') : '0 عميل';
    return coaches === 1
      ? `مدرب واحد متابع ${each}`
      : `كل مدرب متابع ${each} في المتوسط`;
  },
  unassigned: (n) =>
    `${ar(n, 'عميل واحد', 'عميلين', 'عملاء', 'عميل')} من غير مدرب`,
  assign: 'توزيع',

  spaces: 'مساحات العمل',
  seeAll: (n) => `اعرض الكل، ${fmt(n)}`,
  search: 'دوّر على مساحة',
  noMatch: 'مفيش مساحة بالاسم ده.',
  showMore: (n) => `اعرض ${fmt(n)} كمان`,
  shown: (n, of) => `${fmt(n)} من ${fmt(of)}`,
  sort: 'الترتيب',
  sorts: {
    largest: 'الأكتر عملاء',
    behind: 'الأكتر تأخير',
    ending: 'الأكتر قرّبوا يخلصوا',
    seats: 'الأقل أماكن فاضية',
  },
  clientCount: (n) => ar(n, 'عميل واحد', 'عميلين', 'عملاء', 'عميل'),
  seats: 'الأماكن',
  seatsOf: (used, limit) => `${fmt(used)} من ${fmt(limit)}`,
  seatsLeft: (n) => (n <= 0 ? 'مفيش أماكن' : `فاضل ${fmt(n)}`),
  noLimit: 'من غير حد',
  rowFailed: 'ماتحمّلتش',
  noEarlier: 'مفيش شهر قبله',
  openSpace: 'افتح المساحة',
  mark: (month) => `العلامة على كل خط هي مكان ${month} في نفس اليوم والساعة.`,

  metric: {
    joined: 'عملاء جداد',
    money: 'التحصيل',
    ending: 'قرّبوا يخلصوا',
    seats: 'أماكن العملاء',
  },
  metrics: 'قارن المساحات حسب',
  verdict: {
    joined: (v) => arVerdict(v, 'العملاء الجداد ماشيين', 'العملاء الجداد'),
    money: (v) => arVerdict(v, 'التحصيل ماشي', 'التحصيل'),
    ending: ({ behind }) =>
      behind === 0
        ? 'مفيش مساحة فيها اشتراكات قرّبت تخلص أكتر من الباقي'
        : `${arSpaces(behind)} فيها اشتراكات قرّبت تخلص أكتر من الباقي`,
    seats: ({ behind: full }) =>
      full === 0
        ? 'كل المساحات فيها مكان لعملاء جداد'
        : `${arSpaces(full)} ${full === 1 ? 'اتملت أو قرّبت' : 'اتملوا أو قرّبوا'}`,
  },
  scale: {
    joined: (month) => `وصلت لكام من عملاء ${month} الجداد`,
    money: (month) => `وصلت لكام من تحصيل ${month}`,
    ending: () => 'نسبة العملاء اللي اشتراكهم هيخلص خلال 14 يوم',
    seats: () => 'نسبة أماكن العملاء المحجوزة',
  },
  line: {
    running: (month, pct) => `${month} لحد نفس الوقت، ${pct}`,
    closed: (month) => `${month} كله`,
    ending: (pct) => `المنصّة، ${pct}`,
    seats: 'مليانة',
  },
  size: 'الدايرة الأكبر فيها عملاء أكتر. الارتفاع مالوش معنى.',
  sizeCrowd:
    'الدايرة الأكبر فيها عملاء أكتر. وقت الزحمة، بعضها بيتحرّك شوية على الجنب.',
  side: { ahead: 'سابقة', near: 'ماشية زيه', behind: 'متأخرة' },
  sideRoom: { ahead: 'فيها مكان', near: 'بتتملي', behind: 'قرّبت تتملي' },
  sideEnding: { ahead: 'أقل', near: 'زي الباقي', behind: 'أكتر' },
  extremes: {
    joined: ['الأكتر تأخير', 'الأكتر تقدّم'],
    money: ['الأكتر تأخير', 'الأكتر تقدّم'],
    ending: ['الأكتر قرّبوا يخلصوا', 'الأقل قرّبوا يخلصوا'],
    seats: ['الأقرب للامتلاء', 'الأكتر مكان'],
  },
  order: { low: 'الأقل الأول', high: 'الأكتر الأول' },
  notCompared: (failed, bare) =>
    [
      failed ? `${arSpaces(failed)} ماتحمّلتش` : '',
      bare ? `${arSpaces(bare)} لسه مفيش حاجة نقارنها بيها` : '',
    ]
      .filter(Boolean)
      .join('، '),
  allTimeField:
    '«من الأول» مالهاش فترة قبلها نقارن بيها. اختيار شهر بيقارن المساحات ببعض.',
  nothingField: 'لسه مفيش حاجة نقارنها.',
  fullSpaces: (n) => (n === 0 ? 'مفيش مساحة مليانة' : `${arSpaces(n)} مليانة`),
  ofClients: (pct) => `${pct} من العملاء`,
  people: 'العملاء والمدربين',

  part: {
    clients: 'أرقام العملاء',
    joined: 'العملاء الجداد',
    due: 'الدفعات اللي قرّب ميعادها',
    money: 'التحصيل',
    coaches: 'المدربين',
    decisions: 'اللي مستني قرارك',
    roster: 'المساحات',
  },
  lost: (names) => `ماتحمّلش: ${names.join('، ')}.`,
  lostRest: 'باقي الصفحة محدّث.',
  unknown: 'مش معروف',

  emptyBody:
    'العملاء والتحصيل وكل اللي مستني قرارك هيظهروا هنا بعد فتح أول مساحة.',
  zeroJoined: 'أول عملاء هيظهروا هنا.',
  zeroMoney: 'أول دفعات هتظهر هنا.',
  byMonth: 'كل شهر',

  effectStaff: 'محدش جديد هيقدر ينضم للفريق هنا',
  effect: {
    approvals: 'البداية مستنية الموافقة',
    capacity: 'محدش جديد هيقدر ينضم هنا',
    payroll: 'مرتبات المدربين مستنية الموافقة',
    overdue: 'ميعادها عدّى',
    smaller: 'اليوم اللي اتفقتوا عليه جه',
    fx: 'لسه مش داخلة في إجمالي التحصيل',
  },
  kind: {
    approvals: 'تسجيلات جديدة',
    overdue: 'دفعات متأخرة',
    smaller: 'تغيير باقات جه ميعاده',
    capacity: 'مساحات مليانة',
    payroll: 'مرتبات مستنية الموافقة',
    fx: 'دفعات من غير سعر صرف',
  },
  stage: {
    coming: 'لسه داخلين',
    on: 'اشتراكهم شغّال',
    off: 'مش نشطين دلوقتي',
  },
  pace: {
    ahead: (month) => `سابق ${month}`,
    near: (month) => `ماشي زي ${month}`,
    behind: (month) => `متأخر عن ${month}`,
  },
  monthTotal: (month) => `إجمالي ${month}`,
  payments: (n) => ar(n, 'دفعة واحدة', 'دفعتين', 'دفعات', 'دفعة'),
  latePayments: (n) =>
    n % 100 >= 3 && n % 100 <= 10 ? 'دفعات متأخرة' : 'دفعة متأخرة',
  tomorrow: 'بكرة',
  coachesPart: (n, part) =>
    `${ar(n, 'مدرب واحد', 'مدربين', 'مدربين', 'مدرب')}، ${part}`,
  load: (g) => {
    if (g.coaches === 0)
      return g.max === 0
        ? 'كل المدربين عندهم عملاء'
        : `مفيش مدرب متابع ${arLoad(g)}`;
    if (g.max === 0) return 'لسه من غير عملاء';
    if (g.coaches === 1 && g.most !== null)
      return `متابع ${ar(g.most, 'عميل واحد', 'عميلين', 'عملاء', 'عميل')}`;
    return `${g.coaches === 1 ? 'متابع' : 'كل واحد متابع'} ${arLoad(g)}${g.most === null ? '' : `، لحد ${fmt(g.most)}`}`;
  },
  noCoach: (n) =>
    n % 100 >= 3 && n % 100 <= 10 ? 'عملاء من غير مدرب' : 'عميل من غير مدرب',
  busiest: 'أكبر عدد مع مدرب واحد',
  goTo: 'روح ليوم',
  best: 'أحسن شهر',
};

export const nextCopy = (locale: Locale): NextCopy =>
  locale === 'ar' ? AR : EN;
