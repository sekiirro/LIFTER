/** Words added in Phase 2. Arabic is everyday Egyptian and speaks to nobody's gender. */
import type { Locale } from '../../../lib/design/preferences';
import { egp, num } from './copy';
import type { SeatKind } from '../../../lib/platform-owner/workspace-studio-model';

const pick =
  (one: string, two: string, few: string, many: string) => (n: number) =>
    n === 1
      ? one
      : n === 2
        ? two
        : `${num(n)} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`;
const s = (n: number, one: string, many: string) =>
  `${num(n)} ${n === 1 ? one : many}`;
/** Keeps a figure whole inside a right-to-left sentence. */
const iso = (v: string) => `\u2066${v}\u2069`;

const en = {
  year: {
    money: 'Money collected',
    moneyWhy: 'The deeper the shape, the more money came in that month.',
    peopleWhy: 'The higher the shape, the more clients joined that month.',
    /** `year`: January to December. Otherwise the twelve months up to now. */
    peopleAll: (n: number, year: boolean) =>
      `${num(n)} joined ${year ? 'this year' : 'in 12 months'}`,
    moneyAll: (v: string, year: boolean) =>
      `${v} came in ${year ? 'this year' : 'in 12 months'}`,
    soFar: (d: number, of: number) => `Day ${d} of ${of}`,
    whole: 'Full month',
    changed: (m: string) => `Changed in ${m}`,
    quiet: (m: string) => `Nothing changed in ${m}`,
    all: 'All changes',
    allTitle: 'Everything that changed',
    more: (n: number) => `${n} more`,
    moneyDown: 'Collections didn’t load',
    moneyDownBody: 'New clients and changes are up to date.',
    notLoaded: 'Not loaded',
    empty: 'The year fills in from the first client.',
  },
  today: {
    title: 'Clients today',
    training: (n: number, of: number) =>
      n === of ? 'all subscribed now' : `${num(n)} subscribed now`,
    all: 'All clients',
    look: 'Worth a look',
    fine: 'Nothing to follow up',
    fineBody: 'Everyone has a coach, and nobody ends in the next 14 days.',
    alone: (n: number) => `${s(n, 'client has', 'clients have')} no coach yet`,
    ending: (n: number) =>
      `${s(n, 'subscription ends', 'subscriptions end')} within 14 days`,
    expired: (n: number) =>
      `${s(n, 'expired client still holds', 'expired clients still hold')} ${n === 1 ? 'a seat' : 'seats'}`,
    awaiting: (n: number) =>
      `${s(n, 'approved client hasn’t', 'approved clients haven’t')} started`,
    share: (p: number) => (p < 1 ? 'under 1%' : `${p}%`),
    who: (names: string, more: number) =>
      more ? `${names} and ${num(more)} more` : names,
    back: 'Back to what needs a look',
    open: {
      pending: 'Review sign-ups',
      any: (n: number) => `Open ${s(n, 'client', 'clients')}`,
    },
    group: 'Client groups',
    drawn: (list: string) => `Clients by subscription: ${list}`,
  },
  down: {
    title: 'The studio didn’t open',
    body: 'We couldn’t reach this workspace’s details. Nothing in it has changed, and its team and clients aren’t affected.',
    again: 'Still not opening',
    againBody: (at: string) =>
      `The last try was at ${at}. It’s on our side, so trying again in a minute is the best next step.`,
    offline: 'You’re offline',
    offlineBody: 'The studio opens by itself when the connection is back.',
    trying: 'Reconnecting',
    others: 'These open separately',
    all: 'All workspaces',
    reached: 'Back online',
  },
  stale: {
    from: (t: string) => `Numbers from ${t}`,
    why: 'The last refresh didn’t work',
    fresh: 'Up to date',
  },
  resume: {
    ask: (n: string) => `Reactivate ${n}?`,
    body: 'The team and clients can sign in again right away.',
    go: 'Reactivate',
    noteTitle: 'Nobody can sign in',
    note: 'The workspace is suspended. Nothing has been deleted.',
    changed: 'Workspace reactivated',
    archived: 'Workspace archived',
  },
  start: {
    title: 'Ready for its first client?',
    left: (n: number) =>
      n ? `${s(n, 'step', 'steps')} left` : 'Everything is ready',
    owner: ['Give it an owner', 'Runs the workspace day to day'],
    coach: ['Add a coach', 'Clients need someone to follow them'],
    look: ['Choose its look', 'The colour clients will see'],
    link: ['Send a registration link', 'The first client joins from it'],
    go: {
      owner: 'Add owner',
      coach: 'Add coach',
      look: 'Open Appearance',
      link: 'Create link',
    },
    done: 'Done',
  },
  save: {
    save: 'Save',
    saving: 'Saving',
    saved: 'Saved',
    undo: 'Discard',
    failed: 'Didn’t save. Your changes are still here.',
    again: 'Try again',
    publish: 'Publish',
    publishing: 'Publishing',
    published: 'Published',
    n: (n: number) => s(n, 'unsaved change', 'unsaved changes'),
    some: 'Not saved yet',
    /** Somebody else published or switched something first. */
    theirs:
      'Someone changed this while it was open. Your changes are still here.',
    over: 'Save over it',
  },
  seats: {
    title: {
      clients: 'Client seats',
      trainers: 'Coach seats',
      sales: 'Sales seats',
    } as Record<SeatKind, string>,
    how: 'What takes a seat',
    howBody:
      'Clients whose subscription has started: active, frozen, expired, or with a start date moved to later. People waiting for approval or for their first start don’t take one yet.',
    howStaff:
      'Everyone with this role takes one seat. Lowering the limit never removes anybody.',
    mode: 'Limit',
    limited: 'Limited',
    open: 'No limit',
    limit: 'Seat limit',
    now: (v: string) => `now ${v}`,
    used: 'In use',
    free: 'Free',
    over: 'Over the limit',
    coming: 'On the way',
    held: 'held by expired',
    full: 'Share in use',
    full1: 'Full',
    drag: 'Drag to change the client seat limit',
    say: {
      openEnd: 'Clients can keep joining. Nothing will stop at a number.',
      nobody: (n: number) => `Room for the first ${s(n, 'client', 'clients')}.`,
      roomAll: (f: number, c: number) =>
        c
          ? `Room for ${num(f)} more. ${c === 1 ? 'The one' : `All ${num(c)}`} on the way will fit.`
          : `Room for ${num(f)} more.`,
      roomSome: (f: number, c: number) =>
        `Room for ${num(f)} more, and ${num(c)} are on the way.`,
      full: (c: number) =>
        c
          ? `Full, with ${num(c)} still on the way.`
          : 'Full. Nobody new can join until a seat is free.',
      over: (n: number, d: number) =>
        d >= n
          ? `${num(n)} too many. Saving will ask you to approve deleting ${n === 1 ? 'the account' : `the ${num(n)} accounts`} that expired first.`
          : d
            ? `${num(n)} too many, and only ${num(d)} expired ${d === 1 ? 'account' : 'accounts'} can go. It stays ${num(n - d)} over until others leave.`
            : `${num(n)} too many. Nobody is removed, and nobody new can join.`,
      staffFree: (n: number) => `${num(n)} free`,
      staffFull: 'Full',
      staffOver: (n: number) =>
        `${num(n)} over. Everyone stays, and nobody new can join.`,
      staffOpen: 'No limit',
    },
    change: (a: string, b: string) => `${a} to ${b}`,
    none: 'no limit',
    review: (n: number) => `Review ${s(n, 'account', 'accounts')}`,
    reviewTitle: (n: number) =>
      `Delete ${s(n, 'expired account', 'expired accounts')}?`,
    reviewBody: (limit: number, n: number) =>
      `Lowering the limit to ${num(limit)} removes ${n === 1 ? 'this account for good. It' : 'these accounts for good. They'} expired first.`,
    ended: (d: string) => `ended ${d}`,
    confirm: (n: number) => `Delete ${num(n)} and save`,
    keep: 'Keep everyone',
    /** While the accounts that would go are being read. */
    finding: 'Checking which accounts expired first',
    notFound: 'The expired accounts didn’t load, so nothing can be saved yet.',
    renewed: 'Things moved while this was open. Please look at the list again.',
    elsewhere: (v: string) =>
      `Someone changed client seats to ${v} while this was open.`,
    useTheirs: (v: string) => `Use ${v}`,
    useMine: (v: string) => `Keep ${v}`,
    min: 'The lowest limit is 1',
    empty: 'Empty seat',
  },
  team: {
    load: 'Clients per coach',
    none: 'No coach yet',
    noneWhy: 'Approved clients nobody is following',
    assign: 'Assign',
    sort: 'Order',
    sorts: { most: 'Most clients', least: 'Fewest', newest: 'Newest' },
    showAll: (n: number) => `Show all ${num(n)} coaches`,
    fewer: 'Show fewer',
    free: (n: number) =>
      n === 1 ? '1 coach seat free' : `${num(n)} coach seats free`,
    fullSeats: 'Coach seats are full',
    openSeats: 'No limit on coaches',
    addCoach: 'Add coach',
    addSeats: 'Add seats',
    addSales: 'Add sales',
    addOwner: 'Add owner',
    owner: 'Runs the workspace',
    ownerNone: 'Nobody runs this workspace yet',
    sales: 'Brings clients in',
    salesNone: 'No sales staff yet',
    noCoach: 'No coaches yet',
    noCoachBody: 'Clients can sign up, but nobody can follow them.',
    profile: 'Open profile',
    clients: (n: number) => `Open ${s(n, 'client', 'clients')}`,
    since: (d: string) => `Since ${d}`,
    summary: (c: number, n: number) =>
      `${s(c, 'coach', 'coaches')} following ${s(n, 'client', 'clients')}`,
    zero: 'No clients yet',
    person: (name: string, n: number) =>
      `${name}, ${s(n, 'client', 'clients')}`,
  },
  features: {
    on: (a: number, b: number) =>
      a === b ? 'Everything is on' : `${num(a)} of ${num(b)} on`,
    offList: 'Off now',
    allBack: 'Turn everything on',
    groups: {
      selling: 'Selling and money',
      coaching: 'Coaching',
      client: 'What clients open',
    },
    about: (n: string) => `About ${n}`,
    whenOff: 'When it’s off',
    needs: 'Needs',
    carries: 'Turns off with it',
    turnsOff: 'Will turn off',
    turnsOn: 'Will turn on',
    with: (n: string) => `Goes with ${n}`,
    brings: (n: string) => `Brings back ${n}`,
    hidden: 'After saving',
    backOn: 'Comes back as it was. Earlier data is still there.',
    keep: 'No data is deleted.',
  },
  look: {
    colour: 'Brand colour',
    custom: 'Custom colour',
    hex: 'Colour code',
    badHex: 'Six letters or numbers, like 0F766E',
    area: 'Strength of the colour',
    hue: 'Colour',
    pick: 'Pick from the screen',
    same: (r: string) => `White text reads clearly on it (${r}:1).`,
    dark: (r: string) => `Dark text goes on it so it reads clearly (${r}:1).`,
    adjusted: (r: string) =>
      `Buttons use a slightly deeper shade so the text stays clear (${r}:1).`,
    corners: 'Corners',
    corner: { compact: 'Tight', standard: 'Standard', rounded: 'Soft' },
    surface: 'Background',
    tone: { neutral: 'Neutral', warm: 'Warm', cool: 'Cool' },
    trial: 'Preview only',
    trialWhy: 'You can try these here. Publishing them isn’t possible yet.',
    screen: 'Screen',
    screens: { home: 'Client home', login: 'Sign-in' },
    device: 'Device',
    devices: { phone: 'Phone', desktop: 'Computer' },
    light: 'Light',
    dark2: 'Dark',
    mode: 'Light or dark',
    compare: 'Hold to compare',
    current: 'Current look',
    fresh: 'New look, not published',
    live: 'What clients see now',
    note: (n: number) =>
      n
        ? `${s(n, 'client', 'clients')} will see it next time they open the app.`
        : 'The first clients will see it.',
    images: 'Logo, banner and images',
    signin: 'Sign-in page style',
    presets: 'Ready colours',
    phone: {
      hi: 'Good morning',
      wait: 'Your weekly check-in is due today',
      plan: 'Workout plan',
      days: 'Training days: 4 · Rest days: 3',
      open: 'Open workout plan',
      food: 'Nutrition plan',
      openFood: 'Open',
      kcal: 'kcal',
      macros: ['Protein', 'Carbs', 'Fat'],
      tabs: ['Today', 'Workout', 'Nutrition', 'Progress'],
      signIn: 'Sign in',
      signBody: 'Enter your account email and password.',
      email: 'Email',
      password: 'Password',
      forgot: 'Forgot password?',
      tag: 'Where Champions Are Built.',
      tagWhy: 'A space for those who refuse to settle.',
    },
  },
};
export type Words = typeof en;

const client = pick('عميل واحد', 'عميلين', 'عملاء', 'عميل');
const ar: Words = {
  year: {
    money: 'فلوس اتحصّلت',
    moneyWhy: 'كل ما الشكل ينزل أكتر، يبقى دخل فلوس أكتر في الشهر ده.',
    peopleWhy: 'كل ما الشكل يعلى، يبقى انضم عملاء أكتر في الشهر ده.',
    peopleAll: (n, year) =>
      `${num(n)} انضموا ${year ? 'السنة دي' : 'في 12 شهر'}`,
    moneyAll: (v, year) => `دخل ${iso(v)} ${year ? 'السنة دي' : 'في 12 شهر'}`,
    soFar: (d, of) => `يوم ${d} من ${of}`,
    whole: 'الشهر كامل',
    changed: (m) => `اتغيّر في ${m}`,
    quiet: (m) => `مفيش تغييرات في ${m}`,
    all: 'كل التغييرات',
    allTitle: 'كل اللي اتغيّر',
    more: (n) => `${n} كمان`,
    moneyDown: 'التحصيل ماتحمّلش',
    moneyDownBody: 'العملاء الجداد والتغييرات محدّثة.',
    notLoaded: 'ماتحمّلش',
    empty: 'السنة هتبدأ تتملي من أول عميل.',
  },
  today: {
    title: 'العملاء النهارده',
    training: (n, of) =>
      n === of ? 'كلهم اشتراكهم شغّال' : `منهم ${num(n)} اشتراكهم شغّال`,
    all: 'كل العملاء',
    look: 'محتاج نظرة',
    fine: 'مفيش حاجة محتاجة متابعة',
    fineBody: 'كل العملاء معاهم مدرب، ومحدش اشتراكه بيخلص خلال 14 يوم.',
    alone: (n) => `${client(n)} لسه من غير مدرب`,
    ending: (n) =>
      `${pick('اشتراك واحد بيخلص', 'اشتراكين بيخلصوا', 'اشتراكات بتخلص', 'اشتراك بيخلص')(n)} خلال 14 يوم`,
    expired: (n) =>
      n === 1
        ? 'عميل واحد اشتراكه خلص ولسه واخد مكان'
        : `${client(n)} اشتراكهم خلص ولسه واخدين أماكن`,
    awaiting: (n) =>
      n === 1
        ? 'عميل واحد اتوافق عليه ولسه مابدأش'
        : `${client(n)} اتوافق عليهم ولسه مابدأوش`,
    share: (p) => (p < 1 ? 'أقل من 1%' : `${p}%`),
    who: (names, more) => (more ? `${names} و${num(more)} كمان` : names),
    back: 'رجوع للي محتاج نظرة',
    open: {
      pending: 'مراجعة التسجيلات',
      any: (n) => `فتح ${client(n)}`,
    },
    group: 'مجموعات العملاء',
    drawn: (list) => `العملاء حسب الاشتراك: ${list}`,
  },
  down: {
    title: 'الاستوديو مافتحش',
    body: 'بيانات مساحة العمل ماوصلتش. مفيش حاجة فيها اتغيّرت، والفريق والعملاء شغّالين عادي.',
    again: 'لسه مش بيفتح',
    againBody: (at) =>
      `آخر محاولة كانت ${at}. المشكلة من عندنا، والأحسن محاولة تانية بعد دقيقة.`,
    offline: 'مفيش إنترنت',
    offlineBody: 'الاستوديو هيفتح لوحده أول ما الاتصال يرجع.',
    trying: 'بنحاول نوصل',
    others: 'دول بيفتحوا لوحدهم',
    all: 'كل مساحات العمل',
    reached: 'الاتصال رجع',
  },
  stale: {
    from: (t) => `الأرقام من الساعة ${t}`,
    why: 'آخر تحديث ماتمّش',
    fresh: 'الأرقام محدّثة',
  },
  resume: {
    ask: (n) => `إعادة تشغيل ${n}؟`,
    body: 'الفريق والعملاء هيقدروا يدخلوا على طول.',
    go: 'إعادة التشغيل',
    noteTitle: 'محدش يقدر يدخل',
    note: 'مساحة العمل موقوفة. مفيش حاجة اتمسحت.',
    changed: 'المساحة اشتغلت تاني',
    archived: 'المساحة اتأرشفت',
  },
  start: {
    title: 'جاهزة لأول عميل؟',
    left: (n) =>
      n
        ? `فاضل ${pick('خطوة واحدة', 'خطوتين', 'خطوات', 'خطوة')(n)}`
        : 'كل حاجة جاهزة',
    owner: ['اختيار مسؤول', 'بيدير المساحة كل يوم'],
    coach: ['إضافة مدرب', 'العملاء محتاجين حد يتابعهم'],
    look: ['اختيار الشكل', 'اللون اللي العملاء هيشوفوه'],
    link: ['إرسال لينك تسجيل', 'أول عميل هينضم منه'],
    go: {
      owner: 'إضافة مسؤول',
      coach: 'إضافة مدرب',
      look: 'فتح الشكل',
      link: 'عمل لينك',
    },
    done: 'تم',
  },
  save: {
    save: 'حفظ',
    saving: 'جاري الحفظ',
    saved: 'اتحفظ',
    undo: 'تراجع',
    failed: 'التعديلات لسه ما اتحفظتش، وموجودة زي ما هي.',
    again: 'محاولة تانية',
    publish: 'نشر',
    publishing: 'جاري النشر',
    published: 'اتنشر',
    n: (n) =>
      `${pick('تغيير واحد', 'تغييرين', 'تغييرات', 'تغيير')(n)} من غير حفظ`,
    some: 'لسه ماتحفظش',
    theirs: 'حد تاني غيّرها والصفحة مفتوحة. التعديلات هنا لسه موجودة.',
    over: 'حفظ التعديلات دي',
  },
  seats: {
    title: {
      clients: 'أماكن العملاء',
      trainers: 'أماكن المدربين',
      sales: 'أماكن المبيعات',
    },
    how: 'مين بياخد مكان',
    howBody:
      'العملاء اللي اشتراكهم بدأ: شغّال أو متجمّد أو خلص، أو ميعاد بدايته اتأجّل. اللي مستنيين موافقة أو أول بداية لسه مش واخدين مكان.',
    howStaff: 'كل واحد بالدور ده بياخد مكان. تقليل الحد عمره ما بيشيل حد.',
    mode: 'الحد',
    limited: 'بحد',
    open: 'من غير حد',
    limit: 'حد الأماكن',
    now: (v) => `دلوقتي ${v}`,
    used: 'محجوز',
    free: 'فاضي',
    over: 'فوق الحد',
    coming: 'في الطريق',
    held: 'مع اشتراكات خلصت',
    full: 'نسبة المحجوز',
    full1: 'كامل',
    drag: 'السحب بيغيّر حد أماكن العملاء',
    say: {
      openEnd: 'العملاء يقدروا ينضموا من غير رقم يوقفهم.',
      nobody: (n) => `فيه مكان لأول ${client(n)}.`,
      roomAll: (f, c) =>
        c
          ? `فيه مكان لـ${num(f)} كمان، واللي في الطريق (${num(c)}) هيكفّيهم.`
          : `فيه مكان لـ${num(f)} كمان.`,
      roomSome: (f, c) => `فيه مكان لـ${num(f)} بس، وفي الطريق ${num(c)}.`,
      full: (c) =>
        c
          ? `كامل، ولسه في الطريق ${num(c)}.`
          : 'كامل. محدش جديد يقدر ينضم لحد ما مكان يفضى.',
      over: (n, d) =>
        d >= n
          ? `${num(n)} زيادة عن الحد. قبل الحفظ هتظهر الحسابات اللي خلصت الأول للموافقة على مسحها.`
          : d
            ? `${num(n)} زيادة، والحسابات المنتهية اللي ينفع تتمسح ${num(d)} بس. هيفضل ${num(n - d)} فوق الحد لحد ما غيرهم يمشي.`
            : `${num(n)} زيادة. محدش هيتشال، ومحدش جديد يقدر ينضم.`,
      staffFree: (n) => `فاضل ${num(n)}`,
      staffFull: 'كامل',
      staffOver: (n) =>
        `${num(n)} فوق الحد. الكل هيفضل موجود، ومحدش جديد يقدر ينضم.`,
      staffOpen: 'من غير حد',
    },
    change: (a, b) => `من ${a} لـ ${b}`,
    none: 'من غير حد',
    review: (n) => `مراجعة ${pick('حساب واحد', 'حسابين', 'حسابات', 'حساب')(n)}`,
    reviewTitle: (n) =>
      `مسح ${pick('حساب منتهي', 'حسابين منتهيين', 'حسابات منتهية', 'حساب منتهي')(n)}؟`,
    reviewBody: (limit, n) =>
      n === 1
        ? `تقليل الحد لـ${num(limit)} بيمسح الحساب ده نهائي. ده اللي اشتراكه خلص الأول.`
        : `تقليل الحد لـ${num(limit)} بيمسح الحسابات دي نهائي. دول اللي اشتراكهم خلص الأول.`,
    ended: (d) => `خلص ${d}`,
    confirm: (n) => `مسح ${num(n)} وحفظ`,
    keep: 'رجوع من غير تغيير',
    finding: 'جاري تحديد الحسابات اللي خلصت الأول',
    notFound: 'الحسابات المنتهية ماتحمّلتش، فالحفظ مش متاح لسه.',
    renewed: 'في حاجة اتغيّرت والصفحة مفتوحة. القايمة محتاجة نظرة تانية.',
    elsewhere: (v) => `حد تاني غيّر أماكن العملاء لـ${v} والصفحة مفتوحة.`,
    useTheirs: (v) => `اختيار ${v}`,
    useMine: (v) => `تثبيت ${v}`,
    min: 'أقل حد هو 1',
    empty: 'مكان فاضي',
  },
  team: {
    load: 'العملاء مع كل مدرب',
    none: 'لسه من غير مدرب',
    noneWhy: 'عملاء اتوافق عليهم ومحدش متابعهم',
    assign: 'توزيع',
    sort: 'الترتيب',
    sorts: { most: 'الأكتر', least: 'الأقل', newest: 'الأحدث' },
    showAll: (n) => `عرض كل المدربين (${num(n)})`,
    fewer: 'عرض أقل',
    free: (n) =>
      n === 1
        ? 'فاضل مكان مدرب واحد'
        : n === 2
          ? 'فاضل مكانين لمدربين'
          : `فاضل ${num(n)} ${n <= 10 ? 'أماكن' : 'مكان'} للمدربين`,
    fullSeats: 'أماكن المدربين كاملة',
    openSeats: 'المدربين من غير حد',
    addCoach: 'إضافة مدرب',
    addSeats: 'زيادة الأماكن',
    addSales: 'إضافة مبيعات',
    addOwner: 'إضافة مسؤول',
    owner: 'مسؤول عن المساحة',
    ownerNone: 'لسه محدش مسؤول عن المساحة',
    sales: 'فريق المبيعات',
    salesNone: 'لسه مفيش مبيعات',
    noCoach: 'لسه مفيش مدربين',
    noCoachBody: 'العملاء يقدروا يسجّلوا، بس مفيش حد يتابعهم.',
    profile: 'فتح الملف',
    clients: (n) => `فتح ${client(n)}`,
    since: (d) => `من ${d}`,
    summary: (c, n) =>
      `${pick('مدرب واحد', 'مدربين اتنين', 'مدربين', 'مدرب')(c)} مع ${client(n)}`,
    zero: 'لسه من غير عملاء',
    person: (name, n) => `${name}، ${client(n)}`,
  },
  features: {
    on: (a, b) =>
      a === b ? 'كل المزايا شغّالة' : `${num(a)} من ${num(b)} شغّالة`,
    offList: 'مقفول دلوقتي',
    allBack: 'تشغيل الكل',
    groups: {
      selling: 'البيع والفلوس',
      coaching: 'التدريب',
      client: 'اللي العميل بيفتحه',
    },
    about: (n) => `عن ${n}`,
    whenOff: 'لما تتقفل',
    needs: 'محتاجة',
    carries: 'بيتقفل معاها',
    turnsOff: 'هتتقفل',
    turnsOn: 'هتشتغل',
    with: (n) => `مع ${n}`,
    brings: (n) => `وهترجّع ${n}`,
    hidden: 'بعد الحفظ',
    backOn: 'هترجع زي ما كانت، والبيانات القديمة موجودة.',
    keep: 'مفيش بيانات بتتمسح.',
  },
  look: {
    colour: 'لون البراند',
    custom: 'لون خاص',
    hex: 'كود اللون',
    badHex: 'ستة حروف أو أرقام، زي 0F766E',
    area: 'قوة اللون',
    hue: 'اللون',
    pick: 'اختيار من الشاشة',
    same: (r) => `الكلام الأبيض عليه واضح (${iso(`${r}:1`)}).`,
    dark: (r) => `الكلام عليه غامق عشان يفضل واضح (${iso(`${r}:1`)}).`,
    adjusted: (r) =>
      `الزراير بتاخد درجة أغمق سنة عشان الكلام يفضل واضح (${iso(`${r}:1`)}).`,
    corners: 'الحواف',
    corner: { compact: 'حادة', standard: 'عادية', rounded: 'ناعمة' },
    surface: 'الخلفية',
    tone: { neutral: 'محايدة', warm: 'دافية', cool: 'باردة' },
    trial: 'للمعاينة بس',
    trialWhy: 'ينفع تتجرّب هنا، ونشرها لسه مش متاح.',
    screen: 'الشاشة',
    screens: { home: 'رئيسية العميل', login: 'الدخول' },
    device: 'الجهاز',
    devices: { phone: 'موبايل', desktop: 'كمبيوتر' },
    light: 'فاتح',
    dark2: 'غامق',
    mode: 'فاتح أو غامق',
    compare: 'ضغط مستمر للمقارنة',
    current: 'الشكل الحالي',
    fresh: 'شكل جديد لسه ما اتنشرش',
    live: 'اللي العملاء شايفينه دلوقتي',
    note: (n) =>
      n
        ? `${client(n)} ${n === 1 ? 'هيشوفه' : 'هيشوفوه'} لما التطبيق يتفتح تاني.`
        : 'أول العملاء هيشوفوه.',
    images: 'اللوجو والبانر والصور',
    signin: 'شكل صفحة الدخول',
    presets: 'ألوان جاهزة',
    phone: {
      hi: 'صباح الخير',
      wait: 'المتابعة الأسبوعية ميعادها النهارده',
      plan: 'خطة التمرين',
      days: 'أيام التمرين: 4 · أيام الراحة: 3',
      open: 'فتح خطة التمرين',
      food: 'خطة التغذية',
      openFood: 'فتح',
      kcal: 'سعر',
      macros: ['بروتين', 'كارب', 'دهون'],
      tabs: ['النهارده', 'التمرين', 'التغذية', 'التقدّم'],
      signIn: 'تسجيل الدخول',
      signBody: 'الإيميل وكلمة السر بتوع الحساب.',
      email: 'الإيميل',
      password: 'كلمة السر',
      forgot: 'نسيت كلمة السر؟',
      tag: 'هنا يُصنع الأبطال.',
      tagWhy: 'لمن لا يرضون بأقل من الأفضل.',
    },
  },
};
export const words = (l: Locale): Words => (l === 'ar' ? ar : en);
export const plusEgp = (n: number) => `+${egp(n)}`;
