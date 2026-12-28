/**
 * The words coaches use, in Egyptian Arabic, standard Arabic and English.
 * Adding a word here is the whole change: no other file needs to know about it.
 * Every entry is compared after `normalizeName` + `stemWord`, so hamza, ta marbuta, the article
 * and Arabic digits never need their own entry.
 */
import { normalizeName, stemWord } from '../nutrition-lab/text';
import type { Goal, NumberField, NumberOp, Trait } from './types';

export type Lexeme =
  | { t: 'goal'; goal: Goal | null }
  | { t: 'unit'; field: NumberField }
  | { t: 'gram' }
  | { t: 'thousand' }
  | { t: 'op'; op: NumberOp }
  | { t: 'after'; op: NumberOp }
  | { t: 'loose' }
  | { t: 'from' }
  | { t: 'to' }
  | { t: 'and' }
  | { t: 'pair'; value: number; field: NumberField }
  | { t: 'count'; value: number }
  | { t: 'has' }
  | { t: 'without' }
  | { t: 'trait'; trait: Trait }
  | { t: 'tag'; tag: string }
  | { t: 'target' }
  | { t: 'skip' };

const list = (lexeme: Lexeme, phrases: string): [string, Lexeme][] =>
  phrases.split('|').map((phrase) => [phrase.trim(), lexeme]);

/** Ready-made tags. Labels live with the interface; coaches can add their own beside these. */
export const TAGS = [
  'budget',
  'quick',
  'egyptian',
  'student',
  'ramadan',
  'vegetarian',
  'dairy-free',
] as const;

const ENTRIES: [string, Lexeme][] = [
  ...list(
    { t: 'goal', goal: 'cut' },
    'تنشيف|تنشيفة|نشفان|تخسيس|تخسيسة|خسارة وزن|خسارة دهون|نزول وزن|نزول|حرق دهون|حرق|تقطيع|كت|كات|كتينج|عجز|عجز سعرات|cut|cutting|cuts|fat loss|weight loss|lose weight|lose fat|shred|shredding|deficit|slimming',
  ),
  ...list(
    { t: 'goal', goal: 'bulk' },
    'تضخيم|تضخيمة|ضخامة|ضخامة عضلية|زيادة وزن|زيادة عضل|بناء عضل|بناء عضلات|زيادة|بالك|بلك|بالكينج|فايض|فائض|bulk|bulking|lean bulk|gain|gaining|muscle gain|weight gain|mass|surplus',
  ),
  ...list(
    { t: 'goal', goal: 'maintain' },
    'تثبيت|تثبيت وزن|ثبات|ثبات وزن|محافظة|المحافظة على الوزن|حفاظ|مانتننس|منتننس|maintenance|maintain|maintaining|maint',
  ),
  ...list(
    { t: 'goal', goal: 'recomp' },
    'إعادة تشكيل|إعادة تشكيل الجسم|إعادة تكوين|إعادة تكوين الجسم|ريكومب|ري كومب|recomp|recomposition|body recomposition|body recomp',
  ),
  ...list(
    { t: 'goal', goal: null },
    'من غير هدف|بدون هدف|غير مصنف|مش متصنف|unclassified|no goal',
  ),

  ...list(
    { t: 'unit', field: 'kcal' },
    'سعر|سعرة|سعرات|سعر حراري|سعرة حرارية|سعرات حرارية|كالوري|كالورى|كالوريز|كالورز|ك س|kcal|kcals|cal|cals|calorie|calories|kc',
  ),
  ...list(
    { t: 'unit', field: 'protein' },
    'بروتين|بروتينات|بروتين يومي|protein|proteins|prot|p',
  ),
  ...list(
    { t: 'unit', field: 'carbs' },
    'كارب|كاربوهيدرات|كارب يومي|نشويات|كربوهيدرات|carb|carbs|carbohydrate|carbohydrates|c',
  ),
  ...list({ t: 'unit', field: 'fat' }, 'دهون|دهن|دهون يومي|fat|fats|f'),
  ...list({ t: 'unit', field: 'meals' }, 'وجبة|وجبات|واجبات|اكلات|meal|meals'),
  ...list({ t: 'unit', field: 'days' }, 'يوم|ايام|day|days'),
  ...list(
    { t: 'gram' },
    'جم|جرام|جرامات|غ|غم|غرام|غرامات|g|gm|gms|gr|gram|grams',
  ),
  ...list({ t: 'thousand' }, 'k|كيلو كالوري'),
  ...list({ t: 'pair', value: 2, field: 'meals' }, 'وجبتين'),
  ...list({ t: 'pair', value: 2, field: 'days' }, 'يومين'),
  ...list(
    { t: 'pair', value: 7, field: 'days' },
    'اسبوع|اسبوعي|اسبوع كامل|week|weekly|full week',
  ),

  ...list(
    { t: 'op', op: 'lt' },
    'اقل من|اقل|تحت|تحت ال|انزل من|less than|less|under|below|fewer than',
  ),
  ...list(
    { t: 'op', op: 'gt' },
    'اكتر من|اكثر من|اكتر|اكثر|فوق|فوق ال|ازيد من|اعلى من|more than|more|over|above|greater than',
  ),
  ...list(
    { t: 'op', op: 'lte' },
    'مش اكتر من|ما يزيدش عن|مايزيدش عن|ميزيدش عن|متزيدش عن|ماتزيدش عن|لا يزيد عن|لا تزيد عن|لا يتعدى|ميعديش|متعديش|ما يعديش|مايعديش|بحد اقصى|حد اقصى|اقصى حاجة|اخره|at most|up to|max|maximum|no more than',
  ),
  ...list(
    { t: 'op', op: 'gte' },
    'مش اقل من|ما يقلش عن|مايقلش عن|ميقلش عن|متقلش عن|ماتقلش عن|لا يقل عن|لا تقل عن|بحد ادنى|حد ادنى|على الاقل|at least|min|minimum|no less than',
  ),
  ...list({ t: 'op', op: 'exact' }, 'بالظبط|بالضبط|بالزبط|exactly|exact|just'),
  ...list(
    { t: 'loose' },
    'حوالي|حوالى|تقريبا|في حدود|فحدود|بحدود|نحو|قرب|قريب من|about|around|approx|approximately|roughly|near',
  ),
  ...list(
    { t: 'after', op: 'lte' },
    'او اقل|فاقل|بالكتير|وانت نازل|or less|or fewer|or under',
  ),
  ...list(
    { t: 'after', op: 'gte' },
    'او اكتر|او اكثر|فاكتر|فاكثر|وانت طالع|وطالع|or more|or over',
  ),
  ...list({ t: 'from' }, 'من|بين|ما بين|from|between'),
  ...list({ t: 'to' }, 'ل|الى|الي|لحد|لغاية|لغايه|حتى|to|till|until'),
  ...list({ t: 'and' }, 'و|and|&'),

  ...list(
    { t: 'has' },
    'فيه|فيها|فيهم|به|بها|يحتوي على|مع|with|has|having|including|includes|contains|containing',
  ),
  ...list(
    { t: 'without' },
    'من غير|بدون|بلا|مفيهوش|مافيهوش|مفيهاش|مافيهاش|خالي من|خالية من|مش فيه|without|no|not|excluding|minus',
  ),

  ...list(
    { t: 'trait', trait: 'high-protein' },
    'بروتين عالي|بروتين عالى|عالي البروتين|عالي بروتين|بروتين كتير|هاي بروتين|high protein|high in protein|protein rich',
  ),
  ...list(
    { t: 'trait', trait: 'low-carb' },
    'كارب قليل|كارب واطي|قليل الكارب|قليل الكربوهيدرات|كارب منخفض|منخفض الكارب|لو كارب|low carb|low carbs|low in carbs',
  ),
  ...list(
    { t: 'trait', trait: 'training-meals' },
    'ايام تمرين|ايام التمرين|يوم تمرين|يوم التمرين|يوم راحة|ايام راحة|وجبات تمرين|تمرين وراحة|training day|training days|rest day|rest days',
  ),
  ...list(
    { t: 'trait', trait: 'alternatives' },
    'بدايل|فيه بدايل|بها بدائل|بدائل|ببدايل|alternatives|with alternatives|swaps',
  ),
  ...list(
    { t: 'trait', trait: 'favourite' },
    'مفضلة|المفضلة|مفضل|مفضلاتي|نجمة|favourite|favourites|favorite|favorites|starred',
  ),

  ...list(
    { t: 'tag', tag: 'budget' },
    'اقتصادي|اقتصادية|رخيص|رخيصة|ارخص|على قد الايد|موفر|ميزانية|budget|budget friendly|cheap|economical|affordable',
  ),
  ...list(
    { t: 'tag', tag: 'quick' },
    'سريع|سريعة|سريع التحضير|سريعة التحضير|تحضير سريع|quick|quick prep|fast|easy',
  ),
  ...list(
    { t: 'tag', tag: 'egyptian' },
    'مصري|مصرية|اكل مصري|بلدي|اكل بيتي|بيتي|egyptian|home food|local',
  ),
  ...list(
    { t: 'tag', tag: 'student' },
    'طلبة|طلاب|للطلبة|طالب|سكن|مغترب|student|students|student friendly|dorm',
  ),
  ...list({ t: 'tag', tag: 'ramadan' }, 'رمضان|رمضاني|صيام|ramadan|fasting'),
  ...list({ t: 'tag', tag: 'vegetarian' }, 'نباتي|نباتية|vegetarian|veggie'),
  ...list(
    { t: 'tag', tag: 'dairy-free' },
    'خالي من الالبان|من غير البان|بدون البان|بدون لاكتوز|من غير لاكتوز|خالي من اللاكتوز|dairy free|lactose free|no dairy',
  ),

  ...list(
    { t: 'target' },
    'هدف العميل|هدف العميلة|زي هدفه|زي هدفها|قريب من هدفه|قريب من هدفها|قريب من هدف العميل|الاقرب لهدف العميل|مناسب للعميل|client target|clients target|closest to target|match target|match client',
  ),

  ...list(
    { t: 'skip' },
    'عايز|عاوز|عايزة|محتاج|محتاجة|هات|هاتلي|وريني|دور|دور على|نظام|نظام غذائي|انظمة|دايت|دايتات|رجيم|خطة|خطط|جدول|برنامج|قالب|قوالب|بتاع|بتاعة|بتاعت|كان|كانت|عميل|عميلة|عملاء|واحد كان|لعميل|حد|يكون|تكون|في|كل|لو سمحت|يومي|باليوم|في اليوم|a|an|the|for|of|in|me|i|want|need|show|find|plan|plans|diet|diets|template|templates|client|clients|per day|daily|day plan|بيانات|اللي|على',
  ),
];

/** Hundreds and thousands people say aloud. Added together in order: "الف وتمنميه" is 1,800. */
export const NUMBER_WORDS: ReadonlyMap<string, number> = new Map(
  (
    [
      ['الف', 1000],
      ['الفين', 2000],
      ['تلتلاف', 3000],
      ['تلات تلاف', 3000],
      ['تلاتلاف', 3000],
      ['اربعتلاف', 4000],
      ['ميه', 100],
      ['مية', 100],
      ['مائة', 100],
      ['ميتين', 200],
      ['تلتميه', 300],
      ['تلتمية', 300],
      ['ربعميه', 400],
      ['ربعمية', 400],
      ['خمسميه', 500],
      ['خمسمية', 500],
      ['ستميه', 600],
      ['ستمية', 600],
      ['سبعميه', 700],
      ['سبعمية', 700],
      ['تمنميه', 800],
      ['تمنمية', 800],
      ['تسعميه', 900],
      ['تسعمية', 900],
      ['عشرين', 20],
      ['تلاتين', 30],
      ['اربعين', 40],
      ['خمسين', 50],
      ['ستين', 60],
      ['سبعين', 70],
      ['تمانين', 80],
      ['تسعين', 90],
    ] as const
  ).map(([word, value]) => [key(word), value]),
);
/** Small counts, used only right before a unit such as meals. */
export const COUNT_WORDS: ReadonlyMap<string, number> = new Map(
  (
    [
      ['واحدة', 1],
      ['واحد', 1],
      ['one', 1],
      ['اتنين', 2],
      ['two', 2],
      ['تلات', 3],
      ['تلاتة', 3],
      ['ثلاث', 3],
      ['ثلاثة', 3],
      ['three', 3],
      ['اربع', 4],
      ['اربعة', 4],
      ['four', 4],
      ['خمس', 5],
      ['خمسة', 5],
      ['five', 5],
      ['ست', 6],
      ['ستة', 6],
      ['six', 6],
      ['سبع', 7],
      ['سبعة', 7],
      ['seven', 7],
      ['تمن', 8],
      ['تمانية', 8],
    ] as const
  ).map(([word, value]) => [key(word), value]),
);

/** One spelling per phrase: normalised, without the article on each word. */
export function key(phrase: string): string {
  return normalizeName(phrase)
    .split(' ')
    .filter(Boolean)
    .map(stemWord)
    .join(' ');
}

export const LEXICON: ReadonlyMap<string, Lexeme> = new Map(
  ENTRIES.map(([phrase, lexeme]) => [key(phrase), lexeme]),
);
export const LONGEST_PHRASE = Math.max(
  ...[...LEXICON.keys()].map((phrase) => phrase.split(' ').length),
);

/** Words worth correcting when one letter is off. Short words are left alone: too many false hits. */
export const CORRECTABLE: readonly string[] = [...LEXICON.entries()]
  .filter(
    ([phrase, l]) =>
      !phrase.includes(' ') &&
      phrase.length >= 5 &&
      ['goal', 'unit', 'tag', 'trait'].includes(l.t),
  )
  .map(([phrase]) => phrase);
