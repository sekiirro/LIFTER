/** Every word on both prototypes. Arabic is written on its own, not translated from the English. */
import { durationLabel } from '../../../lib/packages/pricing-model';
import type { Locale } from '../../../lib/design/preferences';
import type { LinkStatus } from '../../../lib/registration-links/list-model';

/** Arabic counts: one, two, 3 to 10, then 11 and up. */
const arN = (n: number, one: string, two: string, few: string, many: string) =>
  n === 1
    ? one
    : n === 2
      ? two
      : n % 100 >= 3 && n % 100 <= 10
        ? `${n} ${few}`
        : `${n} ${many}`;
const enN = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

const en = {
  title: 'Registration links',
  sample: 'Prototype on sample data. Nothing here reaches a real client.',
  aheadNote:
    'Notes, who registered, approval status, seat limits and the time until the next link need backend work first. Open the “today” state to see the page without them.',
  market: { Egypt: 'Egypt', International: 'International' } as Record<
    string,
    string
  >,
  days: (n: number) => enN(n, 'day', 'days'),
  /** A package's own length: months only when it is sold by the month. */
  term: (days: number, months?: number | null) =>
    durationLabel({ key: '', days, months: months ?? null }, 'en'),
  dayWord: (n: number): string => (n === 1 ? 'day' : 'days'),
  monthWord: (n: number): string => (n === 1 ? 'month' : 'months'),
  monthShort: (n: number): string => (n === 1 ? 'mo' : 'mos'),
  payments: (n: number) => (n < 2 ? 'One payment' : `${n} payments`),
  links: (n: number) => enN(n, 'link', 'links'),
  left: (h: number, m: number) =>
    h >= 1 ? `${enN(h, 'hour', 'hours')} left` : `${Math.max(1, m)} min left`,
  span: (h: number, m: number) =>
    h >= 1 ? enN(h, 'hour', 'hours') : `${Math.max(1, m)} min`,
  today: 'Today',
  yesterday: 'Yesterday',
  tomorrow: 'Tomorrow',
  at: (day: string, time: string) => `${day} at ${time}`,
  status: {
    valid: 'Not opened yet',
    opened: 'Opened',
    consumed: 'Registered',
    expired: 'Expired',
  } as Record<LinkStatus, string>,
  expiredNever: 'Never opened',
  expiredAfter: 'Opened, not finished',
  approval: {
    waiting: 'Waiting for approval',
    approved: 'Approved',
    rejected: 'Rejected',
  },
  onApproval: 'On approval',
  afterUnit: (n: number) => `${n === 1 ? 'day' : 'days'} after activation`,
  after: (n: number) => `${enN(n, 'day', 'days')} after activation`,

  /* creating */
  newLink: 'New link',
  generate: 'Generate',
  copy: 'Copy link',
  copyShort: 'Copy',
  copied: 'Copied',
  share: 'Share',
  done: 'Done',
  cancel: 'Cancel',
  close: 'Close',
  package: 'Package',
  findPackage: 'Find a package',
  noPackage: 'No package matches',
  payment: 'Payment',
  plan: { full: 'In full', split: 'In two', custom: 'Custom' },
  amountOf: (n: number) => `Amount of payment ${n}`,
  daysOf: (n: number) => `Days after activation for payment ${n}`,
  fewerDays: '5 days earlier',
  moreDays: '5 days later',
  addPart: 'Add a payment',
  removePart: (n: number) => `Remove payment ${n}`,
  addsUp: (price: string, n: number) =>
    n < 2
      ? 'One payment of the full price'
      : `${n} payments add up to ${price}`,
  noSplit: 'Installments aren’t available for this workspace.',
  tooSmall: 'This price is too small to divide.',
  outside: 'Clients pay you outside LIFTER.',
  commission: (p: string) => `${p}% commission, never shown to the client`,
  note: 'Note for your team',
  noteHint: 'Who is it for?',
  noteHelp: 'Only your team sees this.',
  life: 'Works for one registration, for 24 hours',
  address: 'Registration address',
  ready: 'Link ready',
  made: 'Link created. Copy it before you leave.',
  until: (when: string) => `One registration, until ${when}`,
  onceSafe: 'Copied. This address won’t be shown again once you leave.',
  idleFor: 'One client, one use',
  idleSay: 'Works for 24 hours',
  once: 'Copy it now. After you leave, nobody can see this address again.',
  hiddenHelp: 'Hidden on screen only. Copy always gives the full link.',
  shownHelp:
    'Anyone with this address can register, so mind who can see your screen.',
  reveal: 'Show the address',
  conceal: 'Hide the address',
  showAll: 'Show it all',
  showLess: 'Shorten',
  message: 'Message to send',
  copyMessage: 'Copy message',
  messageLang: 'Message language',
  copyBlocked:
    'Your browser blocked copying. The address is selected here, so you can copy it yourself.',
  tookIt: 'I copied it',
  shareOff: 'This browser can’t share. Copy the link instead.',
  shareStopped: 'Sharing was closed. The link is still here.',
  leaveTitle: 'Leave without copying?',
  leaveBody:
    'You can’t get this address back. The link keeps working until it’s used or expires.',
  stay: 'Stay',
  leaveGo: 'Leave it',
  stale: (was: string, now: string) =>
    `The price changed from ${was} to ${now} while you were here. Check it before you create the link.`,
  staleOther:
    'This package changed while you were here. Check it, then try again.',
  gone: 'This package isn’t on sale any more. Choose another one.',
  daily: 'You’ve reached today’s limit, so this link wasn’t created.',
  denied: 'You can’t create links in this workspace any more.',
  invalid: 'LIFTER didn’t accept these details. Check them, then try again.',
  refused: 'The last seat was just taken, so this link wasn’t created.',
  duplicate:
    'This link was already created, but its address can’t be shown again. If you didn’t copy it, make a new one.',
  unsure:
    'The connection dropped before we got an answer. Try again: you won’t get two links.',
  offline: 'You’re offline. Nothing was sent.',
  pickFirst: 'Choose a package first.',
  checkPlan:
    'Check the payment days: each one has to be later than the one before.',
  atMost: (max: string) => `At most ${max}`,
  notAmount: 'Type an amount, like 1,250',

  /* limits */
  seatsLeft: (n: number) => (n === 1 ? '1 seat left' : `${n} seats left`),
  todayLeft: (n: number) =>
    n === 1 ? 'One more link today' : `${n} more links today`,
  fullTitle: (n: number) => `All ${n} seats are taken`,
  fullBody:
    'New links start again when a seat opens. Links you already sent are paused until then, and work again if a seat opens before they expire.',
  fullWaiting: (n: number) =>
    n === 1
      ? '1 client is already waiting.'
      : `${n} clients are already waiting.`,
  fullGym: 'LIFTER adds seats when you ask.',
  fullGo: 'Add seats',
  fullOther: 'Review clients',
  fullAsk:
    'Ask the workspace owner to add seats, or to end a subscription that’s finished.',
  dailyTitle: (n: number) => `You’ve made ${n} links in 24 hours`,
  dailyBody: (when: string) =>
    `That’s the most one account can make. Your next one opens ${when}.`,
  dailyIn: (span: string) => `Next link in ${span}`,
  seatsUnit: 'seats',
  linksUnit: 'links',
  offTitle: 'Registration links are off here',
  offBody:
    'Turn them on in the workspace’s settings. Links already sent keep working until they expire.',
  offGym:
    'LIFTER switched them off for this gym. Links already sent keep working until they expire.',
  offGo: 'Open workspace settings',
  noPackTitle: 'No package to sell yet',
  noPackBody:
    'Publish a package for this workspace, then come back for its links.',
  noPackGym:
    'LIFTER sets the packages and their prices. As soon as they are out you can make links for them.',
  noPackGo: 'Open packages',

  /* managing */
  open: 'Open',
  earlier: 'Earlier',
  all: 'All',
  registered: 'Registered',
  expired: 'Expired',
  showAllN: (n: number) => `Show all ${n}`,
  showFewer: 'Show fewer',
  nothingOpen: 'No open links',
  nothingOpenHint: 'Make one when a client is ready to register.',
  firstTitle: 'Make your first link',
  firstHint:
    'Pick a package and send the link. You’ll see here when the client opens it and when they register.',
  nobody: 'Nobody has registered yet',
  noneExpired: 'No links have expired',
  search: 'Search links',
  searchHint: 'Package, market or currency',
  filters: 'Filter',
  filterOn: (n: number) => `Filter, ${n} on`,
  clear: 'Clear',
  clearSearch: 'Clear search',
  any: 'Any',
  fState: 'State',
  fMarket: 'Market',
  fCurrency: 'Currency',
  fPayment: 'Payment',
  fDuration: 'Length',
  fCreated: 'Created on',
  fSort: 'Order',
  single: 'In full',
  installments: 'Installments',
  sort: {
    newest: 'Newest',
    oldest: 'Oldest',
    expiry: 'Ending soonest',
  },
  range: (a: number, b: number, n: number) => `${a}–${b} of ${n}`,
  pages: 'Pages',
  prev: 'Previous page',
  next: 'Next page',
  noMatch: 'No links match',
  noMatchHint: 'Try another word, or clear the filter.',
  hidden: 'Your filter is hiding the new link.',
  showIt: 'Show it',
  failed: 'We couldn’t load your links',
  failedHint: 'You can still make a new one.',
  failedAll: 'Check your connection, then try again.',
  retry: 'Try again',
  loading: 'Loading links',

  /* one link */
  detail: 'Link details',
  created: 'Created',
  opened: 'First opened',
  expires: 'Expires',
  ended: 'Expired',
  commissionShort: 'Commission',
  madeBy: 'Made by',
  client: 'Client',
  price: 'Price',
  length: 'Length',
  extended: 'It got 30 extra minutes because the client had it open.',
  noAddress: 'The address was only shown when the link was made.',
  again: 'Make another like this',
  cairo: 'Cairo time.',

  /* The Plate */
  chooseHint: 'Choose a package',
  howMany: 'How many payments?',
  nPayments: (n: number) => enN(n, 'payment', 'payments'),
  more: 'More payments',
  plateDays: (n: number): string => (n === 1 ? 'day' : 'days'),
  plateHours: (n: number): string => (n === 1 ? 'hour' : 'hours'),
  plateMinutes: 'min',
  howPaid: 'How will they pay?',
  copyOnly: 'Copy link only',
  onePress: 'One press takes it to payment.',
  sentWith: 'What the client receives',
  back: 'Change package',
  moveJoint: (a: number, b: number) =>
    `Move money between payment ${a} and payment ${b}`,
  makeLink: 'Create link',
  makeLinkAt: (price: string) => `Create link for ${price}`,
  whoRegistered: 'Who registered',
  waitingShort: 'Waiting',
  making: 'Creating…',
  toApprovals: 'Open approvals',
  packAnd: (days: string): string => `, ${days}`,
  someone: 'A client registered',
};
export type Words = typeof en;

const ar: Words = {
  title: 'روابط التسجيل',
  sample: 'نموذج ببيانات تجريبية. مفيش حاجة هنا بتوصل لعميل حقيقي.',
  aheadNote:
    'الملاحظات، ومين سجّل، وحالة الموافقة، وعدد الأماكن، وميعاد الرابط الجاي محتاجين شغل في السيرفر الأول. افتح حالة “today” تشوف الصفحة من غيرهم.',
  market: { Egypt: 'مصر', International: 'دولي' },
  days: (n) => arN(n, 'يوم واحد', 'يومين', 'أيام', 'يوم'),
  term: (days, months) =>
    durationLabel({ key: '', days, months: months ?? null }, 'ar'),
  dayWord: (n) => (n % 100 >= 3 && n % 100 <= 10 ? 'أيام' : 'يوم'),
  monthWord: (n) => (n > 2 && n <= 10 ? 'شهور' : 'شهر'),
  monthShort: (n) => (n > 2 && n <= 10 ? 'شهور' : 'شهر'),
  payments: (n) =>
    n < 2 ? 'دفعة واحدة' : arN(n, 'دفعة واحدة', 'دفعتين', 'دفعات', 'دفعة'),
  links: (n) => arN(n, 'رابط واحد', 'رابطين', 'روابط', 'رابط'),
  left: (h, m) =>
    h >= 1
      ? `باقي ${arN(h, 'ساعة', 'ساعتين', 'ساعات', 'ساعة')}`
      : `باقي ${arN(Math.max(1, m), 'دقيقة', 'دقيقتين', 'دقايق', 'دقيقة')}`,
  span: (h, m) =>
    h >= 1
      ? arN(h, 'ساعة', 'ساعتين', 'ساعات', 'ساعة')
      : arN(Math.max(1, m), 'دقيقة', 'دقيقتين', 'دقايق', 'دقيقة'),
  today: 'النهارده',
  yesterday: 'امبارح',
  tomorrow: 'بكرة',
  at: (day, time) => `${day} الساعة ${time}`,
  status: {
    valid: 'لسه ما اتفتحش',
    opened: 'اتفتح',
    consumed: 'تم التسجيل',
    expired: 'انتهى',
  },
  expiredNever: 'ما اتفتحش خالص',
  expiredAfter: 'اتفتح وما اكتملش',
  approval: {
    waiting: 'مستني الموافقة',
    approved: 'اتوافق عليه',
    rejected: 'اترفض',
  },
  onApproval: 'وقت الموافقة',
  afterUnit: (n) =>
    `${n % 100 >= 3 && n % 100 <= 10 ? 'أيام' : 'يوم'} بعد التفعيل`,
  after: (n) => `بعد ${arN(n, 'يوم', 'يومين', 'أيام', 'يوم')} من التفعيل`,

  newLink: 'رابط جديد',
  generate: 'اعمل الرابط',
  copy: 'انسخ الرابط',
  copyShort: 'انسخ',
  copied: 'اتنسخ',
  share: 'مشاركة',
  done: 'تم',
  cancel: 'إلغاء',
  close: 'اقفل',
  package: 'الباقة',
  findPackage: 'دوّر على باقة',
  noPackage: 'مفيش باقة بالاسم ده',
  payment: 'الدفع',
  plan: { full: 'دفعة واحدة', split: 'دفعتين', custom: 'تقسيم خاص' },
  amountOf: (n) => `مبلغ الدفعة ${n}`,
  daysOf: (n) => `عدد الأيام بعد التفعيل للدفعة ${n}`,
  fewerDays: 'بدري 5 أيام',
  moreDays: 'متأخر 5 أيام',
  addPart: 'ضيف دفعة',
  removePart: (n) => `شيل الدفعة ${n}`,
  addsUp: (price, n) =>
    n < 2
      ? 'السعر كله مرة واحدة'
      : `${arN(n, 'دفعة', 'دفعتين', 'دفعات', 'دفعة')} مجموعهم ${price}`,
  noSplit: 'التقسيط مش متاح في مساحة العمل دي.',
  tooSmall: 'السعر ده أصغر من إنه يتقسم.',
  outside: 'العميل بيدفعلك برّه LIFTER.',
  commission: (p) => `عمولة ${p}%، والعميل مش بيشوفها`,
  note: 'ملاحظة لفريقك',
  noteHint: 'الرابط ده لمين؟',
  noteHelp: 'فريقك بس اللي بيشوفها.',
  life: 'لتسجيل واحد، وشغال 24 ساعة',
  address: 'عنوان التسجيل',
  ready: 'الرابط جاهز',
  made: 'الرابط اتعمل. انسخه قبل ما تمشي.',
  until: (when) => `لتسجيل واحد، لحد ${when}`,
  onceSafe: 'اتنسخ. بعد ما تقفل، العنوان ده مش هيظهر تاني.',
  idleFor: 'لعميل واحد، ومرة واحدة',
  idleSay: 'شغال 24 ساعة',
  once: 'انسخه دلوقتي. بعد ما تقفل، محدش هيقدر يشوف العنوان ده تاني.',
  hiddenHelp: 'مخفي على الشاشة بس. النسخ بيجيب الرابط كامل.',
  shownHelp: 'أي حد معاه العنوان ده يقدر يسجّل، فخد بالك مين شايف شاشتك.',
  reveal: 'اظهر العنوان',
  conceal: 'اخفي العنوان',
  showAll: 'اظهره كله',
  showLess: 'اختصره',
  message: 'رسالة للعميل',
  copyMessage: 'انسخ الرسالة',
  messageLang: 'لغة الرسالة',
  copyBlocked: 'المتصفح منع النسخ. العنوان متحدد هنا، تقدر تنسخه بنفسك.',
  tookIt: 'نسخته خلاص',
  shareOff: 'المتصفح ده مش بيدعم المشاركة. انسخ الرابط بدالها.',
  shareStopped: 'المشاركة اتقفلت. الرابط لسه هنا.',
  leaveTitle: 'تمشي من غير نسخ؟',
  leaveBody:
    'مش هتقدر ترجع للعنوان ده. الرابط هيفضل شغال لحد ما يتستخدم أو ينتهي.',
  stay: 'خليك هنا',
  leaveGo: 'امشي من غيره',
  stale: (was, now) =>
    `السعر اتغير من ${was} لـ ${now} وإنت هنا. راجعه قبل ما تعمل الرابط.`,
  staleOther: 'الباقة دي اتغيرت وإنت هنا. راجعها وجرّب تاني.',
  gone: 'الباقة دي مش متاحة للبيع دلوقتي. اختار باقة تانية.',
  daily: 'وصلت لحد النهارده، فالرابط ده ما اتعملش.',
  denied: 'مش هتقدر تعمل روابط في مساحة العمل دي دلوقتي.',
  invalid: 'التفاصيل دي ما اتقبلتش. راجعها وجرّب تاني.',
  refused: 'آخر مكان لسه متاخد حالًا، فالرابط ده ما اتعملش.',
  duplicate:
    'الرابط ده اتعمل قبل كده، بس عنوانه مش هيظهر تاني. لو ما نسختوش، اعمل واحد جديد.',
  unsure: 'الاتصال قطع قبل ما نعرف النتيجة. جرّب تاني، ومش هيتعمل رابطين.',
  pickFirst: 'اختار الباقة الأول.',
  checkPlan: 'راجع أيام الدفع: كل دفعة لازم تبقى بعد اللي قبلها.',
  atMost: (max) => `بالكتير ${max}`,
  notAmount: 'اكتب مبلغ، زي 1,250',
  offline: 'مفيش إنترنت. ما اتبعتش حاجة.',

  seatsLeft: (n) => `فاضل ${arN(n, 'مكان واحد', 'مكانين', 'أماكن', 'مكان')}`,
  todayLeft: (n) =>
    `فاضل ${arN(n, 'رابط واحد', 'رابطين', 'روابط', 'رابط')} النهارده`,
  fullTitle: (n) =>
    n === 1
      ? 'المكان الوحيد متاخد'
      : n === 2
        ? 'المكانين متاخدين'
        : `الـ ${n} مكان كلهم متاخدين`,
  fullBody:
    'هتقدر تعمل روابط تاني أول ما مكان يفضى. الروابط اللي اتبعتت واقفة لحد وقتها، وترجع تشتغل لو مكان فضي قبل ما تنتهي.',
  fullWaiting: (n) =>
    `فيه ${arN(n, 'عميل واحد', 'عميلين', 'عملاء', 'عميل')} مستنيين مكان فعلًا.`,
  fullGym: 'LIFTER بتزوّد الأماكن لما تطلب.',
  fullGo: 'زوّد الأماكن',
  fullOther: 'راجع العملاء',
  fullAsk: 'اطلب من صاحب مساحة العمل يزوّد الأماكن، أو ينهي اشتراك خلص.',
  dailyTitle: (n) => `عملت ${n} رابط في 24 ساعة`,
  dailyBody: (when) => `ده أقصى عدد للحساب الواحد. الرابط الجاي يتاح ${when}.`,
  dailyIn: (span) => `الرابط الجاي بعد ${span}`,
  seatsUnit: 'مكان',
  linksUnit: 'رابط',
  offTitle: 'روابط التسجيل مقفولة هنا',
  offBody:
    'شغّلها من إعدادات مساحة العمل. الروابط اللي اتبعتت شغالة لحد ميعادها.',
  offGym: 'LIFTER قفلتها للجيم ده. الروابط اللي اتبعتت شغالة لحد ميعادها.',
  offGo: 'افتح إعدادات مساحة العمل',
  noPackTitle: 'لسه مفيش باقة تبيعها',
  noPackBody: 'انشر باقة لمساحة العمل دي، وارجع اعمل روابطها.',
  noPackGym:
    'LIFTER هي اللي بتحط الباقات وأسعارها. أول ما تنزل هتقدر تعمل روابطها.',
  noPackGo: 'افتح الباقات',

  open: 'شغالة',
  earlier: 'قبل كده',
  all: 'الكل',
  registered: 'تم التسجيل',
  expired: 'انتهت',
  showAllN: (n) => `اعرض الكل (${n})`,
  showFewer: 'اعرض أقل',
  nothingOpen: 'مفيش روابط شغالة',
  nothingOpenHint: 'اعمل رابط لما يكون فيه عميل جاهز يسجّل.',
  firstTitle: 'اعمل أول رابط',
  firstHint:
    'اختار الباقة وابعت الرابط. هتعرف من هنا لما العميل يفتحه ولما يسجّل.',
  nobody: 'لسه محدش سجّل',
  noneExpired: 'مفيش روابط انتهت',
  search: 'دوّر في الروابط',
  searchHint: 'الباقة أو السوق أو العملة',
  filters: 'فلترة',
  filterOn: (n) => `فلترة، ${n} شغالة`,
  clear: 'امسح',
  clearSearch: 'امسح البحث',
  any: 'الكل',
  fState: 'الحالة',
  fMarket: 'السوق',
  fCurrency: 'العملة',
  fPayment: 'الدفع',
  fDuration: 'المدة',
  fCreated: 'اتعمل يوم',
  fSort: 'الترتيب',
  single: 'دفعة واحدة',
  installments: 'أقساط',
  sort: { newest: 'الأحدث', oldest: 'الأقدم', expiry: 'اللي هينتهي الأول' },
  range: (a, b, n) => `${a}–${b} من ${n}`,
  pages: 'الصفحات',
  prev: 'الصفحة اللي قبلها',
  next: 'الصفحة اللي بعدها',
  noMatch: 'مفيش روابط مطابقة',
  noMatchHint: 'جرّب كلمة تانية أو امسح الفلترة.',
  hidden: 'الرابط الجديد مستخبي ورا الفلترة.',
  showIt: 'اظهره',
  failed: 'ما قدرناش نجيب الروابط',
  failedHint: 'تقدر تعمل رابط جديد عادي.',
  failedAll: 'اتأكد من الإنترنت وجرّب تاني.',
  retry: 'جرّب تاني',
  loading: 'بنحمّل الروابط',

  detail: 'تفاصيل الرابط',
  created: 'اتعمل',
  opened: 'أول فتح',
  expires: 'ينتهي',
  ended: 'انتهى',
  commissionShort: 'العمولة',
  madeBy: 'عمله',
  client: 'العميل',
  price: 'السعر',
  length: 'المدة',
  extended: 'خد 30 دقيقة زيادة لأن العميل كان فاتحه.',
  noAddress: 'العنوان ظهر مرة واحدة، وقت ما الرابط اتعمل.',
  again: 'اعمل واحد زيه',
  cairo: 'بتوقيت القاهرة.',

  chooseHint: 'اختار الباقة',
  howMany: 'على كام دفعة؟',
  nPayments: (n) => arN(n, 'دفعة واحدة', 'دفعتين', 'دفعات', 'دفعة'),
  more: 'دفعات أكتر',
  plateDays: () => 'يوم',
  plateHours: () => 'ساعة',
  plateMinutes: 'دقيقة',
  howPaid: 'هيدفع إزاي؟',
  copyOnly: 'انسخ الرابط بس',
  onePress: 'ضغطة واحدة توصّلك للدفع.',
  sentWith: 'اللي هيوصل للعميل',
  back: 'غيّر الباقة',
  moveJoint: (a, b) => `انقل فلوس بين الدفعة ${a} والدفعة ${b}`,
  makeLink: 'اعمل الرابط',
  makeLinkAt: (price) => `اعمل الرابط بـ ${price}`,
  whoRegistered: 'مين سجّل',
  waitingShort: 'مستني',
  making: 'بنعمل الرابط…',
  toApprovals: 'افتح الموافقات',
  packAnd: (days) => `، ${days}`,
  someone: 'عميل سجّل',
};

export const wordsFor = (l: Locale): Words => (l === 'ar' ? ar : en);
