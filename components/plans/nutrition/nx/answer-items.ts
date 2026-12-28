/*
 * What the client's answers are: which part of their life each one is about, and what kind of thing it is. Pure, so it
 * can be checked that no answer is ever dropped.
 */
import {
  formatCheckinAnswer,
  type CheckinQuestion,
} from '../../../../lib/client-record/checkin-compare';
import { GOAL, LIFE } from './client-words';

type T = (ar: string, en: string) => string;
type Got = Record<string, unknown>;

export type PartId =
  | 'personal'
  | 'body'
  | 'goals'
  | 'health'
  | 'training'
  | 'food'
  | 'life'
  | 'more';
/** By what a question is about, not by where the form asked it. The first that fits; the last one takes what is left. */
const ABOUT: [PartId, RegExp][] = [
  ['personal', /^B0[1256](\.|$)/],
  ['body', /^(B04|N02|N12)(\.|$)/],
  ['goals', /^(T01|N01)(\.|$)/],
  ['health', /^(B03|N04|N05|T02)(\.|$)/],
  ['training', /^T\d/],
  ['life', /^(N03|N06)(\.|$)/],
  ['food', /^N\d/],
  ['more', /./],
];
export const partOf = (id: string) =>
  ABOUT.find(([, test]) => test.test(id))![0];

/** The caption of a short answer. The question as the client read it stays one stop away. */
const NAMES: Record<string, [string, string]> = {
  B01: ['الاسم', 'Name'],
  B02: ['السن', 'Age'],
  B03: ['أمراض مزمنة', 'Long-term conditions'],
  B04: ['الوزن', 'Weight'],
  B05: ['الشغل', 'Work'],
  B06: ['النوع', 'Sex'],
  N01: ['من الأكل', 'From nutrition'],
  N02: ['الطول', 'Height'],
  N03: ['الحركة في اليوم', 'Daily movement'],
  N04: ['حساسية من أكل', 'Food allergy'],
  N05: ['أدوية ومكملات', 'Medication and supplements'],
  'N07.meal_count': ['الوجبات', 'Meals'],
  'N07.training_timing': ['وقت التمرين', 'Training time'],
  N08: ['ميزانية الأكل', 'Food budget'],
  'N08.foods': ['أكل في مقدوره', 'Foods they can afford'],
  'N09.liked': ['بيحب', 'Likes'],
  'N09.disliked': ['مابيحبش', 'Dislikes'],
  N10: ['بيوزن الأكل', 'Weighs food'],
  N11: ['الجوع', 'Hunger'],
  N12: ['الدهون، بالصورة', 'Body fat, by picture'],
  T01: ['على المستوى القريب', 'In the near term'],
  T02: ['إصابات', 'Injuries'],
  T03: ['في الأسبوع', 'A week'],
  T04: ['مدة التمرينة', 'Session length'],
  T05: ['رياضة تانية', 'Other sport'],
  T08: ['نظام معين', 'A set split'],
  'T08.system': ['النظام اللي عايزه', 'The split they want'],
};
/** Numbers the form keeps without saying what they count. */
const UNITS: Record<string, [string, string]> = {
  B02: ['سنة', 'years'],
  B04: ['كجم', 'kg'],
  N02: ['سم', 'cm'],
  T03: ['أيام', 'days'],
  T04: ['دقيقة', 'min'],
  'N07.meal_count': ['وجبات', 'meals'],
};
const UNIT_AR: Record<string, string> = {
  kg: 'كجم',
  cm: 'سم',
  min: 'دقيقة',
  g: 'جم',
};
const CODES: Record<string, [string, string]> = {
  ...GOAL,
  ...LIFE,
  raw: ['قبل الطبخ', 'Before cooking'],
  cooked: ['بعد الطبخ', 'After cooking'],
  'before-cooking': ['قبل الطبخ', 'Before cooking'],
  'after-cooking': ['بعد الطبخ', 'After cooking'],
};
/** What a question is called in a list of them. */
export const captionOf = (question: CheckinQuestion, t: T) =>
  NAMES[question.id] ? t(...NAMES[question.id]!) : question.label;

export type Item = {
  id: string;
  /** As the client read it. */
  asked: string;
  name: string | null;
  text: string;
} & (
  | { kind: 'number'; n: string; unit: string }
  | { kind: 'word' }
  | { kind: 'check'; yes: boolean; more: string }
  | { kind: 'tags'; list: string[]; tone?: 'like' | 'dislike' }
  | { kind: 'scale'; n: number }
  | { kind: 'text' }
);

const words = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap(words)
    : typeof value === 'string'
      ? [value]
      : [];

export function itemOf(
  question: CheckinQuestion,
  raw: unknown,
  t: T,
): Item | null {
  const names = NAMES[question.id];
  const base = {
    id: question.id,
    asked: question.label,
    name: names ? t(...names) : null,
  };
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const { value, detail, details, ...rest } = raw as Got;
    if (typeof value === 'boolean' && !Object.keys(rest).length) {
      const more = String(detail ?? details ?? '').trim();
      const said = value ? t('أيوه', 'Yes') : t('لأ', 'No');
      return {
        ...base,
        kind: 'check',
        yes: value,
        more,
        text: more ? `${said} ${more}` : said,
      };
    }
  }
  if (typeof raw === 'boolean')
    return {
      ...base,
      kind: 'check',
      yes: raw,
      more: '',
      text: raw ? t('أيوه', 'Yes') : t('لأ', 'No'),
    };
  /* Some answers are kept as a code. The coach never sees one. */
  const code = typeof raw === 'string' ? CODES[raw.trim()] : undefined;
  if (code && !question.choices[String(raw).trim()])
    return { ...base, kind: 'word', text: t(...code) };
  const text = formatCheckinAnswer(question, raw)
    ?.replace('{number}', /\d+/.exec(String(raw))?.[0] ?? '')
    .trim();
  if (!text) return null;
  if (question.id === 'N11' || question.type === 'slider') {
    const n = Number(text);
    if (n >= 0 && n <= 10) return { ...base, kind: 'scale', n, text };
  }
  if (Array.isArray(raw) || question.renderer === 'tagInput') {
    const list = (
      Array.isArray(raw)
        ? words(raw).map((one) => formatCheckinAnswer(question, one) ?? one)
        : text.split(/\s*[،,\n]\s*/)
    ).filter(Boolean);
    if (list.length && list.every((one) => one.length < 40))
      return {
        ...base,
        kind: 'tags',
        list,
        text,
        tone:
          question.id === 'N09.liked'
            ? 'like'
            : question.id === 'N09.disliked'
              ? 'dislike'
              : undefined,
      };
  }
  /* "4 وجبات", "88.5", "22%": a number to be read as one. */
  const number = /^≈?\s*(\d+(?:\.\d+)?)\s*(%|\D{0,8})$/.exec(text);
  if (number && (names || question.type === 'number')) {
    const own = question.unit?.trim();
    const unit =
      number[2]?.trim() ||
      (own
        ? t(UNIT_AR[own.toLowerCase()] ?? own, own)
        : UNITS[question.id]
          ? t(...UNITS[question.id]!)
          : '');
    return { ...base, kind: 'number', n: number[1]!, unit, text };
  }
  return { ...base, kind: text.length > 34 ? 'text' : 'word', text };
}
