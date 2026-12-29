import type { Locale } from '../../../lib/design/preferences';
import { countOf, type Item, type Kind, type SeatKind } from './model';
import type { Missed, Reason } from './context';

/** Arabic count words: 1 / 2 / 3–10 / 11+ (by the last two digits). */
const c = (n: number, one: string, two: string, few: string, many: string) => {
  if (n === 1) return one;
  if (n === 2) return two;
  const t = n % 100;
  return `${n.toLocaleString('en')} ${t >= 3 && t <= 10 ? few : many}`;
};
const e = (n: number, one: string, many: string) =>
  n === 1 ? `1 ${one}` : `${n.toLocaleString('en')} ${many}`;

/** Two months can wait at once, so each says which one it is. */
const monthOf = (month: string, tag: string) =>
  new Intl.DateTimeFormat(tag, { month: 'long', timeZone: 'UTC' }).format(
    Date.parse(month),
  );

const en = {
  title: 'Priorities',
  toDecide: (n: number) => e(n, 'decision waiting', 'decisions waiting'),
  longest: 'Longest wait:',
  counted:
    'One for each kind of thing waiting in each workspace. Priorities in the menu shows the same number. The bell counts everything you haven’t opened yet, missing rates and releases too.',
  inside: {
    registration: (n: number, w: number) =>
      `${e(n, 'client', 'clients')} in ${e(w, 'workspace', 'workspaces')}`,
    overdue: (n: number, w: number) =>
      `${e(n, 'payment', 'payments')} in ${e(w, 'workspace', 'workspaces')}`,
    smaller: (n: number, w: number) =>
      `${e(n, 'client', 'clients')} in ${e(w, 'workspace', 'workspaces')}`,
    capacity: (n: number) => `${e(n, 'workspace', 'workspaces')} out of seats`,
    payroll: (n: number) => e(n, 'salary', 'salaries'),
    fx_pending: (n: number) =>
      `${e(n, 'payment', 'payments')}. Nothing for you to decide.`,
    release: () => '',
  } as Partial<Record<Kind, (n: number, w: number) => string>>,
  openIt: 'Open the longest wait',
  place: 'Workspace',
  staleTitle: 'This isn’t up to date',
  staleWhy: (at: string) => `Last refreshed at ${at}. You can still work here.`,
  refreshing: 'Refreshing',
  refresh: 'Refresh',
  fresh: 'Up to date',
  asOf: (at: string) => `As of ${at}`,
  filter: 'Show',
  all: 'All',
  kinds: {
    registration: 'Registrations',
    overdue: 'Late payments',
    smaller: 'Package changes',
    capacity: 'Full workspaces',
    payroll: 'Payroll',
    fx_pending: 'Missing rates',
    release: 'Coming up',
  } as Record<Kind, string>,
  by: 'Group by',
  byKind: 'Group by type',
  byPlace: 'Group by workspace',
  now: 'Now',
  since: (d: string) => `Since ${d}`,
  overScale: 'over a month ago',
  full: 'Full now',
  seatsShort: (u: number, l: number) =>
    `${u.toLocaleString('en')} / ${l.toLocaleString('en')}`,
  seatsShortSr: (u: number, l: number) => `${u} of ${l} seats taken`,
  noStart: 'No start time was recorded',
  noSeats: 'No seats left',
  moreOf: (n: number) => `Show ${n.toLocaleString('en')} more`,
  fewer: 'Show fewer',
  clear: {
    registration: 'No one is waiting for approval',
    overdue: 'No late payments',
    smaller: 'No package changes are due',
    capacity: 'Every workspace has room',
    payroll: 'No salaries to pay',
    fx_pending: 'Every payment has its rate',
    release: '',
  } as Record<Kind, string>,
  prev: 'Previous',
  next: 'Next',
  close: 'Close',
  // registrations
  askPaid: 'Whose first payment has arrived?',
  waiting: (d: string) => `Waiting ${d}`,
  justIn: 'Just arrived',
  fullFirst: (n: number) =>
    n === 1
      ? 'No seats left for this client'
      : `No seats left for these ${n.toLocaleString('en')}`,
  /* A client takes a seat when their plan starts, so a full workspace does not stop an approval. */
  fullWhy: (u: number) =>
    `All ${u.toLocaleString('en')} seats are taken. You can still approve, but their first plans can’t be delivered until a seat is free.`,
  selectAll: 'Select all',
  clearAll: 'Clear',
  more: (n: number) => `Show ${n.toLocaleString('en')} more`,
  receivedOn: 'Received',
  today: 'Today',
  yesterday: 'Yesterday',
  otherDay: 'Another day',
  approve: (n: number) =>
    n ? `Approve ${e(n, 'client', 'clients')}` : 'Approve clients',
  // late payments
  askLate: 'Which of these have been paid?',
  owed: 'Still owed',
  picked: (m: string) => `${m} selected`,
  due: 'Due',
  late: (d: number) => `${e(d, 'day', 'days')} late`,
  record: (n: number) =>
    n ? `Record ${e(n, 'payment', 'payments')}` : 'Record payments',
  // smaller packages
  smallerWhat:
    'Nothing has changed yet. Open the client and confirm it there, after the money has gone back.',
  smallerTo: (from: string, to: string) =>
    `\u2068${from}\u2069 to \u2068${to}\u2069`,
  // capacity
  askSeats: {
    clients: 'How many client seats should it have?',
    trainers: 'How many coach seats should it have?',
    sales: 'How many sales seats should it have?',
  } as Record<SeatKind, string>,
  whichSeats: 'Kind of seat',
  taken: (n: number) => `${n.toLocaleString('en')} taken`,
  held: (n: number) => `${n.toLocaleString('en')} waiting to join`,
  open: (n: number) => `${n.toLocaleString('en')} free after that`,
  perDot: (n: number) => `Each dot is ${n} seats`,
  seats: {
    clients: 'Client seats',
    trainers: 'Coach seats',
    sales: 'Sales seats',
  } as Record<SeatKind, string>,
  addSeats: (n: number) => `Add ${n}`,
  fewerSeats: 'Fewer seats',
  moreSeats: 'More seats',
  raise: (n: number) => `Raise to ${n.toLocaleString('en')} seats`,
  tooFew: (n: number) => `It needs more than ${n.toLocaleString('en')} seats.`,
  // payroll
  payTotal: (m: string) => `${m} salaries`,
  basePay: 'Base',
  changes: 'Extras, deductions',
  toPay: 'To pay',
  withExtras: 'With extras or deductions',
  baseOnly: 'Base salary only',
  extra: (m: string) => `${m} extras`,
  cut: (m: string) => `${m} deductions`,
  approvePay: (n: number) =>
    n ? `Mark ${e(n, 'salary', 'salaries')} as paid` : 'Mark salaries as paid',
  sure: (n: number) =>
    n === 1 ? 'Mark this salary as paid?' : `Mark these ${n} salaries as paid?`,
  sureWhy: 'Do this after you have sent the money. It can’t be undone.',
  yes: 'Yes, mark as paid',
  payStuck: (names: string[], unset: boolean) =>
    `${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}: ${unset ? 'no salary set for this month yet.' : 'points have a value in another currency.'} Open the salary page to finish.`,
  back: 'Go back',
  // rates
  rateHead: (n: number) =>
    n === 1 ? 'One rate is missing' : `${n} rates are missing`,
  rateFor: (d: string) => `For ${d}`,
  rateWhat:
    'The payments are recorded and safe. Without the rate they can’t be counted in EGP.',
  ratePaid: 'Payments waiting',
  rateBack: 'Refunds waiting',
  rateUndone: 'Refunds and corrections waiting',
  rateAll: 'Shown in Reports',
  rateEvery: 'All transactions waiting',
  rateNo: 'Rates can’t be added in LIFTER yet.',
  // coming up
  goesOut: 'Goes out',
  canEdit: 'It can still be changed until then.',
  pickFirst: 'Select at least one first.',
  selected: (n: number) => `${n.toLocaleString('en')} selected`,
  allClear: 'Nothing needs you',
  allClearBody: 'Anything new will show up on the line.',
  // one item, in a few words
  short: (i: Item) => {
    const n = countOf(i);
    switch (i.kind) {
      case 'registration':
        return e(n, 'client to approve', 'clients to approve');
      case 'overdue':
        return e(n, 'late payment', 'late payments');
      case 'smaller':
        return e(n, 'package change due', 'package changes due');
      case 'capacity':
        return i.seats.length === 1
          ? {
              clients: 'Client seats are full',
              trainers: 'Coach seats are full',
              sales: 'Sales seats are full',
            }[i.seats[0]!.kind]
          : 'Seats are full';
      case 'payroll':
        return `${e(n, 'salary to pay', 'salaries to pay')}, ${monthOf(i.month, 'en')}`;
      case 'fx_pending':
        return e(n, 'payment without a rate', 'payments without a rate');
      default:
        return 'title' in i ? i.title || 'Scheduled release' : '';
    }
  },
  waited: (d: number) =>
    d < 1 / 24
      ? 'Just now'
      : d < 1
        ? e(Math.floor(d * 24), 'hour', 'hours')
        : e(Math.floor(d), 'day', 'days'),
  goTo: {
    registration: 'Open registrations',
    overdue: 'Open payments',
    smaller: 'Open clients',
    capacity: 'Open workspace',
    payroll: 'Open payroll',
    fx_pending: 'Open reports',
    release: 'Open release',
  } as Record<Kind, string>,
  done: (k: Kind, n: number) =>
    k === 'registration'
      ? `${e(n, 'client', 'clients')} approved`
      : k === 'overdue'
        ? `${e(n, 'payment', 'payments')} recorded`
        : k === 'payroll'
          ? `${e(n, 'salary', 'salaries')} marked as paid`
          : `Raised to ${n.toLocaleString('en')} seats`,
  missed: (ok: number, m: Missed) => {
    const who = m.more
      ? `${m.name} and ${e(m.more, 'other', 'others')}`
      : m.name;
    const why = m.reason
      ? {
          seats: ': the workspace is out of seats.',
          changed: ': something has changed. Check it and try again.',
          earlier: ': an earlier payment has to be recorded first.',
          intake: ': the intake form isn’t finished.',
          suspended: ': the workspace is suspended.',
          unsure: ': we couldn’t confirm it. It’s safe to try again.',
        }[m.reason]
      : ', and are still on the list.';
    return ok
      ? `${ok.toLocaleString('en')} went through. ${who} didn’t${why}`
      : `${who} didn’t go through${why}`;
  },
  limitKept: (r: Reason | null): string =>
    r === 'changed'
      ? 'The limit was changed somewhere else, so it stays as it is now.'
      : r === 'seats'
        ? 'Those seats are taken now, so the limit stays as it is.'
        : 'We couldn’t confirm the new limit. It’s safe to try again.',
  undo: 'Undo',
  dismiss: 'Dismiss',
  seeSeats: 'Add seats',
  loading: 'Checking what’s waiting',
  failTitle: 'We couldn’t check what’s waiting',
  failBody: 'Your registrations and payments are safe. Try again in a moment.',
  retry: 'Try again',
  find: 'Find a client',
  findClear: 'Clear',
  findNone: 'Nobody by that name is waiting',
  findFailed: 'The search didn’t get through',
  news: (n: number) => `${n.toLocaleString('en')} unopened`,
  /** What the board was narrowed to, and how many that is. */
  only: (text: string, fresh: boolean, n: number) =>
    `${text ? `Results for \u2068${text}\u2069${fresh ? ', unopened only' : ''}` : 'Only what you haven’t opened'}: ${n.toLocaleString('en')}`,
  newsNone: 'You have opened everything here',
  showAll: 'Show everything',
  rowsFail: 'The names didn’t load. The count is still right.',
  factsFail: 'The details didn’t load. Nothing has changed.',
  first: (n: number) => `first ${n.toLocaleString('en')}`,
  firstOf: (n: number, all: number) =>
    `These are the first ${n.toLocaleString('en')} of ${all.toLocaleString('en')}. The rest come up as you finish them.`,
  platform: 'LIFTER Platform',
  ticks: ['1 day', '3 days', '1 week', '2 weeks', '1 month'],
  coming: 'Coming up',
  todayAt: 'today',
  tomorrow: 'tomorrow',
  dayAt: (day: string, time: string) => `${day} at ${time}`,
  jobs: {} as Record<string, string>,
};
type Copy = typeof en;

const spaces = (n: number) => c(n, 'مساحة واحدة', 'مساحتين', 'مساحات', 'مساحة');
const day = (n: number) => c(n, 'يوم', 'يومين', 'أيام', 'يوم');
const ar: Copy = {
  title: 'الأولويات',
  toDecide: (n) =>
    c(n, 'قرار واحد مستني', 'قرارين مستنيين', 'قرارات مستنية', 'قرار مستني'),
  longest: 'أطول انتظار:',
  counted:
    'كل نوع مستني في كل مساحة بيتحسب مرة واحدة، وده نفس الرقم اللي جنب الأولويات في القايمة. الجرس بيعد كل اللي لسه ما اتفتحش، ومنه الأسعار الناقصة والتحديثات.',
  inside: {
    registration: (n, w) =>
      `${c(n, 'عميل واحد', 'عميلين', 'عملاء', 'عميل')} في ${spaces(w)}`,
    overdue: (n, w) =>
      `${c(n, 'دفعة واحدة', 'دفعتين', 'دفعات', 'دفعة')} في ${spaces(w)}`,
    smaller: (n, w) =>
      `${c(n, 'عميل واحد', 'عميلين', 'عملاء', 'عميل')} في ${spaces(w)}`,
    capacity: (n) => `${spaces(n)} من غير أماكن`,
    payroll: (n) => c(n, 'مرتب واحد', 'مرتبين', 'مرتبات', 'مرتب'),
    fx_pending: (n) =>
      `${c(n, 'دفعة واحدة', 'دفعتين', 'دفعات', 'دفعة')}. مفيش قرار مطلوب هنا.`,
    release: () => '',
  } as Copy['inside'],
  openIt: 'فتح أطول انتظار',
  place: 'مساحة',
  staleTitle: 'البيانات قديمة شوية',
  staleWhy: (at) => `آخر تحديث الساعة ${at}. الشغل هنا لسه متاح عادي.`,
  refreshing: 'جاري التحديث',
  refresh: 'تحديث',
  fresh: 'كله محدّث',
  asOf: (at) => `لحد ${at}`,
  filter: 'عرض',
  all: 'الكل',
  kinds: {
    registration: 'التسجيلات',
    overdue: 'الدفعات المتأخرة',
    smaller: 'تغيير الباقات',
    capacity: 'المساحات المليانة',
    payroll: 'المرتبات',
    fx_pending: 'أسعار ناقصة',
    release: 'جاي قريب',
  } as Copy['kinds'],
  by: 'الترتيب حسب',
  byKind: 'حسب النوع',
  byPlace: 'حسب المساحة',
  now: 'دلوقتي',
  since: (d) => `من ${d}`,
  overScale: 'من أكتر من شهر',
  full: 'مليانة دلوقتي',
  seatsShort: (u, l) => `${u.toLocaleString('en')} / ${l.toLocaleString('en')}`,
  seatsShortSr: (u, l) => `${u} من ${l} مكان محجوزين`,
  noStart: 'وقت البداية مش متسجل',
  noSeats: 'مفيش أماكن',
  moreOf: (n) => `عرض ${n.toLocaleString('en')} كمان`,
  fewer: 'عرض أقل',
  clear: {
    registration: 'مفيش حد مستني الموافقة',
    overdue: 'مفيش دفعات متأخرة',
    smaller: 'مفيش تغيير باقات جه ميعاده',
    capacity: 'كل المساحات فيها أماكن',
    payroll: 'مفيش مرتبات للدفع',
    fx_pending: 'كل الدفعات ليها سعر صرف',
    release: '',
  } as Copy['clear'],
  prev: 'اللي قبله',
  next: 'اللي بعده',
  close: 'إغلاق',
  askPaid: 'مين وصلت أول دفعة منه؟',
  waiting: (d) => `مستني من ${d}`,
  justIn: 'لسه واصل',
  fullFirst: (n) =>
    `مفيش أماكن ${n === 1 ? 'للعميل ده' : n === 2 ? 'للعميلين دول' : 'للعملاء دول'}`,
  fullWhy: (u) =>
    `الأماكن كلها محجوزة (${u.toLocaleString('en')}). الموافقة متاحة، بس أول خطط مش هتتسلّم غير لما مكان يفضى.`,
  selectAll: 'اختيار الكل',
  clearAll: 'إلغاء الاختيار',
  more: (n) => `عرض ${n.toLocaleString('en')} كمان`,
  receivedOn: 'وصلت',
  today: 'النهارده',
  yesterday: 'امبارح',
  otherDay: 'يوم تاني',
  approve: (n) =>
    n
      ? `الموافقة على ${c(n, 'عميل واحد', 'عميلين', 'عملاء', 'عميل')}`
      : 'الموافقة على العملاء',
  askLate: 'إيه اللي اتدفع من دول؟',
  owed: 'لسه متحصلش',
  picked: (m) => `اتحدد ${m}`,
  due: 'ميعادها',
  late: (d) => `متأخرة ${day(d)}`,
  record: (n) =>
    n
      ? `تسجيل ${c(n, 'دفعة واحدة', 'دفعتين', 'دفعات', 'دفعة')}`
      : 'تسجيل الدفعات',
  smallerWhat:
    'لسه مفيش حاجة اتغيرت. افتح العميل وأكّد من عنده بعد ما الفلوس ترجعله.',
  smallerTo: (from, to) => `من \u2068${from}\u2069 لـ \u2068${to}\u2069`,
  askSeats: {
    clients: 'المساحة محتاجة كام مكان للعملاء؟',
    trainers: 'المساحة محتاجة كام مكان للكوتشات؟',
    sales: 'المساحة محتاجة كام مكان للمبيعات؟',
  },
  whichSeats: 'نوع الأماكن',
  taken: (n) => `${n.toLocaleString('en')} محجوز`,
  held: (n) => `${n.toLocaleString('en')} مستني يدخل`,
  open: (n) => `${n.toLocaleString('en')} هيفضى بعدها`,
  perDot: (n) => `كل نقطة ${n} مكان`,
  seats: {
    clients: 'أماكن العملاء',
    trainers: 'أماكن الكوتشات',
    sales: 'أماكن المبيعات',
  },
  addSeats: (n) => `زيادة ${n}`,
  fewerSeats: 'أماكن أقل',
  moreSeats: 'أماكن أكتر',
  raise: (n) => `رفع الحد إلى ${n.toLocaleString('en')}`,
  tooFew: (n) => `لازم يبقوا أكتر من ${n.toLocaleString('en')}.`,
  payTotal: (m) => `مرتبات ${m}`,
  basePay: 'الأساسي',
  changes: 'حوافز وخصومات',
  toPay: 'الصافي',
  withExtras: 'فيها حوافز أو خصومات',
  baseOnly: 'المرتب الأساسي بس',
  extra: (m) => `حوافز ${m}`,
  cut: (m) => `خصومات ${m}`,
  approvePay: (n) =>
    n
      ? `سجّل ${c(n, 'مرتب واحد', 'مرتبين', 'مرتبات', 'مرتب')} مدفوع`
      : 'سجّل المرتبات مدفوعة',
  sure: (n) => `تسجّل ${c(n, 'مرتب واحد', 'مرتبين', 'مرتبات', 'مرتب')} مدفوع؟`,
  sureWhy: 'اعمل كده بعد ما تبعت الفلوس. مابترجعش.',
  yes: 'أيوه، سجّل مدفوع',
  payStuck: (names, unset) =>
    `${names.slice(0, 3).join('، ')}${names.length > 3 ? ` و${names.length - 3} كمان` : ''}: ${unset ? 'لسه من غير مرتب للشهر ده.' : 'النقط قيمتها بعملة تانية.'} كمّل من صفحة المرتبات.`,
  back: 'رجوع',
  rateHead: (n) =>
    c(
      n,
      'فيه سعر صرف واحد ناقص',
      'فيه سعرين ناقصين',
      'أسعار صرف ناقصة',
      'سعر صرف ناقص',
    ),
  rateFor: (d) => `سعر يوم ${d}`,
  rateWhat: 'الدفعات متسجلة وسليمة، بس مش ممكن تتحسب بالجنيه من غير السعر.',
  ratePaid: 'دفعات مستنية',
  rateBack: 'مبالغ راجعة مستنية',
  rateUndone: 'مبالغ راجعة وتصحيحات مستنية',
  rateAll: 'الرقم في التقارير',
  rateEvery: 'كل المعاملات المستنية',
  rateNo: 'إضافة سعر الصرف لسه مش متاحة في LIFTER.',
  goesOut: 'هينزل',
  canEdit: 'لسه ممكن يتعدّل لحد ميعاده.',
  pickFirst: 'لازم اختيار واحد على الأقل.',
  selected: (n) => `اتحدد ${n.toLocaleString('en')}`,
  allClear: 'مفيش حاجة محتاجة قرارك',
  allClearBody: 'أي حاجة جديدة هتظهر على الخط.',
  short: (i) => {
    const n = countOf(i);
    switch (i.kind) {
      case 'registration':
        return `${c(n, 'عميل واحد مستني', 'عميلين مستنيين', 'عملاء مستنيين', 'عميل مستنيين')} الموافقة`;
      case 'overdue':
        return c(
          n,
          'دفعة واحدة متأخرة',
          'دفعتين متأخرين',
          'دفعات متأخرة',
          'دفعة متأخرة',
        );
      case 'smaller':
        return c(
          n,
          'تغيير باقة واحد جه ميعاده',
          'تغييرين باقة جه ميعادهم',
          'تغييرات باقات جه ميعادها',
          'تغيير باقة جه ميعاده',
        );
      case 'capacity':
        return i.seats.length === 1
          ? {
              clients: 'أماكن العملاء خلصت',
              trainers: 'أماكن الكوتشات خلصت',
              sales: 'أماكن المبيعات خلصت',
            }[i.seats[0]!.kind]
          : 'الأماكن خلصت';
      case 'payroll':
        return `${c(n, 'مرتب واحد', 'مرتبين', 'مرتبات', 'مرتب')} للدفع، ${monthOf(i.month, 'ar-EG')}`;
      case 'fx_pending':
        return `${c(n, 'دفعة واحدة', 'دفعتين', 'دفعات', 'دفعة')} من غير سعر صرف`;
      default:
        return 'title' in i ? i.titleAr || i.title || 'تحديث ليه ميعاد' : '';
    }
  },
  waited: (d) =>
    d < 1 / 24
      ? 'دلوقتي'
      : d < 1
        ? c(Math.floor(d * 24), 'ساعة', 'ساعتين', 'ساعات', 'ساعة')
        : day(Math.floor(d)),
  goTo: {
    registration: 'صفحة التسجيلات',
    overdue: 'صفحة الدفعات',
    smaller: 'صفحة العملاء',
    capacity: 'صفحة المساحة',
    payroll: 'صفحة المرتبات',
    fx_pending: 'صفحة التقارير',
    release: 'صفحة التحديث',
  } as Copy['goTo'],
  done: (k, n) =>
    k === 'registration'
      ? `تمت الموافقة على ${c(n, 'عميل واحد', 'عميلين', 'عملاء', 'عميل')}`
      : k === 'overdue'
        ? `اتسجلت ${c(n, 'دفعة واحدة', 'دفعتين', 'دفعات', 'دفعة')}`
        : k === 'payroll'
          ? `اتسجل ${c(n, 'مرتب واحد', 'مرتبين', 'مرتبات', 'مرتب')} مدفوع`
          : `الحد بقى ${n.toLocaleString('en')}`,
  missed: (ok, m) => {
    const who = m.more
      ? `${m.name} و${m.more.toLocaleString('en')} كمان`
      : m.name;
    const why = m.reason
      ? {
          seats: ': أماكن المساحة خلصت.',
          changed: ': البيانات اتغيّرت ومحتاجة مراجعة.',
          earlier: ': فيه دفعة أقدم لازم تتسجل الأول.',
          intake: ': استمارة البداية لسه ناقصة.',
          suspended: ': المساحة موقوفة.',
          unsure: ': مقدرناش نتأكد، والتجربة تاني مفيهاش مشكلة.',
        }[m.reason]
      : '، ولسه في القايمة.';
    return ok
      ? `${c(ok, 'واحد تم', 'اتنين تموا', 'تموا', 'تموا')}، بس ${who} لأ${why}`
      : `${who} ${m.more ? 'ماتموش' : 'ماتمش'}${why}`;
  },
  limitKept: (r) =>
    r === 'changed'
      ? 'الحد اتغيّر من مكان تاني، فهيفضل زي ما هو دلوقتي.'
      : r === 'seats'
        ? 'الأماكن دي اتحجزت خلاص، فالحد هيفضل زي ما هو.'
        : 'مقدرناش نتأكد من الحد الجديد، والتجربة تاني مفيهاش مشكلة.',
  undo: 'تراجع',
  dismiss: 'إخفاء',
  seeSeats: 'زيادة الأماكن',
  loading: 'بنشوف إيه اللي مستني',
  failTitle: 'مقدرناش نعرف إيه اللي مستني',
  failBody: 'التسجيلات والدفعات سليمة. ممكن نجرب تاني بعد شوية.',
  retry: 'إعادة المحاولة',
  find: 'دوّر على عميل',
  findClear: 'مسح',
  findNone: 'مفيش حد بالاسم ده مستني',
  findFailed: 'البحث ما وصلش',
  news: (n) =>
    `${n.toLocaleString('en')} لسه ${n === 1 ? 'ماتفتحش' : 'ماتفتحوش'}`,
  only: (text, fresh, n) =>
    `${text ? `نتايج البحث عن \u2068${text}\u2069${fresh ? ' في اللي لسه ماتفتحش' : ''}` : 'اللي لسه ماتفتحش بس'}: ${n.toLocaleString('en')}`,
  newsNone: 'كل اللي هنا اتفتح',
  showAll: 'عرض الكل',
  rowsFail: 'الأسماء ماظهرتش، بس العدد مظبوط.',
  factsFail: 'التفاصيل ماظهرتش، ومفيش حاجة اتغيّرت.',
  first: (n) => `أول ${n.toLocaleString('en')}`,
  firstOf: (n, all) =>
    `دول أول ${n.toLocaleString('en')} من ${all.toLocaleString('en')}. الباقي هيظهر لما دول يخلصوا.`,
  platform: 'LIFTER Platform',
  ticks: ['يوم', '3 أيام', 'أسبوع', 'أسبوعين', 'شهر'],
  coming: 'جاي',
  todayAt: 'النهارده',
  tomorrow: 'بكرة',
  dayAt: (d, time) => `${d} الساعة ${time}`,
  jobs: {
    Coach: 'كوتش',
    'Senior coach': 'كوتش أول',
    Sales: 'مبيعات',
    'Nutrition coach': 'كوتش تغذية',
  },
};
/** The words of the Platform Owner. Other readers start from these and change what they are told differently. */
export const lineCopy = (l: Locale): Copy => (l === 'ar' ? ar : en);
export type LineCopy = Copy;
