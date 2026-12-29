/** What an answer looks like when a drawing holds it, and what a change sounds like when a coach says it. */
import { kindOf } from '../../lib/forms/engine/kinds';
import type { StaffFormQuestion } from '../../lib/forms/staff-contracts';
import type { FormAnswer } from '../../lib/forms/types';
import type { Lang } from '../../lib/forms-studio/dates';
import {
  answerText,
  plainAnswer,
  standouts,
  type Entry,
  type Standout,
} from '../../lib/forms-studio/review';
import type { GlyphValue } from './glyphs';
import { unitOf } from './saying';

export function valueOf(
  q: StaffFormQuestion,
  answer: FormAnswer | undefined,
): GlyphValue {
  const v = plainAnswer(answer);
  if (v === undefined || v === '' || (Array.isArray(v) && !v.length))
    return { none: true };
  const kind = kindOf(q).id;
  if (typeof v === 'boolean') return { yes: v };
  const {
    min = 0,
    max = kind === 'weight' ? 140 : kind === 'height' ? 210 : 10,
  } = q.validation ?? {};
  if (typeof v === 'number')
    return { part: (v - min) / Math.max(1, max - min) };
  if (kind === 'days' || kind === 'meals') return { count: Number(v) };
  return {};
}

/** An answer with its unit, the way it is said out loud. */
export function said(
  q: StaffFormQuestion,
  v: FormAnswer | undefined,
  lang: Lang,
): string | null {
  const text = answerText(q, v, lang);
  if (text === null) return null;
  const kind = kindOf(q).id;
  if (kind === 'duration') return text.replace(/(\d) (?=\S)/g, '$1\u00a0');
  if (kind === 'scale')
    return lang === 'ar'
      ? `${text} من ${q.validation?.max ?? 10}`
      : `${text} of ${q.validation?.max ?? 10}`;
  if (typeof v === 'number' && q.unit) return `${text} ${unitOf(q.unit, lang)}`;
  return text;
}

/** Why something is worth a look, said once and only from facts on the page. */
export function why(
  q: StaffFormQuestion,
  s: Standout,
  now: Entry,
  before: Entry | undefined,
  lang: Lang,
): string {
  const ar = lang === 'ar';
  const v = now.answers[q.id],
    was = before?.answers[q.id];
  switch (s.why) {
    case 'up':
    case 'down':
      return ar
        ? `${s.why === 'up' ? 'طلع' : 'نزل'} من ${answerText(q, was, lang)} لـ ${answerText(q, v, lang)}`
        : `${s.why === 'up' ? 'Up' : 'Down'} from ${answerText(q, was, lang)} to ${answerText(q, v, lang)}`;
    case 'wrote':
      return `${answerText(q, v, lang)}`;
    case 'skipped':
      return ar ? 'سابه من غير إجابة' : 'Left without an answer';
    case 'opened':
      return ar
        ? `جاوب «${said(q, v, lang)}»`
        : `Answered “${said(q, v, lang)}”`;
  }
}

/**
 * What to read first, biggest change on top. A change is measured against the size of its own scale; an hour or more of
 * sleep counts, because it is the same kind of fact as three points on a rating.
 */
export function loudest(
  questions: readonly StaffFormQuestion[],
  now: Entry,
  before: Entry | undefined,
): Standout[] {
  const list = standouts(questions, now.answers, before?.answers ?? null);
  for (const q of questions) {
    const v = now.answers[q.id],
      was = before?.answers[q.id];
    if (
      kindOf(q).id === 'duration' &&
      typeof v === 'number' &&
      typeof was === 'number' &&
      Math.abs(v - was) >= 60
    )
      list.push({
        questionId: q.id,
        why: v > was ? 'up' : 'down',
        by: v - was,
      });
  }
  const size = (s: Standout) => {
    const q = questions.find((x) => x.id === s.questionId)!,
      v = now.answers[q.id];
    if (s.why === 'wrote') return 0.1;
    if (s.why === 'skipped') return 0.3;
    if (s.why === 'opened')
      return typeof v === 'number'
        ? 0.4 + (1 - v / (q.validation?.max ?? 10)) / 2
        : 0.95;
    return Math.min(
      1,
      Math.abs(s.by ?? 0) /
        (kindOf(q).id === 'duration' ? 240 : (q.validation?.max ?? 10)),
    );
  };
  return list.sort((a, b) => size(b) - size(a));
}
