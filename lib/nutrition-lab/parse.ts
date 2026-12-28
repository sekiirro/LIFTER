/**
 * Reads "150 فراخ مشوية", "3 بيضات", "80g oats", "نص كوب لبن" into an amount, a unit and a food text.
 * It never decides which food was meant: that is the search's job, and ambiguity goes to the coach.
 */
import { normalizeName, plainNumbers, stemWord } from './text';

export type AmountUnit =
  | 'g'
  | 'ml'
  | 'piece'
  | 'cup'
  | 'tbsp'
  | 'tsp'
  /** "معلقة" with no size: the tablespoon when the food has one, else the teaspoon. */
  | 'spoon'
  | 'scoop'
  | 'loaf'
  | 'slice'
  | 'can'
  | 'pack'
  | 'plate';

export type ParsedLine = {
  /** Number the person wrote, already in the returned unit (kilos and litres are converted). */
  amount: number | null;
  unit: AmountUnit | null;
  /** The rest of the line: what to look for. */
  query: string;
};

const UNITS: Record<string, [AmountUnit, number]> = {};
const put = (unit: AmountUnit, factor: number, list: string) => {
  for (const word of list.split(' '))
    UNITS[stemWord(normalizeName(word))] = [unit, factor];
};
put('g', 1, 'g gm gms gr gram grams جم جرام جرامات جرامًا غ غم غرام غرامات');
put('g', 1000, 'kg kilo kilos كجم كيلو كيلوجرام');
put('ml', 1, 'ml مل مللي ملي ملل ميلي');
put('ml', 1000, 'l lt liter litre liters litres لتر لترات');
put(
  'piece',
  1,
  'pc pcs piece pieces unit حبة حبات حباية حبايات واحدة قطعة قطع',
);
put(
  'cup',
  1,
  'cup cups glass glasses كوب كوباية كباية كبايه اكواب كوبايات كبايات',
);
put('tbsp', 1, 'tbsp tbs tablespoon tablespoons');
put('spoon', 1, 'spoon spoons معلقة ملعقة معالق ملاعق');
put('tsp', 1, 'tsp teaspoon teaspoons');
put('scoop', 1, 'scoop scoops سكوب مكيال');
put('loaf', 1, 'loaf loaves رغيف ارغفة ارغفه أرغفة');
put('slice', 1, 'slice slices شريحة شرايح شرائح توستايه');
put('can', 1, 'can cans tin علبة علب علبه');
put(
  'pack',
  1,
  'pack packs packet packets sachet sachets bottle bottles كيس اكياس باكت باكو باكيت ظرف ظروف عبوة عبوات زجاجة ازازة قزازة',
);
put('plate', 1, 'plate plates طبق اطباق');

const FRACTIONS: Record<string, number> = {
  نص: 0.5,
  نصف: 0.5,
  ربع: 0.25,
  تلت: 1 / 3,
  ثلث: 1 / 3,
  half: 0.5,
  quarter: 0.25,
};
const COUNTS: Record<string, number> = {
  واحد: 1,
  اتنين: 2,
  اثنين: 2,
  تلات: 3,
  تلاته: 3,
  ثلاث: 3,
  ثلاثه: 3,
  اربع: 4,
  اربعه: 4,
  خمس: 5,
  خمسه: 5,
  ست: 6,
  سته: 6,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  a: 1,
};
/** Arabic dual forms carry their own number: بيضتين is two eggs. */
const DUALS: [RegExp, AmountUnit, string][] = [
  [/^بيضتين$/, 'piece', 'بيضه'],
  [/^موزتين$/, 'piece', 'موز'],
  [/^تفاحتين$/, 'piece', 'تفاح'],
  [/^تمرتين$/, 'piece', 'تمر'],
  [/^رغيفين$/, 'loaf', ''],
  [/^برتقالتين$/, 'piece', 'برتقال'],
  [/^(حبتين|حبايتين|قطعتين)$/, 'piece', ''],
  [/^(معلقتين|ملعقتين)$/, 'spoon', ''],
  [/^(كوبين|كوبايتين|كبايتين)$/, 'cup', ''],
  [/^(شريحتين|توستايتين)$/, 'slice', ''],
  [/^سكوبين$/, 'scoop', ''],
  [/^علبتين$/, 'can', ''],
  [/^(كيسين|ظرفين|عبوتين|ازازتين)$/, 'pack', ''],
];
/** Counted nouns that also name the food. "3 بيضات" is three pieces of egg. */
const COUNTED: Record<string, string> = {
  بيضات: 'بيض',
  بيضه: 'بيض',
  بيض: 'بيض',
  egg: 'egg',
  eggs: 'egg',
  موزه: 'موز',
  موزات: 'موز',
  banana: 'banana',
  bananas: 'banana',
  تفاحه: 'تفاح',
  تفاحات: 'تفاح',
  apple: 'apple',
  apples: 'apple',
  تمره: 'تمر',
  تمرات: 'تمر',
  date: 'date',
  dates: 'dates',
  برتقانه: 'برتقان',
  برتقاله: 'برتقال',
};

/** "معلقة صغيرة" is a teaspoon and "معلقة كبيرة" a tablespoon. */
const spoonSize = (next: string | undefined): AmountUnit | null =>
  /^(صغير|صغار|شاي)/.test(next ?? '')
    ? 'tsp'
    : /^(كبير|كبار|اكل)/.test(next ?? '')
      ? 'tbsp'
      : null;

const round = (value: number) => Number(value.toFixed(3));

export function parseLine(input: string): ParsedLine {
  let line = normalizeName(plainNumbers(input.replace(/^[\s\-–—•*·]+/, '')));
  line = line
    .replace(
      /(\d+)\s*1\s*2(?=\s|$)(?!\d)/g,
      '$1 1 2', // keep digits apart; slashes are already spaces here
    )
    .replace(/(\d(?:\.\d+)?)(?=\p{L})/gu, '$1 ')
    .replace(/(\p{L})(?=\d)/gu, '$1 ');
  const tokens = line.split(' ').filter(Boolean);
  let amount: number | null = null;
  let unit: AmountUnit | null = null;
  const rest: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    const stem = stemWord(token);
    if (/^\d+(?:\.\d+)?$/.test(token)) {
      if (amount === null) {
        amount = Number(token);
        continue;
      }
    }
    // "حفنة مكسرات" says no amount we could weigh: a normal portion is offered.
    if (/^(حفنه|قبضه|شويه|handful)$/.test(stem) && tokens.length > 1) continue;
    const dual = DUALS.find(([pattern]) => pattern.test(stem));
    if (dual && amount === null) {
      amount = 2;
      unit = dual[1];
      if (dual[2]) rest.push(dual[2]);
      const size = unit === 'spoon' ? spoonSize(tokens[i + 1]) : null;
      if (size) {
        unit = size;
        i += 1;
      }
      continue;
    }
    const fraction = FRACTIONS[stem];
    // "لبن نص دسم" is a kind of milk; only "نص كوب", "نص لتر" or "2 ونص" is an amount.
    if (
      fraction !== undefined &&
      !/^(ال)?دسم$/.test(tokens[i + 1] ?? '') &&
      (i === 0 || amount !== null || UNITS[stemWord(tokens[i + 1] ?? '')])
    ) {
      if (amount === null) amount = fraction;
      else if (tokens[i - 1] !== undefined) amount += fraction;
      continue;
    }
    if (
      amount === null &&
      COUNTS[stem] !== undefined &&
      i === 0 &&
      tokens.length > 1
    ) {
      amount = COUNTS[stem]!;
      continue;
    }
    const known = UNITS[stem];
    if (known && unit === null) {
      unit = known[0];
      const size = unit === 'spoon' ? spoonSize(tokens[i + 1]) : null;
      if (size) {
        unit = size;
        i += 1;
      }
      if (amount !== null) amount *= known[1];
      else if (known[1] === 1 && known[0] !== 'g' && known[0] !== 'ml')
        amount = 1; // "رغيف عيش" means one loaf
      continue;
    }
    if (COUNTED[stem] !== undefined) {
      rest.push(COUNTED[stem]!);
      if (unit === null && amount !== null && amount <= 20) unit = 'piece';
      continue;
    }
    rest.push(token);
  }
  // "150" alone with a food means grams when it cannot be a count.
  return {
    amount: amount === null ? null : round(amount),
    unit,
    query: rest.join(' ').replace(/^(من|of)\s+/, ''),
  };
}

/** Splits "80g oats + 250ml milk + 1 banana" and pasted lists into single foods. */
export function splitFoods(input: string): string[] {
  return input
    .split(/\r?\n|\s\+\s|\+(?=\s*[\d\u0660-\u0669])|؛|;/)
    .map((part) => part.trim())
    .filter(Boolean);
}

const MEAL_WORDS =
  /^(ال)?(فطار|افطار|فطور|غدا|غداء|عشا|عشاء|سناك|سحور|تصبيره|وجبه|breakfast|lunch|dinner|snack|supper|meal|pre ?workout|post ?workout|قبل التمرين|بعد التمرين)( ?\d+| (الاولي|التانيه|الثانيه|التالته|الثالثه|الرابعه|الخامسه))?$/;

/** A pasted line that names a meal rather than a food. */
export function isMealHeading(input: string): boolean {
  const bare = normalizeName(input.replace(/[:：\-–—*#]+/g, ' '));
  return MEAL_WORDS.test(bare);
}
