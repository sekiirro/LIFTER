/** What a question actually brought back last time, in one short line, so it can be judged while editing. */
import type { StaffFormQuestion } from '../forms/staff-contracts';
import { kindOf } from '../forms/engine/kinds';
import type { Lang } from './dates';
import { answerText, applicable, duration, type Entry } from './review';

export type Yield = { asked: number; answered: number; text: string } | null;

/** The latest answered entry of every client. */
export function latestAnswers(
  entries: readonly Entry[],
  formId: string,
): Entry[] {
  const last = new Map<string, Entry>();
  for (const e of entries)
    if (
      e.formId === formId &&
      e.answeredOn &&
      // Only named so far: there is nothing of it to count.
      !e.brief &&
      (last.get(e.clientId)?.sentOn ?? '') < e.sentOn
    )
      last.set(e.clientId, e);
  return [...last.values()];
}

export function yieldOf(
  questions: readonly StaffFormQuestion[],
  q: StaffFormQuestion,
  latest: readonly Entry[],
  lang: Lang,
): Yield {
  const ar = lang === 'ar';
  const reached = latest.filter((e) =>
    applicable(questions, e.answers).has(q.id),
  );
  const values = reached
    .map((e) => e.answers[q.id])
    .filter(
      (v) =>
        v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0),
    );
  if (reached.length === 0)
    return latest.length
      ? {
          asked: 0,
          answered: 0,
          text: ar ? 'ما اتسألش لحد' : 'Asked to nobody',
        }
      : null;
  const base = { asked: reached.length, answered: values.length };
  if (values.length === 0)
    return { ...base, text: ar ? 'محدش جاوب' : 'Nobody answered' };
  const nums = values.filter((v): v is number => typeof v === 'number');
  if (nums.length) {
    const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
    const show = (n: number) =>
      kindOf(q).id === 'duration'
        ? duration(Math.round(n / 5) * 5, lang)
        : String(Math.round(n * 10) / 10);
    return {
      ...base,
      text: ar ? `في المتوسط ${show(mean)}` : `${show(mean)} on average`,
    };
  }
  if (q.type === 'longText' || (q.type === 'shortText' && !q.choices))
    return {
      ...base,
      text: ar
        ? `${values.length} من ${reached.length} كتبوا`
        : `${values.length} of ${reached.length} wrote`,
    };
  const tally = new Map<string, number>();
  for (const v of values)
    for (const x of Array.isArray(v) ? v : [v]) {
      const t = answerText(q, x as string, lang) ?? '';
      tally.set(t, (tally.get(t) ?? 0) + 1);
    }
  const [top, n] = [...tally].sort((a, b) => b[1] - a[1])[0]!;
  return {
    ...base,
    text: ar
      ? `${top}: ${n} من ${reached.length}`
      : `${top}: ${n} of ${reached.length}`,
  };
}
