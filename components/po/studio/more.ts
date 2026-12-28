/** Words added when The Year was pushed further. Arabic is everyday Egyptian and speaks to nobody's gender. */
import type { Locale } from '../../../lib/design/preferences';
import { num } from './copy';
import type { Change } from '../../../lib/platform-owner/workspace-studio-model';

const iso = (v: string) => `\u2066${v}\u2069`;
const bdi = (v: string) => `\u2068${v}\u2069`;
const s = (n: number, one: string, many: string) =>
  `${num(n)} ${n === 1 ? one : many}`;
const pick =
  (one: string, two: string, few: string, many: string) => (n: number) =>
    n === 1
      ? one
      : n === 2
        ? two
        : `${num(n)} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`;
/** The first name is enough next to the person's own row. */
const first = (name: string) => name.trim().split(/\s+/)[0]!;
export type Kind = 'all' | 'seats' | 'member' | 'feature' | 'look' | 'state';

const en = {
  share: (n: number, of: number) => {
    const p = (n / Math.max(1, of)) * 100;
    return n && p < 1 ? 'Under 1%' : `${Math.round(p)}%`;
  },
  glance: {
    all: (p: string, of: number) => `${p} of all ${s(of, 'client', 'clients')}`,
    coach: (p: string, of: number, name: string) =>
      `${p} of ${first(name)}’s ${s(of, 'client', 'clients')}`,
    alone: (p: string, of: number) => `${p} of the ${num(of)} without a coach`,
    seats: (p: string, of: number) =>
      `${p} of the ${s(of, 'seat', 'seats')} in use`,
    open: (n: number) => (n === 1 ? 'See this client' : `See these ${num(n)}`),
    review: 'Review sign-ups',
    ends: (n: number): string =>
      n === 1 ? 'subscription ends' : 'subscriptions end',
    names: (names: string[], more: number) =>
      more
        ? `${names.join(', ')} and ${num(more)} more`
        : names.join(names.length > 2 ? ', ' : ' and '),
  },
  manage: {
    word: 'Manage',
    open: 'Manage workspace',
    address: 'Workspace address',
    copy: 'Copy',
    copied: 'Copied',
    suspend: 'Suspend workspace',
    suspendWhy: 'Closes the doors for now. Everything is kept.',
    archive: 'Archive workspace',
    archiveWhy: 'Takes it off your lists. People keep working.',
    unarchive: 'Take out of the archive',
    unarchiveWhy: 'Puts it back in your lists.',
    resume: 'Reactivate workspace',
    resumeWhy: 'The team and clients can sign in again.',
    back: 'Back',
    failed: 'That didn’t go through. Nothing changed.',
    ask: {
      suspend: 'Suspend it now?',
      archive: 'Archive it?',
    },
    then: {
      suspend: (clients: number, team: number) => [
        `${s(clients, 'client', 'clients')} and ${s(team, 'team member', 'team members')} can’t sign in`,
        'Nothing is deleted, and seats stay as they are',
        'You can reactivate it at any time',
      ],
      archive: () => [
        'It leaves your workspace lists and search',
        'The team and clients keep signing in as usual',
        'You can take it out of the archive at any time',
      ],
    },
    go: { suspend: 'Suspend', archive: 'Archive' },
    busy: { suspend: 'Suspending', archive: 'Archiving' },
  },
  today: {
    say: {
      ending: 'End in the next 14 days',
      expired: 'Expired, still in a seat',
      alone: 'Without a coach',
      awaiting: 'Approved, not started yet',
    },
    verb: {
      follow: 'Follow up',
      review: 'Review',
      assign: 'Assign',
      see: 'See them',
    },
    ends: (n: number) => `${s(n, 'ends', 'end')} in the next 14 days`,
    firstEnd: (d: string) => `The first on ${d}`,
    expired: (n: number) =>
      n === 1
        ? '1 expired, still in a seat'
        : `${num(n)} expired, still in seats`,
    expiredWhy: (free: number | null) =>
      free === null
        ? 'Renewing keeps the account and its plan'
        : free
          ? `${s(free, 'seat', 'seats')} still free`
          : 'Renew them or free the seats',
    awaiting: (n: number) =>
      n === 1
        ? '1 approved, not started yet'
        : `${num(n)} approved, not started yet`,
    awaitingWhy: (free: number | null, n: number) =>
      free === null || free >= n
        ? 'A seat is taken when they start'
        : free
          ? `Only ${s(free, 'seat', 'seats')} left for them`
          : 'They can’t start until a seat is free',
    alone: (n: number) =>
      n === 1 ? '1 client has no coach' : `${num(n)} clients have no coach`,
    aloneWhy: 'Nobody follows them yet',
    fortnight: 'Subscriptions ending in the next 14 days, day by day',
  },
  year: {
    in: (m: string) => `Changes in ${m}`,
    none: 'No changes',
    rest: (n: number) => `${num(n)} more`,
    open: (n: number) => (n === 1 ? 'The one change' : `All ${num(n)} changes`),
    close: 'Back to the chart',
  },
  history: {
    label: 'Workspace changes',
    kinds: {
      all: 'All',
      seats: 'Seats',
      member: 'Team',
      feature: 'Features',
      look: 'Appearance',
      state: 'Open and closed',
    } as Record<Kind, string>,
    filter: 'Show only',
    nobody: 'Not recorded',
    nobodyWhy: 'This record has no name on it',
    added: (n: string) => `${n} more`,
    fewer: (n: string) => `${n} fewer`,
    limitOff: 'No limit',
    limitOn: 'First limit',
    deleted: (n: number) =>
      `${s(n, 'expired account', 'expired accounts')} deleted`,
    noName: 'Name not recorded',
    left: {
      workspace_owner: 'No longer an owner',
      trainer: 'Left the coaches',
      sales: 'Left sales',
    },
    leftTeam: 'left the team',
    renamed: 'Name or address edited',
    papers: 'Document design published',
    papersPlain: 'Documents back to LIFTER’s design',
    papersWhy: 'Invoices and plan files',
    on: 'On',
    off: 'Off',
    joined: {
      workspace_owner: 'New owner',
      trainer: 'New coach',
      sales: 'New in sales',
    },
    look: {
      colour: 'Brand colour',
      corners: 'Corners',
      turned: (what: string, from: string, to: string): string =>
        `${what}: ${from} to ${to}`,
      tone: 'Background',
      images: (n: number) => s(n, 'picture', 'pictures'),
      signin: {
        smoke: 'Sign-in with moving smoke',
        coach: 'Sign-in with a picture',
      },
      some: 'New look published',
      plain: 'Back to LIFTER’s look',
    },
    state: {
      opened: 'Workspace opened',
      suspended: 'Suspended',
      resumed: 'Reactivated',
      archived: 'Archived',
      restored: 'Taken out of the archive',
    } as Record<
      'opened' | 'suspended' | 'resumed' | 'archived' | 'restored',
      string
    >,
    stateWhy: {
      opened: 'The first record',
      suspended: 'Nobody could sign in',
      resumed: 'Sign-in opened again',
      archived: 'Left the lists',
      restored: 'Back in the lists',
    } as Record<
      'opened' | 'suspended' | 'resumed' | 'archived' | 'restored',
      string
    >,
    empty: 'Nothing of this kind yet',
    older: 'Earlier changes',
    beginning: 'This is where the record starts',
    showAll: 'Show everything',
  },
  seats: {
    held: (n: number) => `${num(n)} of them expired`,
    linksOff:
      'No new registration links while every seat is taken. Links already sent ask people to contact their coach, and work again once a seat opens, until they expire.',
    linksBack: 'Registration links work again after saving.',
    linksWill: 'Registration links will pause after saving.',
  },
  team: {
    more: (name: string) => `More about ${name}`,
    of: (p: string) => `${p}`,
    all: (n: number) =>
      n === 1 ? 'See the client' : `See all ${num(n)} clients`,
    coach: 'Coach’s page',
    openSeat: 'Open coach seat',
    openSeats: (n: number) =>
      n === 1 ? '1 seat is open' : `${num(n)} seats are open`,
    invite: 'A second coach shares the load from day one.',
    assign: 'Assign them',
  },
  features: {
    needs: (n: string) => `Needs ${n}`,
    pulls: 'Goes off with it',
    brings: 'Comes on with it',
  },
  look: {
    other: { phone: 'On phones', computer: 'On computers' },
    modes: {
      style: 'Colour and shape',
      images: 'Pictures',
      signin: 'Sign-in page',
    },
    parts: 'What to change',
    screens: {
      home: 'Client app',
      join: 'Registration',
      signin: 'Sign-in',
      wait: 'Waiting',
    },
    colours: 'Ready colours',
    corners: 'Corners',
    tone: 'Background',
    plain: 'Use LIFTER’s look',
    /** Where a client really meets each picture. */
    where: (id: string): string =>
      id === 'mascot'
        ? 'While the sign-up waits for approval'
        : id === 'login-coach'
          ? 'Beside the sign-in form'
          : id.endsWith('ready')
            ? 'When the plan is published'
            : id.endsWith('burnt')
              ? 'If the plan is late'
              : 'While the plan is being prepared',
    slot: {
      logo: ['Logo', 'Beside the name on the registration page'],
      banner: ['Banner', 'Beside the registration form'],
    } as Record<'logo' | 'banner', [string, string]>,
    yours: 'Yours',
    lifter: 'LIFTER’s',
    noImage: 'None yet',
    drop: 'Drop a picture here or choose one',
    dropNow: 'Drop it here',
    choose: 'Choose a picture',
    replace: 'Replace',
    remove: 'Go back to LIFTER’s',
    removeOwn: 'Remove',
    undo: 'Undo',
    use: 'Use this picture',
    cancel: 'Cancel',
    zoom: 'Size',
    frame: 'Drag the picture to place it. Arrow keys work too.',
    size: (w: number, h: number) => `${w} × ${h} or larger is sharpest`,
    small: 'Smaller than the frame, so it may look soft.',
    types: 'JPG, PNG or WebP',
    bad: {
      type: 'That file isn’t a picture we can use. Try JPG, PNG or WebP.',
      big: 'That file is over 20 MB. Try a smaller one.',
      read: 'That picture wouldn’t open. Try another one.',
      send: 'The picture didn’t upload. It’s still here.',
    },
    again: 'Try again',
    sending: 'Uploading',
    changed: 'New',
    gone: 'Will be removed',
    signin: {
      smoke: ['Moving smoke', 'Calm and always the same'],
      coach: ['Your picture', 'A coach, the gym or the team'],
      need: 'Add a picture to use this style.',
      picture: 'Sign-in picture',
      follows:
        'The name and the button colour follow the workspace on their own.',
    } as {
      smoke: [string, string];
      coach: [string, string];
      need: string;
      picture: string;
      follows: string;
    },
    unsent: (n: number) => s(n, 'change', 'changes'),
    reset: 'Everything back to LIFTER’s look',
    join: {
      by: (n: string) => `Invited by ${n}`,
      title: 'Your journey starts here',
      body: 'Share the basics first. Health and goal questions come after approval.',
      name: 'Full name',
      phone: 'Phone',
      go: 'Send request',
      aside: 'A plan made for you, from day one',
      asideBody:
        'Training and food built around you, with a coach following every step.',
    },
    wait: {
      steps: ['Sign-up', 'Approval', 'Your plan'],
      pending: 'Your coach is reviewing your request',
      pendingBody:
        'Once approved, we will open a short form so we can start preparing your plans.',
      day: (n: string) => `Day ${n} of 5`,
      plan: 'Your plan is being prepared',
    },
  },
  start: {
    owner: ['Owner', 'Someone runs it day to day'],
    coach: ['First coach', 'Clients need someone to follow them'],
    look: ['Its look', 'Clients see your colours'],
    link: ['First registration link', 'Clients join from it'],
    first: ['First sign-up', 'Arrives through your link'],
    made: (d: string) => `Created ${d}`,
    waiting: 'Waiting for the first sign-up',
  } as Record<
    'owner' | 'coach' | 'look' | 'link' | 'first',
    [string, string]
  > & {
    made: (d: string) => string;
    waiting: string;
  },
  list: {
    stop: 'The real client list opens here, narrowed to:',
    n: (n: number) => s(n, 'client', 'clients'),
    none: 'without a coach',
    of: (c: string) => `with ${c}`,
    back: 'Back to the studio',
  },
};
export type More = typeof en;

const client = pick('عميل واحد', 'عميلين', 'عملاء', 'عميل');
const seat = pick('مكان واحد', 'مكانين', 'أماكن', 'مكان');
const ar: More = {
  share: (n, of) => {
    const p = (n / Math.max(1, of)) * 100;
    return n && p < 1 ? 'أقل من 1%' : `${Math.round(p)}%`;
  },
  glance: {
    all: (p, of) => `${p} من كل العملاء (${num(of)})`,
    coach: (p, of, name) => `${p} من عملاء ${bdi(first(name))} (${num(of)})`,
    alone: (p, of) => `${p} من اللي لسه من غير مدرب (${num(of)})`,
    seats: (p, of) => `${p} من الأماكن المحجوزة (${num(of)})`,
    open: (n) => (n === 1 ? 'عرض العميل' : `عرض الـ${num(n)}`),
    review: 'مراجعة التسجيلات',
    ends: (n) => (n === 1 ? 'اشتراك بيخلص' : 'اشتراكات بتخلص'),
    names: (names, more) =>
      more
        ? `${names.map(bdi).join('، ')} و${num(more)} كمان`
        : names.map(bdi).join(names.length > 2 ? '، ' : ' و'),
  },
  manage: {
    word: 'إدارة',
    open: 'إدارة مساحة العمل',
    address: 'عنوان المساحة',
    copy: 'نسخ',
    copied: 'اتنسخ',
    suspend: 'إيقاف المساحة',
    suspendWhy: 'بتقفل الدخول مؤقتًا، وكل حاجة بتفضل محفوظة.',
    archive: 'أرشفة المساحة',
    archiveWhy: 'بتخرج من القوايم، والناس بتكمّل شغلها عادي.',
    unarchive: 'إخراج من الأرشيف',
    unarchiveWhy: 'بترجع تاني في القوايم.',
    resume: 'إعادة تشغيل المساحة',
    resumeWhy: 'الفريق والعملاء يقدروا يدخلوا تاني.',
    back: 'رجوع',
    failed: 'ماتمّتش، ومفيش حاجة اتغيّرت.',
    ask: { suspend: 'إيقافها دلوقتي؟', archive: 'أرشفتها؟' },
    then: {
      suspend: (c, team) => [
        `${client(c)} و${num(team)} من الفريق مش هيقدروا يدخلوا`,
        'مفيش حاجة بتتمسح، والأماكن بتفضل زي ما هي',
        'إعادة التشغيل متاحة في أي وقت',
      ],
      archive: () => [
        'بتخرج من قوايم المساحات ومن البحث',
        'الفريق والعملاء بيدخلوا زي ما هم',
        'إخراجها من الأرشيف متاح في أي وقت',
      ],
    },
    go: { suspend: 'إيقاف', archive: 'أرشفة' },
    busy: { suspend: 'جاري الإيقاف', archive: 'جاري الأرشفة' },
  },
  today: {
    say: {
      ending: 'اشتراك بيخلص خلال 14 يوم',
      expired: 'اشتراك خلص ومكان محجوز',
      alone: 'من غير مدرب',
      awaiting: 'موافق عليهم ولسه مابدأوش',
    },
    verb: {
      follow: 'متابعة',
      review: 'مراجعة',
      assign: 'توزيع',
      see: 'عرض',
    },
    ends: (n) =>
      `${pick('اشتراك واحد بيخلص', 'اشتراكين بيخلصوا', 'اشتراكات بتخلص', 'اشتراك بيخلص')(n)} خلال 14 يوم`,
    firstEnd: (d) => `أول واحد ${d}`,
    expired: (n) =>
      n === 1
        ? 'اشتراك واحد خلص ولسه حاجز مكان'
        : `${pick('', 'اشتراكين خلصوا', 'اشتراكات خلصت', 'اشتراك خلص')(n)} ولسه حاجزين أماكن`,
    expiredWhy: (free) =>
      free === null
        ? 'التجديد بيحافظ على الحساب والخطة'
        : free
          ? `لسه فاضي ${seat(free)}`
          : 'التجديد أو تفضية الأماكن',
    awaiting: (n) =>
      n === 1
        ? 'عميل واحد اتوافق عليه ولسه مابدأش'
        : `${client(n)} اتوافق عليهم ولسه مابدأوش`,
    awaitingWhy: (free, n) =>
      free === null || free >= n
        ? 'المكان بيتحجز لما الاشتراك يبدأ'
        : free
          ? `فاضل لهم ${seat(free)} بس`
          : 'البداية مستنية مكان يفضى',
    alone: (n) => `${client(n)} لسه من غير مدرب`,
    aloneWhy: 'لسه محدش بيتابعهم',
    fortnight: 'الاشتراكات اللي بتخلص خلال 14 يوم، يوم بيوم',
  },
  year: {
    in: (m) => `تغييرات ${m}`,
    none: 'مفيش تغييرات',
    rest: (n) => `${num(n)} كمان`,
    open: (n) =>
      n === 1
        ? 'التغيير الوحيد'
        : n === 2
          ? 'التغييرين'
          : `كل التغييرات (${num(n)})`,
    close: 'رجوع للرسم',
  },
  history: {
    label: 'تغييرات مساحة العمل',
    kinds: {
      all: 'الكل',
      seats: 'الأماكن',
      member: 'الفريق',
      feature: 'المزايا',
      look: 'الشكل',
      state: 'الفتح والإيقاف',
    },
    filter: 'عرض',
    nobody: 'غير مسجّل',
    nobodyWhy: 'السجل ده مفيش عليه اسم',
    added: (n) => `${n} زيادة`,
    fewer: (n) => `${n} أقل`,
    limitOff: 'من غير حد',
    limitOn: 'أول حد',
    deleted: (n) =>
      `اتمسح ${pick('حساب منتهي', 'حسابين منتهيين', 'حسابات منتهية', 'حساب منتهي')(n)}`,
    noName: 'الاسم غير مسجّل',
    left: {
      workspace_owner: 'خروج من المسؤولية',
      trainer: 'خروج من المدربين',
      sales: 'خروج من المبيعات',
    },
    leftTeam: 'خارج الفريق',
    renamed: 'تعديل الاسم أو العنوان',
    papers: 'شكل المستندات اتنشر',
    papersPlain: 'المستندات رجعت لشكل LIFTER',
    papersWhy: 'الفواتير وملفات الخطط',
    on: 'شغّالة',
    off: 'مقفولة',
    joined: {
      workspace_owner: 'مسؤول جديد',
      trainer: 'مدرب جديد',
      sales: 'مبيعات جديد',
    },
    look: {
      colour: 'لون البراند',
      corners: 'الحواف',
      turned: (what, from, to) => `${what}: من ${from} لـ ${to}`,
      tone: 'الخلفية',
      images: pick('صورة واحدة', 'صورتين', 'صور', 'صورة'),
      signin: { smoke: 'الدخول بدخان متحرك', coach: 'الدخول بصورة' },
      some: 'شكل جديد اتنشر',
      plain: 'رجوع لشكل LIFTER',
    },
    state: {
      opened: 'المساحة اتفتحت',
      suspended: 'اتوقفت',
      resumed: 'اشتغلت تاني',
      archived: 'اتأرشفت',
      restored: 'خرجت من الأرشيف',
    },
    stateWhy: {
      opened: 'أول سجل',
      suspended: 'الدخول كان مقفول',
      resumed: 'الدخول اتفتح تاني',
      archived: 'خرجت من القوايم',
      restored: 'رجعت للقوايم',
    },
    empty: 'لسه مفيش حاجة من النوع ده',
    older: 'تغييرات أقدم',
    beginning: 'السجل بيبدأ من هنا',
    showAll: 'عرض الكل',
  },
  seats: {
    held: (n) => `منهم ${num(n)} اشتراكهم خلص`,
    linksOff:
      'مفيش روابط تسجيل جديدة طول ما الأماكن كاملة. الروابط اللي اتبعتت بتطلب التواصل مع الكوتش، وبترجع تشتغل أول ما يفضى مكان لحد ما تنتهي.',
    linksBack: 'روابط التسجيل هترجع تشتغل بعد الحفظ.',
    linksWill: 'روابط التسجيل هتقف بعد الحفظ.',
  },
  team: {
    more: (name) => `تفاصيل ${name}`,
    of: (p) => p,
    all: (n) => (n === 1 ? 'عرض العميل' : `عرض كل العملاء (${num(n)})`),
    coach: 'صفحة المدرب',
    openSeat: 'مكان مدرب فاضي',
    openSeats: (n) =>
      n === 1 ? 'فاضل مكان واحد' : n === 2 ? 'فاضل مكانين' : `فاضل ${seat(n)}`,
    invite: 'مدرب تاني يقسم الشغل من أول يوم.',
    assign: 'توزيع على المدربين',
  },
  features: {
    needs: (n) => `محتاجة ${n}`,
    pulls: 'هتقف معاها',
    brings: 'هتشتغل معاها',
  },
  look: {
    other: { phone: 'على الموبايل', computer: 'على الكمبيوتر' },
    modes: { style: 'اللون والشكل', images: 'الصور', signin: 'صفحة الدخول' },
    parts: 'اللي هيتغيّر',
    screens: {
      home: 'تطبيق العميل',
      join: 'التسجيل',
      signin: 'الدخول',
      wait: 'الانتظار',
    },
    colours: 'ألوان جاهزة',
    corners: 'الحواف',
    tone: 'الخلفية',
    plain: 'شكل LIFTER',
    where: (id) =>
      id === 'mascot'
        ? 'والطلب مستني الموافقة'
        : id === 'login-coach'
          ? 'جنب نموذج الدخول'
          : id.endsWith('ready')
            ? 'لما الخطة تتنشر'
            : id.endsWith('burnt')
              ? 'لو الخطة اتأخرت'
              : 'والخطة بتتجهّز',
    slot: {
      logo: ['اللوجو', 'جنب الاسم في صفحة التسجيل'],
      banner: ['البانر', 'جنب نموذج التسجيل'],
    },
    yours: 'خاصة',
    lifter: 'صورة LIFTER',
    noImage: 'لسه مفيش',
    drop: 'سحب صورة هنا أو اختيارها من الجهاز',
    dropNow: 'مكانها هنا',
    choose: 'اختيار صورة',
    replace: 'تغيير',
    remove: 'رجوع لصورة LIFTER',
    removeOwn: 'إزالة',
    undo: 'الصورة اللي قبلها',
    use: 'استخدام الصورة',
    cancel: 'إلغاء',
    zoom: 'الحجم',
    frame: 'سحب الصورة بيحدد مكانها، والأسهم كمان.',
    size: (w, h) => `${iso(`${w} × ${h}`)} أو أكبر بتبقى أوضح`,
    small: 'أصغر من المساحة، فممكن تبان مش حادة.',
    types: 'JPG أو PNG أو WebP',
    bad: {
      type: 'الملف ده مش صورة تنفع. الأنواع المتاحة JPG أو PNG أو WebP.',
      big: 'الملف أكبر من 20 ميجا. محتاجة صورة أصغر.',
      read: 'الصورة مافتحتش. ممكن تجربة صورة تانية.',
      send: 'الصورة ماترفعتش، ولسه موجودة هنا.',
    },
    again: 'محاولة تانية',
    sending: 'جاري الرفع',
    changed: 'جديدة',
    gone: 'هتتشال',
    signin: {
      smoke: ['دخان متحرك', 'هادي وثابت على طول'],
      coach: ['صورة خاصة', 'مدرب أو الجيم أو الفريق'],
      need: 'الشكل ده محتاج صورة الأول.',
      picture: 'صورة صفحة الدخول',
      follows: 'الاسم ولون الزرار بيتغيّروا لوحدهم مع المساحة.',
    },
    unsent: pick('تغيير واحد', 'تغييرين', 'تغييرات', 'تغيير'),
    reset: 'رجوع كل حاجة لشكل LIFTER',
    join: {
      by: (n) => `دعوة من ${bdi(n)}`,
      title: 'رحلتك بتبدأ من هنا',
      body: 'البيانات الأساسية الأول، وأسئلة الصحة والهدف بعد الموافقة.',
      name: 'الاسم بالكامل',
      phone: 'الموبايل',
      go: 'إرسال الطلب',
      aside: 'خطة على مقاسك، من أول يوم',
      asideBody: 'تمرين وأكل معمولين ليك انت، وكوتش متابعك خطوة بخطوة.',
    },
    wait: {
      steps: ['التسجيل', 'الموافقة', 'الخطة'],
      pending: 'طلبك عند الكوتش دلوقتي',
      pendingBody: 'أول ما يوافق هنفتحلك الاستمارة علشان نبدأ نجهّز خطتك.',
      day: (n) => `اليوم ${n} من 5`,
      plan: 'الخطة بتتجهّز',
    },
  },
  start: {
    owner: ['المسؤول', 'حد يديرها كل يوم'],
    coach: ['أول مدرب', 'العملاء محتاجين حد يتابعهم'],
    look: ['الشكل', 'العملاء بيشوفوا ألوان المساحة'],
    link: ['أول لينك تسجيل', 'العملاء بينضموا منه'],
    first: ['أول تسجيل', 'بيوصل من اللينك'],
    made: (d) => `اتعمل ${d}`,
    waiting: 'في انتظار أول تسجيل',
  },
  list: {
    stop: 'قايمة العملاء الحقيقية بتفتح هنا، ومعروض فيها:',
    n: client,
    none: 'من غير مدرب',
    of: (c) => `مع ${bdi(c)}`,
    back: 'رجوع للاستوديو',
  },
};
export const more = (l: Locale): More => (l === 'ar' ? ar : en);
export const kindOf = (c: Change): Exclude<Kind, 'all'> =>
  c.what.on === 'seats' ||
  c.what.on === 'member' ||
  c.what.on === 'feature' ||
  c.what.on === 'look'
    ? c.what.on
    : c.what.on === 'left'
      ? 'member'
      : c.what.on === 'papers'
        ? 'look'
        : 'state';
