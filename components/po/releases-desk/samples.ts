/* Made-up updates: the examples that play on the empty page, and the sample page (/showcase/releases). Never real people
   or data; nothing here is saved or sent. */
import type { TemplateId } from '../../../lib/platform-owner/releases';
import type {
  Bilingual,
  Block,
  ButtonAction,
  Portal,
  Screen,
} from '../../../lib/platform-owner/releases';
import type { Row } from '../../../lib/releases/model';
import { TOUR_AROUND, TOUR_PRIORITIES } from '../tours-studio/fixtures';

export const SCENES = [
  'day',
  'empty',
  'one',
  'many',
  'long',
  'loading',
  'error',
] as const;
export type Scene = (typeof SCENES)[number];
export const TOURS = [TOUR_PRIORITIES, TOUR_AROUND];

export const WORKSPACES = [
  { id: '00000000-0000-4000-8000-0000000000a1', name: 'Nile Strength Club' },
  {
    id: '00000000-0000-4000-8000-0000000000a2',
    name: 'Zamalek Performance Lab',
  },
  { id: '00000000-0000-4000-8000-0000000000a3', name: 'Alexandria Barbell' },
  { id: '00000000-0000-4000-8000-0000000000a4', name: 'مركز القاهرة للياقة' },
  { id: '00000000-0000-4000-8000-0000000000a5', name: 'Iron Temple Gym' },
] as const;

const L = (en: string, ar: string): Bilingual => ({ en, ar });
const id = (n: number) =>
  `7b000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let seq = 0;
const b = () => `b${(seq += 1)}`;
const heading = (en: string, ar: string): Block => ({
  id: b(),
  type: 'heading',
  text: L(en, ar),
});
const text = (en: string, ar: string): Block => ({
  id: b(),
  type: 'text',
  text: L(en, ar),
});
/** `lift` is the part that changed (P8): it rises out of the picture. */
const image = (
  file: string,
  en: string,
  ar: string,
  lift?: { x: number; y: number; w: number; h: number },
): Block => ({
  id: b(),
  type: 'image',
  src: `/platform-owner/releases/shelf/${file}.webp`,
  alt: L(en, ar),
  ...(lift ? { lift } : {}),
});
type Btn = [string, string, ButtonAction];
const buttons = (p: Btn, s?: Btn): Block => ({
  id: b(),
  type: 'buttons',
  primary: { label: L(p[0], p[1]), action: p[2] },
  secondary: s ? { label: L(s[0], s[1]), action: s[2] } : null,
});
const screen = (...blocks: Block[]): Screen => ({
  id: `s${(seq += 1)}`,
  blocks,
});
const close: ButtonAction = { kind: 'close' };
const next: ButtonAction = { kind: 'next' };
const open = (path: string): ButtonAction => ({ kind: 'open', path });
const tour = (tourId: string): ButtonAction => ({ kind: 'tour', tourId });

const DAY = 86_400_000;
const ago = (days: number, hour = 10) => {
  const d = new Date(Date.now() - days * DAY);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

const make = (
  n: number,
  r: Partial<Row> & Pick<Row, 'title' | 'summary' | 'portals'>,
): Row => ({
  id: id(n),
  version: '',
  status: 'draft',
  publishAt: null,
  contentMode: 'shared',
  screens: [],
  screensByPortal: {},
  audience: { scope: 'all' },
  presentation: 'modal',
  delivery: 'history',
  dismissal: 'once',
  tourIds: [],
  template: 'simple',
  updatedAt: ago(0, 9),
  ...r,
});

function day(): Row[] {
  const checkins = screen(
    image(
      'checkins',
      'The new Check-ins page, late ones first',
      'صفحة المتابعات الجديدة، والمتأخر فوق',
      { x: 0.585, y: 0.64, w: 0.4, h: 0.17 },
    ),
    heading('Answer check-ins from one place', 'رد على المتابعات من مكان واحد'),
    text(
      'Late ones come first, and you can see the last three answers without leaving the page. Nothing you already replied to has moved.',
      '',
    ),
    buttons(
      ['See my check-ins', 'شوف متابعاتي', open('/trainer-check-ins')],
      ['Later', 'بعدين', close],
    ),
  );
  const forClients = screen(
    heading('Your coach replies faster now', 'الكوتش بيرد عليك أسرع دلوقتي'),
    text(
      'Send your weekly check-in as usual. When your coach answers, you will find it on your home page.',
      'ابعت المتابعة الأسبوعية زي ما أنت. أول ما الكوتش يرد، هتلاقي الرد في الصفحة الرئيسية.',
    ),
    buttons(['Got it', '', close]),
  );
  return [
    make(1, {
      version: '2.6',
      title: L('Check-ins, answered in one place', 'كل المتابعات في مكان واحد'),
      summary: L(
        'Late ones come first. Answer without leaving the page.',
        'المتأخر بييجي الأول، والرد من نفس الصفحة.',
      ),
      portals: ['trainer', 'client'],
      contentMode: 'per_portal',
      screens: [checkins],
      screensByPortal: { trainer: [checkins], client: [forClients] },
      updatedAt: ago(0, 9),
    }),
    make(2, {
      version: '2.5.2',
      title: L('Reports you can compare', 'تقارير تقدر تقارنها'),
      summary: L(
        'This month next to last month.',
        'الشهر ده جنب الشهر اللي فات.',
      ),
      portals: ['workspace_owner'],
      delivery: 'automatic',
      screens: [
        screen(
          image(
            'reports',
            'Reports with two months next to each other',
            'التقارير وفيها شهرين جنب بعض',
            { x: 0.7, y: 0.085, w: 0.285, h: 0.065 },
          ),
          heading(
            'This month, next to last month',
            'الشهر ده، جنب الشهر اللي فات',
          ),
          text(
            'Open Reports and choose any two months. The difference is written beside each figure.',
            'افتح التقارير واختار أي شهرين. الفرق مكتوب جنب كل رقم.',
          ),
          buttons(
            ['Open Reports', 'افتح التقارير', open('/reports')],
            ['Later', 'بعدين', close],
          ),
        ),
      ],
      attempt: { at: ago(1, 21), result: 'not_sent', key: '' },
      updatedAt: ago(1, 21),
    }),
    make(3, {
      title: L('Payment receipts', ''),
      summary: L('', ''),
      portals: ['workspace_owner'],
      screens: [screen(heading('', ''), buttons(['Got it', 'تمام', close]))],
      updatedAt: ago(6, 17),
    }),
    make(4, {
      version: '2.5.1',
      title: L(
        'Priorities, sorted by what is late',
        'الأولويات مترتبة بالمتأخر',
      ),
      summary: L(
        'One list for everything that needs you today.',
        'ليستة واحدة لكل اللي محتاجك النهارده.',
      ),
      portals: ['trainer'],
      status: 'scheduled',
      publishAt: ago(-5, 9),
      delivery: 'automatic',
      presentation: 'spotlight',
      screens: [
        screen(
          heading('One list, the latest first', 'ليستة واحدة، والمتأخر الأول'),
          text(
            'Plans, check-ins and food requests now stand in one list.',
            'الخطط والمتابعات وطلبات الأكل بقوا في ليستة واحدة.',
          ),
          buttons(
            ['Show me', 'ورّيني', tour(TOUR_PRIORITIES.id)],
            ['Later', 'بعدين', close],
          ),
        ),
      ],
      tourIds: [TOUR_PRIORITIES.id],
      updatedAt: ago(2, 12),
    }),
    make(5, {
      version: '2.5',
      title: L(
        'Friday morning, LIFTER rests',
        'الجمعة الصبح LIFTER هيريّح شوية',
      ),
      summary: L(
        'Two hours without the apps, from 04:00 to 06:00.',
        'ساعتين من غير التطبيقات، من 04:00 لـ 06:00.',
      ),
      portals: ['trainer', 'workspace_owner', 'sales', 'client'],
      status: 'published',
      publishAt: ago(1, 12),
      delivery: 'automatic',
      dismissal: 'until_finished',
      template: 'important',
      screens: [
        screen(
          heading('Friday, 04:00 to 06:00', 'الجمعة، من 04:00 لـ 06:00'),
          text(
            'The apps will not open for two hours while we move to faster machines. Everything you saved stays as it is.',
            'التطبيقات مش هتفتح لمدة ساعتين وإحنا بننقل لأجهزة أسرع. كل اللي حفظته هيفضل زي ما هو.',
          ),
          buttons(['I understand', 'فهمت', close]),
        ),
      ],
      reach: {
        views: 214,
        dismissals: 31,
        completions: 183,
        tour_completions: 0,
        drop_off_step: null,
      },
      updatedAt: ago(1, 12),
    }),
    make(6, {
      version: '2.4',
      title: L('A calmer client app', 'تطبيق العميل بقى أهدى'),
      summary: L(
        'Today first, then everything else.',
        'النهارده الأول، وبعده كل حاجة تانية.',
      ),
      portals: ['client'],
      status: 'published',
      publishAt: ago(13, 10),
      delivery: 'automatic',
      presentation: 'sheet',
      screens: [
        screen(
          image(
            'client-home',
            'The new home page: waiting for you, then today’s workout',
            'الصفحة الرئيسية الجديدة: اللي مستنيك، وبعده تمرين النهارده',
            { x: 0.035, y: 0.163, w: 0.93, h: 0.16 },
          ),
          heading('Today comes first', 'النهارده الأول'),
          text(
            'Your workout and your meals are at the top. What waits for you is above them.',
            'تمرينك وأكلك فوق، واللي مستني منك حاجة فوقيهم.',
          ),
          buttons(['Next', 'التالي', next]),
        ),
        screen(
          {
            id: b(),
            type: 'compare',
            before: '/platform-owner/releases/shelf/progress-before.webp',
            after: '/platform-owner/releases/shelf/progress-after.webp',
            beforeLabel: L('Before', 'قبل'),
            afterLabel: L('After', 'بعد'),
            alt: L(
              'The progress page before and after',
              'صفحة التقدّم قبل وبعد',
            ),
            position: 50,
          },
          heading(
            'Your progress, easier to read',
            'تقدّمك بقى أسهل في القراءة',
          ),
          buttons(
            ['Take a look around', 'خد لفّة', tour(TOUR_AROUND.id)],
            ['Later', 'بعدين', close],
          ),
        ),
      ],
      tourIds: [TOUR_AROUND.id],
      reach: {
        views: 168,
        dismissals: 57,
        completions: 104,
        tour_completions: 39,
        drop_off_step: 1,
      },
      updatedAt: ago(13, 10),
    }),
    make(7, {
      version: '2.3',
      title: L(
        'Registration links, one for each package',
        'روابط التسجيل، رابط لكل باقة',
      ),
      summary: L(
        'Choose the package first. The link carries it.',
        'اختار الباقة الأول، والرابط بيشيلها معاه.',
      ),
      portals: ['sales', 'workspace_owner'],
      status: 'published',
      publishAt: ago(5, 11),
      screens: [
        screen(
          heading('The link now knows the package', 'الرابط بقى عارف الباقة'),
          text(
            'Until now every person chose a package after opening the link, and some chose the wrong one. Now you choose it when you make the link, so the person only sees the package you agreed on, with its price and its length.',
            'لحد دلوقتي كل واحد كان بيختار الباقة بعد ما يفتح الرابط، وفي ناس كانت بتختار غلط. دلوقتي أنت بتختارها وأنت بتعمل الرابط، فالشخص بيشوف بس الباقة اللي اتفقتوا عليها، بسعرها ومدتها.',
          ),
          {
            id: b(),
            type: 'highlights',
            items: [
              {
                id: 'h1',
                icon: 'eye',
                title: L(
                  'Links you already sent still work',
                  'الروابط القديمة لسه شغالة',
                ),
                body: L(
                  'Nobody has to register again.',
                  'محدش محتاج يسجّل تاني.',
                ),
              },
              {
                id: 'h2',
                icon: 'shield',
                title: L('A link can be stopped', 'تقدر توقف أي رابط'),
                body: L(
                  'From its row, at any time.',
                  'من السطر بتاعه، في أي وقت.',
                ),
              },
            ],
          },
          buttons(['Got it', 'تمام', close]),
        ),
      ],
      reach: {
        views: 22,
        dismissals: 3,
        completions: 19,
        tour_completions: 0,
        drop_off_step: null,
      },
      updatedAt: ago(5, 11),
    }),
    make(8, {
      version: '2.2.1',
      title: L(
        'Food requests have their own page',
        'طلبات البدائل بقى ليها صفحة',
      ),
      summary: L(
        'Answer, suggest another food, or say no with a reason.',
        'رد، أو اقترح أكلة تانية، أو ارفض مع السبب.',
      ),
      portals: ['trainer'],
      status: 'published',
      publishAt: ago(9, 10),
      screens: [
        screen(
          image('requests', 'The Food requests page', 'صفحة طلبات البدائل', {
            x: 0.213,
            y: 0.245,
            w: 0.302,
            h: 0.255,
          }),
          heading('Every request in one page', 'كل الطلبات في صفحة واحدة'),
          text(
            'The client gets your answer the moment you send it.',
            'العميل بيوصله ردك أول ما تبعته.',
          ),
          buttons(
            ['Open Food requests', 'افتح طلبات البدائل', open('/requests')],
            ['Later', 'بعدين', close],
          ),
        ),
      ],
      reach: {
        views: 34,
        dismissals: 9,
        completions: 25,
        tour_completions: 0,
        drop_off_step: null,
      },
      updatedAt: ago(9, 10),
    }),
    make(10, {
      version: '2.4.1',
      title: L('Today, in a new order', 'صفحة النهارده بترتيب جديد'),
      summary: L(
        'What is late, what is due, and who is waiting.',
        'المتأخر، والمطلوب، واللي مستنيك.',
      ),
      portals: ['trainer'],
      status: 'published',
      publishAt: ago(3, 10),
      delivery: 'automatic',
      screens: [
        screen(
          {
            id: b(),
            type: 'video',
            src: '/platform-owner/releases/shelf/today.webm',
            caption: L('', ''),
          },
          heading('Your day opens on Today', 'يومك بيبدأ من صفحة النهارده'),
          text(
            'The week stands at the top, and your queue is under it, late ones first.',
            'الأسبوع فوق، وتحته الشغل اللي قدامك، والمتأخر الأول.',
          ),
          buttons(['Next', 'التالي', next]),
        ),
        screen(
          heading('Three things moved closer', '3 حاجات بقت أقرب'),
          {
            id: b(),
            type: 'highlights',
            items: [
              {
                id: 'h1',
                icon: 'bell',
                title: L(
                  'Replies have their own group',
                  'الردود ليها مجموعة لوحدها',
                ),
                body: L(
                  'Clients who asked you something stand together.',
                  'العملاء اللي سألوك في مكان واحد.',
                ),
              },
              {
                id: 'h2',
                icon: 'chart',
                title: L('Each day shows its load', 'كل يوم باين عليه شغله'),
                body: L(
                  'One dot for every plan and check-in.',
                  'نقطة لكل خطة ومتابعة.',
                ),
              },
              {
                id: 'h3',
                icon: 'zap',
                title: L('One press to start', 'تبدأ بدوسة واحدة'),
                body: L(
                  'The button opens the plan, not the client.',
                  'الزرار بيفتح الخطة على طول.',
                ),
              },
            ],
          },
          buttons(['Next', 'التالي', next]),
        ),
        screen(
          heading('Want to see where they went?', 'تحب تشوف راحت فين؟'),
          text('A short tour on your own page.', 'جولة قصيرة على صفحتك أنت.'),
          buttons(
            ['Show me', 'ورّيني', tour(TOUR_PRIORITIES.id)],
            ['Later', 'بعدين', close],
          ),
        ),
      ],
      tourIds: [TOUR_PRIORITIES.id],
      reach: {
        views: 41,
        dismissals: 12,
        completions: 27,
        tour_completions: 11,
        drop_off_step: 1,
      },
      updatedAt: ago(3, 10),
    }),
    make(9, {
      version: '2.2',
      title: L('Ramadan hours', 'مواعيد رمضان'),
      summary: L('Support hours during Ramadan.', 'مواعيد الدعم في رمضان.'),
      portals: ['trainer', 'workspace_owner', 'sales', 'client'],
      status: 'archived',
      publishAt: ago(70, 10),
      screens: [
        screen(
          heading('Support during Ramadan', 'الدعم في رمضان'),
          text(
            'We answer from 11:00 to 17:00 and again after iftar until midnight.',
            'بنرد من 11:00 لـ 17:00، وتاني بعد الفطار لحد نص الليل.',
          ),
          buttons(['Got it', 'تمام', close]),
        ),
      ],
      reach: {
        views: 197,
        dismissals: 60,
        completions: 131,
        tour_completions: 0,
        drop_off_step: null,
      },
      updatedAt: ago(40, 10),
    }),
  ];
}

const WHO: Portal[][] = [
  ['trainer'],
  ['client'],
  ['workspace_owner', 'sales'],
  ['trainer', 'workspace_owner', 'sales', 'client'],
];

export function rowsFor(scene: Scene): Row[] {
  seq = 0;
  const all = day();
  if (scene === 'empty' || scene === 'loading' || scene === 'error') return [];
  if (scene === 'one') return all.slice(0, 1);
  if (scene === 'many') {
    const sent = all.filter((r) => r.status === 'published');
    return [
      ...all,
      ...Array.from({ length: 56 }, (_, i): Row => {
        const from = sent[i % sent.length]!;
        return {
          ...structuredClone(from),
          id: id(100 + i),
          version: `1.${60 - i}`,
          portals: WHO[i % WHO.length]!,
          publishAt: ago(48 + i * 9, 10),
          updatedAt: ago(48 + i * 9, 10),
        };
      }),
    ];
  }
  if (scene === 'long') {
    const long = all[0]!;
    long.title = L(
      'Everything we changed in check-ins, food requests, priorities and the client’s home page this month',
      'كل اللي اتغيّر الشهر ده في المتابعات وطلبات البدائل والأولويات والصفحة الرئيسية بتاعة العميل',
    );
    long.contentMode = 'shared';
    long.portals = ['trainer', 'workspace_owner', 'sales', 'client'];
    long.audience = {
      scope: 'workspaces',
      workspaceIds: WORKSPACES.map((w) => w.id),
      labels: Object.fromEntries(WORKSPACES.map((w) => [w.id, w.name])),
    };
    const para = text(
      'Check-ins used to be spread over three pages. A trainer had to open the client, find the week, read the answers, then go back for the next one. Now the whole week stands in one list, the late ones are first, and the reply is written right under the answers.',
      'المتابعات كانت متوزّعة على 3 صفحات. المدرب كان لازم يفتح العميل، ويدوّر على الأسبوع، ويقرا الإجابات، وبعدين يرجع للي بعده. دلوقتي الأسبوع كله في ليستة واحدة، والمتأخر فوق، والرد بيتكتب تحت الإجابات على طول، من غير ما تخرج من الصفحة أو تفقد مكانك.',
    );
    long.screens = [
      screen(
        heading('A long month, in one page', 'شهر طويل، في صفحة واحدة'),
        para,
        { ...para, id: 'l2' },
        { ...para, id: 'l3' },
        { ...para, id: 'l4' },
        buttons(
          [
            'Continue to the next part of this update',
            'كمّل على الجزء اللي بعده من التحديث',
            next,
          ],
          ['I will read it later today', 'هقراه بعدين النهارده', close],
        ),
      ),
      screen(
        heading('That is all', 'بس كده'),
        buttons(['Done', 'تمام', close]),
      ),
    ];
  }
  return all;
}

/** What each way to start looks like when it is finished, played on the empty page. Never saved, never sent. */
export function exampleOf(t: TemplateId): Row | null {
  const n = {
    simple: 8,
    feature: 7,
    compare: 6,
    redesign: 10,
    interactive: 4,
    important: 5,
    blank: 0,
  }[t];
  const r = rowsFor('day').find((x) => x.id === id(n));
  if (!r) return null;
  // Everybody gets the example, so it can be looked at in each of the four apps.
  const list =
    r.contentMode === 'per_portal'
      ? (Object.values(r.screensByPortal)[0] ?? r.screens)
      : r.screens;
  const screens =
    t === 'compare' ? list.slice(1) : t === 'simple' ? list.slice(0, 1) : list;
  return {
    ...r,
    id: `example-${t}`,
    attempt: null,
    portals: ['trainer', 'workspace_owner', 'sales', 'client'],
    contentMode: 'shared',
    screens,
    screensByPortal: {},
  };
}
