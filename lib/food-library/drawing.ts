/**
 * Which drawing stands for a food, and what it mostly gives. Pure, and only for the eye: nothing is searched, matched or
 * counted by it. The names and the numbers beside a drawing always say the same without it.
 */
import type { FoodGroup, LabFood, Macros } from '../nutrition-lab/types';
import { normalizeName } from '../nutrition-lab/text';

/** In the order they stand in `public/food-library/foods.webp`, twelve to a line. */
// prettier-ignore
export const DRAWINGS = [
  'almond', 'apple', 'avocado', 'bake', 'banana', 'bar', 'basbousa', 'beans', 'beet', 'bell-pepper', 'block', 'blueberries',
  'bottle', 'bowl', 'baguette', 'breast', 'broccoli', 'bun', 'burrito', 'butter', 'camel', 'candy', 'carrot', 'cheese',
  'cherries', 'chickpeas', 'chips', 'chocolate', 'coconut', 'cookie', 'corn', 'crab', 'croissant', 'cubes', 'cucumber', 'cup',
  'cupcake', 'custard', 'date', 'drink', 'duck', 'egg', 'egg-half', 'eggplant', 'falafel', 'fig', 'fillet', 'fish',
  'flatbread', 'fries', 'garlic', 'glass', 'goat', 'grapes', 'hamburger', 'herb', 'honey', 'hot-dog', 'hot-pepper', 'ice-cream',
  'jar', 'juice', 'kiwi', 'kofta', 'leaves', 'leg', 'lemon', 'lentils', 'liver', 'mango', 'melon', 'mince',
  'moon-cake', 'mug', 'mushroom', 'noodles', 'oil', 'okra', 'olive', 'onion', 'orange', 'ox', 'pan', 'pea-pod',
  'peach', 'peanuts', 'pear', 'pineapple', 'pizza', 'plate', 'pomegranate', 'popcorn', 'pot', 'potato', 'pretzel', 'qatayef',
  'rabbit', 'rice', 'roast', 'rolls', 'sack', 'salad', 'sandwich', 'shaker', 'shank', 'shrimp', 'slices', 'soup',
  'spaghetti', 'squid', 'steak', 'strawberry', 'sweet-potato', 'tea', 'tin', 'toast', 'tomato', 'tub', 'watermelon', 'wheat',
  'wing', 'seeds',
] as const;
export type DrawingId = (typeof DRAWINGS)[number];

type Rules = { is?: [RegExp, DrawingId][]; else: DrawingId };
/** Within a kind the first rule that fits wins; the kind's own drawing stands for everything else. */
const RULES: Record<FoodGroup, Rules> = {
  poultry: {
    is: [
      [/breast|fillet|صدور|صدر|فيليه|بانيه/, 'breast'],
      [/wing|اجنح|جناح/, 'wing'],
      [/liver|gizzard|كبد|قوانص|قونص/, 'liver'],
      [/thigh|drumstick|\bleg|اوراك|ورك|دبوس|دبابيس/, 'leg'],
      [/duck|بط/, 'duck'],
      [/chunk|nugget|strip|ناجتس|ستربس|قطع/, 'falafel'],
    ],
    else: 'roast',
  },
  'red-meat': {
    is: [
      [/liver|kidney|كبد|كلاوي/, 'liver'],
      [/kofta|kebab|كفته|كباب/, 'kofta'],
      [/ground|minced|مفروم/, 'mince'],
      [/camel|جملي|جمل/, 'camel'],
      [/rabbit|ارانب|ارنب/, 'rabbit'],
      [/goat|ماعز|جدي/, 'goat'],
      [/buffalo|جاموس/, 'ox'],
      [/lamb|shank|ضاني|ضان|موزه/, 'shank'],
    ],
    else: 'steak',
  },
  'processed-meat': {
    is: [
      [/burger|برجر/, 'mince'],
      [/sausage|frankfurter|hot dog|سجق|سوسيس|فرانك/, 'hot-dog'],
      [/corned|بولوبيف|معلب/, 'tin'],
    ],
    else: 'slices',
  },
  fish: {
    is: [
      [/drained|canned|\bin\b.*(?:oil|water)|معلب|مصفي|علبه/, 'tin'],
      [
        /fresh tuna|salmon|pangasius|basa|sole|fillet|finger|سلمون|باسا|موسي|فيليه|اصابع|تونه طازه/,
        'fillet',
      ],
      [/tuna|تونه/, 'tin'],
    ],
    else: 'fish',
  },
  seafood: {
    is: [
      [/squid|calamari|سبيط|كاليماري/, 'squid'],
      [/crab|كابوريا/, 'crab'],
    ],
    else: 'shrimp',
  },
  egg: {
    is: [
      [/fried|omelet|scrambled|مقلي|عيون|اومليت/, 'pan'],
      [/white|بياض/, 'egg'],
      [/boiled|yolk|مسلوق|صفار/, 'egg-half'],
    ],
    else: 'egg',
  },
  milk: { is: [[/powder|بودره/, 'tub']], else: 'glass' },
  yogurt: { is: [[/drink|rayeb|رايب|مشروب|شرب/, 'glass']], else: 'cup' },
  cheese: {
    is: [
      [/mish|مش/, 'jar'],
      [
        /cream|spread|labneh|processed|cottage|كريم|لبنه|مطبوخ|سبريد|قابل/,
        'cup',
      ],
      [
        /white|feta|kareesh|mozzarella|halloumi|بيضا|فيتا|قريش|موتزاريلا|حلوم/,
        'block',
      ],
    ],
    else: 'cheese',
  },
  legume: {
    is: [
      [/taamia|falafel|طعميه|فلافل/, 'falafel'],
      [/chickpea|lupin|حمص|ترمس/, 'chickpeas'],
      [/lentil|عدس/, 'lentils'],
      [/fenugreek|حلبه/, 'seeds'],
    ],
    else: 'beans',
  },
  'protein-supplement': { is: [[/\bbar\b|بار/, 'bar']], else: 'tub' },
  'rice-grain': {
    is: [
      [/flour|starch|semolina|دقيق|نشا|سميد/, 'sack'],
      [/rice|رز|ارز/, 'rice'],
      [/\bdry\b|ناشف|جاف|\bني\b|حب/, 'wheat'],
    ],
    else: 'bowl',
  },
  pasta: {
    is: [[/noodle|indomie|نودلز|اندومي/, 'noodles']],
    else: 'spaghetti',
  },
  bread: {
    is: [
      [/croissant|كرواسون/, 'croissant'],
      [/crumb|بقسماط مطحون|فتات/, 'sack'],
      [/bun|burger|كايزر/, 'bun'],
      [/fino|french|baguette|fayesh|فينو|فرنساوي|فايش/, 'baguette'],
      [/toast|rye|protein bread|focaccia|توست/, 'toast'],
    ],
    else: 'flatbread',
  },
  cereal: {
    is: [
      [/\bdry\b|flour|bran$|جاف|ناشف|ناشفه|نخاله|rolled|instant oats/, 'wheat'],
    ],
    else: 'bowl',
  },
  'starchy-veg': {
    is: [
      [/fries|fried|محمر|مقلي/, 'fries'],
      [/sweet potato|بطاطا/, 'sweet-potato'],
      [/corn|دره/, 'corn'],
    ],
    else: 'potato',
  },
  vegetable: {
    is: [
      [/salad|سلطه/, 'salad'],
      [/mixed pickle|مخلل مشكل|طرشي/, 'jar'],
      [/cucumber|zucchini|خيار|كوسه/, 'cucumber'],
      [/tomato|طماطم/, 'tomato'],
      [/broccoli|cauliflower|بروكلي|قرنبيط/, 'broccoli'],
      [
        /green onion|leek|parsley|coriander|mint|dill|celery|molokhia|بصل اخضر|كرات|بقدونس|كزبره|نعناع|شبت|كرفس|ملوخيه/,
        'herb',
      ],
      [/onion|بصل/, 'onion'],
      [/garlic|توم/, 'garlic'],
      [/carrot|جزر/, 'carrot'],
      [/hot pepper|chil|شطه|حامي/, 'hot-pepper'],
      [/pepper|فلفل/, 'bell-pepper'],
      [/mushroom|مشروم/, 'mushroom'],
      [/bean|peas|فاصوليا|بسله/, 'pea-pod'],
      [/eggplant|بتنجان|باذنجان/, 'eggplant'],
      [/okra|باميه/, 'okra'],
      [/beet|radish|turnip|بنجر|فجل|لفت/, 'beet'],
      [/pumpkin|قرع/, 'melon'],
    ],
    else: 'leaves',
  },
  fruit: {
    is: [
      [/tamarind|تمر ?هندي/, 'pea-pod'],
      [/banana|موز/, 'banana'],
      [/pineapple|اناناس/, 'pineapple'],
      [/pomegranate|رمان/, 'pomegranate'],
      [/apple|تفاح/, 'apple'],
      [/orange|tangerine|grapefruit|برتقال|يوسف|جريب/, 'orange'],
      [/mango|مانج/, 'mango'],
      [/watermelon|بطيخ/, 'watermelon'],
      [/melon|cantaloupe|شمام|كنتالوب/, 'melon'],
      [/strawberr|فراول/, 'strawberry'],
      [/grape|عنب/, 'grapes'],
      [/date|بلح|تمر/, 'date'],
      [/kiwi|كيوي/, 'kiwi'],
      [/peach|apricot|plum|خوخ|مشمش|برقوق/, 'peach'],
      [/avocado|افوكادو/, 'avocado'],
      [/lemon|ليمون/, 'lemon'],
      [/berr|توت/, 'blueberries'],
      [/cherry|كرز/, 'cherries'],
      [/\bfig|تين(?! شوكي)/, 'fig'],
      [/persimmon|كاكا/, 'tomato'],
    ],
    else: 'pear',
  },
  'dried-fruit': {
    is: [
      [/raisin|زبيب/, 'grapes'],
      [/prune|apricot|قراصيا|مشمش/, 'peach'],
      [/fig|تين/, 'fig'],
      [/strawberr|فراول/, 'strawberry'],
    ],
    else: 'date',
  },
  'nut-seed': {
    is: [
      [/butter|tahin|زبده|طحين/, 'jar'],
      [/peanut|سوداني/, 'peanuts'],
      [/coconut|جوز هند/, 'coconut'],
      [/chia|flax|sesame|sunflower|pumpkin|seed|شيا|كتان|سمسم|لب|بذر/, 'seeds'],
    ],
    else: 'almond',
  },
  'oil-fat': {
    is: [
      [/olives|زيتون (?:اخضر|اسود)/, 'olive'],
      [/oil|زيت/, 'oil'],
      [/cream|كريم/, 'cup'],
      [/ghee|سمن/, 'jar'],
    ],
    else: 'butter',
  },
  snack: {
    is: [
      [/popcorn|فشار/, 'popcorn'],
      [/\bbar\b|بار/, 'bar'],
      [/pretzel|بريتزل/, 'pretzel'],
      [/breadstick|باتون ساليه|عصي/, 'baguette'],
      [/biscuit|cracker|cookie|cake|بسكوي|كراكر|كيك/, 'cookie'],
    ],
    else: 'chips',
  },
  sweet: {
    is: [
      [/couscous|كسكس/, 'bowl'],
      [/spread|jam\b|مربي|سبريد/, 'jar'],
      [/honey|molasses|عسل/, 'honey'],
      [/cocoa|كاكاو/, 'tub'],
      [/chocolate|شوكولاته/, 'chocolate'],
      [/sugar|sweetener|سكر|تحليه/, 'cubes'],
      [/ice cream|ايس كريم/, 'ice-cream'],
      [/cake|كيك/, 'cupcake'],
      [/basbousa|baklava|kunafa|بسبوس|بقلاو|كنافه/, 'basbousa'],
      [/qatayef|قطايف/, 'qatayef'],
      [/kahk|maamoul|كحك|معمول/, 'moon-cake'],
      [/ghorayeba|غريبه/, 'cookie'],
      [/lokmet|balah el sham|لقمه|بلح الشام/, 'falafel'],
      [/halawa|حلاوه/, 'block'],
      [/pudding|saraya|gelatin|رز بلبن|سرايا|جيلاتين|جيلي/, 'custard'],
    ],
    else: 'candy',
  },
  sauce: {
    is: [
      [/lemon|ليمون/, 'lemon'],
      [/hummus|cream|حمص|كريم/, 'cup'],
      [/cinnamon|baking|stock|salt|قرفه|باكينج|مرقه|ملح|بهار/, 'shaker'],
      [/paste|marinara|معجون|صلصه/, 'jar'],
      [/kishk|كشك/, 'bowl'],
    ],
    else: 'bottle',
  },
  beverage: {
    is: [
      [/coffee|قهوه|نسكافيه/, 'mug'],
      [/\btea\b|شاي/, 'tea'],
      [/milk|لبن|حليب/, 'glass'],
      [/juice|nectar|drink with|عصير|نكتار/, 'juice'],
    ],
    else: 'drink',
  },
  dish: {
    is: [
      [/burger|fried chicken sandwich|برجر/, 'hamburger'],
      [/shawarma|شاورم/, 'burrito'],
      [/sandwich|سندوتش|ساندوتش/, 'sandwich'],
      [/pizza|بيتزا/, 'pizza'],
      [/bechamel|roqaq|بشاميل|رقاق/, 'bake'],
      [/fiteer|فطير/, 'flatbread'],
      [/pasta|macaroni|مكرونه/, 'spaghetti'],
      [/stuffed|محشي|ورق عنب/, 'rolls'],
      [/kibbeh|كبيبه|كبه/, 'falafel'],
      [/fried eggplant|بتنجان مقلي/, 'eggplant'],
      [/soup|bisara|mashed|شورب|بصار|مهروس/, 'soup'],
      [/koshari|rice|freekeh|vermicelli|كشري|رز|فريك|شعريه/, 'bowl'],
    ],
    else: 'pot',
  },
};
/** Drawn for a whole kind: beside its name in the filter, and for a food no rule knows. */
export const KIND_DRAWING: Record<FoodGroup, DrawingId> = Object.fromEntries(
  Object.entries(RULES).map(([group, rules]) => [group, rules.else]),
) as Record<FoodGroup, DrawingId>;
KIND_DRAWING.poultry = 'leg';
KIND_DRAWING['protein-supplement'] = 'tub';
KIND_DRAWING['rice-grain'] = 'rice';
KIND_DRAWING['nut-seed'] = 'peanuts';
KIND_DRAWING['oil-fat'] = 'oil';
KIND_DRAWING.fruit = 'apple';
KIND_DRAWING.snack = 'popcorn';
KIND_DRAWING.sweet = 'cupcake';
KIND_DRAWING['processed-meat'] = 'hot-dog';
KIND_DRAWING.cereal = 'wheat';
KIND_DRAWING.vegetable = 'broccoli';

type Named = Pick<LabFood, 'names' | 'group'> & { slug?: string | null };
const known = new WeakMap<object, DrawingId>();
export function drawingOf(food: Named): DrawingId {
  const before = known.get(food);
  if (before) return before;
  let found: DrawingId = 'plate';
  if (food.group) {
    const { is, else: rest } = RULES[food.group];
    const words = `${normalizeName(food.names.en)} ${normalizeName(food.names.ar)} ${(food.slug ?? '').replaceAll('-', ' ')}`;
    found = is?.find(([pattern]) => pattern.test(words))?.[1] ?? rest;
  }
  known.set(food, found);
  return found;
}

/* ---- What it gives ---------------------------------------------------------------------------- */

export type Macro = 'protein' | 'carbs' | 'fat';
/** Everywhere in this order, so its place says which one it is even without a colour. */
export const MACRO_ORDER: readonly Macro[] = ['protein', 'carbs', 'fat'];
type Per = Pick<Macros, Macro>;

const ENERGY: Record<Macro, number> = { protein: 4, carbs: 4, fat: 9 };
/**
 * How its calories divide between the three, as parts of one. Only a proportion: the calories themselves are always the
 * recorded ones. null when none of the three gives any.
 */
export function energyParts(per: Per): Record<Macro, number> | null {
  const each = MACRO_ORDER.map(
    (macro) => Math.max(0, per[macro]) * ENERGY[macro],
  );
  const all = each[0]! + each[1]! + each[2]!;
  if (all <= 0) return null;
  return {
    protein: each[0]! / all,
    carbs: each[1]! / all,
    fat: each[2]! / all,
  };
}

/** The same proportions in whole per cents that always make a hundred. */
export function energyPercents(
  parts: Record<Macro, number>,
): Record<Macro, number> {
  const exact = MACRO_ORDER.map((macro) => parts[macro] * 100);
  const whole = exact.map(Math.floor);
  const most = exact
    .map((value, i) => ({ i, rest: value - whole[i]! }))
    .sort((a, b) => b.rest - a.rest);
  const short = 100 - whole.reduce((sum, value) => sum + value, 0);
  for (let k = 0; k < short; k++) whole[most[k]!.i]!++;
  return { protein: whole[0]!, carbs: whole[1]!, fat: whole[2]! };
}
/**
 * The colour of its drawing: what most of its calories come from, exactly as its bar shows them. Two when no single one
 * gives half of them, like milk or pizza. None under 25 calories in a hundred, like cucumber or black coffee.
 */
export function givesOf(per: Per & Pick<Macros, 'kcal'>): readonly Macro[] {
  const parts = per.kcal < 25 ? null : energyParts(per);
  if (!parts) return [];
  const most = [...MACRO_ORDER].sort((a, b) => parts[b] - parts[a]);
  const lead = most[0]!;
  return parts[lead] >= 0.5
    ? [lead]
    : MACRO_ORDER.filter((macro) => macro === lead || macro === most[1]);
}

/* ---- How it was prepared ---------------------------------------------------------------------- */

export type Method =
  'raw' | 'dry' | 'grill' | 'boil' | 'oven' | 'fry' | 'stew' | 'tin';
export function methodOf(food: Pick<LabFood, 'names' | 'state'>): Method {
  const words = normalizeName(food.names.en);
  if (food.state === 'dry') return 'dry';
  if (food.state === 'raw') return 'raw';
  if (/canned|drained/.test(words) || food.state === 'drained') return 'tin';
  if (/fried|fries/.test(words)) return 'fry';
  if (/oven|baked/.test(words)) return 'oven';
  if (/grill|roast|kebab/.test(words)) return 'grill';
  if (/boiled|simmered|water/.test(words)) return 'boil';
  return 'stew';
}
