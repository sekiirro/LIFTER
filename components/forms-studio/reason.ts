/**
 * Lit words: which words in a question made LIFTER choose this way of answering. The guess explains itself by
 * pointing at its reason, and the reason is where a coach corrects it.
 */
import { normalize } from '../../lib/forms/engine/detect';
import type { KindId } from '../../lib/forms/engine/kinds';

export type Lit = { from: number; to: number };

const NUM = '(?:10|5|عشره|خمسه|7)';
/** Tried in order; the first that is found is the reason. Written against normalised words. */
const WHY: Partial<Record<KindId, readonly RegExp[]>> = {
  scale: [
    new RegExp(`(?:من|out of) ${NUM}(?= |$)`),
    /من (?:0|1|صفر|واحد) (?:ل|الي|لحد) ?\S+/,
    /(?:قد|اد|ad|2ad) (?:ايه|eh)(?= |$)/,
    /(?:^|(?<= ))(?:قيم\S*|تقييم\S*|rate|rating|score)(?= |$)/,
    /(?:^|(?<= ))(?:مستوي\S*|جوده|درجه|level|quality)(?= |$)/,
    /how (?:hungry|tired|stressed|sore|motivated|energetic|happy|confident|satisfied|hard|difficult|well|strong|much)/,
    /(?:^|(?<= ))(?:طاقتك|التزام\S*|التزمت|راضي\S*|مضغوط\S*|متحمس\S*|شديد|energy|stressed|committed|strong)(?= |$)/,
  ],
  duration: [
    /كام (?:ساعه|ساعات|دقيقه|دقايق)/,
    /how (?:many|much) (?:hours|minutes|time)/,
    /how long/,
    /(?:قد ايه وقت|وقت قد ايه|المده)/,
    /(?:^|(?<= ))(?:ساعه|ساعات|دقيقه|hours|minutes)(?= |$)/,
  ],
  days: [
    /كام (?:يوم|مره|وجبه|تمرينه|تمرين|كوبايه|كوب|حصه|جلسه)/,
    /how many \S+/,
    /(?:^|(?<= ))كام(?= |$)/,
  ],
  weight: [/(?:^|(?<= ))(?:وزن\S*|الوزن|weight|weigh)(?= |$)/],
  measure: [
    /(?:^|(?<= ))(?:مقاس\S*|محيط\S*|قياس\S*|measurement|circumference|waist|hips?|chest|arm|thigh)(?: (?:وسطك|بطنك|صدرك|دراعك|فخدك|الوسط|البطن))?(?= |$)/,
  ],
  height: [/(?:^|(?<= ))(?:طولك|طولي|how tall|height)(?= |$)/],
  number: [
    /(?:^|(?<= ))كام \S+/,
    /how (?:many|much)(?: \S+)?/,
    /(?:^|(?<= ))(?:عدد|كام|calories|steps|كالوري\S*|خطوه)(?= |$)/,
  ],
  date: [/(?:^|(?<= ))(?:امتي|تاريخ|ميعاد|when|date)(?= |$)/],
  yesNo: [
    /^(?:هل|عندك|عندكم|معاك|فيه|بتاخد\S*|بتدخن|بتشرب|بتلعب|حصل\S*|سبق|حسيت|حاسس|بتعاني|جربت|عملت|بتستخدم|ينفع|موافق|مستعد|محتاج|عايز|تحب|بتحب|كنت|هتقدر|بتقدر|تقدر|شربت|نمت|بتتسحر|بيصحيك|ماشي|جاهز)(?= |$)/,
    /^(?:do|does|did|are|is|was|were|have|has|had|can|could|will|would|should) (?:you|your|there|it|this|a|any|the)/,
    /^any(?= )/,
    /^ready(?= |$)/,
  ],
  one: [
    /(?:^|(?<= ))(?:انهي|تفضل|بتفضل|نوع|which|prefer|what type|what kind)(?= |$)/,
    / (?:ولا|or)(?= )/,
    /(?:^|(?<= ))(?:امتي|when|ايه|what)(?= |$)/,
  ],
  many: [
    /(?:اختار\S*|حدد) (?:كل|اكتر من)/,
    /(?:choose|select) (?:all|everything)/,
    /all that apply/,
    /(?:^|(?<= ))(?:امتي|when|ايه|what)(?= |$)/,
  ],
  body: [
    /(?:^|(?<= ))(?:فين|انهي عضل\S*|where)(?= |$)/,
    /(?:^|(?<= ))(?:muscles?|عضل\S*)(?= |$)/,
  ],
  tags: [
    /(?:^|(?<= ))(?:اكلات|تمارين|مكملات|foods|exercises|supplements)(?= |$)/,
    /(?:^|(?<= ))(?:ايه|what|which)(?= |$)/,
  ],
  long: [
    /^(?:احكي\S*|اشرح\S*|اكتب\S*|وصف\S*|اوصف\S*|قول\S*|كلمني|عرفني|tell(?: us| me)?|describe|explain|share)(?= |$)/,
    /(?:^|(?<= ))(?:ليه|ازاي|كيف|why|how|ايه|what|حاجه|anything)(?= |$)/,
  ],
  short: [
    /(?:^|(?<= ))(?:اسم\S*|فين|منين|مين|ايه|name|where|who|what|شغلك|وظيفتك)(?= |$)/,
  ],
};

/** Words of the raw text with their normalised form, so a match can be pointed at in what the coach really wrote. */
function words(raw: string) {
  const out: { from: number; to: number; at: number; end: number }[] = [];
  let norm = '';
  for (const m of raw.matchAll(/\S+/g)) {
    const n = normalize(m[0]);
    if (!n) continue;
    if (norm) norm += ' ';
    const at = norm.length;
    norm += n;
    // Punctuation around a word is not part of the reason.
    const lead = /^[؟?!.,،؛:"“”()[\]{}«»]*/.exec(m[0])![0].length,
      tail = /[؟?!.,،؛:"“”()[\]{}«»*]*$/.exec(m[0])![0].length;
    out.push({
      from: m.index + lead,
      to: m.index + m[0].length - tail,
      at,
      end: norm.length,
    });
  }
  return { out, norm };
}

export function litOf(raw: string, kind: KindId): Lit | null {
  const list = WHY[kind];
  if (!list || !raw.trim()) return null;
  const { out, norm } = words(raw);
  for (const re of list) {
    const m = re.exec(norm);
    if (!m) continue;
    const at = m.index + (/^ /.test(m[0]) ? 1 : 0),
      end = m.index + m[0].length;
    const inside = out.filter((w) => w.at < end && w.end > at);
    if (inside.length) return { from: inside[0]!.from, to: inside.at(-1)!.to };
  }
  return null;
}

/** Asking for a picture, which a form cannot carry yet. Said plainly while the coach is still writing. */
export const asksPhoto = (text: string) =>
  /(^|[^\p{L}])((ال)?صور(ة|ه|تك|ك|تين)?|photos?|pictures?|selfie)(?![\p{L}])/iu.test(
    text,
  );
