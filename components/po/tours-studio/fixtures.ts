/*
 * Made-up tours and releases for the Product Tours showcase. Never real people or data.
 * Ids 7a…001, 7a…002, 7a…0ff and the 7b… releases are shared with the Releases showcase
 * (~/.lifter/shared/releases-and-tours/CONTRACT.md): change them in both or in neither.
 */
import type { Role } from '../../../lib/tours/find';
import type {
  Bilingual,
  Release,
  Tour,
  Portal,
  TourStep,
} from '../../../lib/platform-owner/releases';

export const SCENES = [
  'day',
  'empty',
  'one',
  'many',
  'long',
  'redesign',
  'worst',
  'slow',
  'savefail',
  'loading',
  'error',
  'crowd',
  /** Every save meets a newer one from another window. */
  'clash',
] as const;
export type Scene = (typeof SCENES)[number];

const L = (en: string, ar: string): Bilingual => ({ en, ar });

const s = (
  id: string,
  path: string,
  anchor: string | null,
  title: Bilingual,
  body: Bilingual = L('', ''),
  more: Partial<TourStep> = {},
): TourStep => ({
  id,
  path,
  anchor,
  title,
  body,
  placement: 'auto',
  spotlight: anchor !== null,
  waitForClick: false,
  optional: true,
  ...more,
});

const tid = (n: string) => `7a000000-0000-4000-8000-${n.padStart(12, '0')}`;
const rid = (n: string) => `7b000000-0000-4000-8000-${n.padStart(12, '0')}`;

export const TOUR_PRIORITIES: Tour = {
  id: tid('1'),
  name: 'Priorities, in one list',
  portal: 'trainer',
  updatedAt: '2026-12-22T09:00:00.000Z',
  steps: [
    s(
      'p1',
      '/priority',
      'tp-priority-filter',
      L('See one kind at a time', 'شوف نوع واحد في المرة'),
      L(
        'Choose Check-ins to see only the people waiting for a reply.',
        'اختار المتابعات عشان تشوف بس الناس اللي مستنية رد.',
      ),
    ),
    s(
      'p2',
      '/priority',
      'tp-nav-checkins',
      L('Every check-in lives here', 'كل المتابعات هنا'),
      L(
        'The number is how many are waiting for you.',
        'الرقم ده عدد اللي مستنيينك.',
      ),
      { waitForClick: true },
    ),
    s(
      'p3',
      '/trainer-check-ins',
      'tp-checkins-filter',
      L('Reply within a day', 'رد في خلال يوم'),
      L(
        'The clock starts when the client sends it. Late ones come first.',
        'الوقت بيتحسب من ساعة ما العميل بيبعت. المتأخر بييجي الأول.',
      ),
      { optional: false },
    ),
  ],
};

export const TOUR_AROUND: Tour = {
  id: tid('2'),
  name: 'Getting around the client app',
  portal: 'client',
  updatedAt: '2026-12-20T09:00:00.000Z',
  steps: [
    s(
      'a1',
      '/home',
      'today-workout',
      L('Your plan starts here', 'خطتك بتبدأ من هنا'),
      L(
        'Today’s workout is one tap away.',
        'تمرين النهارده على بعد دوسة واحدة.',
      ),
    ),
    s(
      'a2',
      '/home',
      'tab-workout',
      L('Your workout', 'تمرينك'),
      L('The whole week, day by day.', 'الأسبوع كله، يوم بيوم.'),
    ),
    s(
      'a3',
      '/home',
      'tab-nutrition',
      L('Your meals', 'أكلك'),
      L('What to eat, and what you can swap.', 'هتاكل إيه، وتقدر تبدّل إيه.'),
    ),
    s(
      'a4',
      '/home',
      'tab-progress',
      L('Your progress', 'تقدّمك'),
      L('Weight and measurements over time.', 'الوزن والقياسات مع الوقت.'),
    ),
    s(
      'a5',
      '/home',
      'bell',
      L('News from your coach', 'أخبار من الكوتش'),
      L(
        'New plans and replies show up here.',
        'الخطط الجديدة والردود بتظهر هنا.',
      ),
    ),
  ],
};

const TOUR_REQUESTS: Tour = {
  id: tid('3'),
  name: 'Answering food requests',
  portal: 'trainer',
  updatedAt: '2026-12-18T09:00:00.000Z',
  steps: [
    s(
      'r1',
      '/requests',
      'tp-requests-answer',
      L('Answer from one place', 'رد من مكان واحد'),
      L(
        'Offer another food, or decline with a reason.',
        'اقترح أكلة تانية، أو ارفض مع السبب.',
      ),
    ),
    s(
      'r2',
      '/requests',
      'tp-requests-tabs',
      L('Waiting, drafted, closed', 'مستني، في مسودة، مقفول'),
      L('Start with the ones waiting for you.', 'ابدأ باللي مستنيك.'),
    ),
    s(
      'r3',
      '/requests',
      'tp-nav-clients',
      L('See the whole client', 'شوف العميل كله'),
      L(
        'Their plan and history are one press away.',
        'خطته وتاريخه على بعد دوسة.',
      ),
    ),
    s(
      'r4',
      '/requests',
      'tp-requests-history',
      L('What you decided before', 'قررت إيه قبل كده'),
      L(
        'Earlier answers stay with the request.',
        'الردود القديمة بتفضل مع الطلب.',
      ),
      { optional: false },
    ),
  ],
};

const TOUR_DAY: Tour = {
  id: tid('4'),
  name: 'Your day at a glance',
  portal: 'trainer',
  updatedAt: '2026-12-15T09:00:00.000Z',
  steps: [
    s(
      'd1',
      '/',
      'tp-today-week',
      L('The next seven days', 'الـ 7 أيام الجاية'),
      L(
        'Plans and check-ins, on the day they are due.',
        'الخطط والمتابعات، في يومها.',
      ),
    ),
    s(
      'd2',
      '/',
      'tp-today-queue',
      L('Your queue', 'الشغل اللي قدامك'),
      L('Late work first, then today.', 'المتأخر الأول، وبعده النهارده.'),
    ),
    s(
      'd3',
      '/',
      'tp-today-rail',
      L('The things you do most', 'أكتر حاجات بتعملها'),
      L('Find a client, or start a template.', 'دوّر على عميل، أو ابدأ قالب.'),
    ),
    s(
      'd4',
      '/me',
      'tp-my-pay',
      L('What you earned', 'كسبت كام'),
      L(
        'Your pay for the month, as it is approved.',
        'مرتبك في الشهر، أول ما يتوافق عليه.',
      ),
    ),
  ],
};

const TOUR_REPORTS: Tour = {
  id: tid('5'),
  name: 'Reading your reports',
  portal: 'workspace_owner',
  updatedAt: '2026-12-10T09:00:00.000Z',
  steps: [
    s(
      'o1',
      '/reports',
      'wo-reports-tabs',
      L('Three reports, one month', '3 تقارير لشهر واحد'),
      L(
        'Collections, commissions and installments share the same month.',
        'التحصيل والعمولات والأقساط لنفس الشهر.',
      ),
    ),
    s(
      'o2',
      '/',
      'wo-home-insights',
      L('The month so far', 'الشهر لحد دلوقتي'),
      L(
        'The line adds up what was collected, day by day.',
        'الخط بيجمع التحصيلات يوم بيوم.',
      ),
    ),
    s(
      'o3',
      '/payments',
      'wo-payments-filter',
      L('Everything about money', 'كل حاجة عن الفلوس'),
      L(
        'Revenue, payments and reports sit side by side.',
        'الإيرادات والمدفوعات والتقارير جنب بعض.',
      ),
    ),
  ],
};

const TOUR_WEEK: Tour = {
  id: tid('6'),
  name: 'Your training week',
  portal: 'client',
  updatedAt: '2026-12-08T09:00:00.000Z',
  steps: [
    s(
      'w1',
      '/plans/workout',
      'workout-days',
      L('One day at a time', 'يوم بيوم'),
      L('Rest days are part of the plan.', 'أيام الراحة جزء من الخطة.'),
    ),
    s(
      'w2',
      '/plans/workout',
      'plan-notes',
      L('A note from your coach', 'ملاحظة من الكوتش'),
      L('Read it before you start.', 'اقراها قبل ما تبدأ.'),
    ),
    s(
      'w3',
      '/progress',
      'progress-measurements',
      L('See it change', 'شوف الفرق'),
      L(
        'Every measurement you send shows up here.',
        'كل قياس بتبعته بيظهر هنا.',
      ),
    ),
  ],
};

const TOUR_LINK: Tour = {
  id: tid('7'),
  name: 'Finding a registration link',
  portal: 'sales',
  updatedAt: '2026-12-05T09:00:00.000Z',
  steps: [
    s(
      'l1',
      '/registration-links',
      'sales-links-filter',
      L('Only the links still open', 'الروابط اللي لسه مفتوحة بس'),
      L('Valid ones can still be used.', 'الصالح منها لسه يتستخدم.'),
    ),
    s(
      'l2',
      '/registration-links',
      'sales-links-title',
      L('Make a new one here', ''),
      L('One link for each client.', ''),
    ),
  ],
};

const LONG_WORDS: [
  path: string,
  anchor: string | null,
  en: string,
  ar: string,
][] = [
  [
    '/',
    null,
    'Welcome to the new trainer app',
    'أهلاً بيك في تطبيق المدرب الجديد',
  ],
  ['/', 'tp-today-week', 'The next seven days', 'الـ 7 أيام الجاية'],
  [
    '/',
    'tp-today-queue',
    'Your queue, late work first',
    'الشغل اللي قدامك، المتأخر الأول',
  ],
  ['/', 'tp-today-rail', 'Shortcuts you use most', 'أكتر اختصارات بتستخدمها'],
  [
    '/',
    'tp-nav-priorities',
    'Priorities has its own place',
    'الأولويات بقى ليها مكان',
  ],
  [
    '/priority',
    'tp-priority-filter',
    'See one kind at a time',
    'شوف نوع واحد في المرة',
  ],
  ['/priority', 'tp-priority-list', 'Most urgent at the top', 'المستعجل فوق'],
  [
    '/priority',
    'tp-nav-checkins',
    'Every check-in lives here',
    'كل المتابعات هنا',
  ],
  [
    '/trainer-check-ins',
    'tp-checkins-filter',
    'Reply within a day',
    'رد في خلال يوم',
  ],
  [
    '/trainer-check-ins',
    'tp-checkins-list',
    'Late ones are marked',
    'المتأخر متعلّم عليه',
  ],
  [
    '/trainer-check-ins',
    'tp-nav-requests',
    'Food requests moved',
    'طلبات البدايل اتنقلت',
  ],
  [
    '/requests',
    'tp-requests-filter',
    'Waiting for you, or closed',
    'مستنيك، أو اتقفل',
  ],
  [
    '/requests',
    'tp-requests-answer',
    'Answer from one place',
    'رد من مكان واحد',
  ],
  ['/requests', 'tp-nav-clients', 'Your clients', 'عملاءك'],
  [
    '/clients',
    'wo-clients-search',
    'Find anyone by name',
    'دوّر على أي حد باسمه',
  ],
  ['/clients', 'wo-clients-table', 'Who needs you soon', 'مين هيحتاجك قريب'],
  ['/clients', 'tp-nav-mywork', 'Your own numbers', 'أرقامك إنت'],
  ['/me', 'tp-my-workload', 'Your work this month', 'شغلك الشهر ده'],
  ['/me', 'tp-my-pay', 'Your pay', 'مرتبك'],
  ['/me', null, 'That is everything', 'كده خلصنا'],
];

const TOUR_LONG: Tour = {
  id: tid('8'),
  name: 'Everything new for trainers',
  portal: 'trainer',
  updatedAt: '2026-12-23T09:00:00.000Z',
  steps: LONG_WORDS.map(([path, anchor, en, ar], i) =>
    s(`g${i + 1}`, path, anchor, L(en, ar), L('', ''), {
      waitForClick:
        anchor === 'tp-nav-priorities' || anchor === 'tp-nav-checkins',
    }),
  ),
};

const WORST: Tour[] = [
  {
    id: tid('91'),
    name: 'A complete walk through every single thing that changed for trainers in the winter release, including the parts that only moved',
    portal: 'trainer',
    updatedAt: '2026-12-24T09:00:00.000Z',
    steps: [
      s(
        'x1',
        '/priority',
        'tp-priority-filter',
        L(
          'A title nobody would write but the server accepts, long enough to reach a fourth line on a narrow phone screen',
          'عنوان محدش هيكتبه بس السيرفر بيقبله، طويل لدرجة إنه يوصل لسطر رابع على شاشة موبايل صغيرة',
        ),
        L(
          'pneumonoultramicroscopicsilicovolcanoconiosis_and_a_link_without_any_space_https://example.test/a/very/long/path/that/never/ends?with=parameters&and=more. Then a normal sentence follows, and another one after it, because some people explain everything they know in the very first step of the tour and only stop when they run out of room.',
          'كلام كتير جداً في أول خطوة، عشان فيه ناس بتشرح كل حاجة تعرفها مرة واحدة ومابتقفش غير لما المكان يخلص. وبعده لينك https://example.test/a/very/long/path وكلمة English في النص، ورقم 6,000.00 EGP، وجملة تانية وراها، وجملة تالتة عشان نتأكد إن الكارت لسه جوه الشاشة.',
        ),
      ),
      s('x2', '/priority', 'tp-priority-list', L('.', '.'), L('', '')),
      s(
        'x3',
        '/priority',
        null,
        L('🏋️ أحمد Ali 96 kg', '🏋️ أحمد Ali 96 كجم'),
        L('', ''),
      ),
    ],
  },
  {
    id: tid('92'),
    name: '1',
    portal: 'client',
    updatedAt: '2026-12-24T08:00:00.000Z',
    steps: [s('y1', '/home', 'tab-home', L('1', '1'))],
  },
  {
    id: tid('93'),
    name: 'جولة اسمها عربي طويل شوية عشان نشوفه بيبان إزاي في الصفحة الإنجليزي',
    portal: 'workspace_owner',
    updatedAt: '2026-12-24T07:00:00.000Z',
    steps: [
      s('z1', '/finance', 'wo-old', L('A page that left', 'صفحة مشيت')),
      s(
        'z2',
        '/reports',
        'wo-reports-table',
        L('Press the table', 'دوس على الجدول'),
        L('', ''),
        {
          waitForClick: true,
        },
      ),
    ],
  },
];

/* Releases: read only, never written from here. */
const release = (
  id: string,
  version: string,
  title: Bilingual,
  summary: Bilingual,
  status: Release['status'],
  publishAt: string | null,
  tour: string,
  portal: Release['portals'][number],
): Release => ({
  id,
  version,
  title,
  summary,
  status,
  publishAt,
  portals: [portal],
  contentMode: 'shared',
  screens: [
    {
      id: `${id}-1`,
      blocks: [
        { id: `${id}-h`, type: 'heading', text: title },
        { id: `${id}-t`, type: 'text', text: summary },
        {
          id: `${id}-b`,
          type: 'buttons',
          primary: {
            label: L('Show me around', 'فرّجني'),
            action: { kind: 'tour', tourId: tour },
          },
          secondary: {
            label: L('Maybe later', 'بعدين'),
            action: { kind: 'close' },
          },
        },
      ],
    },
  ],
  screensByPortal: {},
  audience: { scope: 'all' },
  presentation: 'modal',
  delivery: 'automatic',
  dismissal: 'once',
  tourIds: [tour],
  template: 'interactive',
  updatedAt: '2026-12-20T09:00:00.000Z',
});

export const RELEASES: Release[] = [
  release(
    rid('1'),
    '2.5',
    L('Priorities for trainers', 'الأولويات للمدربين'),
    L(
      'Everything that needs you today, in one list.',
      'كل اللي محتاجك النهارده في ليستة واحدة.',
    ),
    'scheduled',
    '2027-01-05T07:00:00.000Z',
    TOUR_PRIORITIES.id,
    'trainer',
  ),
  release(
    rid('2'),
    '2.4',
    L('A cleaner client app', 'تطبيق العميل بقى أوضح'),
    L(
      'A new home, clearer tabs and a short tour.',
      'رئيسية جديدة وتابات أوضح وجولة قصيرة.',
    ),
    'published',
    '2026-12-10T08:00:00.000Z',
    TOUR_AROUND.id,
    'client',
  ),
  release(
    rid('3'),
    '2.3',
    L('Reports by month', 'التقارير بالشهر'),
    L('Pick a month and see it all.', 'اختار شهر وشوف كله.'),
    'published',
    '2026-11-20T08:00:00.000Z',
    TOUR_REPORTS.id,
    'workspace_owner',
  ),
  release(
    rid('4'),
    '',
    L('A calmer Today', 'النهارده بقى أهدى'),
    L('Your day on one page.', 'يومك في صفحة واحدة.'),
    'draft',
    null,
    TOUR_DAY.id,
    'trainer',
  ),
];

const DAY = [
  TOUR_AROUND,
  TOUR_PRIORITIES,
  TOUR_REQUESTS,
  TOUR_DAY,
  TOUR_REPORTS,
  TOUR_WEEK,
  TOUR_LINK,
];

/** An owner who works in Arabic names tours in Arabic. */
const NAMES_AR: Readonly<Record<string, string>> = {
  [TOUR_PRIORITIES.id]: 'الأولويات في ليستة واحدة',
  [TOUR_AROUND.id]: 'لفّة في تطبيق العميل',
  [TOUR_REQUESTS.id]: 'الرد على طلبات الأكل',
  [TOUR_DAY.id]: 'يومك في نظرة',
  [TOUR_REPORTS.id]: 'إزاي تقرا التقارير',
  [TOUR_WEEK.id]: 'أسبوع التمرين',
  [TOUR_LINK.id]: 'فين لينك التسجيل',
  [TOUR_LONG.id]: 'كل الجديد للمدربين',
};

export function toursFor(
  scene: Scene,
  locale: 'en' | 'ar' = 'en',
): { tours: Tour[]; releases: Release[] } {
  const data = made(scene);
  return locale === 'en'
    ? data
    : {
        ...data,
        tours: data.tours.map((t) => ({
          ...t,
          name: NAMES_AR[t.id] ?? t.name,
        })),
      };
}

function made(scene: Scene): { tours: Tour[]; releases: Release[] } {
  switch (scene) {
    case 'empty':
    case 'loading':
    case 'error':
      return { tours: [], releases: [] };
    case 'one':
      return { tours: [TOUR_WEEK], releases: [] };
    case 'long':
      return { tours: [TOUR_LONG, ...DAY], releases: RELEASES };
    case 'worst':
      return { tours: [...WORST, ...DAY], releases: RELEASES };
    case 'many':
      return {
        tours: Array.from({ length: 64 }, (_, i) => {
          const base = DAY[i % DAY.length]!;
          return i < DAY.length
            ? base
            : {
                ...base,
                id: tid(String(1000 + i)),
                name: `${base.name} ${Math.floor(i / DAY.length) + 1}`,
                updatedAt: new Date(
                  Date.UTC(2026, 10, 30) - i * 864e5,
                ).toISOString(),
              };
        }),
        releases: RELEASES,
      };
    default:
      return { tours: DAY, releases: RELEASES };
  }
}

/**
 * The "crowd" scene: six kinds of people and 72 pages, as LIFTER may have one day. Only "New tour" is about it. The
 * extra pages borrow the photographs of real ones; nobody but this showcase ever sees them.
 */
const crowd = (
  id: string,
  name: Bilingual,
  like: readonly (readonly [Portal, string])[],
  pages: readonly (readonly [string, string])[],
): Role => ({
  id,
  name,
  pages: pages.map(([en, ar], i) => {
    const [portal, path] = like[i % like.length]!;
    return { id: `${id}:${i}`, portal, path, name: L(en, ar) };
  }),
});
const T_PAGES = [
  ['trainer', '/'],
  ['trainer', '/priority'],
  ['trainer', '/trainer-check-ins'],
  ['trainer', '/requests'],
  ['trainer', '/clients'],
  ['trainer', '/me'],
] as const;
const O_PAGES = [
  ['workspace_owner', '/'],
  ['workspace_owner', '/clients'],
  ['workspace_owner', '/payments'],
  ['workspace_owner', '/reports'],
] as const;
const C_PAGES = [
  ['client', '/home'],
  ['client', '/plans/workout'],
  ['client', '/plans/nutrition'],
  ['client', '/progress'],
  ['client', '/account/settings'],
] as const;
const S_PAGES = [
  ['sales', '/registration-links'],
  ['sales', '/'],
] as const;
export const CROWD: readonly Role[] = [
  crowd('trainer', L('Trainers', 'المدربين'), T_PAGES, [
    ['Today', 'النهارده'],
    ['Priorities', 'الأولويات'],
    ['Check-ins', 'المتابعات'],
    ['Food requests', 'طلبات البدائل'],
    ['Clients', 'العملاء'],
    ['My work', 'شغلي'],
    ['Client record', 'ملف العميل'],
    ['Client progress', 'تقدّم العميل'],
    ['Workout Lab', 'معمل التمرين'],
    ['Nutrition Lab', 'معمل الأكل'],
    ['Workout templates', 'قوالب التمرين'],
    ['Nutrition templates', 'قوالب التغذية'],
    ['Exercise library', 'مكتبة التمارين'],
    ['Food library', 'مكتبة الأكل'],
    ['Forms', 'الاستمارات'],
    ['Plan books and printing', 'كتب الخطط والطباعة'],
    ['Notifications', 'الإشعارات'],
    ['Settings', 'الإعدادات'],
  ]),
  crowd('workspace_owner', L('Workspace owners', 'أصحاب المساحات'), O_PAGES, [
    ['Home', 'الرئيسية'],
    ['Clients', 'العملاء'],
    ['Payments', 'المدفوعات'],
    ['Reports', 'التقارير'],
    ['Priorities', 'الأولويات'],
    ['Needs approval', 'محتاج موافقة'],
    ['Registration links', 'روابط التسجيل'],
    ['Forms', 'الاستمارات'],
    ['Packages', 'الباقات'],
    ['Revenue', 'الإيرادات'],
    ['Payroll', 'المرتبات'],
    ['Team', 'الفريق'],
    ['Team member', 'صفحة عضو الفريق'],
    ['Leaderboard', 'الترتيب'],
    ['Exercise library', 'مكتبة التمارين'],
    ['Workout templates', 'قوالب التمرين'],
    ['Food library', 'مكتبة الأكل'],
    ['Nutrition templates', 'قوالب التغذية'],
    [
      'Monthly quality, points and pay for the whole team',
      'الجودة الشهرية والنقط والمرتبات للفريق كله',
    ],
    ['Branding', 'الهوية'],
    ['Settings', 'الإعدادات'],
  ]),
  crowd('sales', L('Sales', 'السيلز'), S_PAGES, [
    ['Registration links', 'روابط التسجيل'],
    ['Home', 'الرئيسية'],
    ['Payments', 'المدفوعات'],
    ['Targets', 'التارجت'],
    ['Commissions', 'العمولات'],
    ['Settings', 'الإعدادات'],
  ]),
  crowd('client', L('Clients', 'العملاء'), C_PAGES, [
    ['Today', 'النهارده'],
    ['Workout', 'التمرين'],
    ['Nutrition', 'الأكل'],
    ['Progress', 'التقدّم'],
    ['Settings', 'الإعدادات'],
    ['Run a workout', 'ابدأ التمرين'],
    ['Exercise video', 'فيديو التمرين'],
    ['Meal alternatives', 'بدايل الوجبة'],
    ['Weekly check-in', 'المتابعة الأسبوعية'],
    ['My forms', 'استماراتي'],
    ['Subscription', 'الاشتراك'],
    ['Leaderboard', 'الترتيب'],
    ['Notifications', 'الإشعارات'],
  ]),
  crowd('reception', L('Reception', 'الاستقبال'), S_PAGES, [
    ['Today at the desk', 'النهارده في الاستقبال'],
    ['Attendance', 'الحضور'],
    ['New member', 'عضو جديد'],
    ['Payments', 'المدفوعات'],
    ['Lost and found', 'المفقودات'],
  ]),
  crowd('nutritionist', L('Nutritionists', 'أخصائيين التغذية'), T_PAGES, [
    ['Today', 'النهارده'],
    ['Food requests', 'طلبات البدائل'],
    ['Clients', 'العملاء'],
    ['Nutrition Lab', 'معمل الأكل'],
    ['Nutrition templates', 'قوالب التغذية'],
    ['Food library', 'مكتبة الأكل'],
    ['Check-ins', 'المتابعات'],
    ['Forms', 'الاستمارات'],
    ['My work', 'شغلي'],
  ]),
];

/** The "redesign" scene: names the page lost since the tours were written, as a real redesign would leave it. */
export const REDESIGN: Readonly<Record<string, readonly string[]>> = {
  '/priority': ['tp-priority-filter'],
  '/trainer-check-ins': ['tp-checkins-filter'],
};
export const REDESIGN_ADDS: Readonly<
  Record<string, Readonly<Record<string, string>>>
> = {
  // The same filters came back under another name: a likely match, for the owner to confirm.
  '/priority': { 'tp-priority-filter': 'tp-priority-filter-bar' },
};
