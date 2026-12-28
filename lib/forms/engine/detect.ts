/**
 * Reads a question the way a coach wrote it (Egyptian Arabic, English, or Arabic in Latin letters)
 * and proposes how clients should answer. Pure, local and instant: no service, nothing leaves the page.
 *
 * It never decides silently. Callers get a ranked list and a confidence; the interface shows the
 * runner-up answers beside the guess, and a guess is applied only when the coach finishes the line.
 */
import type { StaffFormQuestion } from '../staff-contracts';
import type { LocalizedFormText } from '../types';
import { KINDS, type KindId } from './kinds';
import { READY, type ReadyQuestion } from './ready';

export type Confidence = 'sure' | 'likely' | 'unsure';

export type Detection = {
  /** The words with shorthand removed. */
  text: string;
  kind: KindId;
  confidence: Confidence;
  /** Best alternatives, at most three, never including `kind`. */
  others: KindId[];
  patch: Partial<StaffFormQuestion>;
  required?: boolean;
  ready: ReadyQuestion[];
};

const DIGITS: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

export function normalize(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => DIGITS[d] ?? d)
    .replace(/[\u064b-\u0652\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[’‘`]/g, "'")
    .replace(/[؟?!.,،؛:"“”()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const isArabic = (text: string) => /[\u0600-\u06ff]/.test(text);

/** Options written on the line: "Sleep: bad / ok / great", "جودة النوم: وحشة، عادية، كويسة". */
function readOptions(raw: string): { text: string; options: string[] } | null {
  const paren = /^(.*?)[(（]([^()（）]*[/|،,][^()（）]*)[)）]\s*[؟?]?\s*$/.exec(
    raw,
  );
  const colon = /^(.*?[^\d\s])\s*[:：]\s*(.+)$/.exec(raw);
  const pick = paren ?? colon;
  let head = pick?.[1] ?? '';
  let tail = pick?.[2] ?? '';
  if (!pick) {
    // "؟ كويس / وحش" after the question mark.
    const after = /^(.*?[؟?])\s*(.+[/|].+)$/.exec(raw);
    if (!after) return null;
    head = after[1] ?? '';
    tail = after[2] ?? '';
  }
  const options = tail
    .split(/\s*(?:[/|]|،|,|\s-\s|\sولا\s|\sأو\s|\sor\s)\s*/)
    .map((s) => s.replace(/[؟?.]\s*$/, '').trim())
    .filter(Boolean);
  if (options.length < 2 || options.length > 20) return null;
  if (options.some((s) => s.length > 60)) return null;
  if (options.every((s) => /^\d+(\.\d+)?$/.test(normalize(s)))) return null;
  return { text: head.trim(), options };
}

/** The whole line asks for something registration already knows. "Name of the medicine" does not. */
const ACCOUNT: readonly { kind: KindId; weight: number; test: RegExp }[] = [
  {
    kind: 'profile',
    weight: 12,
    test: /^(الاسم|اسمك|الاسم ايه|اسمك ايه)( (الثلاثي|الرباعي|الكامل|كامل|بالكامل|ثلاثي|رباعي))?( ايه)?$|^((your )?(full )?name( three parts)?|what( is|'s) your( full)? name|(el ?)?esm(ak|ik)?( eh)?|ism(ak|ik)( eh)?)$/,
  },
  {
    kind: 'age',
    weight: 12,
    test: /^(السن|العمر|سنك|عمرك)( كام| ايه)?$|^عندك كام سنه$|^((your )?age|how old are you|what( is|'s) your age|sinn?(ak|ik)( kam)?|[3o]mr(ak|ik)( kam)?)$/,
  },
  // The date itself stays a date; the age is there to be picked instead.
  {
    kind: 'age',
    weight: 3,
    test: /^(تاريخ (الميلاد|ميلادك)|(your )?(date of birth|birth ?date|birthday)|dob)$/,
  },
];

const RULES: readonly {
  kind: KindId;
  weight: number;
  test: RegExp;
}[] = [
  // Ratings
  {
    kind: 'scale',
    weight: 9,
    test: /(من|out of|\/)\s*(10|عشره|5|خمسه)(\s|$)|\b(0|1)\s*(-|–|to|ل|لـ|الي|لحد)\s*(10|5)\b|من\s*(0|1|صفر|واحد)\s*(ل|لـ|الي|لحد)\s*(10|5|عشره|خمسه)/,
  },
  {
    kind: 'scale',
    weight: 6,
    test: /(^|\s)(قيم|قيمي|تقييم|تقيم|بتقيم|rating|score)(\s|$)|^(please )?rate\s/,
  },
  {
    kind: 'scale',
    weight: 4,
    test: /(مستوي|جوده|درجه|نسبه)\s|\b(level|quality|how (hungry|tired|stressed|sore|motivated|energetic|happy|confident|satisfied|hard|difficult|well))\b/,
  },
  { kind: 'scale', weight: 5, test: /(ad|2ad) eh(\s|$)/ },
  {
    kind: 'yesNo',
    weight: 5.5,
    test: /^(نمت|اكلت|شربت|التزمت|حسيت|اتمرنت)\s+(كويس|بانتظام|كفايه)/,
  },
  {
    kind: 'scale',
    weight: 3.4,
    test: /(راضي|مبسوط|متحمس|مضغوط|تعبان|مرتاح|صعب|ملتزم|التزمت|التزام\S*|جعان)\s.*(قد ايه|اد ايه|ازاي)|(قد ايه|اد ايه).*(راضي|ملتزم|صعب|مضغوط)/,
  },
  // Weight, height, measurements
  {
    kind: 'weight',
    weight: 8,
    test: /(^|\s)(وزنك|وزني|وزن|الوزن)(\s|$)|\b(your weight|current weight|body ?weight|weigh)\b|\bwazn/,
  },
  {
    kind: 'height',
    weight: 9,
    test: /(^|\s)(طولك|طولي)(\s|$)|\b(how tall|your height)\b|\btool(ak|ik)\b/,
  },
  {
    kind: 'measure',
    weight: 7,
    test: /(^|\s)(مقاس|مقاسات|محيط|قياس)(\s|$)|\b(measurement|circumference)\b|(^|\s)(سم|cm)(\s|$)/,
  },
  // Time
  {
    kind: 'duration',
    weight: 8,
    test: /كام\s*(ساعه|دقيقه)|(ساعه|ساعات|دقيقه|دقايق)\s.*كام|\bhow (many|much) (hours|minutes|time)\b|\bhow long (do|does|can|is|are|was|did) (you|your|each|the)\b|kam (sa3a|de2ee2a|sa3at)/,
  },
  {
    kind: 'duration',
    weight: 6,
    test: /(وقت|مده)\s*(قد ايه|اد ايه|كام)|(قد ايه|اد ايه)\s*(وقت|مده)|\bminutes\b|\bhours of\b/,
  },
  // Small counts
  {
    kind: 'days',
    weight: 8,
    test: /كام\s*(يوم|مره|وجبه|تمرينه|كوبايه|كوب)|\bhow many (days|times|meals|workouts|sessions|cups|coffees)\b|kam (youm|marra|wagba|tamrena)/,
  },
  // Numbers
  {
    kind: 'number',
    weight: 5,
    test: /(^|\s)(كام|عدد|بكام)(\s|$)|\bhow (many|much)\b|\bnumber of\b|(^|\s)kam(\s|$)/,
  },
  {
    kind: 'number',
    weight: 4,
    test: /(سعر|كالوري|كالوريز|سعرات|خطوه|لتر|calories|steps|litres|liters|reps|bpm|نبض)/,
  },
  // Dates
  {
    kind: 'date',
    weight: 8,
    test: /(^|\s)(امتي|تاريخ|ميعاد|يوم ايه)(\s|$)|\b(when (is|was|did|are|will|do)|what date|date of|deadline)\b|\bemta\b/,
  },
  // Several
  {
    kind: 'many',
    weight: 6,
    test: /(اختار|اختاري|حدد)\s.*(كل|اكتر من)|\b(select all|all that apply|which of (these|the following)|check all)\b/,
  },
  // Lists of foods and exercises
  {
    kind: 'tags',
    weight: 6,
    test: /(ايه|انهي)\s*(اكتر\s*)?(ال)?(اكلات|تمارين|مكملات)\s|\b(which|what) (foods|exercises|supplements)\b/,
  },
  {
    kind: 'body',
    weight: 7,
    test: /(انهي|ايه)\s*(ال)?(عضله|عضلات)|(فين\s*(ال)?(الم|وجع))|((ال)?(الم|وجع)\s*(كان\s*)?فين)|\b(which|what) (muscles?|body parts?)\b|\bwhere (is|was|does|do) .*(pain|hurt|sore)/,
  },
  // Open words
  {
    kind: 'long',
    weight: 7,
    test: /^(احكي\S*|اشرح\S*|اكتب\S*|وصف\S*|اوصف\S*|قول\S*|كلمني|عرفني|tell|describe|explain|share|write|talk)(\s|$)/,
  },
  {
    kind: 'long',
    weight: 5.5,
    test: /(^|\s)(ايه|ايه هي) (اكتر|اصعب|احلي|احسن|اسوا|اهم) حاجه|\bwhat (is|was) the (hardest|best|worst|most|biggest)\b/,
  },
  {
    kind: 'long',
    weight: 5,
    test: /(^|\s)(ليه|لماذا|ازاي|كيف)(\s|$)|(ايه رايك|اوصف\S*|اشرح\S*|ملاحظات|تفاصيل|بالتفصيل|مشاكل|صعوبات)|^(why|how do|how does|what do you think|what made|what stops|any (notes|comments|questions|feedback))\b|\b(anything (else|you))\b/,
  },
  {
    kind: 'short',
    weight: 4.5,
    test: /(^|\s)(اسم|اسمك|فين|منين|رقم موبايل|تليفون|ايميل|انستجرام|شغلك|وظيفتك|بتشتغل ايه)(\s|$)|\b(name|city|where do you|phone|email|instagram|occupation|what do you do)\b/,
  },
  // Yes or no: openers that expect one
  {
    kind: 'yesNo',
    weight: 6.5,
    test: /^(هل|عندك|عندكم|معاك|فيه|في|بتاخد|بتاخدي|بتدخن|بتشرب|بتلعب|حصل|حصلك|سبق|حاسس ب|حسيت|بتعاني|جربت|اتعرضت|عملت|بتستخدم|ينفع|موافق|مستعد|محتاج|عايز|حابب|تحب|بتحب|كنت|هتقدر|بتقدر|تقدر|روحت|شربت|3andak|bta5od|bted5an)(\s|$)/,
  },
  {
    kind: 'yesNo',
    weight: 6.5,
    test: /^(do|does|did|are|is|was|were|have|has|had|can|could|will|would|should)\s(you|your|there|it|this|a|any|the)\b|^any\s/,
  },
  // Which one
  {
    kind: 'one',
    weight: 5,
    test: /(^|\s)(انهي|تفضل|بتفضل|ايه نوع|نوع)(\s|$)|\b(which|prefer|what type|what kind)\b/,
  },
  // What: usually a short answer
  {
    kind: 'short',
    weight: 2.5,
    test: /(^|\s)(ايه|مين|ايه هو|ايه هي)(\s|$)|^(what|who|where)\b/,
  },
];

/** Any word that asks for more than yes or no. */
const ASKS =
  /\s(ايه|كام|بكام|قد ايه|اد ايه|فين|منين|امتي|مين|ليه|ازاي|انهي|كيف|لماذا|ماذا|متي|اين|ولا|من 10|من 5)\s/;

/** Signals that a yes/no opener is really asking for something longer. */
const CHOICE_WORDS = /\s(ولا|or)\s/;

const NEIGHBOURS: Readonly<Record<KindId, KindId[]>> = {
  yesNo: ['one', 'short', 'scale'],
  scale: ['one', 'yesNo', 'number'],
  one: ['many', 'yesNo', 'short'],
  many: ['one', 'tags', 'long'],
  short: ['long', 'one', 'yesNo'],
  long: ['short', 'one', 'yesNo'],
  weight: ['number', 'measure', 'scale'],
  measure: ['number', 'weight', 'height'],
  number: ['days', 'scale', 'short'],
  days: ['number', 'one', 'scale'],
  duration: ['number', 'days', 'one'],
  height: ['measure', 'number', 'short'],
  date: ['short', 'one', 'long'],
  body: ['many', 'tags', 'short'],
  tags: ['many', 'long', 'short'],
  photos: ['one', 'many', 'short'],
  note: ['short', 'long', 'yesNo'],
  profile: ['short', 'long', 'one'],
  age: ['number', 'short', 'date'],
  meals: ['days', 'number', 'one'],
};

const STOP = new Set(
  'في من على عن او ولا ده دي اللي انت انتي the a an of to in on for is are was you your do did how what this that week اسبوع الاسبوع كام ايه قد اد يوم كل عندك اي any have كان كانت عامل عامله many much'.split(
    ' ',
  ),
);
const stem = (word: string) =>
  word
    .replace(/^(وال|بال|ال|و(?=..{3,}))/, '')
    .replace(/(هم|كم|ها|ك|ي)$/, (m, _g, at: number) => (at >= 3 ? '' : m));
const tokens = (text: string) =>
  normalize(text)
    .split(' ')
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem)
    .filter((w) => w.length > 1);

const READY_TOKENS = READY.map((ready) => ({
  ready,
  strong: new Set(tokens(ready.words)),
  label: new Set([...tokens(ready.label.ar), ...tokens(ready.label.en)]),
}));

/** Ready questions close to what is being written, best first. */
export function searchReady(raw: string, limit = 3): ReadyQuestion[] {
  const query = tokens(raw);
  if (query.length === 0) return [];
  const last = query[query.length - 1] ?? '';
  return READY_TOKENS.map(({ ready, strong, label }) => {
    let score = 0;
    for (const word of query) {
      if (strong.has(word)) score += 3;
      else if (label.has(word)) score += 1.4;
      else if (
        word === last &&
        word.length >= 2 &&
        [...strong].some((s) => s.startsWith(word))
      )
        score += 2;
    }
    return { ready, score: score / Math.sqrt(query.length) };
  })
    .filter((x) => x.score >= 1.9)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.ready);
}

function unitOf(norm: string): LocalizedFormText | undefined {
  if (/(كجم|كيلو|kg|kilo)/.test(norm)) return { en: 'kg', ar: 'كجم' };
  if (/(^|\s)(سم|cm|سنتي)/.test(norm)) return { en: 'cm', ar: 'سم' };
  if (/(خطوه|خطوات|steps)/.test(norm)) return { en: 'steps', ar: 'خطوة' };
  if (/(لتر|litre|liter)/.test(norm)) return { en: 'L', ar: 'لتر' };
  if (/(سعر|كالوري|calorie|kcal)/.test(norm)) return { en: 'kcal', ar: 'سعر' };
  if (/(نبض|bpm|heart rate)/.test(norm)) return { en: 'bpm', ar: 'نبضة' };
  if (/(جرام|gram)/.test(norm)) return { en: 'g', ar: 'جم' };
  return undefined;
}

export function optionShape(options: readonly string[]) {
  return {
    choices: options.map((_, i) => `option-${i + 1}`),
    optionLabels: options.map((text) =>
      isArabic(text) ? { en: '', ar: text } : { en: text, ar: '' },
    ),
  };
}

const HURTS = /(وجع|الم|اصاب|بيوجع|pain|hurt|injur|ache|sore)/;

/** `after` is the question this one follows: "where?" after "any pain?" means on the body. */
const NONE: ReadonlySet<KindId> = new Set();

/** `taken`: account facts the form shows already, which are not offered again. */
export function detect(
  raw: string,
  after?: LocalizedFormText,
  taken: ReadonlySet<KindId> = NONE,
): Detection {
  let text = raw
    .trim()
    // List markers from pasted notes: "1) ", "- ", "• ", "س1:".
    .replace(/^(?:\(?\d{1,2}[.)\-–:]|[-–•*▪◦]|س\s*\d{1,2}\s*[:.\-)])\s+/, '');
  let required: boolean | undefined;
  if (/\*\s*$/.test(text)) {
    required = true;
    text = text.replace(/\s*\*\s*$/, '');
  }
  const written = readOptions(text);
  if (written) text = written.text;
  const norm = normalize(text);
  const ready = searchReady(text);
  const patch: Partial<StaffFormQuestion> = {};

  const scores = new Map<KindId, number>();
  const add = (kind: KindId, weight: number) =>
    scores.set(kind, (scores.get(kind) ?? 0) + weight);
  for (const rule of RULES)
    if (rule.test.test(norm)) add(rule.kind, rule.weight);
  // "Name" after "Do you have a coach?" is somebody else's name.
  if (!after)
    for (const rule of ACCOUNT)
      if (!taken.has(rule.kind) && rule.test.test(norm))
        add(rule.kind, rule.weight);

  // "كمّلت التمرين كله؟", "بتتعشى بدري؟": a verb about the client, a question mark, and no question word.
  if (
    /[؟?]\s*$/.test(text) &&
    !ASKS.test(` ${norm} `) &&
    norm.split(' ').length <= 9 &&
    ((/^\S{2,}ت\s/.test(`${norm} `) &&
      !/^(وقت|بيت|بنت|انت|تحت|معلومات|ملاحظات|مكملات|مقاسات)\s/.test(
        `${norm} `,
      )) ||
      /^(بت|هت)\S{2,}(\s|$)/.test(norm))
  )
    add('yesNo', 4.6);

  // "بتحب أنهي تمرين؟" opens like a yes or no and asks for one of several.
  if (/\sانهي\s/.test(` ${norm} `)) add('one', 4);

  if (
    after &&
    HURTS.test(normalize(`${after.ar} ${after.en}`)) &&
    /(^|\s)(فين|مكان|where)(\s|$)/.test(norm)
  )
    add('body', 9);

  // A close ready question is evidence about the answer too.
  if (ready[0]) add(ready[0].kind, 2.6);
  if (written) {
    if (
      written.options.length === 2 &&
      written.options.every((s) =>
        /^(yes|no|اه|ايوه|لا|لأ|نعم|أه|آه|أيوه)$/i.test(s),
      )
    )
      add('yesNo', 20);
    else {
      const several = (scores.get('many') ?? 0) > 0;
      add(several ? 'many' : 'one', 20);
      Object.assign(patch, optionShape(written.options));
    }
  } else if (CHOICE_WORDS.test(` ${norm} `))
    add('one', / ولا /.test(norm) ? 11 : 5);

  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  const [first, second] = ranked;
  const kind: KindId = first?.[0] ?? (norm.length > 60 ? 'long' : 'short');
  const gap = (first?.[1] ?? 0) - (second?.[1] ?? 0);
  const top = first?.[1] ?? 0;
  const confidence: Confidence =
    top >= 6 && gap >= 1.5 ? 'sure' : top >= 4 ? 'likely' : 'unsure';

  const others = [
    ...new Set([...ranked.slice(1).map(([k]) => k), ...NEIGHBOURS[kind]]),
  ]
    .filter((k) => k !== kind && KINDS[k].offered && !taken.has(k))
    .slice(0, 3);

  // Fill in the numbers the coach already gave.
  const range =
    /(?:^|\s)(\d{1,3})\s*(?:-|–|to|ل|لـ|الي|لحد)\s*(\d{1,3})(?:\s|$)/.exec(
      norm,
    );
  if (kind === 'scale') {
    const outOf = /(?:من|out of|\/)\s*(5|10)(?:\s|$)/.exec(norm);
    const min = range ? Number(range[1]) : 0;
    const max = range ? Number(range[2]) : outOf ? Number(outOf[1]) : 10;
    if (max > min && max - min <= 10 && (min !== 0 || max !== 10)) {
      patch.validation = { min, max, step: 1 };
      patch.feedbackBands = [{ min, max, text: '\u00a0' }];
    }
  }
  if (kind === 'number' || kind === 'measure') {
    const unit = unitOf(norm);
    if (unit) patch.unit = unit;
  }
  if (kind === 'duration' && /(نوم|نمت|بتنام|sleep|slept|nom)/.test(norm)) {
    patch.validation = { min: 0, max: 720, step: 15 };
    patch.presentation = {
      renderer: 'timeRuler',
      presets: [360, 420, 480, 540],
    };
  }
  if (kind === 'tags')
    patch.presentation = {
      renderer: 'tagInput',
      allowCustom: true,
      tone: /(مش|dislike|avoid|hate|بتكره)/.test(norm) ? 'negative' : 'neutral',
      ...(/(اكلات|food)/.test(norm)
        ? { autocompleteSource: 'foods' as const }
        : /(تمارين|exercise)/.test(norm)
          ? { autocompleteSource: 'exercises' as const }
          : {}),
    };

  return {
    text,
    kind,
    confidence,
    others,
    patch,
    ...(required ? { required } : {}),
    ready,
  };
}

/** One pasted note becomes lines; blank lines and "# titles" or "title:" start sections. */
export type PastedLine =
  { type: 'section'; text: string } | { type: 'question'; text: string };

export function readPasted(raw: string): PastedLine[] {
  const lines = raw
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.trim());
  const out: PastedLine[] = [];
  lines.forEach((line, i) => {
    if (!line) return;
    const heading = /^#{1,3}\s+(.+)$/.exec(line);
    const titled =
      /^([^؟?:]{2,40})[:：]\s*$/.exec(line) ??
      // A short line without a question mark, standing alone after a gap, above questions.
      (line.length <= 28 &&
      !/[؟?*/]/.test(line) &&
      !/^[-•\d]/.test(line) &&
      (i === 0 || !lines[i - 1]) &&
      lines[i + 1]
        ? [line, line]
        : null);
    if (heading) out.push({ type: 'section', text: heading[1] ?? line });
    else if (titled)
      out.push({ type: 'section', text: (titled[1] ?? line).trim() });
    else out.push({ type: 'question', text: line });
  });
  return out;
}
