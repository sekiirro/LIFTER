/** Words of the gym's first page. Tasks wait, people are named. Egyptian Arabic first; Western digits; nobody's gender is guessed. */
import type { Locale } from '../../../lib/design/preferences';
import type { Kind, Part } from '../day/model';

const f = (n: number) => new Intl.NumberFormat('en').format(n);
const ar = (n: number, one: string, two: string, few: string, many: string) =>
  n === 1
    ? one
    : n === 2
      ? two
      : `${f(n)} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`;
const en = (n: number, one: string, many: string) =>
  `${f(n)} ${n === 1 ? one : many}`;
const days = (n: number) => ar(n, 'يوم', 'يومين', 'أيام', 'يوم');
const enDays = (n: number) => en(n, 'day', 'days');
const nth = (d: number) => {
  const end = [, 'st', 'nd', 'rd'][d % 10];
  return `${d}${end && ![11, 12, 13].includes(d) ? end : 'th'}`;
};
/** Keeps a foreign word or number whole inside a sentence. */
const iso = (x: string) => `\u2068${x}\u2069`;
const AR_KIND: Record<Kind, string> = {
  approval: 'تسجيل',
  payment: 'دفعة',
  checkin: 'متابعة',
  plan: 'خطة',
  swap: 'تغيير أكل',
};
const EN_KIND: Record<Kind, string> = {
  approval: 'Registration',
  payment: 'Payment',
  checkin: 'Check-in',
  plan: 'Plan',
  swap: 'Food swap',
};

const AR = {
  home: 'الرئيسية',
  refresh: 'حدّث',
  /* the two figures */
  yours: 'مطلوب منك',
  team: 'عند المدربين',
  regsN: (n: number) => ar(n, 'تسجيل واحد', 'تسجيلين', 'تسجيلات', 'تسجيل'),
  paysN: (n: number) => ar(n, 'دفعة واحدة', 'دفعتين', 'دفعات', 'دفعة'),
  worksN: (n: number) => ar(n, 'متابعة واحدة', 'متابعتين', 'متابعات', 'متابعة'),
  late: (part: Part) =>
    ({
      approvals: 'التسجيلات لسه ماوصلتش',
      payments: 'الدفعات لسه ماوصلتش',
      coaches: 'شغل المدربين لسه ماوصلش',
      month: 'فلوس الشهر لسه ماوصلتش',
      clients: 'العملاء لسه ماوصلوش',
    })[part],
  nothing: 'مفيش حاجة مستنية',
  worst: (d: number, who: string) =>
    d ? `الأقدم عند ${iso(who)}، ${days(d)}` : 'كلها من النهارده',
  goYours: 'روح للي مطلوب منك',
  goTeam: 'روح لشغل المدربين',
  unknown: 'العدد لسه ماوصلش',
  /* what waits */
  regs: 'طلبات التسجيل',
  pays: 'الدفعات',
  works: 'متابعات مستنياك',
  many: 'وافق عليهم مع بعض',
  approve: 'وافق',
  record: 'سجّل',
  shut: 'اقفل',
  days,
  today: 'النهارده',
  yesterday: 'امبارح',
  kind: (k: Kind) => AR_KIND[k],
  since: (d: number) => (d ? `طلب من ${days(d)}` : 'طلب جديد النهارده'),
  part: (a: number, b: number) => `الدفعة ${a} من ${b}`,
  onePay: 'دفعة واحدة',
  lateBy: (d: number) => `متأخرة ${days(d)}`,
  dueToday: 'ميعادها النهارده',
  waits: (k: Kind, d: number) =>
    `${AR_KIND[k]} ${d ? `من ${days(d)}` : 'من النهارده'}`,
  moreLate: (n: number, late: number) =>
    `و${f(n)} كمان${late ? `، منهم ${ar(late, 'دفعة متأخرة', 'دفعتين متأخرين', 'دفعات متأخرة', 'دفعة متأخرة')}` : ''}`,
  restIn: (n: number) => `افتح الـ ${f(n)} كلهم`,
  /* one of them, open */
  pack: 'الباقة',
  asked: 'تاريخ التسجيل',
  due: 'ميعادها',
  when: 'استلمت الدفعة إمتى؟',
  whenReg: 'استلمت أول دفعة إمتى؟',
  other: 'يوم تاني',
  pickReg: 'اختار اليوم عشان توافق',
  pickPay: 'اختار اليوم عشان تسجّل',
  shortReg: 'اضغط مطوّل ووافق',
  shortPay: 'اضغط مطوّل وسجّل الدفعة',
  holdReg: (d: string) => `اضغط مطوّل ووافق، وصلت ${d}`,
  holdPay: (d: string) => `اضغط مطوّل وسجّلها، وصلت ${d}`,
  twiceReg: 'وافق',
  twicePay: 'سجّل الدفعة',
  holding: 'خليك ضاغط…',
  againReg: 'اضغط تاني عشان توافق',
  againPay: 'اضغط تاني عشان تسجّل',
  doingReg: 'بنوافق…',
  doingPay: 'بنسجّل…',
  doneReg: 'اتوافق عليه',
  donePay: 'اتسجّلت',
  pays3: {
    armed: 'لسه ماتسجّلش حاجة. اضغط مرة كمان عشان تسجّل.',
    twice: 'ماتسجّلش حاجة. اضغط مرتين عشان تسجّل.',
    hold: 'ماتسجّلش حاجة. خليك ضاغط لحد ما الزرار يتملي.',
  },
  wholeReg: 'افتح طلب التسجيل كله',
  wholePay: 'افتح سجل الدفع كله',
  gotReg: 'اتوافق على {name}',
  gotPay: 'اتسجّلت دفعة {name}',
  arrived: (sum: string, d: string) => `${sum} وصلت ${d}`,
  arrivedOn: (d: string) => `الدفعة وصلت ${d}`,
  wasReg: 'كان متوافق عليه من قبل كده، ومفيش حاجة اتكررت',
  wasPay: 'كانت متسجّلة من قبل كده، ومتحسبتش تاني',
  trouble: {
    changed: 'البيانات اتغيّرت بعد ما الصفحة اتفتحت، وماتسجّلش حاجة.',
    denied: 'حسابك مش مسموح له بالخطوة دي دلوقتي. ماتسجّلش حاجة.',
    full: 'الجيم وصل لأقصى عدد عملاء. ماتسجّلش حاجة.',
    open: 'فيه بيانات ناقصة في الطلب. افتحه وكمّلها الأول. ماتسجّلش حاجة.',
    lost: 'النت قطع قبل ما الرد يوصل. ممكن تكون اتسجّلت.',
  },
  changedNow: (was: string, now: string) => `المبلغ بقى ${now} بدل ${was}.`,
  look: 'هات آخر بيانات',
  looking: 'بنجيبها…',
  lostHint: 'اتأكد الأول. مش هتتسجّل مرتين.',
  check: 'اتأكد اتسجّلت ولا لأ',
  checking: 'بنتأكد…',
  /* several at once */
  manyTitle: 'وافق على كذا تسجيل مع بعض',
  manyBody: 'اختار يوم وصول كل دفعة. اللي من غير يوم هيفضل مستني.',
  manyDay: 'الدفعات وصلت إمتى؟',
  sameDay: 'كلهم نفس اليوم',
  pickDay: 'اختار اليوم',
  leaveOut: (who: string) => `سيب ${iso(who)} مستني`,
  picked: (n: number, of: number) => `هتوافق على ${f(n)} من ${f(of)}`,
  nonePicked: 'لسه مااخترتش حد',
  sending: (n: number) =>
    `بنوافق على ${ar(n, 'تسجيل واحد', 'تسجيلين', 'تسجيلات', 'تسجيل')}`,
  sumIn: 'إجمالي الدفعات اللي اتسجّلت',
  unheard: (n: number) =>
    n === 1 ? 'واحد لسه ماجاش رد عليه' : `${f(n)} لسه ماجاش رد عليهم`,
  ended: (n: number, of: number) => `${f(n)} من ${f(of)} اتوافق عليهم`,
  checkMany: (n: number) =>
    n === 1 ? 'اتأكد من اللي ماردش' : `اتأكد من ${f(n)} ماردّوش`,
  holdMany: (n: number) =>
    `اضغط مطوّل ووافق على ${ar(n, 'تسجيل واحد', 'تسجيلين', 'تسجيلات', 'تسجيل')}`,
  twiceMany: (n: number) =>
    `وافق على ${ar(n, 'تسجيل واحد', 'تسجيلين', 'تسجيلات', 'تسجيل')}`,
  gotMany: (n: number) =>
    `اتوافق على ${ar(n, 'تسجيل واحد', 'تسجيلين', 'تسجيلات', 'تسجيل')}`,
  lostOne: 'الرد ماوصلش. اتأكد الأول، ومش هتتسجّل مرتين.',
  close: 'اقفل',
  finish: 'تمام',
  /* the month */
  keeps: 'نصيب الجيم قبل المصاريف',
  period: (d: number, m: string) =>
    d > 1 ? `من 1 لـ ${d} ${m}` : `يوم 1 ${m}`,
  collected: (m: string) => `تحصيلات ${m} بعد الاستردادات`,
  collectedShort: (m: string) => `تحصيلات ${m}`,
  lifter: 'نصيب \u2066LIFTER\u2069',
  above: (p: number, m: string) => `لحد النهارده أعلى بـ${p}% من ${m} كله`,
  below: (p: number, m: string) => `لحد النهارده أقل بـ${p}% من ${m} كله`,
  level: (m: string) => `لحد النهارده قد ${m} كله`,
  noBefore: 'أول شهر فيه تحصيلات',
  zeroBefore: (m: string) => `${m} ماكانش فيه تحصيلات`,
  total: (m: string) => `إجمالي ${m}`,
  upTo: (m: string, d: number) => `${m} لحد يوم ${d}`,
  readTo: (d: number) => `التحصيلات لحد يوم ${d}`,
  crossed: (d: string, m: string) =>
    `يوم ${d}، تحصيلات الشهر تخطّت إجمالي ${m}`,
  crossedShort: (d: number, m: string) => `تخطّت إجمالي ${m} يوم ${d}`,
  refunds: (x: string) => `استردادات ${x} مخصومة من التحصيلات`,
  unrated: (x: string) => `${x} مستنية سعر التحويل، ومش داخلة في الأرقام`,
  noDays: 'تفاصيل الأيام لسه ماوصلتش',
  behind: 'آخر حاجة سجّلتها لسه ماتحسبتش هنا. حدّث الصفحة.',
  moneyGo: 'افتح الفلوس',
  reader: 'تحصيلات الشهر يوم بيوم',
  /* the team */
  longest: 'أطول انتظار',
  things: (n: number) =>
    ar(n, 'حاجة واحدة مستنية', 'حاجتين مستنيين', 'حاجات مستنية', 'حاجة مستنية'),
  oldestIs: (d: number) => (d ? `أقدمها من ${days(d)}` : 'كلها من النهارده'),
  allOf: (who: string) => `كل عملاء ${iso(who)}`,
  open: (name: string) => `اعرض شغل ${iso(name)}`,
  workOf: (name: string) => `أقدم شغل عند ${iso(name)}`,
  restTeam: (n: number) => `و${ar(n, 'مدرب', 'مدربين', 'مدربين', 'مدرب')} كمان`,
  unled: (n: number) =>
    `${ar(n, 'عميل واحد', 'عميلين', 'عملاء', 'عميل')} من غير مدرب`,
  give: (n: number): string => (n === 1 ? 'حدّد له مدرب' : 'حدّد لهم مدرب'),
  clear: 'مفيش حاجة مستنية',
  clearBody: 'كل المتابعات والخطط متردّ عليها.',
  /* endings */
  week: 'اشتراكات قربت تخلص',
  weekSub: 'خلال 7 أيام',
  subs: (n: number) =>
    n
      ? ar(n, 'اشتراك واحد', 'اشتراكين', 'اشتراكات', 'اشتراك')
      : 'مفيش اشتراكات',
  left: (d: number) =>
    d === 0
      ? 'بيخلص النهارده'
      : d === 1
        ? 'بيخلص بكرة'
        : `بيخلص بعد ${days(d)}`,
  hot: 'آخر 72 ساعة',
  moreThatDay: (n: number) =>
    `و${ar(n, 'واحد', 'اتنين', '', '').trim() || f(n)} كمان في نفس اليوم`,
  allEnds: (n: number) =>
    n === 1 ? 'افتحه في العملاء' : `افتح الـ ${f(n)} كلهم`,
  noEnds: 'مفيش اشتراكات بتخلص خلال 7 أيام',
  nextEnd: 'أقرب اشتراك بيخلص',
  /* packages */
  packs: 'العملاء حسب الباقة',
  clients: (n: number) => ar(n, 'عميل واحد', 'عميلين', 'عملاء', 'عميل'),
  share: (p: string) => `${p}% من عملاء الجيم`,
  openThem: (n: number) =>
    n === 1
      ? 'افتح العميل'
      : n === 2
        ? 'افتح العميلين'
        : `افتح الـ ${f(n)} ${n % 100 >= 3 && n % 100 <= 10 ? 'عملاء' : 'عميل'}`,
  packsGo: 'افتح الباقات',
  others: (n: number): string => (n === 1 ? 'باقة تانية' : 'باقات تانية'),
  tomorrow: 'بكرة',
  noPacks: 'لسه مفيش عملاء على باقات',
  /* quiet, first, broken */
  calm: 'مفيش حاجة مطلوبة منك',
  calmBody: 'أول ما حد يسجّل أو ميعاد دفعة يجي، هيظهر هنا.',
  hello: 'الجيم جاهز لأول عميل',
  helloBody: 'ابعت رابط تسجيل. أول حد يسجّل هيظهر هنا مستني موافقتك.',
  helloGo: 'اعمل رابط تسجيل',
  helloAdd: 'ضيف عميل دفع فعلاً',
  helloSteps: ['بيسجّل من الرابط', 'بتوافق لما دفعته توصل', 'مدربه بيبدأ معاه'],
  dead: 'الصفحة ماتحمّلتش',
  deadBody: 'مفيش حاجة اتغيّرت في الجيم. اتأكد من النت وجرّب تاني.',
  again: 'جرّب تاني',
  trying: 'بنجرّب…',
  part2: (parts: string) => `${parts} ماتحمّلتش. الباقي على الصفحة مظبوط.`,
  partNames: {
    approvals: 'طلبات التسجيل',
    payments: 'الدفعات',
    coaches: 'شغل المدربين',
    month: 'فلوس الشهر',
    clients: 'العملاء والباقات',
  } satisfies Record<Part, string>,
  and: ' و',
  loading: 'لسه بيتحمّل',
  /* keys */
  sample: 'الصفحة دي بتترسم في جزء تاني. المعاينة بتوريك بس الضغطة بتودّي فين.',
  keys: 'الرئيسية',
  keyNext: 'اللي بعده أو اللي قبله',
  keyDay: 'النهارده، امبارح، أو أول امبارح',
};
export type LightWords = typeof AR;

const EN: LightWords = {
  home: 'Home',
  refresh: 'Refresh',
  yours: 'Need you',
  team: 'With your coaches',
  regsN: (n) => en(n, 'registration', 'registrations'),
  paysN: (n) => en(n, 'payment', 'payments'),
  worksN: (n) => en(n, 'follow-up', 'follow-ups'),
  late: (part) =>
    ({
      approvals: 'registrations not in yet',
      payments: 'payments not in yet',
      coaches: 'coaches’ work not in yet',
      month: 'this month’s money not in yet',
      clients: 'clients not in yet',
    })[part],
  nothing: 'Nothing waiting',
  worst: (d: number, who: string) =>
    d ? `Oldest: ${iso(who)}, ${enDays(d)}` : 'All from today',
  goYours: 'Go to what needs you',
  goTeam: 'Go to the coaches’ work',
  unknown: 'The number isn’t in yet',
  regs: 'Registrations',
  pays: 'Payments',
  works: 'Follow-ups for you',
  many: 'Approve together',
  approve: 'Approve',
  record: 'Record',
  shut: 'Close',
  days: enDays,
  today: 'Today',
  yesterday: 'Yesterday',
  kind: (k) => EN_KIND[k],
  since: (d) => (d ? `Waiting ${enDays(d)}` : 'New today'),
  part: (a, b) => `Payment ${a} of ${b}`,
  onePay: 'Single payment',
  lateBy: (d) => `${enDays(d)} late`,
  dueToday: 'Due today',
  waits: (k, d) => `${EN_KIND[k]}, ${d ? enDays(d) : 'from today'}`,
  moreLate: (n, late) =>
    `${f(n)} more${late ? `, including ${en(late, 'late payment', 'late payments')}` : ''}`,
  restIn: (n) => `Open all ${f(n)}`,
  pack: 'Package',
  asked: 'Signed up',
  due: 'Due',
  when: 'When did you receive it?',
  whenReg: 'When did you receive the first payment?',
  other: 'Another day',
  pickReg: 'Choose the day to approve',
  pickPay: 'Choose the day to record',
  shortReg: 'Hold to approve',
  shortPay: 'Hold to record the payment',
  holdReg: (d) => `Hold to approve, received ${d}`,
  holdPay: (d) => `Hold to record, received ${d}`,
  twiceReg: 'Approve',
  twicePay: 'Record the payment',
  holding: 'Keep holding…',
  againReg: 'Press again to approve',
  againPay: 'Press again to record',
  doingReg: 'Approving…',
  doingPay: 'Recording…',
  doneReg: 'Approved',
  donePay: 'Recorded',
  pays3: {
    armed: 'Nothing is recorded yet. Press once more to record.',
    twice: 'Nothing was recorded. Press twice to record.',
    hold: 'Nothing was recorded. Hold until it fills.',
  },
  wholeReg: 'Open the whole registration',
  wholePay: 'Open the whole payment record',
  gotReg: '{name} is approved',
  gotPay: '{name}’s payment is recorded',
  arrived: (sum, d) => `${sum}, received ${d}`,
  arrivedOn: (d) => `Received ${d}`,
  wasReg: 'Had already been approved. Nothing was repeated',
  wasPay: 'Had already been recorded. It wasn’t counted again',
  trouble: {
    changed: 'This changed after the page opened. Nothing was recorded.',
    denied: 'Your account can’t do this right now. Nothing was recorded.',
    full: 'The gym has no places left. Nothing was recorded.',
    open: 'This registration is missing something. Open it and complete it first. Nothing was recorded.',
    lost: 'The connection dropped before the answer came. It may have been recorded.',
  },
  changedNow: (was, now) => `The amount is now ${now} instead of ${was}.`,
  look: 'Get the latest',
  looking: 'Getting it…',
  lostHint: 'Check first. It can’t be recorded twice.',
  check: 'Check if it was recorded',
  checking: 'Checking…',
  manyTitle: 'Approve several registrations',
  manyBody:
    'Choose the day each payment arrived. Anyone without a day keeps waiting.',
  manyDay: 'When did the payments arrive?',
  sameDay: 'Same day for all',
  pickDay: 'Choose the day',
  leaveOut: (who) => `Leave ${iso(who)} waiting`,
  picked: (n, of) => `${f(n)} of ${f(of)} will be approved`,
  nonePicked: 'Nobody chosen yet',
  sending: (n) => `Approving ${en(n, 'registration', 'registrations')}`,
  sumIn: 'Total recorded',
  unheard: (n) =>
    n === 1 ? 'One has no answer yet' : `${f(n)} have no answer yet`,
  ended: (n, of) => `${f(n)} of ${f(of)} approved`,
  checkMany: (n) =>
    n === 1
      ? 'Check the one without an answer'
      : `Check ${f(n)} without an answer`,
  holdMany: (n) => `Hold to approve ${en(n, 'registration', 'registrations')}`,
  twiceMany: (n) => `Approve ${en(n, 'registration', 'registrations')}`,
  gotMany: (n) => `${en(n, 'registration is', 'registrations are')} approved`,
  lostOne: 'No answer came. Check first, it can’t be recorded twice.',
  close: 'Close',
  finish: 'Done',
  keeps: 'The gym’s share, before expenses',
  period: (d, m) => (d > 1 ? `1 to ${d} ${m}` : `1 ${m}`),
  collected: (m) => `Collected in ${m}, after refunds`,
  collectedShort: (m) => `Collected in ${m}`,
  lifter: 'LIFTER’s share',
  above: (p, m) => `So far ${p}% above all of ${m}`,
  below: (p, m) => `So far ${p}% below all of ${m}`,
  level: (m) => `So far level with all of ${m}`,
  noBefore: 'The first month with collections',
  zeroBefore: (m) => `Nothing was collected in ${m}`,
  total: (m) => `${m} total`,
  upTo: (m, d) => `${m}, up to the ${nth(d)}`,
  readTo: (d) => `Collected by the ${nth(d)}`,
  crossed: (d, m) => `On ${d}, this month’s collections passed ${m}’s total`,
  crossedShort: (d, m) => `Passed all of ${m} on the ${nth(d)}`,
  refunds: (x) => `${x} in refunds already taken off`,
  unrated: (x) => `${x} waiting for an exchange rate, not in these numbers`,
  noDays: 'The day-by-day details aren’t in yet',
  behind: 'What you just recorded isn’t counted here yet. Refresh the page.',
  moneyGo: 'Open Money',
  reader: 'This month’s collections, day by day',
  longest: 'Longest wait',
  things: (n) => en(n, 'task waiting', 'tasks waiting'),
  oldestIs: (d) => (d ? `Oldest ${enDays(d)}` : 'All from today'),
  allOf: (who) => `All of ${iso(who)}’s clients`,
  open: (name) => `Show ${iso(name)}’s work`,
  workOf: (name) => `${iso(name)}’s oldest work`,
  restTeam: (n) => en(n, 'more coach', 'more coaches'),
  unled: (n) => `${en(n, 'client', 'clients')} without a coach`,
  give: () => 'Choose a coach',
  clear: 'Nothing waiting',
  clearBody: 'Every check-in and plan has an answer.',
  week: 'Ending soon',
  weekSub: 'within 7 days',
  subs: (n) =>
    n ? en(n, 'subscription', 'subscriptions') : 'No subscriptions',
  left: (d) =>
    d === 0 ? 'Ends today' : d === 1 ? 'Ends tomorrow' : `Ends in ${enDays(d)}`,
  hot: 'Last 72 hours',
  moreThatDay: (n) => `and ${f(n)} more that day`,
  allEnds: (n) => (n === 1 ? 'Open in Clients' : `Open all ${f(n)}`),
  noEnds: 'No subscriptions end within 7 days',
  nextEnd: 'Next to end',
  packs: 'Clients by package',
  clients: (n) => en(n, 'client', 'clients'),
  share: (p) => `${p}% of the gym’s clients`,
  openThem: (n) => (n === 1 ? 'Open the client' : `Open the ${f(n)} clients`),
  packsGo: 'Open Packages',
  others: (n) => (n === 1 ? 'Another package' : 'Other packages'),
  tomorrow: 'Tomorrow',
  noPacks: 'No clients on packages yet',
  calm: 'Nothing needs you',
  calmBody: 'A new registration or a payment that falls due will show here.',
  hello: 'Your gym is ready for its first client',
  helloBody:
    'Send a registration link. The first person who signs up will show here, waiting for your approval.',
  helloGo: 'Create a registration link',
  helloAdd: 'Add a client who already paid',
  helloSteps: [
    'They sign up from the link',
    'You approve when their payment arrives',
    'Their coach gets started',
  ],
  dead: 'This page didn’t load',
  deadBody:
    'Nothing in your gym has changed. Check your connection and try again.',
  again: 'Try again',
  trying: 'Trying…',
  part2: (parts) => `${parts} didn’t load. The rest of the page is right.`,
  partNames: {
    approvals: 'Registrations',
    payments: 'Payments',
    coaches: 'Coaches’ work',
    month: 'This month’s money',
    clients: 'Clients and packages',
  },
  and: ' and ',
  loading: 'Still loading',
  sample:
    'This page belongs to another brief. The preview only shows where the press leads.',
  keys: 'Home',
  keyNext: 'Next or previous one',
  keyDay: 'Today, yesterday, or the day before',
};
export const lightWords = (l: Locale): LightWords => (l === 'ar' ? AR : EN);
