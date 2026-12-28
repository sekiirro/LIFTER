/** Words for the overview. Egyptian Arabic is written first and is gender-neutral; digits are Western. */
import type { Locale } from '../design/preferences';
import type {
  ClientState,
  DecisionKind,
  SeatKind,
} from './command-center-overview';

export type Lens = ClientState | 'joined';

/** Arabic counts: one, two, three to ten, then eleven and up. `many` is also used for zero. */
const ar = (n: number, one: string, two: string, few: string, many: string) => {
  const tail = n % 100;
  if (n === 1) return one;
  if (n === 2) return two;
  return `${fmt(n)} ${tail >= 3 && tail <= 10 ? few : many}`;
};
const whole = new Intl.NumberFormat('en');
const fmt = (n: number) => whole.format(n);
const en = (n: number, one: string, many: string) =>
  `${fmt(n)} ${n === 1 ? one : many}`;

const arClients = (n: number) => ar(n, 'عميل واحد', 'عميلين', 'عملاء', 'عميل');
/** The noun alone, for when the number stands next to it at another size. */
const arNoun = (n: number) =>
  n % 100 >= 3 && n % 100 <= 10 ? 'عملاء' : 'عميل';
const arPayments = (n: number) =>
  ar(n, 'دفعة واحدة', 'دفعتين', 'دفعات', 'دفعة');
/** Every line of money, refunds included. A payment is only one kind of it. */
const arMoves = (n: number) => ar(n, 'حركة واحدة', 'حركتين', 'حركات', 'حركة');
const arDays = (n: number) => ar(n, 'يوم', 'يومين', 'أيام', 'يوم');
const arCoaches = (n: number) => ar(n, 'مدرب واحد', 'مدربين', 'مدربين', 'مدرب');
const arSpaces = (n: number) =>
  ar(n, 'مساحة واحدة', 'مساحتين', 'مساحات', 'مساحة');

const EN = {
  title: 'Command center',
  period: 'Period',
  periods: { this: 'This month', last: 'Last month', all: 'All time' },
  refresh: 'Refresh data',
  refreshing: 'Refreshing',
  retry: 'Try again',
  now: 'Right now',
  asTable: 'Show as table',
  asChart: 'Show as chart',
  month: 'Month',

  clients: 'Clients',
  acrossSpaces: (spaces: number, clients: number) =>
    `${clients === 1 ? 'client' : 'clients'} in ${spaces === 1 ? 'one workspace' : `${fmt(spaces)} workspaces`}`,
  inSpace: (clients: number): string =>
    clients === 1 ? 'client in' : 'clients in',
  allSpaces: 'All workspaces',
  openSpace: 'Open workspace',
  moreSpaces: (n: number) =>
    `${fmt(n)} more ${n === 1 ? 'workspace' : 'workspaces'}`,
  plates: 'Clients by workspace. Choose one to see only its numbers.',
  lenses: 'Show clients by state',
  lens: {
    active: 'Active',
    expiring: 'Ending soon',
    awaiting: 'Not started',
    pending: 'To approve',
    frozen: 'Frozen',
    expired: 'Expired',
    other: 'No subscription',
    joined: 'Joined',
  } satisfies Record<Lens, string>,
  lensLine: {
    active: 'have an active subscription',
    expiring: 'end within 14 days',
    awaiting: 'have a subscription that hasn’t started',
    pending: 'are waiting for approval',
    frozen: 'are frozen',
    expired: 'have an expired subscription',
    other: 'have no subscription',
    joined: 'joined',
  } satisfies Record<Lens, string>,
  joinedDuring: (month: string) => `joined in ${month}`,
  openClients: 'Open clients',
  openApprovals: 'Open approvals',
  ofClients: (n: number) => `of ${en(n, 'client', 'clients')}`,
  dotUnit: (n: number) =>
    n === 1 ? 'One dot is one client.' : `One dot is about ${fmt(n)} clients.`,
  dotNote: 'Dots show how many, not who.',
  plateHint: 'Choose a workspace to see only its numbers.',
  started: (n: number) =>
    en(n, 'subscription started', 'subscriptions started'),
  joinedTitle: 'Joined by month',
  joinedSoFar: (n: number, month: string) =>
    `${fmt(n)} joined so far in ${month}.`,
  joinedIn: (n: number, month: string) => `${fmt(n)} joined in ${month}.`,
  joinedNone: (month: string) => `Nobody joined in ${month}.`,
  joinedAll: (n: number) =>
    `About ${fmt(n)} joined a month over the last year.`,
  closedAt: (n: number, month: string) => `All of ${month} brought ${fmt(n)}.`,
  firstMonth: 'This is the first month on record.',
  seatsUsed: (used: number, limit: number) =>
    used >= limit
      ? `All ${fmt(limit)} client seats are taken`
      : `${fmt(used)} of ${fmt(limit)} client seats taken`,
  spaceFailed: 'Didn’t load',

  decisions: 'Waiting on you',
  decisionsCount: (n: number) =>
    n === 1
      ? '1 thing is waiting on you'
      : `${fmt(n)} things are waiting on you`,
  decisionsNone: 'Nothing is waiting on you.',
  decisionsNoneIn: 'Nothing here is waiting on you.',
  decision: {
    approvals: (n: number) =>
      en(n, 'registration to approve', 'registrations to approve'),
    fx: (n: number) =>
      en(n, 'payment needs an exchange rate', 'payments need an exchange rate'),
    capacity: (n: number) => `All ${fmt(n)} client seats are taken`,
    payroll: (n: number) =>
      en(n, 'payroll month to approve', 'payroll months to approve'),
    overdue: (n: number) => en(n, 'payment is overdue', 'payments are overdue'),
    smaller: (n: number) =>
      en(n, 'package change is due', 'package changes are due'),
  } satisfies Record<DecisionKind, (n: number) => string>,
  /** Which seats ran out. The count is said only when there is one kind of them. */
  seatsFull: (full: readonly { kind: SeatKind; limit: number }[]) => {
    const name = { clients: 'client', trainers: 'coach', sales: 'sales' };
    if (full.length === 1) {
      const { kind, limit } = full[0]!;
      return limit === 1
        ? `The only ${name[kind]} seat is taken`
        : `All ${fmt(limit)} ${name[kind]} seats are taken`;
    }
    return full.length
      ? `All ${new Intl.ListFormat('en').format(full.map((f) => name[f.kind]))} seats are taken`
      : 'No seats left';
  },
  verb: {
    approvals: 'Review',
    fx: 'Open report',
    capacity: 'Change limit',
    payroll: 'Review',
    overdue: 'Follow up',
    smaller: 'Review',
  } satisfies Record<DecisionKind, string>,
  wholePlatform: 'Whole platform',
  waiting: (hours: number) =>
    hours < 1
      ? 'just now'
      : hours < 24
        ? `${en(hours, 'hour', 'hours')} ago`
        : `${en(Math.floor(hours / 24), 'day', 'days')} ago`,

  due: 'Payments due',
  dueBy: (n: number, date: string) =>
    `${en(n, 'payment', 'payments')} due by ${date}`,
  dueNone: (date: string) => `Nothing is due by ${date}.`,
  dueOnDay: (n: number) => en(n, 'payment due', 'payments due'),
  dueNoneDay: 'Nothing due',
  today: 'Today',
  overdue: 'Overdue',
  overdueLine: (n: number) => en(n, 'overdue payment', 'overdue payments'),
  oldest: (n: number) => `The oldest is ${en(n, 'day', 'days')} late.`,
  overdueNone: 'Nothing is overdue.',
  andMore: (n: number) => `and ${fmt(n)} more`,
  block: (n: number) =>
    n === 1
      ? 'One block is one payment.'
      : `One block is up to ${fmt(n)} payments.`,
  cutOff: (date: string) => `Days after ${date} aren’t loaded here.`,
  openPayments: 'Open payments',
  dueAxis: 'Payments due by day, from today to 14 days ahead',

  money: 'Net collections',
  moneyNote: 'Converted to EGP at approved rates. This isn’t profit.',
  moneyWaiting: (n: number) =>
    n === 1
      ? '1 transaction is waiting for a rate and isn’t counted.'
      : `${fmt(n)} transactions are waiting for a rate and aren’t counted.`,
  reachedSoFar: (pct: string, month: string, left: number) =>
    `${pct} of what all of ${month} brought, with ${en(left, 'day', 'days')} left.`,
  above: (pct: string, month: string) => `${pct} more than ${month}.`,
  below: (pct: string, month: string) => `${pct} less than ${month}.`,
  equal: (month: string) => `The same as ${month}.`,
  noCompare: 'There’s no earlier month to compare with.',
  cantCompare: (month: string) =>
    `${month} still has payments without a rate, so the two can’t be compared.`,
  moneyNone: 'Nothing collected in this period.',
  soFar: 'so far',
  splitBy: 'Split by',
  split: { workspace: 'Workspace', package: 'Package', currency: 'Currency' },
  rest: 'Everything else',
  history: 'Net collections by month',
  historyShort: 'By month',
  collecting: (n: number, of: number) =>
    `${fmt(n)} of ${en(of, 'workspace', 'workspaces')} collected money.`,
  ledger: 'By payment currency',
  ledgerCols: {
    currency: 'Currency',
    collected: 'Collected',
    reversals: 'Reversals',
    refunds: 'Refunds',
    net: 'Net',
    commissions: 'Commission owed',
  },
  openReports: 'Open reports',

  coaches: 'Coaches',
  coachLine: (n: number) => en(n, 'coach', 'coaches'),
  coachAverage: (avg: string, most: string) =>
    `They follow ${avg} clients each on average. The most is ${most}.`,
  coachOne: (n: number) => `${en(n, 'client has', 'clients have')} this coach.`,
  sales: (n: number) => `${en(n, 'person works', 'people work')} in sales.`,
  bands: 'Coaches by number of clients',
  bandClients: 'clients per coach',
  noCoach: (n: number) =>
    n === 1 ? '1 client has no coach' : `${fmt(n)} clients have no coach`,
  noCoachNone: 'Every client has a coach.',
  assign: 'Assign coaches',
  openTeam: 'Open team',
  coachesNone: 'No coaches yet.',
  mark: (n: number) =>
    n === 1 ? 'One bar is one coach.' : `One bar is up to ${fmt(n)} coaches.`,

  failed: {
    clients: 'Client numbers didn’t load.',
    joined: 'Joins by month didn’t load.',
    due: 'Payments due didn’t load.',
    money: 'Net collections didn’t load.',
    coaches: 'Coaches didn’t load.',
    decisions: 'What’s waiting on you didn’t load.',
  },
  failedSafe: 'The rest of the page is up to date.',
  allFailed: 'The numbers didn’t load.',
  allFailedBody:
    'Nothing was changed. Try again, or open a page from the sidebar.',

  emptyTitle: 'Open your first workspace',
  emptyBody:
    'Each workspace becomes a plate on this bar. It grows by one dot for every client who joins.',
  emptyAction: 'Create a workspace',
  emptyNext: 'Then',
  emptySteps: [
    'Add its coaches',
    'Share its registration link',
    'Approve the first clients',
  ],
  zeroLine:
    'Your workspaces are open. Share a registration link to bring in the first client.',
  zeroAction: 'Get registration links',

  source: (time: string) =>
    `Client states are as of ${time}, Cairo time. Months follow Cairo time too.`,
};

export type OverviewCopy = typeof EN;

const AR: OverviewCopy = {
  title: 'مركز القيادة',
  period: 'الفترة',
  periods: { this: 'الشهر ده', last: 'الشهر اللي فات', all: 'من الأول' },
  refresh: 'تحديث البيانات',
  refreshing: 'بيتحدّث',
  retry: 'جرّب تاني',
  now: 'دلوقتي',
  asTable: 'اعرضها جدول',
  asChart: 'اعرضها رسم',
  month: 'الشهر',

  clients: 'العملاء',
  acrossSpaces: (spaces, clients) =>
    `${arNoun(clients)} في ${arSpaces(spaces)}`,
  inSpace: (clients) => `${arNoun(clients)} في`,
  allSpaces: 'كل المساحات',
  openSpace: 'افتح المساحة',
  moreSpaces: (n) =>
    ar(n, 'مساحة واحدة كمان', 'مساحتين كمان', 'مساحات كمان', 'مساحة كمان'),
  plates: 'العملاء في كل مساحة. اختيار مساحة بيعرض أرقامها لوحدها.',
  lenses: 'العملاء حسب الحالة',
  lens: {
    active: 'شغّالين',
    expiring: 'قرّبوا يخلصوا',
    awaiting: 'لسه مابدأوش',
    pending: 'مستنيين موافقة',
    frozen: 'متجمّدين',
    expired: 'خلصوا',
    other: 'من غير اشتراك',
    joined: 'انضمّوا',
  },
  lensLine: {
    active: 'اشتراكهم شغّال',
    expiring: 'اشتراكهم هيخلص خلال 14 يوم',
    awaiting: 'اشتراكهم لسه مابدأش',
    pending: 'مستنيين الموافقة',
    frozen: 'اشتراكهم متجمّد',
    expired: 'اشتراكهم خلص',
    other: 'من غير اشتراك',
    joined: 'انضمّوا',
  },
  joinedDuring: (month) => `انضمّوا في ${month}`,
  openClients: 'افتح العملاء',
  openApprovals: 'افتح الموافقات',
  ofClients: (n) => `من ${arClients(n)}`,
  dotUnit: (n) =>
    n === 1 ? 'كل نقطة عميل واحد.' : `كل نقطة حوالي ${arClients(n)}.`,
  dotNote: 'النقط بتقول كام عميل، مش مين.',
  plateHint: 'اختيار مساحة بيعرض أرقامها لوحدها.',
  started: (n) =>
    ar(n, 'اشتراك جديد', 'اشتراكين جداد', 'اشتراكات جديدة', 'اشتراك جديد'),
  joinedTitle: 'اللي انضمّوا كل شهر',
  joinedSoFar: (n, month) => `${arClients(n)} انضمّوا في ${month} لحد دلوقتي.`,
  joinedIn: (n, month) => `${arClients(n)} انضمّوا في ${month}.`,
  joinedNone: (month) => `محدش انضمّ في ${month}.`,
  joinedAll: (n) => `حوالي ${arClients(n)} بينضمّوا كل شهر في آخر سنة.`,
  closedAt: (n, month) => `${month} كله جاب ${arClients(n)}.`,
  firstMonth: 'ده أول شهر متسجّل.',
  seatsUsed: (used, limit) =>
    used >= limit
      ? `أماكن العملاء كلها محجوزة، ${fmt(limit)} من ${fmt(limit)}`
      : `${fmt(used)} من ${fmt(limit)} مكان للعملاء محجوز`,
  spaceFailed: 'ماتحمّلتش',

  decisions: 'مستني قرارك',
  decisionsCount: (n) =>
    `${ar(n, 'حاجة واحدة', 'حاجتين', 'حاجات', 'حاجة')} مستنية قرارك`,
  decisionsNone: 'مفيش حاجة مستنياك.',
  decisionsNoneIn: 'مفيش حاجة هنا مستنياك.',
  decision: {
    approvals: (n) =>
      ar(
        n,
        'تسجيل مستني موافقة',
        'تسجيلين مستنيين موافقة',
        'تسجيلات مستنية موافقة',
        'تسجيل مستني موافقة',
      ),
    fx: (n) =>
      ar(
        n,
        'دفعة محتاجة سعر صرف',
        'دفعتين محتاجين سعر صرف',
        'دفعات محتاجة سعر صرف',
        'دفعة محتاجة سعر صرف',
      ),
    capacity: (n) => `أماكن العملاء الـ${fmt(n)} كلها محجوزة`,
    payroll: (n) =>
      ar(
        n,
        'شهر مرتبات محتاج اعتماد',
        'شهرين مرتبات محتاجين اعتماد',
        'شهور مرتبات محتاجة اعتماد',
        'شهر مرتبات محتاج اعتماد',
      ),
    overdue: (n) =>
      ar(n, 'دفعة متأخرة', 'دفعتين متأخرين', 'دفعات متأخرة', 'دفعة متأخرة'),
    smaller: (n) =>
      ar(
        n,
        'تغيير باقة جه ميعاده',
        'تغييرين باقة جه ميعادهم',
        'تغييرات باقات جه ميعادها',
        'تغيير باقة جه ميعاده',
      ),
  },
  seatsFull: (full) => {
    const name = { clients: 'العملاء', trainers: 'المدربين', sales: 'السيلز' };
    if (full.length === 1) {
      const { kind, limit } = full[0]!;
      return limit === 1
        ? `المكان الوحيد لـ${name[kind].replace(/^ال/, 'ل')} محجوز`
        : `أماكن ${name[kind]} الـ${fmt(limit)} كلها محجوزة`;
    }
    return full.length
      ? `أماكن ${full.map((f) => name[f.kind]).join(' و')} كلها محجوزة`
      : 'مفيش أماكن فاضية';
  },
  verb: {
    approvals: 'مراجعة',
    fx: 'افتح التقرير',
    capacity: 'تغيير الحد',
    payroll: 'مراجعة',
    overdue: 'متابعة',
    smaller: 'مراجعة',
  },
  wholePlatform: 'المنصّة كلها',
  waiting: (hours) =>
    hours < 1
      ? 'دلوقتي'
      : hours < 24
        ? `من ${ar(hours, 'ساعة', 'ساعتين', 'ساعات', 'ساعة')}`
        : `من ${arDays(Math.floor(hours / 24))}`,

  due: 'دفعات قرّب ميعادها',
  dueBy: (n, date) => `${arPayments(n)} ميعادها لحد ${date}`,
  dueNone: (date) => `مفيش دفعات ميعادها لحد ${date}.`,
  dueOnDay: (n) => `${arPayments(n)} ميعادها اليوم ده`,
  dueNoneDay: 'مفيش دفعات',
  today: 'النهارده',
  overdue: 'متأخرة',
  overdueLine: (n) =>
    ar(n, 'دفعة متأخرة', 'دفعتين متأخرين', 'دفعات متأخرة', 'دفعة متأخرة'),
  oldest: (n) => `أقدمهم متأخرة ${arDays(n)}.`,
  overdueNone: 'مفيش دفعات متأخرة.',
  andMore: (n) => `و${fmt(n)} كمان`,
  block: (n) =>
    n === 1 ? 'كل مربع دفعة واحدة.' : `كل مربع لحد ${arPayments(n)}.`,
  cutOff: (date) => `الأيام بعد ${date} مش محمّلة هنا.`,
  openPayments: 'افتح المدفوعات',
  dueAxis: 'الدفعات حسب اليوم، من النهارده لحد 14 يوم قدّام',

  money: 'صافي التحصيل',
  moneyNote: 'محوّل لجنيه بالأسعار المعتمدة. ده مش ربح.',
  moneyWaiting: (n) => `${arMoves(n)} مستنية سعر صرف ومش محسوبة.`,
  reachedSoFar: (pct, month, left) =>
    `${pct} من اللي ${month} كله جابه، وفاضل ${arDays(left)}.`,
  above: (pct, month) => `أكتر من ${month} بنسبة ${pct}.`,
  below: (pct, month) => `أقل من ${month} بنسبة ${pct}.`,
  equal: (month) => `زي ${month} بالظبط.`,
  noCompare: 'مفيش شهر قبله نقارن بيه.',
  cantCompare: (month) =>
    `${month} لسه فيه دفعات من غير سعر صرف، فالمقارنة مش هتبقى مظبوطة.`,
  moneyNone: 'مفيش تحصيل في الفترة دي.',
  soFar: 'لحد دلوقتي',
  splitBy: 'التقسيم حسب',
  split: { workspace: 'المساحة', package: 'الباقة', currency: 'العملة' },
  rest: 'الباقي كله',
  history: 'صافي التحصيل كل شهر',
  historyShort: 'كل شهر',
  collecting: (n, of) => `${fmt(n)} من ${arSpaces(of)} حصّلت فلوس.`,
  ledger: 'حسب عملة الدفع',
  ledgerCols: {
    currency: 'العملة',
    collected: 'اتحصّل',
    reversals: 'تصحيحات',
    refunds: 'مرتجعات',
    net: 'الصافي',
    commissions: 'عمولات مستحقة',
  },
  openReports: 'افتح صفحة الفلوس',

  coaches: 'المدربين',
  coachLine: (n) => arCoaches(n),
  coachAverage: (avg, most) =>
    `كل مدرب متابع ${avg} عميل في المتوسط. الأكتر ${most}.`,
  coachOne: (n) => `متابع ${arClients(n)}.`,
  sales: (n) => `وفي السيلز ${ar(n, 'شخص واحد', 'شخصين', 'أشخاص', 'شخص')}.`,
  bands: 'المدربين حسب عدد العملاء',
  bandClients: 'عميل لكل مدرب',
  noCoach: (n) => `${arClients(n)} من غير مدرب`,
  noCoachNone: 'كل عميل له مدرب.',
  assign: 'توزيع المدربين',
  openTeam: 'افتح الفريق',
  coachesNone: 'لسه مفيش مدربين.',
  mark: (n) => (n === 1 ? 'كل خط مدرب واحد.' : `كل خط لحد ${arCoaches(n)}.`),

  failed: {
    clients: 'أرقام العملاء ماتحمّلتش.',
    joined: 'اللي انضمّوا كل شهر ماتحمّلوش.',
    due: 'الدفعات اللي قرّب ميعادها ماتحمّلتش.',
    money: 'صافي التحصيل ماتحمّلش.',
    coaches: 'بيانات المدربين ماتحمّلتش.',
    decisions: 'اللي مستني قرارك ماتحمّلش.',
  },
  failedSafe: 'باقي الصفحة محدّث.',
  allFailed: 'الأرقام ماتحمّلتش.',
  allFailedBody: 'مفيش حاجة اتغيّرت. جرّب تاني، أو افتح أي صفحة من القايمة.',

  emptyTitle: 'افتح أول مساحة عمل',
  emptyBody: 'كل مساحة بتبقى طارة على البار ده، وبتكبر نقطة مع كل عميل ينضمّ.',
  emptyAction: 'إنشاء مساحة عمل',
  emptyNext: 'وبعدها',
  emptySteps: ['ضيف المدربين', 'شارك رابط التسجيل', 'وافق على أول عملاء'],
  zeroLine: 'المساحات مفتوحة. شارك رابط التسجيل عشان ينضمّ أول عميل.',
  zeroAction: 'روابط التسجيل',

  source: (time) =>
    `حالات العملاء لحد ${time} بتوقيت القاهرة، والشهور كمان بتوقيت القاهرة.`,
};

export const overviewCopy = (locale: Locale): OverviewCopy =>
  locale === 'ar' ? AR : EN;
