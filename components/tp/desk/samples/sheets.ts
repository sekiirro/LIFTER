/** Invented answers in the shape of real form versions. */
import type { Question as Q, Sent, Sheet } from '../answers';

const TEN = { min: 0, max: 10 };
const PAIN = {
  id: 'pain',
  type: 'singleChoice',
  label: { ar: 'حسيت بألم؟', en: 'Any pain?' },
  choices: ['no', 'shoulder', 'knee', 'back'],
  optionLabels: [
    { ar: 'لأ', en: 'No' },
    { ar: 'أيوه، في الكتف', en: 'Yes, in the shoulder' },
    { ar: 'أيوه، في الركبة', en: 'Yes, in the knee' },
    { ar: 'أيوه، في الضهر', en: 'Yes, in the back' },
  ],
};
const FORM: Q[] = [
  {
    id: 'bodyWeight',
    type: 'number',
    label: { ar: 'وزنك دلوقتي؟', en: 'Your weight now?' },
    unit: { ar: 'كجم', en: 'kg' },
  },
  {
    id: 'training',
    type: 'slider',
    label: { ar: 'التزامك بالتمرين؟', en: 'How well did you follow training?' },
    validation: TEN,
  },
  {
    id: 'food',
    type: 'slider',
    label: { ar: 'التزامك بالأكل؟', en: 'How well did you follow the food?' },
    validation: TEN,
  },
  {
    id: 'sleep',
    type: 'number',
    label: { ar: 'بتنام كام ساعة؟', en: 'Hours of sleep?' },
    unit: { ar: 'ساعات', en: 'hours' },
  },
  {
    id: 'energy',
    type: 'slider',
    label: { ar: 'طاقتك عاملة إيه؟', en: 'How is your energy?' },
    validation: TEN,
  },
  PAIN,
  {
    id: 'painLevel',
    type: 'slider',
    label: { ar: 'الألم قد إيه؟', en: 'How strong is the pain?' },
    validation: TEN,
    only: { of: 'pain', not: 'no' },
  },
  {
    id: 'week',
    type: 'longText',
    label: { ar: 'احكي عن أسبوعك', en: 'Tell me about your week' },
  },
];
const NEXT_FORM: Q[] = [
  ...FORM.filter((q) => q.id !== 'energy'),
  {
    id: 'steps',
    type: 'number',
    label: { ar: 'متوسط خطواتك في اليوم؟', en: 'Average steps a day?' },
  },
];
const s = (
  week: number,
  a: Record<string, unknown>,
  v = 3,
  form = FORM,
): Sent => ({ v, form, week, a });
const SHEETS: Record<string, Sheet> = {
  mahmoud: {
    now: s(6, {
      bodyWeight: 84.2,
      training: 6,
      food: 7,
      sleep: 5,
      energy: 5,
      pain: 'shoulder',
      painLevel: 4,
      week: 'كتفي اليمين وجعني في البنش من أول الأسبوع، خففت الوزن وكملت. النوم كان وحش عشان الشغل.',
    }),
    was: s(5, {
      bodyWeight: 85,
      training: 9,
      food: 7,
      sleep: 7,
      energy: 8,
      pain: 'no',
      week: 'أسبوع تمام، كملت كل التمارين.',
    }),
  },
  heba: {
    now: s(3, {
      bodyWeight: 71.6,
      training: 5,
      food: 4,
      sleep: 7,
      energy: 6,
      pain: 'no',
      week: 'كنت مسافرة أسبوعين وماقدرتش أتابع. رجعت التمرين يوم الحد وعايزة أكمل من مكان ما وقفت.',
    }),
    was: null,
  },
  salma: {
    now: s(11, {
      bodyWeight: 62.1,
      training: 10,
      food: 8,
      sleep: 7,
      energy: 9,
      pain: 'no',
      week: 'أول مرة أعمل السكوات بـ 50 كيلو.',
    }),
    was: s(10, {
      bodyWeight: 62.4,
      training: 8,
      food: 8,
      sleep: 7,
      energy: 7,
      pain: 'no',
      week: 'الأسبوع كان زحمة بس لحقت أتمرن 3 مرات.',
    }),
  },
  jana: {
    now: s(4, {
      bodyWeight: 58.9,
      training: 7,
      food: 6,
      sleep: 6.5,
      energy: 6,
      pain: 'knee',
      painLevel: 6,
      week: 'ركبتي بتوجعني وأنا نازلة السلم، ومش عارفة أكمل اللانجز ولا لأ.',
    }),
    was: s(2, {
      bodyWeight: 59,
      training: 7,
      food: 8,
      sleep: 7,
      energy: 7,
      pain: 'knee',
      painLevel: 3,
      week: 'ركبتي شدت شوية يوم التلات.',
    }),
  },
  /* The form changed between the two weeks. */
  youssef: {
    now: s(
      9,
      {
        bodyWeight: 91.3,
        training: 8,
        food: 6,
        sleep: 6,
        pain: 'no',
        steps: 7400,
        week: '',
      },
      4,
      NEXT_FORM,
    ),
    was: s(8, {
      bodyWeight: 91.8,
      training: 8,
      food: 7,
      sleep: 6,
      energy: 7,
      pain: 'no',
      week: 'كله ماشي.',
    }),
  },
  longest: {
    now: s(22, {
      bodyWeight: 102.4,
      training: 7,
      food: 5,
      sleep: 6,
      energy: 6,
      pain: 'back',
      painLevel: 2,
      week: 'الأسبوع ده كان مختلف شوية لأن الشغل نقلني فرع تاني، فبقيت أصحى الساعة 5 وأرجع بعد 8 بالليل. حاولت أحافظ على التمرين، لحقت 3 أيام من 4، بس يوم الرجل اتأجل مرتين. الأكل في الويك إند خرج عن الخطة، أكلت برة مرتين مع العيلة. الضهر بيشد عليا بعد الديدليفت بس مش وجع قوي، بيروح لما أعمل الإطالات اللي قلت عليها. عايز أعرف: أقلل الوزن الأسبوع الجاي ولا أكمل عادي؟ وكمان لو ينفع نقدم سناك المسا شوية عشان بنام بدري دلوقتي.',
    }),
    was: s(21, {
      bodyWeight: 102.9,
      training: 9,
      food: 8,
      sleep: 7,
      energy: 8,
      pain: 'no',
      week: 'تمام الحمد لله.',
    }),
  },
};
/** Anybody without a written answer gets a quiet week, so every row opens. */
const quiet = (id: string, week: number): Sheet => {
  const n = [...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 9;
  const now = {
    bodyWeight: 66 + n * 2,
    training: 8,
    food: 7,
    sleep: 7,
    energy: 7,
    pain: 'no',
    week: 'أسبوع عادي، ماشي على الخطة.',
  };
  return {
    now: s(week, now),
    was:
      week > 1
        ? s(week - 1, {
            ...now,
            bodyWeight: now.bodyWeight + 0.5,
            training: 7,
            week: 'كملت 3 تمارين.',
          })
        : null,
  };
};
export const sheetOf = (id: string, week: number) =>
  SHEETS[id] ?? quiet(id, week);
