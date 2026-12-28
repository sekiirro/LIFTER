/** The plan the books are shown with: every kind of page a client can meet, and nobody's real data. */
import {
  SAMPLE_NUTRITION_BOOK,
  SAMPLE_WORKOUT_BOOK,
} from '../../../lib/documents/fixtures';
import type {
  DocumentData,
  DocumentKind,
  WorkoutBookData,
  WorkoutSetData,
} from '../../../lib/documents/types';

const LOADS: Record<string, [warm: string[], work: string[]]> = {
  '0-0': [
    ['10', '16'],
    ['24', '24', '26'],
  ],
  '0-1': [[], ['45', '45', '45']],
  '0-2': [['30'], ['52.5', '52.5', '50']],
  '1-0': [['60'], ['120', '130', '130']],
};
/** Weights and warm-ups are part of real plans, so the sample has some. */
function withWeights(book: WorkoutBookData): WorkoutBookData {
  return {
    ...book,
    days: book.days.map((d, n) => ({
      ...d,
      exercises: d.exercises.map((x, i) => {
        const own = LOADS[`${n}-${i}`];
        if (!own) return x;
        const sets = own.flatMap((all, k) =>
          all.map((value): WorkoutSetData => ({
            type: k ? 'working' : 'warmup',
            load: { mode: 'added_weight', value, unit: 'kg' },
          })),
        );
        return { ...x, sets, workingSetsCount: own[1].length };
      }),
    })),
  };
}
/** What the coach of the sample writes, the way coaches here write it. By its English. */
const SAID: Record<string, string> = {
  dry: 'نيّ',
  cooked: 'مستوي',
  'Weigh after baking': 'بتتوزن بعد الشوي',
  '2 tsp': 'معلقتين صغيرين',
  '1 tsp': 'معلقة صغيرة',
  '1 medium': 'واحدة متوسطة',
  '2 cakes': 'حتتين',
  '2 slices': 'شريحتين',
  'Weigh rice, potatoes and meat after cooking unless the amount says dry. A simple kitchen scale is enough; cups and spoons are only a fallback.':
    'الرز والبطاطس واللحوم بتتوزن بعد ما تستوي، إلا لو مكتوب جنب الكمية إنها نيّ. ميزان مطبخ عادي كفاية، والكوباية والمعلقة بس لو مفيش ميزان.',
  'An alternative replaces the food directly above it, at the amount shown. Choose one option per line — never both.':
    'البديل بييجي مكان الصنف اللي فوقه على طول، وبالكمية المكتوبة قدامه. اختيار واحد في كل سطر، مش الاتنين مع بعض.',
  'Follow the Training Day on Days 1, 2, 4 and 5 of your training program and the Rest Day on the other days. Meal order can move to fit your schedule; keep the pre-training snack before you train.':
    'اليوم التدريبي للأيام 1 و2 و4 و5 من برنامج التمرين، ويوم الراحة لباقي الأيام. ترتيب الوجبات ممكن يتغيّر على حسب اليوم، بس وجبة قبل التمرين تفضل قبل التمرين.',
  'Herbs, spices, lemon and vinegar are free to use. Sauces, dressings and extra oil count toward the plan, so mention them in your weekly check-in. If you miss a meal, continue with the next one as written instead of doubling it.':
    'الأعشاب والبهارات والليمون والخل من غير حساب. الصوصات والتتبيلات والزيت الزيادة محسوبين من الخطة، فالأحسن يتكتبوا في المتابعة الأسبوعية. ولو وجبة فاتت، اللي بعدها تفضل زي ما هي من غير ما تتضاعف.',
  'Same sets and reps': 'بنفس المجموعات والعدّات',
  'If the incline bench is taken': 'لو البنش المايل مشغول',
  'If no assisted machine is available': 'لو جهاز المساعدة مش موجود',
  'If floor space is limited': 'لو المكان ضيق',
  'Before the first exercise of each day: five minutes of light cardio, then two lighter ramp-up sets of that exercise.':
    'قبل أول تمرين في كل يوم: خمس دقايق كارديو خفيف، وبعدها مجموعتين إحماء بوزن أخف من نفس التمرين.',
  'When you reach the top of the rep range on every set at the listed RIR, increase the load slightly at the next session.':
    'لما كل المجموعات توصل لأعلى عدد عدّات مكتوب وبنفس الـ RIR، الوزن يزيد حاجة بسيطة في التمرينة اللي بعدها.',
  'Reps in reserve. RIR 2 means ending the set with about two good reps left in the tank.':
    'العدّات اللي لسه فاضلة قبل ما العضلة تقف. يعني RIR 2 المجموعة بتخلص ولسه فيه عدّتين كويسين تقريبًا.',
  'An alternative replaces the exercise above it at the same sets and reps unless noted. Do one or the other, never both.':
    'البديل بييجي مكان التمرين اللي فوقه، بنفس المجموعات والعدّات إلا لو مكتوب غير كده. واحد منهم بس، مش الاتنين.',
  'If an exercise causes pain rather than effort, stop it, switch to its alternative or skip it for the day, and mention it in your next weekly check-in so the program can be adjusted.':
    'لو تمرين وجع، مش مجرد مجهود، يقف على طول ويتعمل بديله أو يتساب اليوم ده، ويتكتب في المتابعة الأسبوعية الجاية عشان البرنامج يتظبط.',
};
/** The same plan with its Arabic said the Egyptian way. The names of foods and exercises stay. */
const said = <T>(x: T): T => {
  if (Array.isArray(x)) return x.map(said) as T;
  if (!x || typeof x !== 'object') return x;
  const all = Object.fromEntries(
    Object.entries(x).map(([k, v]) => [k, said(v)]),
  );
  const ar = typeof all.en === 'string' ? SAID[all.en] : undefined;
  return (ar ? { ...all, ar } : all) as T;
};
export const SAMPLE: Record<DocumentKind, DocumentData> = {
  nutrition: said(SAMPLE_NUTRITION_BOOK),
  workout: said(withWeights(SAMPLE_WORKOUT_BOOK)),
};
