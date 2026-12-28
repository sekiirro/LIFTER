/* The sample client and plans of the showcase. Invented. The facts are what the intake already asks. */
import { copyDay, newId } from '../../lib/workout-lab/ops';
import { readLine } from '../../lib/workout-lab/read';
import type { Item, Program } from '../../lib/workout-lab/types';
import type { Step } from './store';
import {
  FULL_BODY,
  PUSH_PULL_LEGS,
  UPPER_LOWER,
  UPPER_LOWER_LIVE,
  type DayPlan,
} from './data/program';
import { EXERCISES, exerciseNamed } from './data/library';

type Two = { ar: string; en: string };
export type Client = {
  id: string;
  name: Two;
  first: Two;
  goal: Two;
  level: Two;
  days: number | null;
  minutes: number | null;
  equipment: string[] | null;
  place: Two;
  care: Two | null;
  answered: Two;
  answers: { ask: Two; say: Two }[];
};
export const OMAR: Client = {
  id: 'omar',
  name: { ar: 'عمر خالد', en: 'Omar Khaled' },
  first: { ar: 'عمر', en: 'Omar' },
  goal: { ar: 'عايز يزوّد عضل', en: 'Wants to build muscle' },
  level: { ar: 'بيتمرن من سنتين', en: 'Two years of training' },
  days: 4,
  minutes: 60,
  equipment: null,
  place: { ar: 'جيم كامل', en: 'Full gym' },
  care: {
    ar: 'كتفه الشمال بيوجعه في الضغط فوق الراس',
    en: 'Left shoulder hurts when pressing overhead',
  },
  answered: {
    ar: 'من استمارته، قبل 3 أسابيع',
    en: 'From his intake, 3 weeks ago',
  },
  answers: [
    {
      ask: { ar: 'هدفك إيه؟', en: 'What is your goal?' },
      say: {
        ar: 'أزوّد عضل وأنشف شوية',
        en: 'Build muscle and get a little leaner',
      },
    },
    {
      ask: {
        ar: 'تقدر تتمرن كام يوم في الأسبوع؟',
        en: 'How many days a week can you train?',
      },
      say: { ar: '4 أيام', en: '4 days' },
    },
    {
      ask: {
        ar: 'عندك قد إيه في المرة؟',
        en: 'How long can you train each time?',
      },
      say: { ar: '60 دقيقة', en: '60 minutes' },
    },
    {
      ask: { ar: 'بتتمرن فين؟', en: 'Where do you train?' },
      say: {
        ar: 'جيم كامل فيه كل الأجهزة',
        en: 'A full gym with every machine',
      },
    },
    {
      ask: { ar: 'عندك أي إصابات؟', en: 'Do you have any injuries?' },
      say: {
        ar: 'كتفي الشمال بيوجعني لما بضغط فوق راسي',
        en: 'My left shoulder hurts when I press overhead',
      },
    },
    {
      ask: { ar: 'بتتمرن من إمتى؟', en: 'How long have you been training?' },
      say: { ar: 'سنتين', en: 'Two years' },
    },
  ],
};
export const HOME: Client = {
  ...OMAR,
  id: 'salma',
  name: { ar: 'سلمى عادل', en: 'Salma Adel' },
  first: { ar: 'سلمى', en: 'Salma' },
  days: 3,
  minutes: 40,
  goal: { ar: 'عايزة ترجع للتمرين', en: 'Getting back to training' },
  level: { ar: 'لسه مبتدئة', en: 'Beginner' },
  equipment: ['dumbbell', 'bodyweight', 'resistance_band'],
  place: { ar: 'في البيت: دمبلز وأستك', en: 'At home: dumbbells and a band' },
  care: null,
  answered: { ar: 'من استمارتها، امبارح', en: 'From her intake, yesterday' },
  answers: [
    {
      ask: {
        ar: 'تقدري تتمرني كام يوم في الأسبوع؟',
        en: 'How many days a week can you train?',
      },
      say: { ar: '3 أيام', en: '3 days' },
    },
    {
      ask: {
        ar: 'عندك قد إيه في المرة؟',
        en: 'How long can you train each time?',
      },
      say: { ar: '40 دقيقة', en: '40 minutes' },
    },
    {
      ask: { ar: 'إيه الأدوات اللي عندك؟', en: 'What equipment do you have?' },
      say: { ar: 'دمبلز وأستك', en: 'Dumbbells and a band' },
    },
    {
      ask: { ar: 'عندك أي إصابات؟', en: 'Do you have any injuries?' },
      say: { ar: 'لأ', en: 'No' },
    },
  ],
};

const NOTHING = { ar: '', en: '' };
/** A template is for nobody in particular: nothing is known, so nothing is compared with it. */
export const NOBODY: Client = {
  id: 'template',
  name: { ar: 'قالب تمرين', en: 'Workout template' },
  first: NOTHING,
  goal: NOTHING,
  level: NOTHING,
  days: null,
  minutes: null,
  equipment: null,
  place: NOTHING,
  care: null,
  answered: NOTHING,
  answers: [],
};

export function programOf(
  plan: DayPlan[],
  locale: 'ar' | 'en',
  stamp = '',
): Program {
  let n = 0;
  const id = () => (stamp ? `${stamp}-${++n}` : newId());
  return {
    note: '',
    days: plan.map((day) => ({
      id: id(),
      kind: day ? 'session' : 'rest',
      title: day ? day[locale] : '',
      note: '',
      items: (day?.lines ?? []).map(
        ([name, warm, sets, reps, rest, rir, note, alts]): Item => {
          const e = exerciseNamed(name);
          const r = readLine(`x ${sets}x${reps}`).rx.reps!;
          return {
            id: id(),
            ex: e.id,
            reps: r,
            seconds: null,
            rir,
            rest,
            note: note?.[locale] ?? '',
            alts: (alts ?? []).map((a) => exerciseNamed(a).id),
            sets: [
              ...Array<'warmup'>(warm).fill('warmup'),
              ...Array<'working'>(sets).fill('working'),
            ].map((kind) => ({ id: id(), kind, load: { mode: 'bodyweight' } })),
          };
        },
      ),
    })),
  };
}

/* ---- where a plan can come from ---- */
/** Set when the lab works on real plans. The sample world below then has no say. */
let beyond: { sources: Source[]; past: Program[] } | null = null;
export const setBeyond = (b: typeof beyond) => {
  beyond = b;
  recent = null;
};
export const sourcesOf = (locale: 'ar' | 'en'): Source[] =>
  beyond?.sources ?? sources(locale);
export const pastOf = (locale: 'ar' | 'en'): Program[] =>
  beyond?.past ?? pastPlans(locale);
let recent: ReadonlyMap<string, number> | null = null;
/** How often this coach used each exercise lately. */
export function recentUse(): ReadonlyMap<string, number> {
  if (!beyond) return SAMPLE_RECENT;
  if (!recent) {
    const n = new Map<string, number>();
    for (const p of beyond.past)
      for (const i of p.days.flatMap((d) => d.items))
        n.set(i.ex, (n.get(i.ex) ?? 0) + 1);
    recent = n;
  }
  return recent;
}
export type Source = {
  id: string;
  name: Two;
  whose: Two;
  when: Two;
  program: Program;
  kind: 'mine' | 'template' | 'other';
  /** false: nobody named it, and what stands there is only how the list says it. */ named?: boolean;
};
export const sources = (locale: 'ar' | 'en'): Source[] => [
  {
    id: 's-old',
    kind: 'mine',
    name: { ar: 'فول بودي 3 أيام', en: 'Full body, 3 days' },
    whose: { ar: 'خطة عمر القديمة', en: "Omar's earlier plan" },
    when: { ar: 'من سبتمبر', en: 'September' },
    program: programOf(FULL_BODY, locale, 'fb'),
  },
  {
    id: 's-ppl',
    kind: 'template',
    name: { ar: 'دفع / سحب / رجل', en: 'Push / Pull / Legs' },
    whose: { ar: 'قالب المساحة', en: 'Workspace template' },
    when: { ar: '5 أيام', en: '5 days' },
    program: programOf(PUSH_PULL_LEGS, locale, 'pp'),
  },
  {
    id: 's-ul',
    kind: 'template',
    name: { ar: 'علوي / سفلي', en: 'Upper / Lower' },
    whose: { ar: 'قالب المساحة', en: 'Workspace template' },
    when: { ar: '4 أيام', en: '4 days' },
    program: programOf(UPPER_LOWER_LIVE, locale, 'ul'),
  },
  {
    id: 's-fb',
    kind: 'other',
    name: { ar: 'فول بودي بيت', en: 'Full body at home' },
    whose: { ar: 'خطة سلمى عادل', en: "Salma Adel's plan" },
    when: { ar: 'منشورة', en: 'Published' },
    program: programOf(FULL_BODY, locale, 'fh'),
  },
];

/** Plans this coach published for other people, the newest first: where their usual numbers are read from. Sample. */
export const pastPlans = (locale: 'ar' | 'en'): Program[] =>
  (past[locale] ??= [
    UPPER_LOWER_LIVE,
    PUSH_PULL_LEGS,
    UPPER_LOWER,
    FULL_BODY,
    PUSH_PULL_LEGS,
    UPPER_LOWER_LIVE,
  ].map((plan, i) => programOf(plan, locale, `past${i}`)));
const past: Partial<Record<'ar' | 'en', Program[]>> = {};

/** The other plans this client already has. */
export const shelfOf = (scene: string, locale: 'ar' | 'en'): Plan[] =>
  scene === 'home' || scene === 'one'
    ? []
    : sources(locale)
        .filter((s) => s.kind === 'mine')
        .map((s) => ({
          id: s.id,
          name: s.name[locale],
          program: s.program,
          versions: [
            {
              v: 3,
              when: { ar: '14 سبتمبر', en: 'Sep 14' },
              program: s.program,
            },
          ],
          when: s.when,
          past: [],
          future: [],
        }));

/* ---- scenes ---- */
export const SCENES = [
  'omar',
  'empty',
  'home',
  'large',
  'long-names',
  'cycle',
  'offline',
  'loading',
  'error',
  'blocked',
  'worst',
  'one',
  'template',
  'template-new',
  'template-worst',
] as const;
export type Scene = (typeof SCENES)[number];
export type Version = {
  v: number;
  when: Two;
  program: Program;
  /** Its name on the server, for the exports. */ id?: string;
  /** What the plan was called when it went out. */ name?: string;
};
/** One plan of this client while it is not on screen. Its steps back wait with it. */
export type Plan = {
  id: string;
  name: string;
  program: Program;
  versions: Version[];
  when: Two;
  past: Step[];
  future: Step[];
  archived?: boolean;
};
export type Block = 'intake' | 'subscription' | 'seats' | 'permission';
export type Links = {
  list: string;
  fresh: string;
  one: (id: string) => string;
};
export type SceneData = {
  client: Client;
  /** This is a template of the workspace, not a client's plan. */ template?: boolean;
  workspaceId?: string;
  /** Where the other templates are. */ links?: Links;
  name: string;
  program: Program;
  versions: Version[];
  blocked?: Block[];
  planId?: string;
  shelf?: Plan[];
};

export function sceneData(scene: Scene, locale: 'ar' | 'en'): SceneData {
  const live: Version[] = [
    {
      v: 2,
      when: { ar: '11 ديسمبر', en: 'Dec 11' },
      program: programOf(UPPER_LOWER_LIVE, locale, 'v'),
    },
    {
      v: 1,
      when: { ar: '2 نوفمبر', en: 'Nov 2' },
      program: programOf(
        UPPER_LOWER_LIVE.map((d, i) =>
          d && i > 2 ? { ...d, lines: d.lines.slice(0, 5) } : d,
        ),
        locale,
        'v',
      ),
    },
  ];
  /* The draft was opened from the live version, so what did not change keeps its identity. */
  const draft = programOf(UPPER_LOWER, locale, 'd');
  for (const [i, day] of draft.days.entries()) {
    const was = live[0]!.program.days[i]!;
    day.id = was.id;
    for (const item of day.items) {
      const w = was.items.find((x) => x.ex === item.ex);
      if (w) item.id = w.id;
    }
  }
  const base: SceneData = {
    client: OMAR,
    name: locale === 'ar' ? 'علوي / سفلي' : 'Upper / Lower',
    program: draft,
    versions: live,
  };
  const blank: Program = { note: '', days: [] };
  if (scene.startsWith('template')) {
    const others = sources(locale)
      .filter((s) => s.kind === 'template')
      .map((s, i) => ({
        id: s.id,
        name: s.name[locale],
        program: s.program,
        versions: [{ v: 2 + i, when: s.when, program: s.program }],
        when: s.when,
        past: [],
        future: [],
      }));
    const known = {
      client: NOBODY,
      template: true,
      planId: 'tpl',
      links: {
        list: '/showcase/exercise-lab/template/clients?workspace=ws-nile',
        fresh: '/showcase/exercise-lab/template-new',
        one: () => '/showcase/exercise-lab/template',
      },
      shelf: others,
    };
    if (scene === 'template-new')
      return {
        ...known,
        planId: 'new',
        name: '',
        program: blank,
        versions: [],
      };
    if (scene === 'template-worst') {
      const worst = sceneData('worst', locale);
      return {
        ...known,
        name: worst.name,
        program: worst.program,
        versions: [],
      };
    }
    const name =
      locale === 'ar' ? 'علوي / سفلي، 4 أيام' : 'Upper / Lower, 4 days';
    return {
      ...known,
      name,
      program: draft,
      versions: live.map((v) => ({ ...v, name })),
      shelf: others.filter((o) => o.id !== 's-ul'),
    };
  }
  if (scene === 'empty')
    return { ...base, name: '', program: blank, versions: [] };
  if (scene === 'home')
    return { client: HOME, name: '', program: blank, versions: [] };
  if (scene === 'blocked')
    return { ...base, versions: [], blocked: ['intake', 'subscription'] };
  if (scene === 'cycle')
    return {
      ...base,
      name: locale === 'ar' ? '3 تمرين و1 راحة' : '3 on, 1 off',
      program: programOf(
        [
          PUSH_PULL_LEGS[0]!,
          PUSH_PULL_LEGS[1]!,
          PUSH_PULL_LEGS[2]!,
          null,
          PUSH_PULL_LEGS[4]!,
          PUSH_PULL_LEGS[5]!,
          PUSH_PULL_LEGS[2]!,
          null,
        ],
        locale,
        'c',
      ),
      versions: [],
    };
  if (scene === 'one') {
    /* One day, one exercise, one set, and a client nobody knows anything about. */
    const p = programOf(
      [{ en: '', ar: '', lines: [['Leg Press', 0, 1, '10', 60, 0]] }],
      locale,
      'o',
    );
    return {
      client: {
        ...OMAR,
        id: 'jo',
        name: { ar: 'جو', en: 'Jo' },
        first: { ar: 'جو', en: 'Jo' },
        days: null,
        minutes: null,
        care: null,
        answers: [],
        answered: { ar: 'لسه مبعتش استمارته', en: 'No intake yet' },
        goal: { ar: 'من غير هدف مكتوب', en: 'No goal written' },
        level: { ar: 'مستوى مش معروف', en: 'level unknown' },
      },
      name: '',
      program: p,
      versions: [],
    };
  }
  if (scene === 'worst') {
    /* Everything at once, each value either the most the form accepts or something a real coach has written. */
    const p = structuredClone(draft);
    const [a, b, , c] = p.days;
    a!.title =
      locale === 'ar'
        ? 'علوي + كور (تركيز صدر علوي وكتف جانبي) أسبوع التخفيف قبل السفر، 50% من الشغل المعتاد'
        : 'Upper + core (upper chest and side delt focus), deload week before travelling, 50% of the usual work';
    a!.note =
      locale === 'ar'
        ? 'لو نمت أقل من 5 ساعات خفف مجموعة من كل تمرين. الإحماء على الجهاز 5 دقايق، وبعده دوران كتف بأستك 2×15 لكل ناحية.'
        : 'If you slept under five hours, drop one set from every exercise. Five minutes on the bike first, then band shoulder circles 2×15 each side.';
    const [i0, i1, i2, i3] = a!.items;
    i0!.sets = [...Array(6).fill('warmup'), ...Array(12).fill('working')].map(
      (kind: 'warmup' | 'working') => ({
        id: newId(),
        kind,
        load: { mode: 'added_weight', value: '137.5', unit: 'kg' },
      }),
    );
    i0!.rir = [5, 5, 4, 4, 3, 3, 2, 2, 1, 1, 0, 0];
    i0!.reps = { min: 88, max: 100 };
    i0!.rest = 600;
    i0!.alts = [
      'Kneeling Single-Arm Cuffed Triceps Pushdown',
      'Chest-Supported Smith Machine Kelso Shrug',
      'Behind-the-Back Cable Lateral Raise',
    ].map((n) => exerciseNamed(n).id);
    i0!.note =
      locale === 'ar'
        ? 'انزل ببطء 3 ثواني، وقفة ثانية تحت من غير ما الكتف يطلع لقدام، وبعدين ادفع من غير ما تقفل الكوع خالص. شوف الفيديو: https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf. لو الكتف وجعك وقف وكلمني 🙏'
        : 'Lower for three seconds, pause for one at the bottom without letting the shoulder roll forward, then press without locking out. Video: https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf. If the shoulder hurts, stop and message me 🙏';
    i0!.tempo = [5, 2, 1, 3];
    i0!.technique = { kind: 'drop', times: 3 };
    i1!.ex = exerciseNamed('Kneeling Single-Arm Cuffed Triceps Pushdown').id;
    i1!.sets = [];
    i2!.ex = exerciseNamed('Chest-Supported Smith Machine Kelso Shrug').id;
    i2!.reps = null;
    i2!.rest = null;
    i2!.rir = null;
    i3!.group = 'g';
    a!.items[4]!.group = 'g';
    a!.items[5]!.group = 'g';
    b!.title = 'B';
    c!.items = [];
    c!.title = '';
    const long: Client = {
      ...OMAR,
      name: {
        ar: 'عبد الرحمن عبد العزيز مصطفى المنشاوي',
        en: 'Aleksandra Wiśniewska-Kowalczyk',
      },
      first: { ar: 'عبد الرحمن', en: 'Aleksandra' },
      days: 6,
      minutes: 45,
      care: {
        ar: 'عملية رباط صليبي في الركبة اليمين من 14 شهر، انزلاق غضروفي قطني L4-L5، وكتفه الشمال بيوجعه في أي ضغط فوق الراس',
        en: 'Right knee ACL surgery 14 months ago, an L4-L5 lumbar disc herniation, and left shoulder pain in any overhead press',
      },
    };
    return {
      client: long,
      name:
        locale === 'ar'
          ? 'برنامج التضخيم الشتوي للمستوى المتوسط، المرحلة التانية من تلاتة، نسخة الجيم الصغير'
          : 'Winter hypertrophy programme for intermediates, phase two of three, small-gym edition',
      program: p,
      versions: live,
    };
  }
  if (scene === 'large') {
    const four: Program = {
      note: '',
      days: Array.from({ length: 4 }, () =>
        programOf(PUSH_PULL_LEGS, locale),
      ).flatMap((p) => p.days.map((d) => copyDay(d))),
    };
    for (const [i, d] of four.days.entries())
      if (d.kind === 'session')
        d.items.push(...programOf(UPPER_LOWER, locale).days[i % 2]!.items);
    return {
      ...base,
      name: locale === 'ar' ? 'كتلة 4 أسابيع' : 'Four-week block',
      program: four,
      versions: [],
    };
  }
  if (scene === 'long-names') {
    const p = structuredClone(draft);
    p.days[0]!.title =
      locale === 'ar'
        ? 'علوي تركيز على الصدر العلوي والكتف الجانبي مع باي وتراي خفيف'
        : 'Upper body with an emphasis on the upper chest, side delts and light arms';
    p.days[0]!.items[0]!.note =
      locale === 'ar'
        ? 'انزل ببطء 3 ثواني، وقفة ثانية تحت من غير ما الكتف يطلع لقدام، وبعدين ادفع من غير ما تقفل الكوع خالص. لو الكتف وجعك وقف وكلمني.'
        : 'Lower for three seconds, pause for one at the bottom without letting the shoulder roll forward, then press without locking out. If the shoulder hurts, stop and message me.';
    p.days[0]!.items[0]!.alts = [
      'Incline Smith Machine Press',
      'Standing Low-to-High Cable Fly',
      'Kneeling Single-Arm Cuffed Triceps Pushdown',
    ].map((n) => exerciseNamed(n).id);
    p.days[0]!.items[1]!.ex = exerciseNamed(
      'Kneeling Single-Arm Cuffed Triceps Pushdown',
    ).id;
    p.days[0]!.items[3]!.ex = exerciseNamed(
      'Chest-Supported Smith Machine Kelso Shrug',
    ).id;
    return {
      ...base,
      name:
        locale === 'ar'
          ? 'برنامج التضخيم الشتوي لعمر خالد المرحلة التانية'
          : "Omar Khaled's winter hypertrophy programme, second phase",
      program: p,
    };
  }
  return base;
}
/** How often this coach used each exercise lately. Sample. */
const SAMPLE_RECENT: ReadonlyMap<string, number> = new Map(
  EXERCISES.map((e, i): [string, number] => [
    e.id,
    (i * 7) % 11 < 3 ? 4 - ((i * 7) % 11) : 0,
  ]).filter(([, n]) => n > 0),
);
