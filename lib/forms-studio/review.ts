/** Reading answers: values as people say them, change since last time, and what stands out and why. */
import { arabicDuration } from '../forms/duration';
import { evaluateProgression } from '../forms/progression';
import { ANATOMY_MUSCLE_OPTIONS } from '../forms/presentation';
import { formatTagEntryLabel } from '../forms/tag-entries';
import type { StaffFormQuestion } from '../forms/staff-contracts';
import type { FormAnswer, FormAnswerSet, FormQuestion } from '../forms/types';
import { kindOf } from '../forms/engine/kinds';
import { placeSection } from '../forms/engine/tree';
import type { Day, Lang } from './dates';

export type EntryState = 'new' | 'seen' | 'waiting' | 'missed';
export type Entry = {
  id: string;
  formId: string;
  clientId: string;
  sentOn: Day;
  dueOn: Day;
  answeredOn?: Day;
  state: EntryState;
  answers: FormAnswerSet;
  /** Their age that day, when the form asks for it. It comes from their registration, not from the answers. */
  age?: number;
  /** The version it was written on. */
  version?: number;
  /** Named only: its answers come when the client is opened. */
  brief?: boolean;
};

/** Where a client stands on a form. A reply nobody read yet comes first, also when the next form is already out. */
export const standingOf = (story: readonly Entry[]): EntryState =>
  story.some((e) => e.state === 'new')
    ? 'new'
    : (story.at(-1)?.state ?? 'waiting');

export function duration(minutes: number, lang: Lang): string {
  if (lang === 'ar') return arabicDuration(minutes, 'د');
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m}`;
}

/**
 * Older replies can hold an answer with a note beside it: { value: true, detail: "..." }. Both parts are the client's
 * words, and one such reply must never take the page of all the others down.
 */
function noted(raw: unknown): { value?: FormAnswer; note: string } | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    return null;
  const { value, ...rest } = raw as Record<string, unknown>;
  const simple =
    ['string', 'number', 'boolean'].includes(typeof value) ||
    (Array.isArray(value) && value.every((v) => typeof v === 'string'));
  return {
    ...(simple ? { value: value as FormAnswer } : {}),
    note: Object.values(rest)
      .filter((v): v is string => typeof v === 'string' && v.trim() !== '')
      .join(' · '),
  };
}
/** The answer itself, without a note that was written beside it. */
export const plainAnswer = (
  raw: FormAnswer | undefined,
): FormAnswer | undefined => {
  if (raw === null) return undefined;
  const it = noted(raw);
  return it ? it.value : raw;
};

export function answerText(
  q: StaffFormQuestion,
  raw: FormAnswer | undefined,
  lang: Lang,
): string | null {
  const it = noted(raw);
  if (it)
    return (
      [answerText(q, it.value, lang), it.note]
        .filter(Boolean)
        .join(lang === 'ar' ? '، ' : ', ') || null
    );
  if (
    raw === null ||
    raw === undefined ||
    raw === '' ||
    (Array.isArray(raw) && raw.length === 0)
  )
    return null;
  const one = (v: string) => {
    const at = q.choices?.indexOf(v) ?? -1;
    const label = at >= 0 ? q.optionLabels?.[at] : undefined;
    if (label) return label[lang] || label.ar || label.en || v;
    const muscle = ANATOMY_MUSCLE_OPTIONS.find((m) => m.code === v);
    if (muscle && kindOf(q).id === 'body') return muscle.label[lang];
    return v.startsWith('ref:') ? formatTagEntryLabel(v) : v;
  };
  if (typeof raw === 'boolean')
    return raw ? (lang === 'ar' ? 'نعم' : 'Yes') : lang === 'ar' ? 'لأ' : 'No';
  if (typeof raw === 'number') {
    if (kindOf(q).id === 'duration') return duration(raw, lang);
    return raw >= 1000 ? raw.toLocaleString('en-US') : String(raw);
  }
  if (typeof raw === 'string') return one(raw);
  return raw.map(one).join(lang === 'ar' ? '، ' : ', ');
}

const runtime = (questions: readonly StaffFormQuestion[]) =>
  questions.map(({ label: _l, ...q }) => {
    void _l;
    return q as FormQuestion;
  });

export function applicable(
  questions: readonly StaffFormQuestion[],
  answers: FormAnswerSet,
): Set<string> {
  const all = runtime(questions);
  const first = evaluateProgression({ questions: all, answers });
  if (first.errors.length === 0) return new Set(first.applicableQuestionIds);
  // One answer from an older version of a question must not hide which way the client went.
  const bad = new Set(
    first.errors.map((e) => ('questionId' in e ? e.questionId : undefined)),
  );
  const rest = Object.fromEntries(
    Object.entries(answers).filter(([id]) => !bad.has(id)),
  );
  const again = evaluateProgression({ questions: all, answers: rest });
  return new Set(
    again.errors.length
      ? questions.map((q) => q.id)
      : again.applicableQuestionIds,
  );
}

export type Standout = {
  questionId: string;
  why: 'opened' | 'up' | 'down' | 'wrote' | 'skipped';
  by?: number;
};

/**
 * What to read first. Every reason is a fact the coach can check on the page: an answer that opened
 * a follow-up, a clear change on a rating, a message to the coach, a required answer left empty.
 */
export function standouts(
  questions: readonly StaffFormQuestion[],
  now: FormAnswerSet,
  before: FormAnswerSet | null,
): Standout[] {
  const out: Standout[] = [];
  const shown = applicable(questions, now);
  const opens = new Set<string>();
  for (const sectionId of new Set(questions.map((q) => q.sectionId)))
    for (const p of placeSection({ questions }, sectionId))
      if (p.parentId && shown.has(p.question.id)) opens.add(p.parentId);
  for (const q of questions) {
    if (!shown.has(q.id)) continue;
    const v = now[q.id];
    // Nothing was answered here, so nothing they said opened the next question.
    if (opens.has(q.id) && plainAnswer(v) !== undefined)
      out.push({ questionId: q.id, why: 'opened' });
    else if (q.required && v === undefined)
      out.push({ questionId: q.id, why: 'skipped' });
    else if (
      kindOf(q).id === 'scale' &&
      typeof v === 'number' &&
      typeof before?.[q.id] === 'number'
    ) {
      const by = v - (before[q.id] as number);
      if (Math.abs(by) >= 3)
        out.push({ questionId: q.id, why: by > 0 ? 'up' : 'down', by });
    } else if (q.id.startsWith('askCoach') && typeof v === 'string' && v.trim())
      out.push({ questionId: q.id, why: 'wrote' });
  }
  return out;
}

export function delta(
  q: StaffFormQuestion,
  now: FormAnswer | undefined,
  before: FormAnswer | undefined,
): number | null {
  if (typeof now !== 'number' || typeof before !== 'number') return null;
  const d = Math.round((now - before) * 100) / 100;
  return d === 0 ? 0 : kindOf(q).family === 'amount' ? d : null;
}
