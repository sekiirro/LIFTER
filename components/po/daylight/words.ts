import type { Locale } from '../../../lib/design/preferences';
import {
  ONLY,
  SHOWS,
  type Only,
  type Shows,
  type Trouble,
  type WaitKind,
} from '../../../lib/platform-owner/directory';

/* Western digits in both languages; a date in the words of the language. */
export const num = (n: number) => n.toLocaleString('en-US');
export const cash = (n: number, money = 'EGP') =>
  `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${money}`;
/** Pounds as they are said in a list: nobody compares by piastres. */
export const whole = (n: number) => num(Math.round(n));
export const part = (n: number) => `${+n.toFixed(2)}%`;
const day = (d: string, l: Locale, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(l === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    timeZone: 'UTC',
    ...o,
  }).format(new Date(`${d.length === 7 ? `${d}-15` : d}T12:00:00Z`));
export const dayMonth = (d: string, l: Locale) =>
  day(d, l, { day: 'numeric', month: 'short' });
export const monthYear = (d: string, l: Locale) =>
  day(d, l, { month: 'long', year: 'numeric' });
export const monthName = (d: string, l: Locale) => day(d, l, { month: 'long' });

/** A figure with its unit keeps its own direction inside an Arabic sentence. */
const iso = (s: string) => `\u2066${s}\u2069`;
const count =
  (one: string, two: string, few: string, many: string) => (n: number) =>
    n === 1
      ? one
      : n === 2
        ? two
        : `${num(n)} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`;
const plural = (n: number, a: string, z: string) =>
  `${num(n)} ${n === 1 ? a : z}`;
export { ONLY, SHOWS, type Only, type Shows };
/** Minutes, hours, days: the largest that says it. */
const ago = (min: number): ['m' | 'h' | 'd', number] =>
  min < 60
    ? ['m', Math.max(1, Math.round(min))]
    : min < 2880
      ? ['h', Math.round(min / 60)]
      : ['d', Math.round(min / 1440)];

const en = {
  title: 'Workspaces',
  many: (n: number) => plural(n, 'workspace', 'workspaces'),
  earned: (v: string, m: string) => `${v} earned for LIFTER in ${m}`,
  open: 'New workspace',
  find: 'Find by name',
  findShort: 'Find',
  clear: 'Clear',
  close: 'Close',
  shows: 'What the light shows',
  dim: {
    brought: 'LIFTER’s share',
    seats: 'Seats',
    clients: 'Clients',
    age: 'Time open',
  } satisfies Record<Shows, string>,
  says: {
    brought: (m: string) =>
      `The light reaches as far as what each one earned LIFTER in ${m}.`,
    seats: () =>
      'The light reaches as far as the seats. The bright part is taken, the faint part is free.',
    clients: () => 'The light reaches as far as the number of clients.',
    age: () => 'The light reaches as far as the time since it opened.',
  } satisfies Record<Shows, (m: string) => string>,
  hem: 'The bright line under each one is LIFTER’s percentage of its payments.',
  endless: 'Light with no end means there is no limit on seats.',
  over: 'Light that leaves the page is far more than all the others.',
  dark: 'No light means nobody can join it yet, or it is suspended.',
  only: {
    waiting: (n: number) => `${num(n)} waiting for you`,
    full: (n: number) => `${num(n)} full`,
    closed: (n: number) => `${num(n)} without packages`,
    suspended: (n: number) => `${num(n)} suspended`,
    archived: (n: number) => `${num(n)} archived`,
  } satisfies Record<Only, (n: number) => string>,
  onlyWhy: {
    waiting:
      'Registrations to approve, payments that are late or need an exchange rate',
    full: 'Every client seat is taken, so nobody new can join',
    closed: 'Nobody can join until there is a package with a price',
    suspended: 'Nobody signs in, everything is kept',
    archived: 'Out of your lists, still working for its people',
  } satisfies Record<Only, string>,
  found: (n: number) => (n ? `${num(n)} found` : 'Nothing found'),
  nothing: (q: string) =>
    q ? `Nothing is called “${q}”.` : 'Nothing here now.',
  all: 'Show all',
  of: (a: number, z: number) => `${num(a)} of ${num(z)}`,
  where: (a: number, b: number, z: number) =>
    `${num(a)} to ${num(b)} of ${num(z)}`,
  noLimit: 'No limit',
  noLimitOf: (n: number) => `No limit, ${num(n)} taken`,
  isFull: 'Full',
  free: (n: number) => `${num(n)} free`,
  unit: (n: number): string => (n === 1 ? 'client' : 'clients'),
  months: (n: number) =>
    n < 1
      ? 'This month'
      : n < 12
        ? plural(n, 'month', 'months')
        : `${plural(Math.floor(n / 12), 'year', 'years')}${n % 12 ? ` and ${plural(n % 12, 'month', 'months')}` : ''}`,
  asks: {
    registration: (n: number) =>
      `${plural(n, 'registration', 'registrations')} to approve`,
    overdue: (n: number) => `${plural(n, 'late payment', 'late payments')}`,
    fx: (n: number) =>
      `${plural(n, 'payment needs', 'payments need')} an exchange rate`,
  } satisfies Record<WaitKind, (n: number) => string>,
  since: (d: number) =>
    d < 1 ? 'since today' : `for ${plural(d, 'day', 'days')}`,
  waits: (n: number) => `${num(n)} waiting for you`,
  noPackage: 'No packages yet',
  noOwner: 'No owner yet',
  sells: (n: number, from: string) =>
    `${plural(n, 'package', 'packages')} from ${from}`,
  keeps: (p: string) => `LIFTER keeps ${p}`,
  runBy: 'Owner',
  packs: 'Packages',
  stopped: (d: string) => `Suspended on ${d}`,
  put: (d: string) => `Archived on ${d}`,
  draft: 'Draft, not opened yet',
  opened: (m: string) => `Open since ${m}`,
  money: (v: string) => v,
  /* inside */
  back: 'All workspaces',
  next: 'Next',
  before: 'Previous',
  studio: 'Open studio',
  more: 'More',
  go: {
    clients: 'Clients',
    team: 'Team',
    finance: 'Finance',
    links: 'Registration links',
  },
  act: {
    suspend: 'Suspend',
    archive: 'Archive',
    resume: 'Bring it back',
    unarchive: 'Take out of the archive',
  },
  actWhy: {
    suspend:
      'It closes today. Nobody signs in, nothing is deleted, and it can come back at any time.',
    archive:
      'It leaves your lists. Its people keep working as they do now, and it can come back at any time.',
  },
  keepIt: 'Leave it',
  collected: (v: string, m: string) => `${v} collected in ${m}`,
  nothingYet: (m: string) => `Nothing collected in ${m} yet`,
  ofIt: (v: string) => `${v} of it is LIFTER’s`,
  locked: 'Already earned. A new share never changes it.',
  share: 'LIFTER’s share',
  room: 'Client seats',
  seat: (n: number): string => (n === 1 ? 'client seat' : 'client seats'),
  endlessSeats: 'No limit on seats',
  taken: (n: number) => `${num(n)} taken`,
  noneTaken: 'Nobody yet',
  low: (n: number) => `${num(n)} are taken now, so it can’t go lower.`,
  dragSeats: 'Drag the edge, or type a number',
  dragShare: 'Drag the bright line, or type a number',
  limitless: 'No limit',
  limited: 'Set a limit',
  was: (v: string) => `Now ${v}`,
  forNew: 'New subscriptions only. People already in keep their price.',
  shareNew: 'New subscriptions only. What was already earned never changes.',
  mixed: (a: string, b: string) =>
    `Its packages give from ${a} to ${b}. One number here sets them all.`,
  range: (a: string, b: string) => `${a} to ${b}`,
  packages: 'Packages',
  addPackage: 'New package',
  nobody: 'Nobody can join yet',
  nobodyWhy: 'The first package with a price lets clients in.',
  lifterGets: (v: string) => `LIFTER ${v}`,
  each: 'of each payment',
  takeFrom: 'Copy from',
  name: 'Name in English',
  nameAr: 'Name in Arabic',
  unnamed: 'No name yet',
  length: 'Length',
  month: (n: number) => plural(n, 'month', 'months'),
  day: (n: number) => plural(n, 'day', 'days'),
  promo: 'Offer',
  more_: 'Descriptions and offers',
  price: 'Price',
  currency: 'Currency',
  remove: 'Remove',
  done: 'Done',
  rate: 'Joins the totals once that day’s rate is known.',
  people: 'People',
  owner: 'Owner',
  change: 'Change owner',
  addOwner: 'Add an owner',
  ownerFind: 'A name or an email',
  alsoRuns: (x: string) => `Also runs ${x}`,
  invite: (x: string) => `Invite ${x}`,
  email: 'Email',
  emailWhy: 'Gets an invitation to choose a password.',
  invited: 'The invitation goes out when you save.',
  invitedNew: 'The invitation goes out when it opens.',
  sending: 'The invitation is on its way',
  sent: (min: number) => {
    const [u, n] = ago(min);
    return min < 1
      ? 'Invited just now'
      : `Invited ${plural(n, { m: 'minute', h: 'hour', d: 'day' }[u], { m: 'minutes', h: 'hours', d: 'days' }[u])} ago`;
  },
  linkLives: (min: number) =>
    `the link works for ${plural(min, 'more minute', 'more minutes')}`,
  linkEnded: 'the link has ended',
  unsent: 'The invitation didn’t go out',
  sendAgain: 'Send again',
  sendNow: 'Send it now',
  tooSoon: 'It was just sent. Give it a minute.',
  tooMany: 'It was sent many times this hour. Try later.',
  joined: 'They are in already.',
  until: (x: string) => `Runs it until ${x} joins`,
  takeBack: 'Take it back',
  notIn: 'Hasn’t joined yet',
  noRuns: 'Runs nothing now',
  runs: (x: string, more: number) =>
    `Runs ${x}${more ? ` and ${num(more)} more` : ''}`,
  ownerName: 'Name of the owner',
  coaches: 'Trainers',
  setLimit: 'Set a limit',
  work: (n: number) => `${num(n)} work here now, so it can’t go lower.`,
  sales: 'Sales',
  uses: 'Features',
  allOn: 'Everything is on',
  allBut: (n: number) => `${plural(n, 'feature is', 'features are')} off`,
  changed: (n: number) => `${num(n)} changed`,
  with: (a: string, b: string) => `${a} needs ${b}, so they changed together.`,
  look: 'Look',
  lookWhy: 'What its clients see when they sign in',
  colour: 'Colour',
  anyColour: 'Any colour',
  hue: 'Hue',
  shade: 'Shade',
  code: 'Colour code',
  eye: 'Pick from the screen',
  logo: 'Logo',
  logoAdd: 'Add a logo',
  logoWhy: 'Its own colours appear here to pick from',
  logoBad: {
    type: 'Use a PNG, JPEG or WebP picture',
    big: 'This picture is larger than 20 MB',
    read: 'This picture can’t be opened',
  },
  reads: (r: string) => `White text reads well (${r}:1)`,
  readsDark: (r: string) => `Dark text will be used (${r}:1)`,
  corners: 'Corners',
  corner: { compact: 'Tight', standard: 'Standard', rounded: 'Soft' },
  tone: 'Background',
  tones: { neutral: 'Neutral', warm: 'Warm', cool: 'Cool' },
  signIn: 'Sign in',
  hello: 'Welcome back',
  /* keeping */
  save: (n: number) => (n > 1 ? `Save ${n} changes` : 'Save'),
  saving: 'Saving',
  saved: 'Saved',
  undoAll: 'Undo',
  others: (n: number) => `${n} more`,
  undoOne: (x: string) => `Undo: ${x}`,
  again: 'Try again',
  bad: 'It didn’t save. Nothing changed. Try again.',
  why: {
    changed_elsewhere:
      'Somebody else changed this meanwhile. Check it, then save again.',
    seats_taken: 'More seats were taken meanwhile. Check the number.',
    no_place: 'Three packages of the same length is the most there can be.',
    invalid_package: 'A package still needs a name or a price',
    owner_email: 'Check the owner’s email',
    owner_email_taken: 'This email already belongs to another account',
    owner_name: 'The owner still needs a name',
    owner_gone: 'This person can’t run it now. Choose somebody else.',
    workspace_stopped:
      'It is not open now. Bring it back first, then change its owner.',
    address_taken: 'That address was just taken. This one is free.',
    logo: 'The logo didn’t arrive, so nothing was saved. Try again.',
    busy: 'Something else was being saved at that moment. Try again.',
    denied: 'You are signed out. Sign in and come back, this stays here.',
  } satisfies Partial<Record<Trouble, string>> as Partial<
    Record<Trouble, string>
  >,
  fix: {
    prices: 'A package still needs a name or a price',
    owner: 'The owner still needs a name and an email',
    seats: '',
    coaches: '',
    sales: '',
  },
  held: 'Changed, not saved yet',
  part: {
    seats: 'Seats',
    share: 'Share',
    prices: 'Packages',
    owner: 'Owner',
    coaches: 'Trainer seats',
    sales: 'Sales seats',
    off: 'Features',
    colour: 'Colour',
    corners: 'Corners',
    tone: 'Background',
    logo: 'Logo',
  },
  /* making */
  makeTitle: 'What is the new workspace called?',
  makeName: 'Its name',
  makeGo: 'Continue',
  address: 'Address',
  addressFree: 'Free',
  addressTaken: 'Taken',
  addressBad: 'Letters, numbers and dashes',
  addressAsk: 'Checking',
  addressWhy: 'Its address can’t change after it opens.',
  addressEdit: 'Change the address',
  like: 'Start like',
  likeWhy: 'Takes its packages, share, seats and features',
  takes: (packs: number, share: string, seats: number | null) =>
    `Takes ${plural(packs, 'package', 'packages')}, ${share} for LIFTER, ${seats === null ? 'seats with no limit' : plural(seats, 'seat', 'seats')} and its features. Never its clients, people or money.`,
  notRead: 'It couldn’t be read. Press it again.',
  liked: (x: string) => `Like ${x}`,
  ready: 'Ready for its first client',
  missing: 'It can open now. Clients join once it has a package.',
  addNow: 'Add a package',
  openIt: (x: string) => `Open ${x}`,
  opening: 'Opening',
  openBad: 'It didn’t open. Nothing was lost. Try again.',
  later: 'Later',
  throwAway: 'Throw the draft away',
  later_: 'Can wait',
  needName: 'Give it a name first',
  isOpen: (x: string) => `${x} is open`,
  link: 'Make its first link',
  sameNot:
    'It had opened already with your first choices. What you changed since waits inside to be saved.',
  logoNot: 'Its logo didn’t arrive. It waits inside to be saved.',
  invitedTo: (x: string) => `The invitation is on its way to ${x}.`,
  partial: 'Money couldn’t be read just now. Everything else is up to date.',
  retry: 'Try again',
  failed: {
    title: 'The workspaces didn’t load',
    hint: 'Your data is safe. Check the connection and try again.',
  },
  rest: {
    title: 'The rest of it couldn’t be read',
    none: 'There is no workspace at this address',
  },
  linkWhy: 'The first registration link works once, for 24 hours.',
  empty: 'No workspaces yet',
  emptyWhy: 'The first one only needs a name.',
};
type Words = typeof en;
const packs = count('باقة واحدة', 'باقتين', 'باقات', 'باقة');
const ar: Words = {
  title: 'مساحات العمل',
  many: count('مساحة واحدة', 'مساحتين', 'مساحات', 'مساحة'),
  earned: (v, m) => `${iso(v)} نصيب LIFTER في ${m}`,
  open: 'مساحة جديدة',
  find: 'دوّر بالاسم',
  findShort: 'دوّر',
  clear: 'امسح',
  close: 'اقفل',
  shows: 'النور بيوضّح إيه',
  dim: {
    brought: 'نصيب LIFTER',
    seats: 'الأماكن',
    clients: 'العملاء',
    age: 'العمر',
  },
  says: {
    brought: (m) => `النور بيوصل لحد نصيب LIFTER من كل مساحة في ${m}.`,
    seats: () =>
      'النور بيوصل لحد عدد الأماكن. المنوّر منها مشغول، والخفيف لسه فاضي.',
    clients: () => 'النور بيوصل لحد عدد العملاء.',
    age: () => 'النور بيوصل لحد المدة من يوم ما اتفتحت.',
  },
  hem: 'الخط المنوّر تحت كل مساحة هو نسبة LIFTER من مدفوعاتها.',
  endless: 'النور اللي مالوش آخر معناه أماكن من غير حد.',
  over: 'النور اللي بيخرج من الصفحة أكبر بكتير من كل الباقي.',
  dark: 'من غير نور يعني لسه محدش يقدر ينضم، أو موقوفة.',
  only: {
    waiting: (n) => (n === 1 ? 'واحدة مستنياك' : `${num(n)} مستنيينك`),
    full: (n) => (n === 1 ? 'واحدة كاملة' : `${num(n)} كاملين`),
    closed: (n) => (n === 1 ? 'واحدة من غير باقات' : `${num(n)} من غير باقات`),
    suspended: (n) => (n === 1 ? 'واحدة موقوفة' : `${num(n)} موقوفين`),
    archived: (n) => (n === 1 ? 'واحدة في الأرشيف' : `${num(n)} في الأرشيف`),
  },
  onlyWhy: {
    waiting: 'تسجيلات محتاجة موافقة، أو دفعات متأخرة أو ناقصها سعر صرف',
    full: 'كل أماكن العملاء مشغولة، فمحدش جديد يقدر ينضم',
    closed: 'محدش يقدر ينضم قبل ما يبقى فيها باقة بسعر',
    suspended: 'محدش بيدخل، وكل حاجة محفوظة',
    archived: 'بره القوايم، واللي فيها شغّالين عادي',
  },
  found: (n) => (n ? `لقينا ${num(n)}` : 'مفيش نتايج'),
  nothing: (q) => (q ? `مفيش مساحة اسمها «${q}».` : 'مفيش حاجة هنا دلوقتي.'),
  all: 'اعرض الكل',
  of: (a, z) => `${num(a)} من ${num(z)}`,
  where: (a, b, z) => `من ${num(a)} لـ ${num(b)}، والكل ${num(z)}`,
  noLimit: 'من غير حد',
  noLimitOf: (n) => `من غير حد، ${num(n)} مشغول`,
  isFull: 'كاملة',
  free: (n) => `${num(n)} فاضي`,
  unit: (n) => (n % 100 >= 3 && n % 100 <= 10 ? 'عملاء' : 'عميل'),
  months: (n) => {
    const m = count('شهر', 'شهرين', 'شهور', 'شهر');
    const y = count('سنة', 'سنتين', 'سنين', 'سنة');
    return n < 1
      ? 'الشهر ده'
      : n < 12
        ? m(n)
        : `${y(Math.floor(n / 12))}${n % 12 ? ` و${m(n % 12)}` : ''}`;
  },
  asks: {
    registration: (n) =>
      `${count('تسجيل', 'تسجيلين', 'تسجيلات', 'تسجيل')(n)} ${n === 1 ? 'مستني' : 'مستنيين'} موافقة`,
    overdue: (n) =>
      count('دفعة متأخرة', 'دفعتين متأخرين', 'دفعات متأخرة', 'دفعة متأخرة')(n),
    fx: (n) => `${count('دفعة', 'دفعتين', 'دفعات', 'دفعة')(n)} من غير سعر صرف`,
  },
  since: (d) =>
    d < 1 ? 'من النهارده' : `من ${count('يوم', 'يومين', 'أيام', 'يوم')(d)}`,
  waits: (n) => (n === 1 ? 'حاجة مستنياك' : `${num(n)} مستنيينك`),
  noPackage: 'لسه من غير باقات',
  noOwner: 'لسه من غير مسؤول',
  sells: (n, from) => `${packs(n)} من ${iso(from)}`,
  keeps: (p) => `LIFTER بياخد ${iso(p)}`,
  runBy: 'المسؤول',
  packs: 'الباقات',
  stopped: (d) => `موقوفة من ${d}`,
  put: (d) => `في الأرشيف من ${d}`,
  draft: 'مسودة، لسه ماتفتحتش',
  opened: (m) => `مفتوحة من ${m}`,
  money: iso,
  back: 'كل المساحات',
  next: 'اللي بعدها',
  before: 'اللي قبلها',
  studio: 'افتح الاستوديو',
  more: 'المزيد',
  go: {
    clients: 'العملاء',
    team: 'الفريق',
    finance: 'الفلوس',
    links: 'روابط التسجيل',
  },
  act: {
    suspend: 'وقّفها',
    archive: 'أرشفها',
    resume: 'رجّعها تشتغل',
    unarchive: 'خرّجها من الأرشيف',
  },
  actWhy: {
    suspend:
      'هتقفل من النهارده. محدش هيدخل، ومفيش حاجة هتتمسح، وترجع في أي وقت.',
    archive: 'هتخرج من القوايم. اللي فيها شغّالين زي ما هم، وترجع في أي وقت.',
  },
  keepIt: 'سيبها زي ما هي',
  collected: (v, m) => `${iso(v)} اتحصّلوا في ${m}`,
  nothingYet: (m) => `لسه مفيش فلوس اتحصّلت في ${m}`,
  ofIt: (v) => `منهم ${iso(v)} لـ LIFTER`,
  locked: 'فلوس اتحسبت خلاص. النسبة الجديدة مش بتغيّرها.',
  share: 'نصيب LIFTER',
  room: 'أماكن العملاء',
  seat: (n) => `${n % 100 >= 3 && n % 100 <= 10 ? 'أماكن' : 'مكان'} للعملاء`,
  endlessSeats: 'أماكن من غير حد',
  taken: (n) => `${num(n)} مشغول`,
  noneTaken: 'لسه فاضية',
  low: (n) => `فيه ${num(n)} مكان مشغول دلوقتي، فمينفعش أقل من كده.`,
  dragSeats: 'اسحب الطرف، أو اكتب الرقم',
  dragShare: 'اسحب الخط المنوّر، أو اكتب الرقم',
  limitless: 'من غير حد',
  limited: 'حط حد',
  was: (v) => `دلوقتي ${iso(v)}`,
  forNew: 'للاشتراكات الجديدة بس. اللي موجودين سعرهم زي ما هو.',
  shareNew: 'للاشتراكات الجديدة بس. اللي اتكسب قبل كده مش بيتغيّر.',
  mixed: (a, b) =>
    `باقاتها نسبها من ${iso(a)} لـ ${iso(b)}. رقم واحد هنا يوحّدها كلها.`,
  range: (a, b) => `${iso(a)} لـ ${iso(b)}`,
  packages: 'الباقات',
  addPackage: 'باقة جديدة',
  nobody: 'لسه محدش يقدر ينضم',
  nobodyWhy: 'أول باقة بسعر هتفتح الباب للعملاء.',
  lifterGets: (v) => `LIFTER ${iso(v)}`,
  each: 'من كل دفعة',
  takeFrom: 'انقل من',
  name: 'الاسم بالإنجليزي',
  nameAr: 'الاسم بالعربي',
  unnamed: 'لسه من غير اسم',
  length: 'المدة',
  month: count('شهر', 'شهرين', 'شهور', 'شهر'),
  day: count('يوم', 'يومين', 'أيام', 'يوم'),
  promo: 'عرض',
  more_: 'الوصف والعروض',
  price: 'السعر',
  currency: 'العملة',
  remove: 'شيلها',
  done: 'تمام',
  rate: 'بتدخل في الإجمالي لما سعر اليوم يتعرف.',
  people: 'الناس',
  owner: 'المسؤول',
  change: 'غيّر المسؤول',
  addOwner: 'ضيف مسؤول',
  ownerFind: 'اسم أو إيميل',
  alsoRuns: (x) => `مسؤول كمان عن ${x}`,
  invite: (x) => `ابعت دعوة لـ ${x}`,
  email: 'الإيميل',
  emailWhy: 'هتوصله دعوة يختار منها كلمة السر.',
  invited: 'الدعوة هتتبعت لما تحفظ.',
  invitedNew: 'الدعوة هتتبعت لما المساحة تتفتح.',
  sending: 'الدعوة في الطريق',
  sent: (min) => {
    const [u, n] = ago(min);
    return min < 1
      ? 'الدعوة اتبعتت دلوقتي'
      : `الدعوة اتبعتت من ${{ m: count('دقيقة', 'دقيقتين', 'دقايق', 'دقيقة'), h: count('ساعة', 'ساعتين', 'ساعات', 'ساعة'), d: count('يوم', 'يومين', 'أيام', 'يوم') }[u](n)}`;
  },
  linkLives: (min) =>
    `اللينك شغّال ${count('دقيقة', 'دقيقتين', 'دقايق', 'دقيقة')(min)} كمان`,
  linkEnded: 'اللينك انتهى',
  unsent: 'الدعوة ماتبعتتش',
  sendAgain: 'ابعتها تاني',
  sendNow: 'ابعتها دلوقتي',
  tooSoon: 'لسه متبعتة. استنى دقيقة.',
  tooMany: 'اتبعتت كتير الساعة دي. جرّب بعدين.',
  joined: 'دخل خلاص.',
  until: (x) => `مسؤول لحد ما \u2068${x}\u2069 يدخل`,
  takeBack: 'الغي الدعوة',
  notIn: 'لسه مادخلش',
  noRuns: 'مش مسؤول عن حاجة دلوقتي',
  runs: (x, more) =>
    `مسؤول عن \u2068${x}\u2069${more ? ` و${num(more)} كمان` : ''}`,
  ownerName: 'اسم المسؤول',
  coaches: 'المدربين',
  setLimit: 'حط حد',
  work: (n) => `فيه ${num(n)} شغّالين دلوقتي، فمينفعش أقل من كده.`,
  sales: 'السيلز',
  uses: 'المزايا',
  allOn: 'كلها شغّالة',
  allBut: (n) => (n === 1 ? 'واحدة مقفولة' : `${num(n)} مقفولين`),
  changed: (n) => (n === 1 ? 'واحدة اتغيّرت' : `${num(n)} اتغيّروا`),
  with: (a, b) => `${a} محتاجة ${b}، فالاتنين اتغيّروا مع بعض.`,
  look: 'الشكل',
  lookWhy: 'اللي عملاءها بيشوفوه وهم داخلين',
  colour: 'اللون',
  anyColour: 'أي لون',
  hue: 'اللون نفسه',
  shade: 'الدرجة',
  code: 'كود اللون',
  eye: 'خد لون من الشاشة',
  logo: 'اللوجو',
  logoAdd: 'ضيف اللوجو',
  logoWhy: 'ألوانه هتظهر هنا تختار منها',
  logoBad: {
    type: 'اختار صورة PNG أو JPEG أو WebP',
    big: 'الصورة أكبر من 20 ميجا',
    read: 'الصورة دي مش بتتفتح',
  },
  reads: (r) => `الكلام الأبيض واضح عليه (${iso(`${r}:1`)})`,
  readsDark: (r) => `الكلام عليه هيبقى غامق (${iso(`${r}:1`)})`,
  corners: 'الحواف',
  corner: { compact: 'حادة', standard: 'عادية', rounded: 'ناعمة' },
  tone: 'الخلفية',
  tones: { neutral: 'محايدة', warm: 'دافية', cool: 'باردة' },
  signIn: 'دخول',
  hello: 'أهلًا بيك',
  save: (n) =>
    n > 2
      ? `احفظ ${n} ${n <= 10 ? 'تغييرات' : 'تغيير'}`
      : n === 2
        ? 'احفظ التغييرين'
        : 'احفظ',
  saving: 'بيتحفظ',
  saved: 'اتحفظ',
  undoAll: 'رجّع',
  others: (n) => `و${n} كمان`,
  undoOne: (x) => `رجّع: ${x}`,
  again: 'جرّب تاني',
  bad: 'ماتحفظش. مفيش حاجة اتغيّرت. جرّب تاني.',
  why: {
    changed_elsewhere: 'حد تاني غيّر ده وإنت بتعدّل. راجعه واحفظ تاني.',
    seats_taken: 'فيه أماكن اتشغلت وإنت بتعدّل. راجع الرقم.',
    no_place: 'أكتر حاجة 3 باقات لنفس المدة.',
    invalid_package: 'فيه باقة ناقصها اسم أو سعر',
    owner_email: 'راجع إيميل المسؤول',
    owner_email_taken: 'الإيميل ده مستخدم في حساب تاني',
    owner_name: 'المسؤول ناقصه اسم',
    owner_gone: 'الشخص ده مش متاح دلوقتي. اختار حد تاني.',
    workspace_stopped:
      'المساحة مش مفتوحة دلوقتي. رجّعها الأول، وبعدها غيّر المسؤول.',
    address_taken: 'العنوان ده اتحجز حالًا. ده واحد متاح.',
    logo: 'اللوجو ماوصلش، فمفيش حاجة اتحفظت. جرّب تاني.',
    busy: 'كان فيه حاجة تانية بتتحفظ في نفس اللحظة. جرّب تاني.',
    denied: 'اتسجّل خروجك. ادخل تاني وارجع، التعديلات هتفضل هنا.',
  },
  fix: {
    prices: 'فيه باقة ناقصها اسم أو سعر',
    owner: 'المسؤول ناقصه اسم أو إيميل',
    seats: '',
    coaches: '',
    sales: '',
  },
  held: 'تعديلات لسه ماتحفظتش',
  part: {
    seats: 'الأماكن',
    share: 'النصيب',
    prices: 'الباقات',
    owner: 'المسؤول',
    coaches: 'أماكن المدربين',
    sales: 'أماكن السيلز',
    off: 'المزايا',
    colour: 'اللون',
    corners: 'الحواف',
    tone: 'الخلفية',
    logo: 'اللوجو',
  },
  makeTitle: 'المساحة الجديدة اسمها إيه؟',
  makeName: 'اسم المساحة',
  makeGo: 'كمّل',
  address: 'العنوان',
  addressFree: 'متاح',
  addressTaken: 'محجوز',
  addressBad: 'حروف إنجليزي وأرقام وشرطة بس',
  addressAsk: 'بنشوف',
  addressWhy: 'العنوان مش بيتغيّر بعد ما تتفتح.',
  addressEdit: 'غيّر العنوان',
  like: 'ابدأ زي',
  likeWhy: 'بتاخد الباقات والنصيب والأماكن والمزايا',
  takes: (n, share, seats) =>
    `هتاخد ${packs(n)}، و${iso(share)} لـ LIFTER، و${seats === null ? 'أماكن من غير حد' : count('مكان واحد', 'مكانين', 'أماكن', 'مكان')(seats)}، والمزايا. من غير عملاء ولا فريق ولا فلوس.`,
  notRead: 'ماقدرناش نقراها. دوس عليها تاني.',
  liked: (x) => `زي \u2068${x}\u2069`,
  ready: 'جاهزة لأول عميل',
  missing: 'ممكن تتفتح دلوقتي. العملاء ينضموا لما يبقى فيها باقة.',
  addNow: 'ضيف باقة',
  openIt: (x) => `افتح \u2068${x}\u2069`,
  opening: 'بتتفتح',
  openBad: 'ماتفتحتش. مفيش حاجة ضاعت. جرّب تاني.',
  later: 'بعدين',
  throwAway: 'امسح المسودة',
  later_: 'ممكن بعدين',
  needName: 'محتاجة اسم الأول',
  isOpen: (x) => `\u2068${x}\u2069 اتفتحت`,
  link: 'اعمل أول لينك',
  sameNot:
    'كانت اتفتحت خلاص باختياراتك الأولى. اللي غيّرته بعدها مستني الحفظ جوّه.',
  logoNot: 'اللوجو ماوصلش. مستني الحفظ جوّه.',
  invitedTo: (x) => `الدعوة في الطريق لـ ${iso(x)}.`,
  partial: 'أرقام الفلوس مش متاحة دلوقتي. الباقي كله محدّث.',
  retry: 'محاولة تانية',
  failed: {
    title: 'المساحات ماظهرتش',
    hint: 'البيانات في أمان. ممكن يكون النت، والمحاولة تاني بتحلها.',
  },
  rest: { title: 'باقي التفاصيل ماظهرتش', none: 'مفيش مساحة بالعنوان ده' },
  linkWhy: 'أول لينك تسجيل بيشتغل مرة واحدة ولمدة 24 ساعة.',
  empty: 'لسه مفيش مساحات',
  emptyWhy: 'أول واحدة محتاجة اسم بس.',
};
export const words = (l: Locale): Words => (l === 'ar' ? ar : en);

/** Arabic text is never tightened. */
export const arabic = (s: string) =>
  /[\u0600-\u06ff]/.test(s) ? '' : undefined;
