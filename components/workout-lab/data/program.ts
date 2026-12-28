/* Sample programs, written the way a coach would dictate them, with exercises that are in the Exercise Library. All
   people and plans are invented. */
import { exerciseNamed } from './library';

type Two = { ar: string; en: string };
/** name, warm-up sets, working sets, reps, rest seconds, RIR (one, or one for each set), note, alternatives */
export type Line = [
  name: string,
  warm: number,
  sets: number,
  reps: string,
  rest: number,
  rir: number | number[],
  note?: Two,
  alts?: string[],
];
export type DayPlan = { en: string; ar: string; lines: Line[] } | null;

export const UPPER_LOWER: DayPlan[] = [
  {
    en: 'Upper A',
    ar: 'علوي A',
    lines: [
      [
        'Low Incline Dumbbell Chest Press',
        2,
        3,
        '7-9',
        120,
        2,
        { ar: 'وقفة ثانية تحت', en: 'Pause for a second at the bottom' },
        ['Incline Machine Chest Press', 'Incline Smith Machine Press'],
      ],
      ['Chest-Supported T-Bar Row', 1, 3, '7-9', 120, 1],
      ['Converging Machine Chest Press', 0, 2, '8-12', 120, 1],
      [
        'Frontal Plane Lat Pulldown',
        1,
        3,
        '8-12',
        120,
        1,
        undefined,
        ['Close-Grip Lat Pulldown'],
      ],
      ['Cable Lateral Raise', 0, 3, '12-15', 60, 1],
      ['Dumbbell Biceps Curl', 0, 3, '8-10', 75, 1],
      ['EZ-Bar Triceps Pushdown', 0, 3, '8-10', 75, 1],
    ],
  },
  {
    en: 'Lower A',
    ar: 'سفلي A',
    lines: [
      [
        'Hack Squat',
        3,
        3,
        '6-8',
        180,
        2,
        {
          ar: 'انزل على قد ما تقدر من غير ما ضهرك يلف',
          en: 'Go as low as you can without rounding your back',
        },
      ],
      ['Dumbbell Romanian Deadlift', 1, 3, '8-12', 150, 2],
      ['Leg Extension', 0, 3, '8-10', 75, 0],
      ['Lying Leg Curl', 0, 3, '8-10', 75, 1],
      ['Standing Calf Raise', 0, 3, '8-12', 60, 1],
    ],
  },
  null,
  {
    en: 'Upper B',
    ar: 'علوي B',
    lines: [
      ['Close-Grip Lat Pulldown', 2, 3, '8-12', 150, 1],
      ['Machine Shoulder Press', 2, 3, '8-12', 120, 1],
      ['Close MAG Grip Seated Row', 0, 3, '8-12', 120, 1],
      ['Pec Deck Fly', 0, 3, '8-12', 75, 0],
      ['Dumbbell Lateral Raise', 0, 3, '8-12', 60, [2, 1, 0]],
      ['Rope Overhead Triceps Extension', 0, 3, '8-12', 75, 1],
      ['Machine Preacher Curl', 0, 2, '8-12', 90, 1],
    ],
  },
  {
    en: 'Lower B',
    ar: 'سفلي B',
    lines: [
      ['Leg Press', 2, 3, '8-10', 150, 1],
      ['Dumbbell Kas Bridge', 1, 3, '8-15', 120, 1],
      ['Hip Adduction Machine', 0, 2, '8-12', 90, 1],
      ['Seated Leg Curl', 0, 3, '8-10', 75, 1],
      ['Seated Calf Raise', 0, 3, '8-12', 60, 0],
      ['Lat Pulldown Rope Crunch', 0, 3, '8-12', 60, 1],
    ],
  },
  null,
  null,
];

/** The version the client is training on now: a little different from the draft. */
export const UPPER_LOWER_LIVE: DayPlan[] = UPPER_LOWER.map((day, i) => {
  if (!day) return null;
  if (i === 0)
    return {
      ...day,
      lines: day.lines.map((l) =>
        l[0] === 'Cable Lateral Raise'
          ? ([l[0], 0, 2, '12-15', 60, 1] as Line)
          : l,
      ),
    };
  if (i === 4)
    return {
      ...day,
      lines: day.lines.filter((l) => l[0] !== 'Hip Adduction Machine'),
    };
  return day;
});

export const PUSH_PULL_LEGS: DayPlan[] = [
  {
    en: 'Push',
    ar: 'دفع',
    lines: [
      ['Flat Dumbbell Chest Press', 3, 3, '6-8', 180, 2],
      ['Incline Smith Machine Press', 0, 3, '7-9', 120, 1],
      ['Machine Shoulder Press', 1, 3, '8-12', 120, 1],
      ['Dumbbell Lateral Raise', 0, 4, '8-12', 60, 0],
      ['EZ-Bar Triceps Pushdown', 0, 3, '8-10', 75, 1],
      ['V-Grip Overhead Triceps Extension', 0, 2, '6-8', 75, 0],
    ],
  },
  {
    en: 'Pull',
    ar: 'سحب',
    lines: [
      ['Frontal Plane Lat Pulldown', 1, 3, '8-12', 150, 1],
      ['T-Bar Row', 1, 3, '7-9', 150, 2],
      ['Wide-Grip Chest-Supported Machine Row', 0, 3, '8-12', 120, 1],
      ['Machine Reverse Fly', 0, 3, '8-12', 60, 1],
      ['Barbell Biceps Curl', 0, 3, '8-12', 90, 1],
      ['Incline Dumbbell Curl', 0, 2, '8-12', 75, 1],
    ],
  },
  {
    en: 'Legs',
    ar: 'رجل',
    lines: [
      ['Hack Squat', 3, 3, '6-8', 180, 2],
      ['Stiff-Leg Deadlift', 1, 3, '6-8', 150, 2],
      ['Leg Press', 0, 3, '8-10', 150, 1],
      ['Lying Leg Curl', 0, 3, '8-10', 75, 1],
      ['Leg Extension', 0, 3, '8-10', 75, 0],
      ['Standing Calf Raise', 0, 4, '8-12', 60, 0],
    ],
  },
  null,
  {
    en: 'Upper',
    ar: 'علوي',
    lines: [
      ['Incline Machine Chest Press', 2, 3, '8-12', 120, 1],
      ['Close-Grip Lat Pulldown', 1, 3, '8-12', 120, 1],
      ['Seated Low-to-High Cable Fly', 0, 3, '8-12', 75, 1],
      ['Chest-Supported T-Bar Row', 0, 3, '7-9', 120, 1],
      ['Cable Lateral Raise', 0, 3, '12-15', 60, 0],
      ['Face-Away Cable Curl', 0, 3, '7-9', 75, 0],
      ['Incline Dumbbell Skull Crusher', 0, 3, '8-12', 90, 1],
    ],
  },
  {
    en: 'Lower',
    ar: 'سفلي',
    lines: [
      ['Hack Squat', 2, 3, '6-8', 150, 1],
      ['Dumbbell Kas Bridge', 1, 3, '8-15', 120, 1],
      ['Seated Leg Curl', 0, 3, '8-10', 75, 1],
      ['Hip Adduction Machine', 0, 3, '8-12', 60, 1],
      ['Seated Calf Raise', 0, 4, '8-12', 60, 0],
    ],
  },
  null,
];

export const FULL_BODY: DayPlan[] = [
  {
    en: 'Full body 1',
    ar: 'فول بودي 1',
    lines: [
      ['Dumbbell Romanian Deadlift', 1, 3, '8-12', 120, 2],
      ['Flat Dumbbell Chest Press', 1, 3, '6-8', 120, 2],
      ['Chest-Supported Dumbbell Kelso Shrug', 0, 3, '8-12', 90, 2],
      ['Dumbbell Lateral Raise', 0, 3, '8-12', 60, 2],
      ['Leg Raise', 0, 3, '8-12', 60, 2],
    ],
  },
  null,
  {
    en: 'Full body 2',
    ar: 'فول بودي 2',
    lines: [
      ['Dumbbell Kas Bridge', 1, 3, '8-15', 120, 2],
      ['Dumbbell Shoulder Press', 1, 3, '8-12', 120, 2],
      ['Incline Dumbbell Ski Fly', 0, 3, '8-12', 75, 2],
      ['Incline Dumbbell Curl', 0, 3, '8-12', 75, 2],
      ['Back Extension', 0, 3, '8-12', 75, 2],
    ],
  },
  null,
  {
    en: 'Full body 3',
    ar: 'فول بودي 3',
    lines: [
      ['Dumbbell Romanian Deadlift', 0, 3, '8-12', 120, 2],
      ['Low Incline Dumbbell Chest Press', 1, 3, '7-9', 120, 2],
      ['Chest-Supported Dumbbell Kelso Shrug', 0, 3, '8-12', 90, 2],
      ['Incline Dumbbell Skull Crusher', 0, 3, '8-12', 75, 2],
      ['Chest-Supported Dumbbell Lateral Raise', 0, 3, '8-12', 60, 2],
    ],
  },
  null,
  null,
];

/** Stored-document shape (schema v1) for the previous Lab, which keeps one RIR for all sets. */
export function storedDocument(days: DayPlan[], locale: 'ar' | 'en') {
  const ref = (name: string) => ({
    source: 'global' as const,
    identity_id: exerciseNamed(name).id,
    version: 1,
  });
  return {
    schema_version: 1 as const,
    days: days.map((day) => ({
      id: crypto.randomUUID(),
      kind: day ? ('session' as const) : ('rest' as const),
      ...(day ? { title: day[locale] } : {}),
      items: (day?.lines ?? []).map(
        ([name, warm, sets, reps, rest, rir, note, alts]) => {
          const [min, max] = reps.split('-').map(Number);
          return {
            id: crypto.randomUUID(),
            exercise: ref(name),
            name: exerciseNamed(name)[locale],
            reps: max ? { min: min!, max } : { value: min! },
            restSec: rest,
            rir: typeof rir === 'number' ? rir : rir.at(-1)!,
            ...(note ? { notes: note[locale] } : {}),
            alternatives: (alts ?? []).map(ref),
            sets: [
              ...Array(warm).fill('warmup'),
              ...Array(sets).fill('working'),
            ].map((type) => ({
              id: crypto.randomUUID(),
              type,
              load: { mode: 'bodyweight' as const },
            })),
          };
        },
      ),
    })),
  };
}
