/* What a coach asks for, as conditions. The sentence, the body and the filter panel all write these, and nothing else is
   searched. Reading a sentence is a dictionary and a few rules of grammar: the same words always mean the same thing. */
import { fold } from '../../../lib/exercise-catalog/search';
import {
  EQUIPMENT_WORDS,
  MOVEMENT_WORDS,
  MUSCLE_GROUP_WORDS,
  MUSCLE_WORDS,
  REAL_WORDS,
  REGION_NAMES,
} from '../../../lib/exercise-catalog/vocabulary';
import { CATALOGUE, EXERCISE_BY_ID } from '../../workout-lab/data/library';
import { EQUIP, MUSCLE } from '../../workout-lab/words';
import type { Locale } from './program';
import type { Split } from './facts';

export type Span = { min: number | null; max: number | null };
export type Order = 'short' | 'long' | 'high' | 'low' | 'new' | 'name';
export type Cond =
  | { k: 'split'; v: Split[]; not?: boolean }
  | { k: 'days'; v: Span }
  | { k: 'time'; v: Span; per: 'each' | 'average' }
  | {
      k: 'muscle';
      /** `back`, `chest`, `lats`: a key of PARTS. */ m: string;
      level: 'focus' | 'high' | 'low';
      /** Weekly sets. */ sets: Span | null;
      times: Span | null;
    }
  /** All the sets of a week, whichever muscle they train. */
  | { k: 'total'; v: Span }
  | { k: 'skip'; m: string }
  | { k: 'exercise'; ids: string[]; said: string; not: boolean }
  | { k: 'gear'; v: string[]; how: 'only' | 'with' | 'not' }
  | { k: 'order'; v: Order }
  | { k: 'text'; v: string; not: boolean }
  | { k: 'by'; v: string }
  /** Saved in the last so many days. */
  | { k: 'saved'; v: number }
  | { k: 'unfinished' };
export type Kind = Cond['k'];

/* ---------------------------------------------------------------- muscles */
const GROUPS: Record<string, { en: string; ar: string; codes: string[] }> = {
  back: {
    en: 'Back',
    ar: 'ضهر',
    codes: ['lats', 'upper_back', 'traps', 'spinal_erectors'],
  },
  shoulders: {
    en: 'Shoulders',
    ar: 'كتف',
    codes: ['front_delts', 'side_delts', 'rear_delts'],
  },
  legs: {
    en: 'Legs',
    ar: 'رجل',
    codes: [
      'quads',
      'hamstrings',
      'glutes',
      'adductors',
      'abductors',
      'calves',
    ],
  },
  arms: { en: 'Arms', ar: 'دراع', codes: ['biceps', 'triceps', 'forearms'] },
  upper: {
    en: 'Upper body',
    ar: 'الجزء العلوي',
    codes: [
      'chest',
      'lats',
      'upper_back',
      'traps',
      'front_delts',
      'side_delts',
      'rear_delts',
      'biceps',
      'triceps',
      'forearms',
    ],
  },
};
export const PARTS: Record<
  string,
  { en: string; ar: string; codes: string[] }
> = {
  ...GROUPS,
  ...Object.fromEntries(
    Object.entries(MUSCLE)
      .filter(([, n]) => n.en)
      .map(([c, n]) => [c, { ...n, codes: [c] }]),
  ),
  upper_chest: { ...REGION_NAMES.upper_chest, codes: ['upper_chest'] },
  lower_chest: { ...REGION_NAMES.lower_chest, codes: ['lower_chest'] },
};
/** The muscles of the drawing that stand for it. */
export const drawn = (m: string): readonly string[] =>
  m.endsWith('_chest') ? ['chest'] : (PARTS[m]?.codes ?? []);
export const partOf = (code: string) => (PARTS[code] ? code : null);

/* -------------------------------------------------------------- dictionary */
type Seg =
  | { t: 'split'; v: Split }
  | { t: 'muscle'; m: string }
  | { t: 'gear'; v: string }
  | { t: 'exercise'; ids: string[]; weak?: boolean }
  | { t: 'by'; v: string }
  | { t: 'unfinished' }
  | { t: 'saved'; v: number }
  | { t: 'order'; v: Order }
  | { t: 'level'; v: 'high' | 'low' | 'focus' }
  | { t: 'volume' }
  | { t: 'total' }
  | { t: 'unit'; v: 'days' | 'min' | 'hour' | 'sets' | 'times' | 'total' }
  | { t: 'qty'; unit: 'days' | 'min' | 'times'; n: number }
  | { t: 'num'; n: number }
  | { t: 'cmp'; v: 'max' | 'min' | 'about'; strict?: boolean }
  | { t: 'least' }
  | { t: 'average' }
  | { t: 'each' }
  | { t: 'half' }
  | { t: 'to' }
  | { t: 'not' }
  | { t: 'and' }
  | { t: 'only' }
  | { t: 'fill' }
  | { t: 'word' };
export type Said = Seg & {
  from: number;
  to: number;
  words: string;
  corrected?: string;
  /** After a comma or a full stop. */ after?: boolean;
};

const list = (s: string) => s.split('|');
const GRAMMAR: [Seg, string[]][] = [
  [
    { t: 'split', v: 'ul' },
    list(
      'upper lower|uper lower|u l|ul|upper and lower|upper body lower body|ابر لور|ابر لوير|ابر لاور|اب لو|ابر ولور|علوي سفلي|علوي وسفلي|upper lower split|2br lower|aper lower|obar lower',
    ),
  ],
  [
    { t: 'split', v: 'ppl' },
    list(
      'ppl|p p l|push pull legs|push pull leg|push pull lower|bosh bol leg|bush bol leg|bosh bool leg|push bol leg|بوش بول ليج|بوش بول ليجز|بوش بول لجز|بوش بول رجل|بوش بول|دفع سحب رجل|دفع سحب ارجل|دفع وسحب ورجل|بي بي ال',
    ),
  ],
  [
    { t: 'split', v: 'full' },
    list(
      'full body|fullbody|total body|whole body|فول بودي|فولبودي|فل بودي|جسم كامل|الجسم كله|جسمه كله|fb',
    ),
  ],
  [
    { t: 'split', v: 'single' },
    list(
      'bro split|one muscle a day|one muscle per day|body part split|body part|single muscle|عضله كل يوم|عضله في اليوم|kol 3adala fe youm|kol yom 3adala|3adala fel youm|كل عضله في يوم|كل عضله يوم|كل يوم عضله|برو سبليت|عضله واحده',
    ),
  ],
  [
    { t: 'not' },
    list(
      'without|no|exclude|excluding|except|minus|not|avoid|skip|dont want|don t want|w o|بدون|من غير|من دون|غير|ما عدا|ماعدا|الا|بلاش|مفيهاش|مافيهاش|مفهاش|مفيهوش|مفيش|ميكونش فيه|ميكونش فيها|ميكونش|مش عايز|مش|شيل|استبعد|لا|bedoun|bidoun|bdon|men gher|men 8er|mn 8er|mn gher|mn gheir|men gheir|min gher|balash|mafihash|mfihash',
    ),
  ],
  [{ t: 'and' }, list('and|or|plus|with|و|او|مع|فيه|فيها|w|wa|ma3|m3a|ma3a')],
  [{ t: 'only' }, list('only|just|بس|فقط|bas|bs')],
  [
    { t: 'level', v: 'high' },
    list(
      'high|higher|more|lots|lots of|heavy on|big|a lot of|extra|عالي|عاليه|كتير|اكتر|زياده|كبير|3aly|3alya|3alia|3ali|kteer|keteer|aktar',
    ),
  ],
  [
    { t: 'level', v: 'low' },
    list('low|less|light on|little|قليل|قليله|اقل|خفيف علي'),
  ],
  [
    { t: 'level', v: 'focus' },
    list(
      'focus|focused|focus on|emphasis|priority|prioritise|prioritize|تركيز|ركز|فوكس|اهتمام|يركز علي|مركز علي|tarkeez',
    ),
  ],
  [
    { t: 'total' },
    list(
      'total|totals|overall|in total|altogether|weekly volume|total volume|total weekly volume|total weekly|volume a week|volume per week|اجمالي|الاجمالي|اجمالي السيتات|اجمالي المجموعات|مجموع السيتات|مجموع المجموعات|عدد السيتات|عدد المجموعات|الحجم الاسبوعي|حجم اسبوعي|الفوليوم الاسبوعي|فوليوم اسبوعي|اجمالي الفوليوم|egmaly|egmali|el total',
    ),
  ],
  [
    { t: 'unit', v: 'total' },
    list(
      'total sets|total weekly sets|sets total|sets in total|sets overall|sets altogether|مجموعه اجمالي|سيت اجمالي|مجموعه في الاجمالي|سيت في الاجمالي',
    ),
  ],
  [{ t: 'volume' }, list('volume|work|فوليوم|فوليم|حجم|شغل|volum')],
  [
    { t: 'order', v: 'short' },
    list(
      'short|shorter|shortest|quick|fast|quickest|express|سريع|سريعه|قصير|قصيره|مختصر|مختصره|خفيف وسريع|وقت قليل|وقته قليل|صغير|saree3|sari3|saree3a|sari3a|short sessions|shorter sessions|quick sessions|busy',
    ),
  ],
  [{ t: 'order', v: 'long' }, list('long|longer|longest|طويل|طويله|taweel')],
  [
    { t: 'order', v: 'high' },
    list(
      'high volume|most volume|most sets|high volume program|فوليوم عالي|فوليوم كبير',
    ),
  ],
  [
    { t: 'order', v: 'low' },
    list('low volume|least volume|fewest sets|فوليوم قليل|فوليوم خفيف'),
  ],
  [{ t: 'order', v: 'new' }, list('newest|latest|recent|جديد|الاحدث|احدث|اخر')],
  [
    { t: 'unit', v: 'days' },
    list(
      'day|days|training days|يوم|ايام|تيام|days a week|days per week|days week|day a week|ايام في الاسبوع|يوم في الاسبوع|ايام تدريب|يوم تدريب|ايام تمرين|yom|ayam|eyam|d|day split|session a week|sessions a week|sessions per week',
    ),
  ],
  [
    { t: 'unit', v: 'min' },
    list(
      'min|mins|minute|minutes|دقيقه|دقايق|دقيقة|د|d2ee2a|d2i2a|d2e2a|da2ay2|de2ee2a|de2i2a|di2i2a|d2iqa|de2e2a|da2aye2|d2aye2',
    ),
  ],
  [{ t: 'unit', v: 'hour' }, list('hour|hours|hr|hrs|h|ساعه|ساعات|sa3a|saa')],
  [
    { t: 'unit', v: 'sets' },
    list(
      'set|sets|weekly sets|sets a week|sets per week|مجموعه|مجموعات|مجاميع|سيت|سيتات|sets in the week|working sets|ستات|magmou3a|magmou3at|magmo3a|magmo3at|magmoo3a|magmoo3at|mgmo3a|mgmo3at',
    ),
  ],
  [
    { t: 'unit', v: 'times' },
    list(
      'time|times|x|times a week|times per week|x a week|x week|x per week|times weekly|مره|مرات|مرات في الاسبوع|مره في الاسبوع|marat|marrat|marra|marrat fel osboo3|marat fel osbo3',
    ),
  ],
  [
    { t: 'qty', unit: 'times', n: 2 },
    list(
      'twice|twice a week|twice weekly|twice per week|مرتين|مرتين في الاسبوع|مرتين اسبوعيا|marteen|marten|martin',
    ),
  ],
  [
    { t: 'qty', unit: 'times', n: 1 },
    list('once|once a week|once weekly|مره واحده|مره واحده في الاسبوع'),
  ],
  [{ t: 'qty', unit: 'times', n: 3 }, list('thrice')],
  [
    { t: 'qty', unit: 'days', n: 2 },
    list('يومين|يومين في الاسبوع|yomeen|yomen'),
  ],
  [
    { t: 'qty', unit: 'min', n: 60 },
    list('an hour|a hour|one hour|ساعه واحده'),
  ],
  [
    { t: 'qty', unit: 'min', n: 90 },
    list('hour and a half|an hour and a half|ساعه ونص|ساعه و نص'),
  ],
  [
    { t: 'qty', unit: 'min', n: 30 },
    list('half an hour|half hour|نص ساعه|nos sa3a'),
  ],
  [
    { t: 'qty', unit: 'min', n: 75 },
    list('ساعه وربع|ساعه و ربع|hour and a quarter|an hour and a quarter'),
  ],
  [{ t: 'qty', unit: 'min', n: 45 }, list('ساعه الا ربع')],
  [{ t: 'qty', unit: 'min', n: 120 }, list('ساعتين|sa3teen')],
  [
    { t: 'cmp', v: 'max', strict: true },
    list(
      'under|less than|below|اقل من|تحت|2a2al men|a2al men|ta7t|fewer than|shorter than|اقصر من',
    ),
  ],
  [
    { t: 'cmp', v: 'max' },
    list(
      'max|maximum|up to|at most|no more than|not more than|within|fits in|in|بالكتير|ميزيدش عن|ما يزيدش عن|ميزيدش|مايزيدش عن|متزيدش عن|متعديش|مايعديش|ميعديش|لحد|حد اقصي|في حدود|من غير ما يعدي|mesh aktar men|msh aktar men|bel keteer|belkteer|مش اكتر من|مش اكثر من|مش اطول من|ما يزيدش عن',
    ),
  ],
  [
    { t: 'cmp', v: 'min', strict: true },
    list(
      'over|more than|above|اكتر من|اكثر من|فوق|aktar men|fo2|longer than|اطول من',
    ),
  ],
  [
    { t: 'cmp', v: 'min' },
    list(
      'minimum|min of|at least|no less than|not less than|علي الاقل|مش اقل من|مايقلش عن|ميقلش عن|متقلش عن|3ala el2a2al|3ala el a2al|3al a2al|3al2a2al|3ala a2al|mesh a2al men|msh a2al men',
    ),
  ],
  [
    { t: 'cmp', v: 'about' },
    list(
      'about|around|roughly|حوالي|تقريبا|7awaly|7awale|7awali|between|بين|ما بين',
    ),
  ],
  [
    { t: 'least' },
    list(
      'or more|and up|plus times|او اكتر|فاكتر|واكتر|علي الاقل|at least|minimum|3ala el2a2al|3ala el a2al|3al a2al|aw aktar|w aktar',
    ),
  ],
  [
    { t: 'average' },
    list(
      'average|avg|on average|usual|usually|متوسط|المتوسط|في المتوسط|بالمتوسط|في العاده|عاده',
    ),
  ],
  [
    { t: 'each' },
    list(
      'every session|each session|each|every|longest|كل مره|كل يوم|كل تمرينه|كل حصه|كل سيشن|الحصه|اطول|اطول مره|اطول يوم|اطول تمرينه|اطول حصه|kol tamrina|kol tamreena|kol 7esa|kol youm|per session|every workout|each workout|any session|session length|longest session|longest workout',
    ),
  ],
  [{ t: 'to' }, list('to|until|الي|لـ|le|l7ad|-')],
  [
    { t: 'saved', v: 7 },
    list(
      'last 7 days|past 7 days|last week|this week|past week|saved this week|saved last week|اخر 7 ايام|اخر اسبوع|الاسبوع ده|الاسبوع اللي فات',
    ),
  ],
  [
    { t: 'saved', v: 30 },
    list(
      'last 30 days|past 30 days|last month|this month|past month|saved this month|saved last month|اخر 30 يوم|اخر شهر|الشهر ده|الشهر اللي فات',
    ),
  ],
  [
    { t: 'saved', v: 90 },
    list(
      'last 90 days|past 90 days|last 3 months|past 3 months|last three months|اخر 90 يوم|اخر 3 شهور|اخر تلات شهور',
    ),
  ],
  [
    { t: 'unfinished' },
    list(
      'unfinished|incomplete|empty days|ناقص|ناقصه|مش كامل|فيه ايام فاضيه|فاضي',
    ),
  ],
  [
    { t: 'fill' },
    list(
      'by|بتاع|بتاعه|عمله|عملته|حفظه|saved by|made by|program|programs|programme|template|templates|plan|plans|workout|workouts|split|session|sessions|training|train|trains|trained|exercise|exercises|for|the|a|an|on|of|me|i|want|need|find|show|give|please|a week|per week|weekly|week|per|is|are|has|have|that|only trains|client|equipment|muscle|muscles|gym|برنامج|برامج|قالب|قوالب|خطه|تمرين|تمارين|تمرينه|تقسيمه|تقسيم|نظام|جدول|عايز|عاوز|هات|هاتلي|محتاج|دور|لي|في|من|علي|عن|لـ|ل|ب|الاسبوع|اسبوع|اسبوعيا|في الاسبوع|كل اسبوع|في المره|في التمرينه|المره|عميل|لعميل|يكون|تكون|كون|عضله|عضلات|3ayez|3awez|men|mn|fel osbo3|el osbo3|osbo3|elosbo3|esbo3|el esbo3|fel esbo3|osboo3|fel osboo3|bta3|bernameg|tamreen|fi|fe|el',
    ),
  ],
];
/** Spoken and written ways of saying what the library calls by its own name. */
const MORE_MUSCLES: Record<string, string> = {
  chest: 'شيست|تشست|شست|شيستات|chst|sadr|sedr|chest day|صدور',
  back: 'dahr|dahar|daher|باك|باكات|bak',
  shoulders: 'شولدر|شولدرز|كتاف|ketf|ktf|aktaf|shoulder|delts',
  legs: 'regl|rgl|ليج|ليجز|leg day|lower body|رجول',
  arms: 'dra3|آرم|ارمز|bis and tris|باي وتراي',
  upper: 'upper body|upper|الجزء العلوي|علوي',
  biceps: 'bay|بايز|بايسيبس',
  triceps: 'tray|ترايز|تراى',
  glutes: 'جلوت|جلوتز|glutes and hips|booty|galoots',
  abs: 'six pack|ابس|معده|batn',
  quads: 'كوادز|كواد|فخد',
  hamstrings: 'هامسترنج|هامسترينج|هامز|hammies',
  calves: 'كالف|كالفز|semana',
  lats: 'لات',
  traps: 'تراب',
  upper_chest:
    'upper chest|incline chest|صدر علوي|صدر عالي|علوي صدر|اعلي الصدر|upper pecs|شيست علوي|شيست عالي',
  lower_chest: 'lower chest|صدر سفلي|صدر تحت|اسفل الصدر|شيست سفلي',
};
const MORE_GEAR: Record<string, string> = {
  dumbbell: 'dambel|dumbel|dumbells|دامبلز|دمبلز',
  machine: 'اجهزه|makana|ماكينه|ماكينات|gehaz|ageheza',
  cable: 'كيبلز|كابلز',
  smith_machine: 'سميث ماشين|جهاز سميث|جهاز السميث|مكنه سميث',
  bodyweight:
    'no equipment|without equipment|no weights|من غير معدات|من غير اجهزه خالص|بودي ويت|calisthenics',
  barbell: 'باربيل',
};
/** Families of exercises, by a word in their names. */
const FAMILIES: [string, string[]][] = [
  [
    'deadlift',
    list(
      'deadlift|deadlifts|dead lift|dl|ديدليفت|ديد ليفت|ديدليفتات|ددليفت|دد ليفت|رفعه ميته|deadleft|dedlift',
    ),
  ],
  ['t-bar', list('t bar|tbar|t bars|تي بار|تيبار|تى بار|tee bar|ti bar')],
  ['squat', list('squat|squats|سكوات|سكوت|اسكوات|skwat')],
  ['row', list('row|rows|rowing|تجديف|رو')],
  [
    'pulldown',
    list(
      'pulldown|pulldowns|pull down|lat pulldown|سحب امامي|سحب عالي|بول داون',
    ),
  ],
  ['shrug', list('shrug|shrugs|kelso|شراج|كيلسو')],
  [
    'lateral raise',
    list(
      'lateral raise|lateral raises|side raise|laterals|رفرفه جانبي|لاترال|لاترال ريز',
    ),
  ],
  ['fly', list('fly|flye|flies|flyes|crossover|تفتيح|فلاي|كروس اوفر')],
  [
    'chest press',
    list(
      'bench|bench press|chest press|bench presses|بنش|بنش بريس|ضغط صدر|تشيست بريس|شيست بريس',
    ),
  ],
  [
    'shoulder press',
    list(
      'shoulder press|overhead press|ohp|military press|ضغط كتف|شولدر بريس|اوفر هيد بريس|overhead pressing',
    ),
  ],
  ['leg press', list('leg press|legpress|ليج بريس|مكبس|مكبس رجل|leg pres')],
  ['curl', list('biceps curl|bicep curl|بايسبس كيرل')],
  ['leg curl', list('leg curl|hamstring curl|ليج كيرل|رفرفه خلفي')],
  ['pushdown', list('pushdown|push down|triceps pushdown|بوش داون')],
  ['pullover', list('pullover|pull over|بول اوفر')],
  ['press', list('press|presses|pressing|ضغط|بريس')],
];

const FAMILY = new Map(
  FAMILIES.flatMap(([word, said]) => {
    const all = [word, ...said].map(fold);
    return all.map((s) => [s, { word, said, all }] as const);
  }),
);
/** "وسكوات" and "بالسكوات" are squats with a small word stuck to them. */
const familyOf = (said: string) => {
  const s = fold(said);
  return (
    FAMILY.get(s) ??
    FAMILY.get(s.replace(/^[وف]/, '')) ??
    FAMILY.get(s.replace(/^[وف]?(بال|لل|ال|ب|ل|ك)/, ''))
  );
};
/** Every way to say it. A coach's own exercise is known by its name only. */
export const waysOf = (said: string): readonly string[] =>
  familyOf(said)?.all ?? [fold(said)];
export const gearWays = (code: string): readonly string[] =>
  [
    ...(EQUIPMENT_WORDS[code as keyof typeof EQUIPMENT_WORDS] ?? []),
    ...list(MORE_GEAR[code] ?? ''),
  ].map(fold);

const distance = (a: string, b: string, max: number): number => {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let two: number[] = [],
    last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(
        row[j - 1]! + 1,
        last[j]! + 1,
        last[j - 1]! + Number(a[i - 1] !== b[j - 1]),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        v = Math.min(v, two[j - 2]! + 1);
      row.push(v);
      best = Math.min(best, v);
    }
    if (best > max) return max + 1;
    two = last;
    last = row;
  }
  return last[b.length]!;
};

const MOST = 6;
export type Lexicon = {
  phrases: ReadonlyMap<string, Seg>;
  words: ReadonlySet<string>;
  /** Words that may be meant by a misspelt one, by first letter. */ near: string[];
};
/** People and names of programs come from the workspace, the rest is always the same. */
export function lexiconOf(
  people: readonly string[] = [],
  titles: readonly string[] = [],
): Lexicon {
  const phrases = new Map<string, Seg>();
  const near = new Set<string>();
  const put = (said: string, seg: Seg, over = false) => {
    const f = fold(said);
    if (!f) return;
    if (over || !phrases.has(f)) phrases.set(f, seg);
    if (seg.t !== 'fill') f.split(' ').forEach((w) => near.add(w));
    /* "tbar", "fullbody", "تيبار". */
    const tight = f.replaceAll(' ', '');
    if (tight !== f && tight.length >= 4 && !phrases.has(tight))
      phrases.set(tight, seg);
  };
  for (const [seg, said] of GRAMMAR) for (const s of said) put(s, seg);
  for (const [m, said] of Object.entries(MORE_MUSCLES))
    for (const s of list(said)) put(s, { t: 'muscle', m });
  for (const [m, said] of Object.entries(MUSCLE_WORDS))
    for (const s of said) put(s, { t: 'muscle', m });
  for (const g of MUSCLE_GROUP_WORDS) {
    const m = Object.keys(GROUPS).find((k) =>
      GROUPS[k]!.codes.includes(g.muscles[0]!),
    )!;
    for (const s of g.words) put(s, { t: 'muscle', m }, true);
  }
  for (const [v, said] of [
    ...Object.entries(EQUIPMENT_WORDS),
    ...Object.entries(MORE_GEAR).map(([k, s]) => [k, list(s)] as const),
  ])
    for (const s of said) put(s, { t: 'gear', v });
  const fixed = new Set(phrases.keys());

  /* Exercises: a family by its word, and any run of words in a name. */
  const names = CATALOGUE.exercises.map((e) => ({
    id: e.id,
    movement: e.movement,
    said: [e.en, e.ar ?? '', ...e.aliases].map(fold).filter(Boolean),
  }));
  for (const [word, said] of FAMILIES) {
    const f = fold(word);
    const ids = names
      .filter((n) => new RegExp(`(^| )${f}s?( |$)`).test(n.said[0]!))
      .map((n) => n.id);
    for (const s of said) put(s, { t: 'exercise', ids }, true);
  }
  for (const [code, said] of Object.entries(MOVEMENT_WORDS)) {
    const ids = names.filter((n) => n.movement === code).map((n) => n.id);
    if (ids.length)
      for (const s of said)
        if (!fixed.has(fold(s))) put(s, { t: 'exercise', ids });
  }
  const runs = new Map<string, Set<string>>();
  const plain = (w: string) => {
    const s = phrases.get(w);
    return s !== undefined && s.t !== 'exercise';
  };
  for (const n of names)
    for (const s of n.said) {
      const w = s.split(' ');
      for (let i = 0; i < w.length; i++)
        for (let k = 1; k <= MOST && i + k <= w.length; k++) {
          const part = w.slice(i, i + k),
            run = part.join(' ');
          /* "chest cable" asks for a muscle and a machine, not for the exercises that happen to say so. */
          if (run !== s && part.every(plain)) continue;
          if (k === 1 && (run.length < 3 || plain(run))) continue;
          (runs.get(run) ?? runs.set(run, new Set()).get(run)!).add(n.id);
        }
    }
  for (const [run, ids] of runs)
    if (!phrases.has(run))
      put(run, {
        t: 'exercise',
        ids: [...ids],
        /* One word out of a name says little beside a word nobody knows: "hip thrust" is not "hip". */
        ...(run.includes(' ') ? {} : { weak: true }),
      });
  for (const who of people)
    for (const w of [who, ...who.split(/\s+/)])
      if (fold(w).length > 2 && !phrases.has(fold(w)))
        phrases.set(fold(w), { t: 'by', v: who });
  const words = new Set([...phrases.keys()].flatMap((p) => p.split(' ')));
  for (const w of [...REAL_WORDS, ...UNSAVED]) words.add(fold(w));
  for (const s of titles) for (const w of fold(s).split(' ')) words.add(w);
  return {
    phrases,
    words,
    near: [...near].filter((w) => w.length >= 3 && !/\d/.test(w)),
  };
}

/* ----------------------------------------------------------------- reading */
/** Real words about things a program does not store. They are never "corrected" into something else. */
const UNSAVED = list(
  'ضخامه|تنشيف|قوه|تخسيس|مبتدي|مبتدئين|متوسط المستوي|متقدم|محترف|رجالي|رجاله|حريمي|بنات|ستات|شباب|بيت|البيت|جيم|اصابه|hypertrophy|strength|powerlifting|cut|cutting|bulk|bulking|beginner|intermediate|advanced|women|men|female|male|home|injury|rehab|cardio|hiit|thrust|zumba|crossfit|face|bent|over|pendlay|pullup|pullups|chinup|dips|dip|lunge|lunges|hip',
);
const NUMBERS: Record<string, number> = Object.fromEntries(
  (
    [
      ['one|واحد', 1],
      ['two|اتنين|اثنين', 2],
      ['three|تلات|تلاته|ثلاث|ثلاثه|talat|talata', 3],
      ['four|اربع|اربعه|arba3|arb3|arba3a', 4],
      ['five|خمس|خمسه|khamas|5amas', 5],
      ['six|ست|سته', 6],
      ['seven|سبع|سبعه', 7],
      ['thirty|تلاتين', 30],
      ['forty|اربعين', 40],
      ['fifty|خمسين', 50],
      ['sixty|ستين', 60],
      ['ninety|تسعين', 90],
    ] as const
  ).flatMap(([s, n]) => list(s).map((w) => [fold(w), n])),
);
type Token = {
  /** After a comma or a full stop. */ after?: boolean;
  from: number;
  to: number;
  w: string;
  was?: string;
  join?: boolean;
};
/** Words as they stand in the sentence. A letter that is glued on in Arabic ("وباك", "بالدمبل") is taken off when what
    is left means something. */
function tokensOf(text: string, lex: Lexicon): Token[] {
  const out: Token[] = [];
  const known = (w: string) =>
    lex.words.has(w) || w in NUMBERS || /^\d+$/.test(w);
  for (const m of text.matchAll(/[\p{L}\p{N}\p{M}]+/gu)) {
    const at = m.index,
      raw = m[0];
    const whole = fold(raw);
    if (!whole) continue;
    /* A digit in the middle of a word is a letter: "esbo3", "3adala". */
    const parts = /^(\d+)([^\d]+)$/.exec(whole);
    if (parts && !known(whole) && known(parts[2]!)) {
      /* "4days", "60min", "2x" */
      for (const p of raw.matchAll(/\p{N}+|[^\p{N}]+/gu))
        out.push({
          from: at + p.index,
          to: at + p.index + p[0].length,
          w: fold(p[0]),
        });
      continue;
    }
    const t: Token = { from: at, to: at + raw.length, w: whole };
    /* "وتراي" also stands inside "باي وتراي": the word without the "and" is the one that means something. */
    if (
      whole[0] === 'و' &&
      !lex.phrases.has(whole) &&
      lex.phrases.has(whole.slice(1))
    ) {
      out.push({ ...t, w: whole.slice(1), join: true });
      continue;
    }
    if (!known(whole)) {
      const glued = /^(و|ف)?(بال|لل|ب|ل|ك)?(.{2,})$/.exec(whole);
      const rest = [
        glued?.[1] && whole.slice(1),
        glued?.[3],
        /^(و|ف)?ال/.test(whole) && whole.replace(/^(و|ف)?ال/, ''),
      ].find((w): w is string => Boolean(w) && known(w as string));
      if (rest) {
        t.w = rest;
        t.join = /^[وف]/.test(whole);
      } else if (
        /* Still being written: "shoul" is not a mistake yet. */ m.index +
          raw.length ===
          text.length &&
        lex.near.some((w) => w.startsWith(whole))
      ) {
        t.w = whole;
      } else if (whole.length >= 4) {
        const max = whole.length >= 7 ? 2 : 1;
        let best = max + 1,
          is = '';
        const base = whole.replace(/^و/, '');
        for (const w of lex.near) {
          if (w.length < 4 && base.length > 4) continue;
          for (const said of base === whole ? [whole] : [whole, base]) {
            const d = distance(said, w, Math.min(max, best - 1));
            if (
              d < best ||
              (d === best && w[0] === said[0] && is[0] !== said[0])
            )
              [best, is] = [d, w];
          }
        }
        if (is && best <= max) {
          t.w = is;
          t.was = raw;
          t.join = whole !== base && is[0] !== 'و';
        }
      }
    }
    out.push(t);
  }
  /* What stands between the words also says something. */
  let end = 0;
  for (const t of out) {
    if (/[,،;؛.!?؟\n]/.test(text.slice(end, t.from))) t.after = true;
    end = t.to;
  }
  return out;
}
export function segment(text: string, lex: Lexicon): Said[] {
  const t = tokensOf(text, lex);
  const out: Said[] = [];
  for (let i = 0; i < t.length;) {
    let took = 0,
      seg: Seg | null = null;
    for (let k = Math.min(MOST, t.length - i); k > 0 && !took; k--) {
      const part = t.slice(i, i + k);
      const run = part.map((x) => x.w).join(' ');
      const hit =
        lex.phrases.get(run) ??
        /* "ابر ولور", "chest & back": the joining word is not part of the name. */
        (k === 1 && run in NUMBERS
          ? ({ t: 'num', n: NUMBERS[run]! } as Seg)
          : k === 1 && /^\d+$/.test(run)
            ? ({ t: 'num', n: Number(run) } as Seg)
            : undefined);
      /* "10 sets, total 60": what counts and what limits does not reach over a comma. */
      const apart =
        k > 1 &&
        hit &&
        ['unit', 'total', 'cmp', 'least', 'qty', 'each'].includes(hit.t) &&
        part.slice(1).some((x) => x.after);
      if (hit && !apart) [took, seg] = [k, hit];
    }
    const k = took || 1;
    if (t[i]!.join)
      out.push({ t: 'and', from: t[i]!.from, to: t[i]!.from + 1, words: '' });
    const from = t[i]!.from,
      to = t[i + k - 1]!.to;
    const fixed = t.slice(i, i + k).filter((x) => x.was);
    out.push({
      ...(t[i]!.after ? { after: true } : {}),
      ...(seg ?? { t: 'word' }),
      from,
      to,
      words: text.slice(from, to),
      ...(fixed.length
        ? {
            corrected: t
              .slice(i, i + k)
              .map((x) => x.w)
              .join(' '),
          }
        : {}),
    } as Said);
    i += k;
  }
  return out;
}

/** The last word is only half there: it is not searched for yet. */
export function unripe(text: string, lex: Lexicon): string | null {
  const m = /[\p{L}\p{N}]+$/u.exec(text);
  const w = m && fold(m[0]);
  if (!w || !lex.near.some((x) => x !== w && x.startsWith(w))) return null;
  /* "low" may become "lower"; "chest" already says what it says. */
  const is = lex.phrases.get(w)?.t;
  return !lex.words.has(w) ||
    is === 'level' ||
    is === 'cmp' ||
    is === 'fill' ||
    is === 'and'
    ? m[0]
    : null;
}
export type Read = {
  conds: Cond[];
  /** Where each stands in the sentence, for the mark under it. */
  marks: { from: number; to: number; key: string }[];
  corrected: { was: string; now: string }[];
  /** Said, and nothing can be done with it. */ lost: string[];
};
export const keyOf = (c: Cond): string =>
  c.k === 'muscle' || c.k === 'skip'
    ? `m:${c.m}`
    : c.k === 'exercise'
      ? `x:${[...c.ids].sort().join()}`
      : c.k === 'gear'
        ? `g:${c.how}`
        : c.k === 'text'
          ? `t:${fold(c.v)}`
          : c.k;
/** The later one wins. A muscle keeps what the later one does not speak of. */
export function merge(was: readonly Cond[], now: readonly Cond[]): Cond[] {
  const out = [...was];
  for (const c of now) {
    const at = out.findIndex((x) => keyOf(x) === keyOf(c));
    if (at < 0) out.push(c);
    else {
      const old = out[at]!;
      out[at] =
        old.k === 'muscle' && c.k === 'muscle'
          ? {
              ...c,
              sets: c.sets ?? old.sets,
              times: c.times ?? old.times,
              level: c.level === 'focus' ? old.level : c.level,
            }
          : c;
    }
  }
  return out;
}
const span = (n: number, how: 'max' | 'min' | 'is'): Span =>
  how === 'max'
    ? { min: null, max: n }
    : how === 'min'
      ? { min: n, max: null }
      : { min: n, max: n };

/** An exercise with this equipment. When the library has none, it is searched for by its words and said to be missing. */
const both = (
  all: readonly string[],
  gear: string,
  said: string,
  not: boolean,
): Cond => {
  const ids = all.filter((id) =>
    (EXERCISE_BY_ID.get(id)?.equipment as string[] | undefined)?.includes(gear),
  );
  return ids.length
    ? { k: 'exercise', ids, said, not }
    : { k: 'text', v: said, not };
};
export function read(text: string, lex: Lexicon): Read {
  const s = segment(text, lex);
  const conds: Cond[] = [],
    marks: Read['marks'] = [],
    lost: string[] = [];
  const add = (c: Cond, from: number, to: number) => {
    const next = merge(conds, [c]);
    conds.splice(0, conds.length, ...next);
    marks.push({ from, to, key: keyOf(c) });
  };
  type M = Extract<Cond, { k: 'muscle' }>;
  /** The muscles named last, one after the other: "chest and back twice" speaks of both. */
  let run: string[] = [],
    fresh = true;
  const muscle = (m: string) =>
    conds.find((c): c is M => c.k === 'muscle' && c.m === m);
  /** For the muscles just named, or for the next one. */
  let next: Partial<M> = {};
  const tell = (
    patch: Partial<M>,
    ahead: boolean,
    from: number,
    to: number,
  ) => {
    if (run.length && !ahead) {
      for (const m of run) {
        const c = muscle(m);
        if (c) Object.assign(c, patch);
        marks.push({ from, to, key: `m:${m}` });
      }
      return true;
    }
    next = { ...next, ...patch };
    return false;
  };
  let not = false,
    notKind: string | null = null;
  const at = (i: number, by: 1 | -1) => {
    let j = i + by;
    while (s[j] && (s[j]!.t === 'fill' || (s[j]!.t === 'and' && !s[j]!.words)))
      j += by;
    return s[j];
  };
  let cmp: 'max' | 'min' | 'is' = 'is',
    average = false,
    strict = false,
    /* "More chest, less legs": the word comes before its muscle. */
    leads = false;
  /** Said once in front of several: "at least 10 sets for back and chest". */
  let carry: Partial<M> = {};
  /** "Weekly volume": the sets that follow are all of them. */
  let whole = false;
  /** What the last number counted: "more than 10 sets, no more than 16". */
  let counted: 'sets' | 'times' | 'days' | null = null;
  const amount = (
    unit: 'days' | 'min' | 'sets' | 'times' | 'total',
    lo: number,
    hi: number,
    i: number,
    from: number,
    to: number,
  ) => {
    const after = at(i, 1);
    const more =
      after?.t === 'least' ||
      (after?.t === 'cmp' && after.v === 'min' && at(i + 1, 1)?.t !== 'num');
    const how = more ? 'min' : cmp;
    /* Whole things: fewer than four days is three at most. */
    const by = strict && unit !== 'min' ? (how === 'max' ? -1 : 1) : 0;
    if (lo === hi) lo = hi = Math.max(0, lo + (how === 'is' ? 0 : by));
    const v: Span = lo !== hi ? { min: lo, max: hi } : span(lo, how);
    if (unit === 'sets' && whole) unit = 'total';
    whole = false;
    counted =
      unit === 'sets' || unit === 'times' || unit === 'days' ? unit : null;
    if (unit === 'total')
      add(
        { k: 'total', v: lo !== hi || how !== 'is' ? v : span(lo, 'min') },
        from,
        to,
      );
    else if (unit === 'days') add({ k: 'days', v }, from, to);
    else if (unit === 'min') {
      const near = [at(i, 1), at(i, -1), at(i + 1, 1)];
      const avg = average || near.some((x) => x?.t === 'average');
      /* "60 minutes" alone is the time there is. */
      add(
        {
          k: 'time',
          v: lo !== hi ? v : span(lo, how === 'is' ? 'max' : how),
          per: avg || how === 'min' ? 'average' : 'each',
        },
        from,
        to,
      );
    } else {
      const mine = run.length ? muscle(run[run.length - 1]!) : undefined;
      if (unit === 'sets' && hi === 0 && run.length) {
        /* None at all is the same as without it. */
        for (const m of run) add({ k: 'skip', m }, from, to);
        [cmp, average, strict] = ['is', false, false];
        return;
      }
      const patch: Partial<M> =
        unit === 'sets'
          ? {
              sets: lo !== hi ? v : span(lo, how === 'is' ? 'min' : how),
            }
          : { times: v };
      let b = i - 1;
      while (s[b] && s[b]!.from >= from) b--;
      while (s[b] && ['cmp', 'fill', 'least'].includes(s[b]!.t)) b--;
      /* "Chest and back, 10 to 16 sets back": the muscle it is said with, not both. */
      if (after?.t === 'muscle' && !after.after && run.includes(after.m))
        run = [after.m];
      /* "Hamstrings at least 6 sets, quads max 10": it belongs to the muscle before it, until that one has its number. */
      const own = s[b]?.t === 'muscle' && !mine?.[unit];
      const ahead =
        (!run.length || (after?.t === 'muscle' && !after.after && !own)) &&
        s.slice(i + 1).some((x) => x.t === 'muscle');
      /* Two limits, one after the other, are a range. */
      const have = !ahead && mine?.[unit],
        now = patch[unit];
      if (have && now) {
        if (have.max === null && now.min === null && now.max! >= have.min!)
          patch[unit] = { min: have.min, max: now.max };
        else if (have.min === null && now.max === null && now.min! <= have.max!)
          patch[unit] = { min: now.min, max: have.max };
      }
      if (!run.length && !ahead) {
        if (unit === 'times') {
          const sp = conds.find((c) => c.k === 'split' && !c.not);
          const n =
            sp?.k === 'split' && lo <= 2
              ? lo * (sp.v[0] === 'ppl' ? 3 : sp.v[0] === 'ul' ? 2 : 1)
              : lo;
          add({ k: 'days', v: span(n, how) }, from, to);
        } else add({ k: 'total', v: patch.sets! }, from, to);
      } else tell(patch, ahead, from, to);
    }
    [cmp, average, strict] = ['is', false, false];
  };
  for (let i = 0; i < s.length; i++) {
    const x = s[i]!,
      { from, to } = x;
    /* "Without" reaches as far as things of the same kind go: "without squats and deadlifts". */
    const kind = x.t;
    if (not && !['and', 'fill', 'not', 'word', 'to'].includes(kind)) {
      /* A comma ends it, unless a list goes on: "no squats, rows and curls". Muscles are more often asked for than left
         out, so for them it always ends; two pieces of equipment need an "and". */
      const on =
        !notKind ||
        (kind === 'gear'
          ? s[i - 1]?.t === 'and'
          : !x.after ||
            (kind !== 'muscle' &&
              s.slice(i + 1).find((y) => y.t !== 'fill')?.t === 'and'));
      if (notKind && (notKind !== kind || !on)) [not, notKind] = [false, null];
      else notKind = kind;
    }
    switch (x.t) {
      case 'not':
        [not, notKind] = [true, null];
        break;
      case 'and':
      case 'fill':
      case 'to':
      case 'half':
      case 'volume':
      case 'only':
        break;
      case 'total':
        whole = !run.length || Boolean(x.after);
        if (whole) run = [];
        break;
      case 'split': {
        const old = conds.find(
          (c) => c.k === 'split' && Boolean(c.not) === not,
        );
        add(
          {
            k: 'split',
            v: [...new Set([...(old?.k === 'split' ? old.v : []), x.v])],
            ...(not ? { not } : {}),
          },
          from,
          to,
        );
        run = [];
        break;
      }
      case 'muscle': {
        if (not) {
          add({ k: 'skip', m: x.m }, from, to);
          break;
        }
        const before = s[i - 1];
        if (!(run.length && before?.t === 'and') && fresh === false) run = [];
        if (
          before?.t !== 'and' &&
          s[i - 1]?.t !== 'muscle' &&
          run.length &&
          !fresh
        )
          run = [];
        add(
          {
            k: 'muscle',
            m: x.m,
            level: 'focus',
            sets: null,
            times: null,
            ...(fresh && run.length ? carry : {}),
            ...next,
          },
          from,
          to,
        );
        carry = Object.keys(next).length
          ? next
          : fresh && run.length
            ? carry
            : {};
        next = {};
        /* Named a second time, what follows is about this one alone: "chest and back, back 10 to 16 sets". */
        run = fresh && !run.includes(x.m) ? [...run, x.m] : [x.m];
        fresh = true;
        break;
      }
      case 'level': {
        const a = s[i + 1];
        const follows =
          (a?.t === 'volume' ? at(i + 1, 1) : at(i, 1))?.t === 'muscle';
        const ahead =
          follows &&
          (leads ||
            !run.length ||
            !(s[i - 1]?.t === 'muscle' || s[i - 1]?.t === 'volume'));
        if (ahead) leads = true;
        const to2 = a?.t === 'volume' ? a.to : to;
        if (run.length || ahead || at(i + 1, 1)?.t === 'muscle')
          tell({ level: x.v }, ahead || !run.length, from, to2);
        else if (x.v !== 'focus') add({ k: 'order', v: x.v }, from, to2);
        fresh = false;
        break;
      }
      case 'order': {
        if (
          (x.v === 'high' || x.v === 'low') &&
          (run.length || at(i, 1)?.t === 'muscle')
        ) {
          tell({ level: x.v }, !run.length, from, to);
          fresh = false;
        } else
          add(
            {
              k: 'order',
              v:
                not && x.v === 'long'
                  ? 'short'
                  : not && x.v === 'short'
                    ? 'long'
                    : x.v,
            },
            from,
            to,
          );
        break;
      }
      case 'gear': {
        const all = [x.v];
        let j = i,
          end = to;
        while (
          (s[j + 1]?.t === 'gear' && !not && !s[j + 1]!.after) ||
          (s[j + 1]?.t === 'and' && s[j + 2]?.t === 'gear')
        ) {
          j += s[j + 1]!.t === 'gear' ? 1 : 2;
          const g = s[j]!;
          if (g.t === 'gear') all.push(g.v);
          end = g.to;
        }
        const only =
          at(j, 1)?.t === 'only' ||
          at(i, -1)?.t === 'only' ||
          (x.v === 'bodyweight' && /no |غير|بدون|without/.test(x.words));
        /* "Barbell squat" is one thing, wherever it stands and whatever is said about it. */
        const beside = s[i + 1];
        if (j === i && beside?.t === 'exercise' && !beside.after) {
          const said = text.slice(from, beside.to);
          add(both(beside.ids, x.v, said, not), from, beside.to);
          i++;
          break;
        }
        const how = not ? 'not' : only ? 'only' : 'with';
        const old = conds.find((c) => c.k === 'gear' && c.how === how);
        add(
          {
            k: 'gear',
            v: [...new Set([...(old?.k === 'gear' ? old.v : []), ...all])],
            how,
          },
          from,
          end,
        );
        i = j;
        break;
      }
      case 'exercise': {
        const b = s[i + 1];
        if (
          b &&
          !b.after &&
          x.weak &&
          (b.t === 'word' || (b.t === 'exercise' && b.weak))
        ) {
          add({ k: 'text', v: text.slice(from, b.to), not }, from, b.to);
          i++;
          break;
        }
        /* "بنش بار": the same, in the Arabic order. */
        if (
          b?.t === 'gear' &&
          !b.after &&
          !['only', 'gear'].includes(s[i + 2]?.t ?? '') &&
          /[\u0600-\u06ff]/.test(x.words)
        ) {
          const said = text.slice(from, b.to);
          add(both(x.ids, b.v, said, not), from, b.to);
          i++;
          break;
        }
        add({ k: 'exercise', ids: x.ids, said: x.words, not }, from, to);
        break;
      }
      case 'by':
        add({ k: 'by', v: x.v }, from, to);
        break;
      case 'unfinished':
        add({ k: 'unfinished' }, from, to);
        break;
      case 'saved':
        add({ k: 'saved', v: x.v }, from, to);
        break;
      case 'cmp':
        /* "In" and "within" only speak of an amount when one follows. */
        if (
          at(i, 1)?.t === 'num' ||
          at(i, 1)?.t === 'qty' ||
          at(i, 1)?.t === 'unit'
        ) {
          const up = x.v === 'min',
            down = x.v === 'max';
          /* "Not more than" is a limit from above, and the number itself is allowed. */
          cmp = !up && !down ? 'is' : up !== not ? 'min' : 'max';
          strict = Boolean(x.strict) && !not;
          [not, notKind] = [false, null];
        }
        break;
      case 'average':
        average = true;
        break;
      case 'each':
      case 'least':
        break;
      case 'qty':
        amount(x.unit, x.n, x.n, i, from, to);
        break;
      case 'unit':
        if (x.v === 'hour') amount('min', 60, 60, i, from, to);
        else if (x.v === 'min' && at(i, 1)?.t === 'num') cmp = 'min';
        break;
      case 'num': {
        /* "3-4 days", "3 to 4 days" */
        let hi = x.n,
          j = i;
        const b =
          s[i + 1]?.t === 'to' || s[i + 1]?.t === 'and' ? s[i + 2] : s[i + 1];
        if (b?.t === 'num' && b.n > x.n && b.words !== 'ست') {
          hi = b.n;
          j = s.indexOf(b);
        }
        /* "1.5 hours" */
        let n0 = x.n;
        if (/^\d+[.,]5$/.test(text.slice(from, s[i + 1]?.to ?? to))) {
          hi = n0 = x.n + 0.5;
          j = i + 1;
        }
        /* "12 ست": sets, not the number six. */
        const six = s[j + 1];
        if (six?.t === 'num' && six.words === 'ست') {
          amount('sets', x.n, hi, j + 1, from, six.to);
          i = j + 1;
          break;
        }
        let u = at(j, 1);
        /* "60 total", and then the sets, or nothing. */
        if (u?.t === 'total') {
          const v = at(s.indexOf(u), 1);
          whole = true;
          if (v?.t === 'unit') u = v;
          else {
            amount('sets', x.n, hi, s.indexOf(u), from, u.to);
            i = s.indexOf(u);
            break;
          }
        }
        /* "10 to 16 back sets" */
        if (u?.t === 'muscle' && !u.after) {
          const v = at(s.indexOf(u), 1);
          if (
            v?.t === 'unit' &&
            !v.after &&
            (v.v === 'sets' || v.v === 'times')
          ) {
            if (!muscle(u.m))
              add(
                {
                  k: 'muscle',
                  m: u.m,
                  level: 'focus',
                  sets: null,
                  times: null,
                  ...next,
                },
                u.from,
                u.to,
              );
            next = {};
            run = [u.m];
            [not, notKind] = [false, null];
            i = s.indexOf(v);
            amount(v.v, n0, hi, i, from, v.to);
            break;
          }
        }
        if (u?.t === 'unit') {
          const k = s.indexOf(u);
          const n = u.v === 'hour' ? 60 : 1;
          amount(u.v === 'hour' ? 'min' : u.v, n0 * n, hi * n, k, from, u.to);
          i = k;
        } else if (whole) {
          amount('sets', x.n, hi, j, from, s[j]!.to);
          i = j;
        } else if (counted && cmp !== 'is' && !x.after) {
          amount(counted, x.n, hi, j, from, s[j]!.to);
          i = j;
        } else if (x.n >= 15) {
          amount('min', x.n, hi, j, from, s[j]!.to);
          i = j;
        } else if (x.n >= 1 && x.n <= 7) {
          amount('days', x.n, hi, j, from, s[j]!.to);
          i = j;
        } else lost.push(x.words);
        break;
      }
      case 'word': {
        let j = i;
        while (s[j + 1]?.t === 'word') j++;
        const v = text.slice(from, s[j]!.to);
        add({ k: 'text', v, not }, from, s[j]!.to);
        i = j;
        break;
      }
    }
    if (x.t !== 'muscle' && x.t !== 'and' && x.t !== 'fill' && x.t !== 'volume')
      fresh = false;
  }
  return {
    conds,
    marks,
    lost,
    corrected: s.flatMap((x) =>
      x.corrected ? [{ was: x.words, now: x.corrected }] : [],
    ),
  };
}

/* ------------------------------------------------------------------- words */
const same = (all: string[][]): string => {
  const [first, ...rest] = all;
  if (!first) return '';
  for (let k = first.length; k > 0; k--)
    for (let i = 0; i + k <= first.length; i++) {
      const part = first.slice(i, i + k);
      if (rest.every((r) => ` ${r.join(' ')} `.includes(` ${part.join(' ')} `)))
        return part.join(' ');
    }
  return '';
};
/** What several exercises have in common in their names, in this language. */
export function nameOf(
  ids: readonly string[],
  said: string,
  l: Locale,
): string {
  /* "No squat" means every squat, also when the library has only one. */
  const family = familyOf(said);
  if (family && ids.length === 1)
    return l === 'ar'
      ? (family.said.find((s) => /[\u0600-\u06ff]/.test(s)) ?? said)
      : family.word.replace(/(^| )[a-z]/g, (x) => x.toUpperCase());
  const names = ids.flatMap((id) => EXERCISE_BY_ID.get(id)?.[l] ?? []);
  if (!names.length) return said;
  const got = same(names.map((n) => n.split(' ')));
  return got.length > 2 ? got : said;
}
export const gearName = (code: string, l: Locale) => EQUIP[code]?.[l] ?? code;

/* ---------------------------------------------------------------- address */
const isSpan = (v: unknown): v is Span =>
  !!v &&
  typeof v === 'object' &&
  ['min', 'max'].every((k) => {
    const n = (v as Record<string, unknown>)[k];
    return (
      n === null || (typeof n === 'number' && Number.isFinite(n) && n >= 0)
    );
  });
const strings = (v: unknown): v is string[] =>
  Array.isArray(v) &&
  v.length > 0 &&
  v.length <= 60 &&
  v.every((x) => typeof x === 'string' && x.length <= 80);
/** An address is somebody else's text until it is checked. */
export function condsFrom(raw: string | null): Cond[] {
  try {
    const list = JSON.parse(raw ?? '[]') as unknown;
    if (!Array.isArray(list)) return [];
    return list.slice(0, 24).filter((c): c is Cond => {
      if (!c || typeof c !== 'object') return false;
      switch ((c as Cond).k) {
        case 'split':
          return (
            strings(c.v) &&
            c.v.every((x: string) =>
              ['ul', 'ppl', 'full', 'single'].includes(x),
            )
          );
        case 'days':
        case 'time':
        case 'total':
          return isSpan(c.v);
        case 'muscle':
          return (
            c.m in PARTS &&
            ['focus', 'high', 'low'].includes(c.level) &&
            (c.sets === null || isSpan(c.sets)) &&
            (c.times === null || isSpan(c.times))
          );
        case 'skip':
          return c.m in PARTS;
        case 'exercise':
          return strings(c.ids) && typeof c.said === 'string';
        case 'gear':
          return strings(c.v) && ['only', 'with', 'not'].includes(c.how);
        case 'order':
          return ['short', 'long', 'high', 'low', 'new', 'name'].includes(c.v);
        case 'text':
        case 'by':
          return typeof c.v === 'string' && c.v.length <= 200;
        case 'unfinished':
          return true;
        case 'saved':
          return Number.isInteger(c.v) && c.v > 0 && c.v < 4000;
        default:
          return false;
      }
    });
  } catch {
    return [];
  }
}
