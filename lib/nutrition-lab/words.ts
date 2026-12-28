/**
 * How coaches in Egypt say the same thing. One line is one idea: every spelling, dialect word, English word and
 * common transliteration on it finds the same foods. The first word names the idea. Pure data plus lookups.
 */
import { normalizeName, stemWord } from './text';

const SAME = `
فراخ فرخه دجاج دجاجه فرخ chicken firakh ferakh frakh fera5
صدور صدر breast breasts sedr sodoor
اوراك ورك وراك فخد thigh thighs
دبوس دبابيس drumstick drumsticks
جناح اجنحه جوانح wing wings
فيليه فيله fillet filet
لحمه لحم لحوم beef meat la7ma lahma
مفرومه مفروم فرم minced mince ground mafroom
كبده كبد liver kebda
كفته kofta kufta
كباب kebab kabab
ستيك steak
سمك سمكه اسماك fish samak
تونه تونا طونه tuna tona
جمبري جمبرى روبيان قريدس shrimp shrimps prawn prawns gambary
سلمون سالمون salmon
بلطي tilapia bolty bolti
ماكريل مكاريل mackerel
سردين sardine sardines
بيض بيضه بيضات بيضتين egg eggs beid
بياض whites
صفار yolk yolks
رز ارز روز rice roz
بسمتي بسماتي basmati
مكرونه معكرونه باستا اسباجتي سباجتي pasta macaroni spaghetti makarona
شعريه vermicelli noodles
نودلز نودل noodle
عيش خبز رغيف bread aish 3eish
بلدي baladi
توست toast تست
تورتيلا تورتيله tortilla wrap
شوفان oat oats shofan shoofan
كورن corn
فليكس flakes فلكس
جرانولا جرانوله granola
ذره دره corn
برغل بلغور bulgur burghul
كينوا quinoa
كسكسي كسكس couscous
فريك freekeh
عدس lentil lentils ads
فول beans fava foul ful
حمص chickpea chickpeas hummus
فاصوليا فاصوليه beans
لوبيا لوبيه cowpea cowpeas
بطاطس potato potatoes batates
لبن حليب milk laban halib
زبادي روب yogurt yoghurt zabady zabadi
يوناني جريك greek
رايب rayeb kefir
جبنه جبن اجبان cheese gebna
قريش اريش كريش kareesh qareesh areesh
موتزاريلا موزاريلا موزريلا mozzarella
شيدر تشيدر cheddar
فيتا feta
زبده زبد butter
سمنه سمن ghee samna
زيت زيوت oil zeit
زيتون olive olives
لوز almond almonds
كاجو cashew cashews
بندق hazelnut hazelnuts
فستق فسدق pistachio pistachios
جوز nut nuts
سوداني بينات peanut peanuts
مكسرات nuts
موز موزه موزات banana bananas moz
تفاح تفاحه تفاحات apple apples
برتقال برتقان برتقاله برتقانه orange oranges
فراوله strawberry strawberries
مانجا مانجو mango mangoes
بطيخ بطيخه watermelon
عنب grape grapes
جوافه guava
افوكادو avocado
بلح رطب balah
تمر بلح date dates tamr
خيار خياره cucumber
طماطم قوطه بندوره tomato tomatoes
جزر جزره carrot carrots
بصل بصله onion onions
ثوم توم garlic
بروكلي بروكلى broccoli
كوسه كوسا zucchini courgette
سبانخ spinach
خس lettuce
كرنب ملفوف cabbage
فلفل pepper peppers
مشروم فطر mushroom mushrooms
واي وي ويه whey
بروتين protein بروتينات
كونسنتريت كونسنتريد concentrate wpc
ايزوليت ايزو ايزوليتد isolate iso wpi
هيدرولايزد هيدرو هيدروليزد hydrolyzed hydrolysed hydro wph
بار لوح bar bars
عسل honey 3asal
سكر sugar
مربي مربه jam
شوكولاته شوكولاتا شيكولاته شوكلاته شكولاته شوكلت شوكليت شيكولاتا chocolate
دارك غامقه dark
قهوه coffee
نسكافيه nescafe
شاي tea
عصير juice
صوص صلصه sauce
كاتشب كتشب كاتشاب ketchup catsup
مايونيز مايونيس mayonnaise mayo
مسطرده ماسترد خردل mustard
ساندوتش سندوتش ساندويتش سندويتش سندوتشات sandwich
فشار popcorn
رايس rice
كيك cake cakes كيكه
بسكويت بسكوت biscuit biscuits cookie cookies
كراكرز كراكر crackers cracker
شيبسي شيبس chips crisps chipsy
طعميه فلافل taameya falafel
كشري كشرى koshari kushari koshary
ملوخيه molokhia mulukhiyah
محشي mahshi stuffed
شوربه شوربا soup
بليله belila
رده نخاله bran
دقيق طحين flour
كاكاو cocoa cacao
قرفه cinnamon
محلي محليات sweetener stevia ستيفيا سكرالوز
خالي خاليه منزوع skim skimmed nonfat 0%
كامل كامله full whole
نصف نص half semi
قليل قليله لايت light low lowfat lite
بدون بلا without
ابيض بيضا بيضاء white
اسمر سمرا سمراء بني brown
احمر حمرا حمراء red
اخضر خضرا خضراء green
اسود سودا black
اصفر صفرا yellow
كبير كبيره large big
صغير صغيره small
ناعم ناعمه creamy smooth
كرانشي مقرمش مقرمشه خشنه crunchy chunky
معلب معلبه canned
مصفي مصفاه مصفى drained
ني نيه نيي نيء raw uncooked nayy
ناشف ناشفه جاف جافه dry dried
مطبوخ مطبوخه cooked matbookh
مسلوق مسلوقه boiled maslo2 masloo2
مشوي مشويه grilled mashwy mashwi
مقلي مقليه محمر محمره fried ma2ly
فرن الفرن roasted baked oven
محمص محمصه roasted toasted
جهينه جهينا juhayna gohayna gohina juhaina
المراعي مراعي almarai marai
دانون danone
لمار lamar
دومتي domty
امتنان imtenan
عوف auf ouf
هيرو hero
هاينز heinz
هاي hi hipro
برو pro
ريتش rich
بيك bake
دولفين dolphin
`;

const KEYS = new Map<string, string[]>();
const GROUP = new Map<string, string[]>();
for (const line of SAME.split('\n')) {
  const words = [
    ...new Set(
      line
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((word) => stemWord(normalizeName(word))),
    ),
  ];
  if (!words.length) continue;
  const key = words[0]!;
  GROUP.set(key, words);
  for (const word of words) KEYS.set(word, [...(KEYS.get(word) ?? []), key]);
}

/** The ideas a word can stand for. A word on no line stands for itself. */
export const ideas = (word: string): readonly string[] =>
  KEYS.get(word) ?? [word];

/** Every way to write a word, itself first: what a half-typed query is compared with. */
export function spellings(word: string): string[] {
  return [
    ...new Set([word, ...ideas(word).flatMap((key) => GROUP.get(key) ?? [])]),
  ];
}

/** Words that add nothing to a food's name when something else is written. */
const FILLER = new Set([
  'من',
  'في',
  'علي',
  'مع',
  'او',
  'و',
  'دسم',
  'نوع',
  'of',
  'the',
  'with',
  'fat',
  'free',
  'and',
  'in',
]);

/** Pairs that are one idea. Read apart they would find something else: "فول سوداني" is not "فول". */
const PAIRS: [RegExp, string][] = (
  [
    ['من غير', 'بدون'],
    ['sugar free|no sugar|without sugar|unsweetened', 'بدون سكر'],
    ['قرع عسلي?', 'قرع'],
    ['فول سوداني', 'سوداني'],
    ['بطاطا حلوه', 'بطاطا'],
    ['sweet potatoe?s?', 'بطاطا'],
    ['بوب كورن', 'فشار'],
    ['عيش غراب', 'مشروم'],
    ['بي نات', 'سوداني'],
    ['بينا', 'سوداني'],
    ['بتر|باتر|بطر', 'زبده'],
    ['peanut butter', 'زبده سوداني'],
    ['fat free|non fat', 'nonfat'],
    ['semi skimm?ed', 'half'],
    ['موزه (?:بقري|لحمه|ضاني)', 'شانك بقري'],
    ['سي فود|سى فود', 'سيفود'],
  ] as const
).map(([from, to]) => [new RegExp(`(^| )(?:${from})(?= |$)`, 'g'), `$1${to}`]);

/** Words that only say how a food is served or kept: "مصفاة من الزيت" is tuna, not oil. */
const ASIDE = new Set(['من', 'في', 'مع', 'in', 'with', 'on']);

export type NameWord = { word: string; aside: boolean };

/** Search words of a text: spelling folded, article off, fixed pairs joined, "بدون سكر" kept as one word. */
export function nameWords(value: string): NameWord[] {
  const plain = normalizeName(value).split(' ').filter(Boolean).map(stemWord);
  const words = PAIRS.reduce(
    (text, [from, to]) => text.replace(from, to),
    plain.join(' '),
  )
    .replace(/(^| )(?:بدون|بلا|without) (\S+)/g, '$1بدون_$2')
    .split(' ')
    .filter(Boolean);
  const out: NameWord[] = [];
  let aside = false;
  for (const word of words) {
    if (ASIDE.has(word)) aside = true;
    if (FILLER.has(word)) continue;
    // "بالشعرية" is rice with vermicelli: the word inside it can still be asked for on its own.
    out.push({ word, aside: aside || /^بال.{3,}/.test(word) });
    aside = false;
  }
  return out.length ? out : words.map((word) => ({ word, aside: false }));
}

export const searchWords = (value: string) =>
  nameWords(value).map(({ word }) => word);

/** The word inside "بالشعرية" or "بلبن". */
export const inside = (word: string): string | null =>
  /^بال.{3,}/.test(word)
    ? word.slice(3)
    : /^بل.{3,}/.test(word)
      ? word.slice(1)
      : null;

/** Words said before what the food is: "صدور فراخ" is chicken and "واي بروتين" is protein. */
export const CUTS = new Set([
  'صدور',
  'اوراك',
  'دبوس',
  'جناح',
  'فيليه',
  'ستيك',
  'قطع',
  'واي',
]);

/** What a coach may call a whole group when no food carries the word in its name. */
export const GROUP_WORDS: Record<string, string> = {
  poultry: 'فراخ طيور poultry',
  'red-meat': 'لحمه',
  'processed-meat': 'مصنعات',
  fish: 'سمك',
  seafood: 'بحريات سيفود seafood',
  egg: 'بيض',
  milk: 'لبن',
  yogurt: 'زبادي',
  cheese: 'جبنه',
  legume: 'بقوليات بقول legumes',
  'protein-supplement': 'بروتين مكمل مكملات supplement',
  'rice-grain': 'حبوب grains',
  pasta: 'مكرونه',
  bread: 'عيش',
  cereal: 'سيريال حبوب cereal',
  'starchy-veg': 'نشويات',
  vegetable: 'خضار خضروات vegetables',
  fruit: 'فاكهه فواكه fruit',
  'dried-fruit': 'فاكهه مجففه',
  'nut-seed': 'مكسرات nuts',
  'oil-fat': 'دهون fats',
  snack: 'سناك سناكس snack',
  sweet: 'حلو حلويات dessert',
  sauce: 'صوص',
  beverage: 'مشروب مشروبات drink',
  dish: 'طبيخ اكل',
};
