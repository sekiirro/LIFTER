/** Words of the Workspace Studio prototypes. Arabic is written first, in everyday Egyptian; package and people names stay as they are. */
import type { Locale } from '../../../lib/design/preferences';
import type { PoPriorityKind } from '../../../lib/platform-owner/priority-types';
import type {
  Member,
  SeatKind,
  Section,
  Status,
} from '../../../lib/platform-owner/workspace-studio-model';

const tag = (l: Locale) => (l === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
const figures = new Intl.NumberFormat('en-US');
export const num = (n: number) => figures.format(n);
/* Piasters are written in full or not at all. */
const exact = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export const egp = (n: number) =>
  `${Number.isInteger(n) ? num(n) : exact.format(n)} EGP`;
/* A formatter is dear to make and cheap to use, so each kind is made once. */
const makers = new Map<string, Intl.DateTimeFormat>();
const fmt = (
  value: string | number,
  l: Locale,
  o: Intl.DateTimeFormatOptions,
) => {
  const key = l + JSON.stringify(o);
  let made = makers.get(key);
  if (!made) {
    made = new Intl.DateTimeFormat(tag(l), { timeZone: 'Africa/Cairo', ...o });
    makers.set(key, made);
  }
  return made.format(new Date(value));
};
export const day = (v: string | number, l: Locale) =>
  fmt(v, l, { day: 'numeric', month: 'long' });
/** The same day where room is short. Arabic months have no short form. */
export const brief = (v: string | number, l: Locale) =>
  fmt(v, l, { day: 'numeric', month: l === 'ar' ? 'long' : 'short' });
/** Western figures in both languages. */
export const dayNumber = (key: string) => String(Number(key.slice(8, 10)));
/** Arabic days have no short form. */
export const weekday = (v: string | number, l: Locale, short = false) =>
  fmt(v, l, { weekday: short && l === 'en' ? 'short' : 'long' });
/** The line over a client’s day, as their own app writes it. */
export const dayLine = (v: string | number, l: Locale) => {
  const line = fmt(v, l, { weekday: 'long', day: 'numeric', month: 'long' });
  return l === 'en'
    ? line.toUpperCase().replace(',', '')
    : line.replace('،', '');
};
export const fullDay = (v: string | number, l: Locale) =>
  fmt(v, l, { day: 'numeric', month: 'long', year: 'numeric' });
export const clock = (v: string | number, l: Locale) =>
  fmt(v, l, { hour: 'numeric', minute: '2-digit', hour12: true });
export const monthName = (key: string, l: Locale) =>
  fmt(`${key}-15T10:00:00Z`, l, { month: 'long' });
export const monthShort = (key: string, l: Locale) =>
  l === 'ar'
    ? monthName(key, l)
    : fmt(`${key}-15T10:00:00Z`, l, { month: 'short' });
export const monthYear = (v: string, l: Locale) =>
  fmt(v, l, { month: 'long', year: 'numeric' });

/** Arabic counts: one and two are words, 3 to 10 take the plural, everything else the singular. */
const ar =
  (one: string, two: string, few: string, many: string) => (n: number) =>
    n === 1
      ? one
      : n === 2
        ? two
        : `${num(n)} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`;
const en = (one: string, many: string) => (n: number) =>
  `${num(n)} ${n === 1 ? one : many}`;

const enCount = {
  clients: en('client', 'clients'),
  coaches: en('coach', 'coaches'),
  sales: en('salesperson', 'salespeople'),
  seats: en('seat', 'seats'),
  changes: en('change', 'changes'),
};
const arCount: typeof enCount = {
  clients: ar('عميل واحد', 'عميلين', 'عملاء', 'عميل'),
  coaches: ar('مدرب واحد', 'مدربين اتنين', 'مدربين', 'مدرب'),
  sales: ar('موظف مبيعات', 'اتنين مبيعات', 'مبيعات', 'مبيعات'),
  seats: ar('مكان واحد', 'مكانين', 'أماكن', 'مكان'),
  changes: ar('تغيير واحد', 'تغييرين', 'تغييرات', 'تغيير'),
};

const enCopy = {
  n: enCount,
  sections: {
    overview: 'Overview',
    seats: 'Seats',
    team: 'Team',
    features: 'Features',
    appearance: 'Appearance',
    documents: 'Plan books',
  } as Record<Section, string>,
  sectionsLabel: 'Workspace sections',
  back: 'Overview',
  opened: (d: string) => `Opened ${d}`,
  ownedBy: 'Owner',
  noOwner: 'No owner yet',
  suspended: 'Suspended',
  archived: 'Archived',
  suspendedNote:
    'The team and clients can’t sign in. Nothing has been deleted.',
  reactivate: 'Reactivate',
  manage: 'Manage workspace',
  menu: {
    address: 'Address',
    copy: 'Copy address',
    copied: 'Copied',
    suspend: 'Suspend',
    suspendBody: 'Nobody can sign in until you reactivate it. Data stays.',
    archive: 'Archive',
    archiveBody: 'Leaves the workspace lists and keeps running.',
  },
  ask: {
    suspend: (name: string) => `Suspend ${name}?`,
    archive: (name: string) => `Archive ${name}?`,
    cancel: 'Cancel',
  },
  status: {
    pending: 'To approve',
    awaiting: 'Not started',
    active: 'Active',
    ending: 'Ending soon',
    frozen: 'Frozen',
    expired: 'Expired',
    other: 'No subscription',
  } as Record<Status, string>,
  statusWhy: {
    pending: 'Signed up and waiting for you to let them in.',
    awaiting:
      'Approved, but the subscription hasn’t started. No seat taken yet.',
    active: 'Training now, with more than 14 days left.',
    ending: 'The subscription ends within 14 days.',
    frozen: 'Paused. The end date moves with the pause.',
    expired: 'The subscription is over. The account still takes a seat.',
    other: 'Has an account and no subscription.',
  } as Record<Status, string>,
  activeAll: 'Training now.',
  newNow: (n: number) =>
    n
      ? `${num(n)} new ${n === 1 ? 'client' : 'clients'}`
      : 'No new clients yet',
  free: 'Free seats',
  freeWhy: 'Seats nobody is using yet.',
  noCoach: 'No coach',
  noCoachWhy: 'Approved clients nobody is following.',
  moreCoaches: (n: number) => `${n} more coaches`,
  lens: 'Arrange by',
  lenses: { status: 'Subscription', coach: 'Coach' },
  room: {
    free: (n: number) =>
      n ? `${enCount.seats(n)} free` : 'every seat is taken',
    open: 'no seat limit',
    key: 'Each dot is one client.',
    keyMany: (n: number) => `Each dot is ${n} clients.`,
    keyFree: 'Hollow dots are free seats.',
    held: (n: number) =>
      `${enCount.clients(n)} with an expired subscription still ${n === 1 ? 'takes a seat' : 'take a seat'}.`,
    hint: 'Pick a group to see who is in it',
    label: 'Clients in this workspace',
  },
  waiting: 'Waiting on you',
  nothing: 'Nothing needs you here',
  nothingBody: 'New sign-ups, late payments and full seats will show up here.',
  ask1: {
    registration: (n: number) =>
      `${num(n)} ${n === 1 ? 'registration' : 'registrations'} to approve`,
    overdue: (n: number) =>
      `${num(n)} ${n === 1 ? 'payment is' : 'payments are'} overdue`,
    smaller: (n: number) =>
      `${num(n)} ${n === 1 ? 'package change' : 'package changes'} due`,
    capacity: () => 'Seats are full',
    payroll: (n: number) =>
      `${num(n)} ${n === 1 ? 'salary' : 'salaries'} to approve`,
    release: () => 'Scheduled release',
    fx_pending: (n: number) =>
      `${num(n)} ${n === 1 ? 'payment has' : 'payments have'} no exchange rate`,
  } as Record<PoPriorityKind, (n: number) => string>,
  full: {
    clients: (n: number) => `All ${num(n)} client seats are taken`,
    trainers: (n: number) => `All ${num(n)} coach seats are taken`,
    sales: (n: number) => `All ${num(n)} sales seats are taken`,
  } as Record<SeatKind, (n: number) => string>,
  verb: {
    registration: 'Review',
    overdue: 'Open',
    smaller: 'Open',
    capacity: 'Add seats',
    payroll: 'Open',
    release: 'Open',
    fx_pending: 'Open',
  } as Record<PoPriorityKind, string>,
  /** Whole hours since it began waiting. */
  waited: (kind: PoPriorityKind, hours: number) => {
    const days = Math.floor(hours / 24);
    if (kind === 'overdue')
      return days
        ? `oldest ${num(days)} ${days === 1 ? 'day' : 'days'} late`
        : 'due today';
    return !hours
      ? 'just now'
      : days
        ? `for ${num(days)} ${days === 1 ? 'day' : 'days'}`
        : `for ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  },
  who: 'People in this group',
  openThese: (n: number) => `Open ${enCount.clients(n)}`,
  assign: 'Assign coaches',
  close: 'Close',
  byCoach: 'Who follows them',
  byStatus: 'Their subscriptions',
  month: {
    title: (m: string) => `${m} so far`,
    joined: 'New clients',
    collected: 'Collected',
    same: (m: string) => `by this day in ${m}`,
    was: (v: string, d: string) => `${v} by ${d}`,
    whole: (v: string, m: string) => `${v} in ${m}`,
    first: 'First month here',
    apart: 'Not included, no exchange rate yet',
    apartN: (p: number, r: number | null) =>
      r === null
        ? `${num(p)} ${p === 1 ? 'payment' : 'payments'}`
        : `${num(p)} ${p === 1 ? 'payment needs' : 'payments need'} ${r === 1 ? '1 rate' : `${num(r)} rates`}`,
    rates: 'Open reports',
    open: 'Finance',
    before: 'Before this workspace opened',
    failed: 'Collections didn’t load',
    nothing: 'No clients or payments yet',
  },
  changes: {
    title: 'What changed',
    in: (m: string) => `Changed in ${m}`,
    none: (m: string) => `No settings or team changes in ${m}.`,
    all: 'See all changes',
    less: 'Show fewer',
    by: 'by',
    opened: 'Workspace opened',
    seats: {
      clients: 'Client seats',
      trainers: 'Coach seats',
      sales: 'Sales seats',
    } as Record<SeatKind, string>,
    fromTo: (a: string, b: string) => `${a} to ${b}`,
    unlimited: 'no limit',
    on: 'turned on',
    off: 'turned off',
    look: 'New look published',
    joined: 'joined as',
    suspended: 'Workspace suspended',
  },
  roles: {
    workspace_owner: 'Owner',
    trainer: 'Coach',
    sales: 'Sales',
  } as Record<Member['role'], string>,
  groups: {
    workspace_owner: 'Owners',
    trainer: 'Coaches',
    sales: 'Sales',
  } as Record<Member['role'], string>,
  since: (d: string) => `since ${d}`,
  follows: (n: number) => (n ? enCount.clients(n) : 'No clients yet'),
  addPerson: 'Add someone',
  emptyGroup: {
    workspace_owner: 'Nobody runs this workspace yet.',
    trainer: 'No coaches yet. Clients can’t be assigned until one joins.',
    sales: 'No sales staff yet.',
  } as Record<Member['role'], string>,
  seats: {
    clients: 'Clients',
    trainers: 'Coaches',
    sales: 'Sales',
  } as Record<SeatKind, string>,
  seat: {
    of: (u: number, l: number) => `${num(u)} of ${num(l)}`,
    free: (n: number) => `${num(n)} free`,
    full: 'Full',
    used: (n: number) => `${num(n)} in use`,
    unlimited: 'No limit',
    limit: 'Seat limit',
    less: 'One seat fewer',
    more: 'One seat more',
    over: (n: number) =>
      `${num(n)} over the new limit. Before saving, you’ll choose which expired client accounts to delete.`,
    overStaff: (n: number) =>
      `${num(n)} over the new limit. Nobody is removed, and nobody new can join.`,
    lead: 'How many people can join. A limit never removes the team.',
  },
  feature: {
    allOn: 'All on',
    off: (n: number) => `${n} off`,
    onOf: (a: number, b: number) => `${a} of ${b} on`,
    lead: 'Turning something off hides it here. Nothing is deleted.',
    groups: {
      sales: 'Sales',
      money: 'Money',
      coaching: 'Coaching',
      client: 'Client portal',
    },
    also: 'Also turns off',
    needs: 'Also turns on',
  },
  look: {
    default: 'LIFTER default',
    custom: 'Own colours',
    lead: 'What clients of this workspace see. Your own portal never changes.',
    theme: 'Theme studio',
    themeBody: 'Colours, logo and banner',
    login: 'Sign-in page',
    loginBody: 'What clients see before they sign in',
    colour: 'Brand colour',
    published: (d: string) => `Published ${d}`,
    never: 'Nothing published yet',
    signIn: 'Sign in',
    email: 'Email',
    password: 'Password',
  },
  save: 'Save',
  saving: 'Saving',
  undo: 'Undo',
  unsaved: (n: number) =>
    enCount.changes(n).replace('change', 'unsaved change'),
  saved: 'Saved',
  year: {
    title: '2026',
    label: 'New clients and collections, month by month',
    joined: 'New clients',
    collected: 'Collected',
    now: 'so far',
    vs: (v: string, m: string) => `${v} in ${m}`,
    today: 'Right now',
    prev: 'Previous month',
    next: 'Next month',
    back: 'Back to today',
    clients: 'Clients today',
    pick: 'Pick a month',
  },
  start: {
    title: 'Get it ready',
    body: 'Four things before the first client signs up.',
    owner: 'Give it an owner',
    coach: 'Add a coach',
    look: 'Publish its look',
    link: 'Create a registration link',
    done: 'Done',
    n: (a: number, b: number) => `${a} of ${b} done`,
  },
  stale: (t: string) => `Numbers from ${t}. The refresh didn’t work.`,
  refresh: 'Refresh',
  retry: 'Try again',
  failed: 'This workspace didn’t load',
  failedBody: 'Nothing has changed. Check the connection and try again.',
  loading: 'Loading the workspace',
  sample: 'Prototype with sample data',
  goes: 'In the prototype this link stops here.',
};
export type StudioCopy = typeof enCopy;

const arCopy: StudioCopy = {
  n: arCount,
  sections: {
    overview: 'نظرة عامة',
    seats: 'الأماكن',
    team: 'الفريق',
    features: 'المزايا',
    appearance: 'الشكل',
    documents: 'كتب الخطط',
  },
  sectionsLabel: 'أقسام مساحة العمل',
  back: 'نظرة عامة',
  opened: (d) => `مفتوحة من ${d}`,
  ownedBy: 'المسؤول',
  noOwner: 'لسه من غير مسؤول',
  suspended: 'موقوفة',
  archived: 'مؤرشفة',
  suspendedNote: 'الفريق والعملاء مش هيعرفوا يدخلوا. مفيش حاجة اتمسحت.',
  reactivate: 'إعادة التشغيل',
  manage: 'إدارة مساحة العمل',
  menu: {
    address: 'العنوان',
    copy: 'نسخ العنوان',
    copied: 'اتنسخ',
    suspend: 'إيقاف',
    suspendBody: 'محدش هيعرف يدخل لحد إعادة التشغيل. البيانات زي ما هي.',
    archive: 'أرشفة',
    archiveBody: 'بتختفي من القوايم وتفضل شغّالة.',
  },
  ask: {
    suspend: (name) => `إيقاف ${name}؟`,
    archive: (name) => `أرشفة ${name}؟`,
    cancel: 'إلغاء',
  },
  status: {
    pending: 'مستني موافقة',
    awaiting: 'لسه مابدأش',
    active: 'شغّال',
    ending: 'بيخلص قريب',
    frozen: 'متجمّد',
    expired: 'خلص',
    other: 'من غير اشتراك',
  },
  statusWhy: {
    pending: 'سجّلوا ومستنيين الموافقة على دخولهم.',
    awaiting: 'اتوافق عليهم، والاشتراك لسه مابدأش. لسه مش واخدين مكان.',
    active: 'الاشتراك شغّال، وفاضل فيه أكتر من 14 يوم.',
    ending: 'اشتراكهم بيخلص خلال 14 يوم.',
    frozen: 'اشتراكهم واقف مؤقتًا، وتاريخ النهاية بيتمدّ معاه.',
    expired: 'اشتراكهم خلص، وحسابهم لسه واخد مكان.',
    other: 'ليهم حساب ومفيش اشتراك.',
  },
  activeAll: 'بيتمرّنوا دلوقتي.',
  newNow: (n) =>
    n
      ? ar('عميل جديد', 'عميلين جداد', 'عملاء جداد', 'عميل جديد')(n)
      : 'لسه مفيش جداد',
  free: 'أماكن فاضية',
  freeWhy: 'أماكن لسه محدش واخدها.',
  noCoach: 'من غير مدرب',
  noCoachWhy: 'عملاء اتوافق عليهم ومحدش متابعهم.',
  moreCoaches: (n) => `${n} مدرب كمان`,
  lens: 'الترتيب حسب',
  lenses: { status: 'الاشتراك', coach: 'المدرب' },
  room: {
    free: (n) => (n ? `فاضل ${arCount.seats(n)}` : 'كل الأماكن محجوزة'),
    open: 'من غير حد للأماكن',
    key: 'كل نقطة عميل.',
    keyMany: (n) => `كل نقطة ${arCount.clients(n)}.`,
    keyFree: 'النقط المفرّغة أماكن فاضية.',
    held: (n) =>
      n === 1
        ? 'عميل واحد اشتراكه خلص ولسه واخد مكان.'
        : `${arCount.clients(n)} اشتراكهم خلص ولسه واخدين أماكن.`,
    hint: 'اختيار أي مجموعة بيوضّح مين فيها',
    label: 'عملاء مساحة العمل',
  },
  waiting: 'مستني قرارك',
  nothing: 'مفيش حاجة مستنية هنا',
  nothingBody:
    'التسجيلات الجديدة والدفعات المتأخرة والأماكن اللي تكمل هتظهر هنا.',
  ask1: {
    registration: (n) =>
      n === 1
        ? 'تسجيل مستني موافقة'
        : n === 2
          ? 'تسجيلين مستنيين موافقة'
          : `${num(n)} ${n % 100 >= 3 && n % 100 <= 10 ? 'تسجيلات مستنية' : 'تسجيل مستني'} موافقة`,
    overdue: (n) =>
      n === 1
        ? 'دفعة متأخرة'
        : n === 2
          ? 'دفعتين متأخرين'
          : `${num(n)} ${n % 100 >= 3 && n % 100 <= 10 ? 'دفعات' : 'دفعة'} متأخرة`,
    smaller: (n) =>
      `${ar('تغيير باقة واحد', 'تغييرين باقة', 'تغييرات باقات', 'تغيير باقة')(n)} جه ميعاده`,
    capacity: () => 'الأماكن كاملة',
    payroll: (n) =>
      `${ar('مرتب واحد', 'مرتبين', 'مرتبات', 'مرتب')(n)} للاعتماد`,
    release: () => 'تحديث متجدول',
    fx_pending: (n) =>
      n === 1
        ? 'دفعة من غير سعر صرف'
        : n === 2
          ? 'دفعتين من غير سعر صرف'
          : `${num(n)} ${n % 100 >= 3 && n % 100 <= 10 ? 'دفعات' : 'دفعة'} من غير سعر صرف`,
  },
  full: {
    clients: (n) => `أماكن العملاء كلها محجوزة (${num(n)})`,
    trainers: (n) => `أماكن المدربين كلها محجوزة (${num(n)})`,
    sales: (n) => `أماكن المبيعات كلها محجوزة (${num(n)})`,
  },
  verb: {
    registration: 'مراجعة',
    overdue: 'فتح',
    smaller: 'فتح',
    capacity: 'زيادة الأماكن',
    payroll: 'فتح',
    release: 'فتح',
    fx_pending: 'فتح',
  },
  waited: (kind, hours) => {
    const days = Math.floor(hours / 24);
    const say = ar('يوم', 'يومين', 'أيام', 'يوم');
    if (kind === 'overdue')
      return days ? `أقدمهم متأخر ${say(days)}` : 'ميعادها النهارده';
    return !hours
      ? 'دلوقتي حالًا'
      : days
        ? `من ${say(days)}`
        : `من ${ar('ساعة', 'ساعتين', 'ساعات', 'ساعة')(hours)}`;
  },
  who: 'مين في المجموعة',
  openThese: (n) => `فتح ${arCount.clients(n)}`,
  assign: 'توزيع على المدربين',
  close: 'إغلاق',
  byCoach: 'مين متابعهم',
  byStatus: 'اشتراكاتهم',
  month: {
    title: (m) => `${m} لحد دلوقتي`,
    joined: 'عملاء جداد',
    collected: 'التحصيل',
    same: (m) => `لحد نفس اليوم في ${m}`,
    was: (v, d) => `\u2066${v}\u2069 لحد ${d}`,
    whole: (v, m) => `\u2066${v}\u2069 في ${m}`,
    first: 'أول شهر هنا',
    apart: 'مش محسوبين، لسه من غير سعر صرف',
    apartN: (p, r) =>
      `${ar('دفعة', 'دفعتين', 'دفعات', 'دفعة')(p)}${r === null ? '' : ` محتاجة ${ar('سعر واحد', 'سعرين', 'أسعار', 'سعر')(r)}`}`,
    rates: 'فتح التقارير',
    open: 'الفلوس',
    before: 'قبل ما المساحة تتفتح',
    failed: 'التحصيل ماتحمّلش',
    nothing: 'لسه مفيش عملاء ولا دفعات',
  },
  changes: {
    title: 'إيه اللي اتغيّر',
    in: (m) => `اتغيّر في ${m}`,
    none: (m) => `مفيش تغييرات في الإعدادات أو الفريق في ${m}.`,
    all: 'كل التغييرات',
    less: 'عرض أقل',
    by: 'بواسطة',
    opened: 'المساحة اتفتحت',
    seats: {
      clients: 'أماكن العملاء',
      trainers: 'أماكن المدربين',
      sales: 'أماكن المبيعات',
    },
    fromTo: (a, b) => `من ${a} لـ ${b}`,
    unlimited: 'من غير حد',
    on: 'اشتغلت',
    off: 'اتقفلت',
    look: 'شكل جديد اتنشر',
    joined: 'في الفريق:',
    suspended: 'المساحة اتوقفت',
  },
  roles: { workspace_owner: 'مسؤول', trainer: 'مدرب', sales: 'مبيعات' },
  groups: {
    workspace_owner: 'المسؤولين',
    trainer: 'المدربين',
    sales: 'المبيعات',
  },
  since: (d) => `من ${d}`,
  follows: (n) => (n ? arCount.clients(n) : 'لسه من غير عملاء'),
  addPerson: 'إضافة للفريق',
  emptyGroup: {
    workspace_owner: 'لسه محدش مسؤول عن المساحة.',
    trainer: 'لسه مفيش مدربين. توزيع العملاء هيبدأ مع أول مدرب.',
    sales: 'لسه مفيش مبيعات.',
  },
  seats: { clients: 'العملاء', trainers: 'المدربين', sales: 'المبيعات' },
  seat: {
    of: (u, l) => `${num(u)} من ${num(l)}`,
    free: (n) => `فاضل ${num(n)}`,
    full: 'كامل',
    used: (n) => `${num(n)} موجودين`,
    unlimited: 'من غير حد',
    limit: 'حد الأماكن',
    less: 'مكان أقل',
    more: 'مكان زيادة',
    over: (n) =>
      `${num(n)} فوق الحد الجديد. قبل الحفظ هيظهر اختيار حسابات العملاء المنتهية اللي هتتمسح.`,
    overStaff: (n) =>
      `${num(n)} فوق الحد الجديد. محدش هيتشال، ومحدش جديد هيقدر ينضم.`,
    lead: 'كام حد يقدر ينضم. الحد عمره ما بيشيل حد من الفريق.',
  },
  feature: {
    allOn: 'كلها شغّالة',
    off: (n) =>
      n === 1 ? 'واحدة مقفولة' : n === 2 ? 'اتنين مقفولين' : `${num(n)} مقفولة`,
    onOf: (a, b) => `${a} من ${b} شغّالة`,
    lead: 'القفل بيخفي الميزة هنا بس، ومفيش حاجة بتتمسح.',
    groups: {
      sales: 'المبيعات',
      money: 'الفلوس',
      coaching: 'التدريب',
      client: 'بوابة العميل',
    },
    also: 'هيتقفل معاها',
    needs: 'هيشتغل معاها',
  },
  look: {
    default: 'شكل LIFTER',
    custom: 'ألوان خاصة',
    lead: 'اللي عملاء المساحة بيشوفوه. بوابتك مش بتتغيّر.',
    theme: 'استوديو الثيمات',
    themeBody: 'الألوان واللوجو والبانر',
    login: 'صفحة الدخول',
    loginBody: 'اللي بيظهر للعملاء قبل الدخول',
    colour: 'لون البراند',
    published: (d) => `اتنشر ${d}`,
    never: 'لسه مفيش حاجة اتنشرت',
    signIn: 'دخول',
    email: 'الإيميل',
    password: 'كلمة السر',
  },
  save: 'حفظ',
  saving: 'جاري الحفظ',
  undo: 'تراجع',
  unsaved: (n) => `${arCount.changes(n)} من غير حفظ`,
  saved: 'اتحفظ',
  year: {
    title: '2026',
    label: 'العملاء الجداد والتحصيل شهر بشهر',
    joined: 'عملاء جداد',
    collected: 'التحصيل',
    now: 'لحد دلوقتي',
    vs: (v, m) => `\u2066${v}\u2069 في ${m}`,
    today: 'دلوقتي',
    prev: 'الشهر اللي قبله',
    next: 'الشهر اللي بعده',
    back: 'رجوع للنهارده',
    clients: 'العملاء النهارده',
    pick: 'اختيار شهر',
  },
  start: {
    title: 'تجهيز المساحة',
    body: 'أربع حاجات قبل أول عميل.',
    owner: 'اختيار مسؤول',
    coach: 'إضافة مدرب',
    look: 'نشر الشكل',
    link: 'عمل لينك تسجيل',
    done: 'تم',
    n: (a, b) => `تم ${a} من ${b}`,
  },
  stale: (t) => `الأرقام من الساعة ${t}. التحديث ماتمّش.`,
  refresh: 'تحديث',
  retry: 'محاولة تانية',
  failed: 'مساحة العمل ماتحمّلتش',
  failedBody: 'مفيش حاجة اتغيّرت. مراجعة الاتصال والمحاولة تاني.',
  loading: 'مساحة العمل بتتحمّل',
  sample: 'نموذج ببيانات تجريبية',
  goes: 'اللينك ده بيقف هنا في النموذج.',
};
export const studioCopy = (l: Locale): StudioCopy =>
  l === 'ar' ? arCopy : enCopy;
