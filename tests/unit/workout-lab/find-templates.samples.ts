/* Sample programs for the tests of the template search. All invented. */
import type { WorkoutDocumentV1 } from '../../../lib/workout-planner/document';
import { exerciseNamed } from '../../../components/workout-lab/data/library';
import {
  FULL_BODY,
  PUSH_PULL_LEGS,
  UPPER_LOWER,
  UPPER_LOWER_LIVE,
  type DayPlan,
  type Line,
} from '../../../components/workout-lab/data/program';
import type { Rec } from '../../../components/workout-templates/find/program';

export const SCENES = [
  'full',
  'one',
  'empty',
  'dense',
  'worst',
  'loading',
  'error',
  'fails',
] as const;
export type Scene = (typeof SCENES)[number];

/** The same words always give the same id. */
export function idOf(seed: string): string {
  let a = 0x811c9dc5,
    b = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    a = Math.imul(a ^ seed.charCodeAt(i), 0x01000193) >>> 0;
    b = Math.imul(b ^ (seed.charCodeAt(i) + i), 0x5bd1e995) >>> 0;
  }
  const h = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  const s = h(a) + h(b) + h(Math.imul(a, 31) ^ b) + h(Math.imul(b, 17) ^ a);
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-4${s.slice(13, 16)}-8${s.slice(17, 20)}-${s.slice(20, 32)}`;
}
type Plan = (DayPlan | 'gone')[];
export function documentOf(
  seed: string,
  plan: Plan,
  l: 'ar' | 'en',
  notes = '',
): WorkoutDocumentV1 {
  const ref = (name: string) => {
    const e = exerciseNamed(name);
    return { source: 'global' as const, identity_id: e.id, version: e.version };
  };
  return {
    schema_version: 1,
    ...(notes ? { notes } : {}),
    days: plan.map((d, i) => {
      const day = d === 'gone' ? null : d;
      return {
        id: idOf(`${seed}.${i}`),
        kind: day ? ('session' as const) : ('rest' as const),
        ...(day ? { title: day[l] } : {}),
        items: (day?.lines ?? []).map(
          ([name, warm, sets, reps, rest, rir, note, alts], j) => {
            const [min, max] = reps.split('-').map(Number);
            const known = !name.startsWith('?');
            return {
              id: idOf(`${seed}.${i}.${j}`),
              exercise: known
                ? ref(name)
                : {
                    source: 'global' as const,
                    identity_id: idOf(name),
                    version: 1,
                  },
              name: known ? exerciseNamed(name).en : name.slice(1),
              reps: max ? { min: min!, max } : { value: min! },
              restSec: rest,
              rir: typeof rir === 'number' ? rir : rir.at(-1)!,
              ...(note ? { notes: note[l] } : {}),
              alternatives: (alts ?? []).map(ref),
              sets: [
                ...Array<string>(warm).fill('warmup'),
                ...Array<string>(sets).fill('working'),
              ].map((type, k) => ({
                id: idOf(`${seed}.${i}.${j}.${k}`),
                type,
                load: { mode: 'bodyweight' as const },
              })),
            };
          },
        ),
      };
    }),
  } as unknown as WorkoutDocumentV1;
}

/* ---- variants, the way coaches make them ---- */
const each = (
  p: DayPlan[],
  f: (lines: Line[], i: number) => Line[],
): DayPlan[] => p.map((d, i) => (d ? { ...d, lines: f(d.lines, i) } : null));
const swap = (p: DayPlan[], day: number, was: string, now: string): DayPlan[] =>
  each(p, (ls, i) =>
    i === day
      ? ls.map((x) => (x[0] === was ? ([now, ...x.slice(1)] as Line) : x))
      : ls,
  );
const day = (en: string, ar: string, ...lines: Line[]): DayPlan => ({
  en,
  ar,
  lines,
});
const P = PUSH_PULL_LEGS;
const SHORT = each(UPPER_LOWER, (ls) => ls.slice(0, 5));
const SHOULDER = swap(
  swap(
    UPPER_LOWER,
    3,
    'Machine Shoulder Press',
    'Knee-Height Cable Lateral Raise',
  ),
  0,
  'Low Incline Dumbbell Chest Press',
  'Low Incline Machine Chest Press',
);
const VOLUME = each(UPPER_LOWER, (ls, i) =>
  i === 1 || i === 4
    ? ls.map((x, n) =>
        n < 3 ? ([x[0], x[1], x[2] + 1, ...x.slice(3)] as Line) : x,
      )
    : ls,
);
const GLUTES: DayPlan[] = [
  day(
    'Glutes',
    'جلوتس',
    ['Dumbbell Kas Bridge', 2, 4, '8-12', 120, 1],
    ['Hip Abduction Machine', 0, 3, '12-15', 60, 0],
    ['Dumbbell Romanian Deadlift', 1, 3, '8-12', 120, 2],
    ['45° Hip Extension', 0, 3, '10-15', 75, 1],
  ),
  day(
    'Upper',
    'علوي',
    ['Frontal Plane Lat Pulldown', 1, 3, '8-12', 90, 1],
    ['Low Incline Dumbbell Chest Press', 1, 3, '8-12', 90, 2],
    ['Dumbbell Lateral Raise', 0, 3, '12-15', 60, 1],
    ['Rope Overhead Triceps Extension', 0, 2, '10-12', 60, 1],
  ),
  null,
  day(
    'Legs',
    'رجل',
    ['Leg Press', 2, 3, '8-10', 150, 1],
    ['Seated Leg Curl', 0, 3, '8-12', 75, 1],
    ['Leg Extension', 0, 3, '10-12', 75, 0],
    ['Standing Calf Raise', 0, 3, '10-15', 60, 0],
  ),
  day(
    'Glutes and back',
    'جلوتس وضهر',
    ['Dumbbell Kas Bridge', 1, 4, '8-12', 120, 1],
    ['Close-Grip Lat Pulldown', 1, 3, '8-12', 90, 1],
    ['Hip Abduction Machine', 0, 4, '12-15', 60, 0],
    ['Back Extension', 0, 3, '10-12', 75, 2],
  ),
  null,
  null,
];
const BEGIN: DayPlan[] = [
  day(
    'Day 1',
    'اليوم الأول',
    ['Leg Press', 1, 2, '10-12', 120, 3],
    ['Incline Machine Chest Press', 1, 2, '10-12', 90, 3],
    ['Close-Grip Lat Pulldown', 1, 2, '10-12', 90, 3],
    ['Lat Pulldown Rope Crunch', 0, 2, '12-15', 60, 2],
  ),
  null,
  day(
    'Day 2',
    'اليوم التاني',
    ['Seated Leg Curl', 1, 2, '10-12', 90, 3],
    ['Machine Shoulder Press', 1, 2, '10-12', 90, 3],
    ['Close MAG Grip Seated Row', 1, 2, '10-12', 90, 3],
    ['Dumbbell Biceps Curl', 0, 2, '10-12', 60, 2],
  ),
  null,
  day(
    'Day 3',
    'اليوم التالت',
    ['Leg Extension', 1, 2, '10-12', 75, 3],
    ['Pec Deck Fly', 0, 2, '12-15', 75, 2],
    ['Frontal Plane Lat Pulldown', 1, 2, '10-12', 90, 3],
    ['Rope Overhead Triceps Extension', 0, 2, '10-12', 60, 2],
  ),
  null,
  null,
];
const BODY: DayPlan[] = [
  day(
    'Chest',
    'صدر',
    ['Flat Dumbbell Chest Press', 2, 4, '6-10', 150, 1],
    ['Incline Smith Machine Press', 1, 3, '8-10', 120, 1],
    ['Pec Deck Fly', 0, 3, '10-15', 75, 0],
    ['Standing Low-to-High Cable Fly', 0, 3, '10-15', 60, 0],
  ),
  day(
    'Back',
    'ضهر',
    ['T-Bar Row', 2, 4, '6-10', 150, 1],
    ['Frontal Plane Lat Pulldown', 1, 4, '8-12', 120, 1],
    ['Single-Arm Cable Lat Row', 0, 3, '10-12', 75, 0],
    ['Seated Row Kelso Shrug', 0, 3, '10-15', 75, 0],
  ),
  day(
    'Legs',
    'رجل',
    ['Hack Squat', 3, 4, '6-8', 180, 2],
    ['Leg Press', 0, 3, '10-12', 150, 1],
    ['Lying Leg Curl', 0, 4, '8-12', 75, 0],
    ['Leg Extension', 0, 3, '10-15', 75, 0],
    ['Standing Calf Raise', 0, 4, '8-12', 60, 0],
  ),
  day(
    'Shoulders',
    'كتف',
    ['Machine Shoulder Press', 2, 4, '6-10', 120, 1],
    ['Cable Lateral Raise', 0, 4, '10-15', 60, 0],
    ['Machine Reverse Fly', 0, 4, '10-15', 60, 0],
  ),
  day(
    'Arms',
    'دراع',
    ['Barbell Biceps Curl', 1, 4, '8-10', 90, 1],
    ['EZ-Bar Triceps Pushdown', 1, 4, '8-10', 90, 1],
    ['Incline Dumbbell Curl', 0, 3, '10-12', 75, 0],
    ['Rope Overhead Triceps Extension', 0, 3, '10-12', 75, 0],
  ),
  day(
    'Weak points',
    'نقط الضعف',
    ['Dumbbell Lateral Raise', 0, 4, '12-15', 60, 0],
    ['Seated Calf Raise', 0, 4, '10-15', 60, 0],
    ['Leg Raise', 0, 3, '10-15', 60, 1],
  ),
  null,
];
const HEAVY: DayPlan[] = [
  day(
    'Heavy legs',
    'رجل تقيل',
    ['Hack Squat', 4, 5, '4-6', 240, 2],
    ['Stiff-Leg Deadlift', 2, 3, '6-8', 180, 2],
    ['Seated Calf Raise', 0, 3, '8-10', 60, 0],
  ),
  null,
  day(
    'Heavy upper',
    'علوي تقيل',
    ['Flat Dumbbell Chest Press', 3, 5, '4-6', 240, 2],
    ['T-Bar Row', 2, 4, '6-8', 180, 2],
    ['Machine Shoulder Press', 1, 3, '6-8', 150, 1],
  ),
  day(
    'Light legs',
    'رجل خفيف',
    ['Leg Press', 1, 3, '10-12', 120, 1],
    ['Seated Leg Curl', 0, 3, '10-12', 75, 1],
    ['Leg Extension', 0, 3, '12-15', 60, 0],
  ),
  null,
  day(
    'Light upper',
    'علوي خفيف',
    ['Low Incline Machine Chest Press', 1, 3, '10-12', 90, 1],
    ['Close-Grip Lat Pulldown', 1, 3, '10-12', 90, 1],
    ['Cable Lateral Raise', 0, 3, '12-15', 60, 0],
    ['Dumbbell Preacher Curl', 0, 3, '10-12', 60, 0],
  ),
  null,
];
const ago = (days: number, now: number) =>
  new Date(now - days * 864e5 - 36e5).toISOString();
type Row = [
  title: string,
  l: 'ar' | 'en',
  plan: DayPlan[],
  daysAgo: number,
  version: number,
  more?: { lifter?: boolean; notes?: string; by?: string },
];
const ROWS: Row[] = [
  ['Upper / Lower', 'en', UPPER_LOWER, 1, 3],
  ['Upper / Lower, short sessions', 'en', SHORT, 6, 2],
  [
    'Upper / Lower, shoulder care',
    'en',
    SHOULDER,
    9,
    4,
    { notes: 'No pressing overhead. Stop any set that pinches.' },
  ],
  [
    'Upper / Lower, day off between',
    'en',
    [
      UPPER_LOWER[0]!,
      null,
      UPPER_LOWER[1]!,
      null,
      UPPER_LOWER[3]!,
      UPPER_LOWER[4]!,
      null,
    ],
    11,
    1,
  ],
  ['Upper / Lower, more legs', 'en', VOLUME, 16, 1],
  ['Upper / Lower', 'en', UPPER_LOWER_LIVE, 48, 1, { lifter: true }],
  ['جلوتس وعلوي، 4 أيام', 'ar', GLUTES, 3, 5],
  [
    'Strength block, 4 days',
    'en',
    HEAVY,
    27,
    2,
    {
      notes:
        'Six weeks. Add 2.5 kg when every set reaches the top of its range.',
    },
  ],
  [
    'Summer block',
    'en',
    [
      UPPER_LOWER[0]!,
      day('Lower A', 'سفلي A'),
      null,
      UPPER_LOWER[3]!,
      day('Lower B', 'سفلي B'),
      null,
      null,
    ],
    0,
    1,
  ],
  ['دفع / سحب / رجل', 'ar', P, 4, 2],
  ['Push / Pull / Legs', 'en', P, 60, 1, { lifter: true }],
  [
    'Push / Pull / Legs, back focus',
    'en',
    each(P, (ls, i) =>
      i === 1
        ? [
            ...ls.map((x, n) =>
              n < 3 ? ([x[0], x[1], 4, ...x.slice(3)] as Line) : x,
            ),
            ['Rope Lat Pullover', 0, 3, '10-15', 60, 0] as Line,
          ]
        : ls,
    ),
    12,
    3,
  ],
  [
    'Push / Pull / Legs twice',
    'en',
    [P[0]!, P[1]!, P[2]!, P[0]!, P[1]!, P[2]!, null],
    21,
    1,
  ],
  ['One muscle a day', 'en', BODY, 75, 1],
  [
    'مبتدئ، فول بودي',
    'ar',
    BEGIN,
    2,
    6,
    { notes: 'أول شهرين بس. زوّد مجموعة لكل تمرين من الأسبوع الرابع.' },
  ],
  [
    'Full body at home',
    'en',
    FULL_BODY,
    8,
    2,
    { notes: 'Dumbbells and a bench.' },
  ],
  [
    'Full body, travel week',
    'en',
    each(FULL_BODY, (ls) =>
      ls.slice(0, 4).map((x) => [x[0], 0, 2, ...x.slice(3)] as Line),
    ),
    33,
    1,
  ],
  [
    'رجوع بعد إصابة',
    'ar',
    [BEGIN[0]!, null, null, BEGIN[2]!, null, null, null],
    14,
    2,
  ],
];
const make = (rows: Row[], now: number): Rec[] =>
  rows.map(([title, l, plan, days, version, more], i) => ({
    id: idOf(`tpl.${i}.${title}`),
    version,
    title,
    savedAt: ago(days, now),
    by: more?.lifter
      ? null
      : ['Karim Hosny', 'دينا فؤاد', 'Mariam Samy'][i % 3]!,
    document: documentOf(`doc.${i}.${title}`, plan, l, more?.notes),
  }));

export function programs(scene: Scene, now: number): Rec[] {
  if (scene === 'empty') return [];
  if (scene === 'one') return make(ROWS.slice(0, 1), now);
  if (scene === 'dense')
    return make(
      Array.from({ length: 84 }, (_, i): Row => {
        const [title, l, plan, d, v, more] = ROWS[i % ROWS.length]!;
        const n = Math.floor(i / ROWS.length);
        return [
          n ? `${title} ${n + 1}` : title,
          l,
          n % 2 ? each(plan, (ls) => ls.slice(0, 6 - (n % 3))) : plan,
          d + n * 5,
          v,
          more,
        ];
      }),
      now,
    );
  if (scene === 'worst')
    return make(
      [
        [
          'برنامج التحضير الكامل لبطولة الجمهورية لكمال الأجسام للناشئين والكبار، المرحلة التانية بعد التنشيف مع تقليل الحمل على الكتف الشمال وزيادة شغل الضهر',
          'ar',
          P,
          0,
          41,
          {
            notes:
              'اشرب ميه كتير، ونام بدري، ومتزودش الوزن غير لما تخلص كل المجموعات بنفس الشكل. '.repeat(
                6,
              ),
          },
        ],
        ['A', 'en', UPPER_LOWER, 1, 1],
        ['No days yet', 'en', [], 1, 1],
        [
          'Fourteen day rotation 🏋️ (deload in the second week)',
          'en',
          [...P, ...UPPER_LOWER],
          2,
          12,
        ],
        ['Three day cycle', 'en', [P[0]!, P[1]!, null], 3, 1],
        [
          'Only empty days',
          'en',
          [day('Upper A', 'علوي A'), day('Lower A', 'سفلي A'), null],
          3,
          1,
        ],
        [
          'Removed exercises',
          'en',
          [
            day(
              'Push with a very long session name nobody shortened',
              'دفع',
              ['?Old Viking Press', 1, 4, '6-8', 120, 1],
              ['Pec Deck Fly', 0, 3, '10-15', 60, 0],
            ),
            null,
            day(
              '',
              '',
              ['?Landmine Thing', 0, 3, '8', 90, 1],
              ['Leg Press', 0, 3, '8-10', 120, 1],
            ),
            null,
            null,
            null,
            null,
          ],
          5,
          2,
        ],
        [
          'High volume day',
          'en',
          [
            day(
              'Everything',
              'كله',
              ...P.flatMap((d) => d?.lines ?? []).slice(0, 24),
            ),
            null,
            null,
            null,
            null,
            null,
            null,
          ],
          400,
          3,
        ],
        ...ROWS.slice(0, 6),
      ],
      now,
    );
  return make(ROWS, now);
}

export type Client = {
  id: string;
  name: string;
  code: string;
  coach: string | null;
  now: string | null;
  others: string[];
};
export const CLIENTS: Client[] = (
  [
    ['سلمى عادل', 'NS-1042', 'Karim Hosny', 'Full body at home', []],
    ['Omar Khaled', 'NS-1017', 'Karim Hosny', 'Upper / Lower', ['Travel week']],
    ['Mariam Abdelrahman Mostafa El-Shenawy', 'NS-1108', null, null, []],
    ['يوسف سامح', 'NS-1066', 'دينا فؤاد', 'دفع / سحب / رجل', []],
    ['Nour Tarek', 'NS-1121', 'دينا فؤاد', null, ['Summer block']],
    ['أحمد Ali', 'NS-0987', 'Karim Hosny', 'Strength block, 4 days', []],
    ['Laila Hassan', 'NS-1003', null, 'جلوتس وعلوي، 4 أيام', []],
    ['محمود شريف', 'NS-1090', 'دينا فؤاد', null, []],
  ] as const
).map(([name, code, coach, now, others]) => ({
  id: idOf(code),
  name,
  code,
  coach,
  now,
  others: [...others],
}));
