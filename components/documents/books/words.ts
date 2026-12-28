/** What the books say themselves. Arabic is written first, short and addressed to nobody's gender. */
import type { DocumentLocale } from '../../../lib/documents/types';

/** 1 and 2 are words in Arabic, 3 to 10 take the plural, everything else the singular. */
const ar =
  (one: string, two: string, few: string, many: string) => (n: number) =>
    n === 1
      ? one
      : n === 2
        ? two
        : `${n} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`;
const en = (one: string, many: string) => (n: number) =>
  `${n} ${n === 1 ? one : many}`;

const EN = {
  contents: 'Contents',
  week: 'Your week',
  days: 'Your days',
  day: (n: number) => `Day ${n}`,
  dayList: (n: number[]) =>
    n.length === 1
      ? `Day ${n[0]}`
      : `Days ${n.slice(0, -1).join(', ')} and ${n.at(-1)}`,
  rest: 'Rest',
  restDay: 'Rest day',
  forName: 'For',
  by: 'Coach',
  notes: 'From your coach',
  meals: en('meal', 'meals'),
  exercises: en('exercise', 'exercises'),
  sets: en('set', 'sets'),
  setsWord: 'sets',
  reps: (label: string): string => (label === '1' ? 'rep' : 'reps'),
  restFor: 'rest',
  sec: 's',
  rir: 'RIR',
  or: 'or',
  keySet: 'a set',
  keyReps: 'its reps',
  keyRest: 'the rest after it',
  keyFood: 'a food',
  keyKcal: 'its energy',
  warm: 'warm-up',
  warmSets: en('warm-up set', 'warm-up sets'),
  sides: { arm: 'each arm', leg: 'each leg', side: 'each side' },
  body: 'bodyweight',
  help: 'assisted',
  added: 'added',
  each: 'every set',
  thenW: 'then',
  watch: 'Watch the technique',
  recipe: 'Open the recipe',
  prep: 'Preparation',
  insteadOf: 'You chose this instead of',
  goesOn: 'continued',
  planned: 'planned',
  target: 'target',
  kcal: 'kcal',
  protein: 'Protein',
  carbs: 'Carbs',
  fat: 'Fat',
  g: 'g',
  ml: 'ml',
  kg: 'kg',
  lb: 'lb',
  numbers: 'The numbers',
  numbersLead:
    'What every food adds. A replacement counts instead of the food above it, never on top of it.',
  dayTotal: 'The day',
  onRest: 'On rest days',
  trainingOnly: 'training days only',
  version: 'Version',
  nutrition: 'Nutrition plan',
  workout: 'Training plan',
  primary: 'works',
  and: 'and',
  to: 'to',
  sample: 'Sample content',
};
const AR: typeof EN = {
  contents: 'المحتويات',
  week: 'أسبوعك',
  days: 'أيامك',
  day: (n) => `اليوم ${n}`,
  dayList: (n) =>
    n.length === 1
      ? `اليوم ${n[0]}`
      : `الأيام ${n.slice(0, -1).join('، ')} و${n.at(-1)}`,
  rest: 'راحة',
  restDay: 'يوم راحة',
  forName: 'لـ',
  by: 'الكابتن',
  notes: 'ملاحظات الكابتن',
  meals: ar('وجبة واحدة', 'وجبتين', 'وجبات', 'وجبة'),
  exercises: ar('تمرين واحد', 'تمرينين', 'تمارين', 'تمرين'),
  sets: ar('مجموعة واحدة', 'مجموعتين', 'مجموعات', 'مجموعة'),
  setsWord: 'مجموعات',
  reps: (label) =>
    /(\d+)\D*$/.test(label) &&
    [3, 4, 5, 6, 7, 8, 9, 10].includes(Number(/(\d+)\D*$/.exec(label)![1]))
      ? 'عدّات'
      : 'عدّة',
  restFor: 'راحة',
  sec: 'ث',
  rir: 'RIR',
  or: 'أو',
  keySet: 'مجموعة',
  keyReps: 'عدّاتها',
  keyRest: 'الراحة بعدها',
  keyFood: 'صنف',
  keyKcal: 'سعراته',
  warm: 'إحماء',
  warmSets: ar(
    'مجموعة إحماء',
    'مجموعتين إحماء',
    'مجموعات إحماء',
    'مجموعة إحماء',
  ),
  sides: { arm: 'لكل دراع', leg: 'لكل رجل', side: 'لكل ناحية' },
  body: 'وزن الجسم',
  help: 'بمساعدة',
  added: 'زيادة',
  each: 'كل مجموعة',
  thenW: 'وبعدها',
  watch: 'فيديو التمرين',
  recipe: 'افتح الوصفة',
  prep: 'التحضير',
  insteadOf: 'اختيارك بدل',
  goesOn: 'تكملة',
  planned: 'المخطط',
  target: 'الهدف',
  kcal: 'سعرة',
  protein: 'بروتين',
  carbs: 'كارب',
  fat: 'دهون',
  g: 'جم',
  ml: 'مل',
  kg: 'كجم',
  lb: 'رطل',
  numbers: 'الأرقام',
  numbersLead:
    'كل صنف بيضيف قد إيه. البديل بيتحسب مكان الصنف اللي فوقه، مش زيادة عليه.',
  dayTotal: 'اليوم كله',
  onRest: 'في أيام الراحة',
  trainingOnly: 'لأيام التمرين بس',
  version: 'نسخة',
  nutrition: 'خطة الأكل',
  workout: 'خطة التمرين',
  primary: 'بيشغّل',
  and: 'و',
  to: 'لـ',
  sample: 'محتوى تجريبي',
};
export type Words = typeof EN;
export const wordsFor = (l: DocumentLocale): Words => (l === 'ar' ? AR : EN);
