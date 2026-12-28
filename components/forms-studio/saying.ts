/** How a question is answered, in the words a coach would add after it. */
import { kindOf } from '../../lib/forms/engine/kinds';
import { triggerText, type Trigger } from '../../lib/forms/engine/tree';
import type { StaffFormQuestion } from '../../lib/forms/staff-contracts';
import { duration } from '../../lib/forms-studio/review';
import type { Day, Lang } from '../../lib/forms-studio/dates';
import {
  sentence,
  type DeliveryClient,
  type Rule,
} from '../../lib/forms-studio/delivery';

/** A form copied in may carry "kg" in both languages; an Arabic line still says it in Arabic. */
const IN_ARABIC: Record<string, string> = { kg: 'كجم', cm: 'سم' };
export const unitOf = (
  unit: { ar: string; en: string } | undefined,
  lang: Lang,
) => {
  const u = unit?.[lang] ?? '';
  return lang === 'ar' ? (IN_ARABIC[u] ?? u) : u;
};

export function answerLine(q: StaffFormQuestion, lang: Lang): string {
  const ar = lang === 'ar',
    kind = kindOf(q).id,
    v = q.validation ?? {};
  switch (kind) {
    case 'yesNo':
      return ar ? 'نعم أو لأ' : 'yes or no';
    case 'scale':
      return ar
        ? `من ${v.min ?? 0} لـ ${v.max ?? 10}`
        : `${v.min ?? 0} to ${v.max ?? 10}`;
    case 'one':
    case 'many': {
      const list = (q.optionLabels ?? [])
        .map((l, i) =>
          (l[lang] || l.ar || l.en).replace('{number}', String(i + 1)),
        )
        .filter(Boolean);
      return list.length
        ? list.join(ar ? '، ' : ', ')
        : ar
          ? 'من غير اختيارات'
          : 'no options yet';
    }
    case 'days':
      return ar
        ? `من ${q.choices?.[0] ?? 1} لـ ${q.choices?.at(-1) ?? 7}`
        : `${q.choices?.[0] ?? 1} to ${q.choices?.at(-1) ?? 7}`;
    case 'duration':
      return ar
        ? `لحد ${duration(v.max ?? 180, lang)}`
        : `up to ${duration(v.max ?? 180, lang)}`;
    case 'weight':
    case 'measure':
    case 'number':
    case 'height':
      return (
        unitOf(q.unit, lang) ||
        (kind === 'height' ? (ar ? 'سم' : 'cm') : ar ? 'رقم' : 'a number')
      );
    case 'short':
      return ar ? 'كلمتين' : 'a few words';
    case 'long':
      return ar ? 'يحكي براحته' : 'in their own words';
    case 'date':
      return ar ? 'يوم من التقويم' : 'a day';
    case 'body':
      return ar ? 'يشاور على الجسم' : 'on a body map';
    case 'photos':
      return ar ? 'يختار أقرب شكل' : 'picks the closest body';
    case 'tags': {
      const s = q.presentation?.autocompleteSource;
      return s === 'foods'
        ? ar
          ? 'يضيف أكلات'
          : 'adds foods'
        : s === 'exercises'
          ? ar
            ? 'يضيف تمارين'
            : 'adds exercises'
          : ar
            ? 'يضيف حاجات'
            : 'adds things';
    }
    case 'note':
      return ar ? 'للقراية بس' : 'just to read';
    case 'profile':
    case 'age':
      return ar ? 'من حسابه' : 'from their account';
    case 'meals':
      return ar ? 'عدد وجبات' : 'number of meals';
  }
}

/** "If yes". An option nobody has named yet is called by its place, never by its id. */
export const whenLine = (
  source: StaffFormQuestion,
  trigger: Trigger,
  lang: Lang,
) =>
  triggerText(source, trigger, lang).replace(
    /option-(\d+)/g,
    lang === 'ar' ? 'اختيار $1' : 'option $1',
  );

/** Who gets a form and when, the way this page says it. */
export const tell = (
  rule: Rule | null | undefined,
  clients: readonly DeliveryClient[],
  today: Day,
  lang: Lang,
) => {
  const s = sentence(rule as Rule, clients as DeliveryClient[], today, lang);
  return lang === 'en'
    ? s
        .replace(/^Sent to (.+) when you send it$/, 'You send it, to $1')
        .replace('each 7 days', 'every 7 days')
    : s;
};
