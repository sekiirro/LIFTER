/** One check-in beside the last one, by the app's own rule (`compareCheckins`): matched by the question's id, never by its words. */
import {
  compareCheckins,
  formatCheckinAnswer,
  readCheckinQuestions,
  type CompareItem,
} from '../../../lib/client-record/checkin-compare';
import type { Bi } from './say';

export type Question = {
  id: string;
  type: string;
  label: Bi;
  unit?: Bi;
  choices?: string[];
  optionLabels?: Bi[];
  validation?: { min?: number; max?: number };
  /** The preview's own short form of a condition. */
  only?: { of: string; not: string };
};
/** What was sent once, with the form version it was sent in. */
export type Sent = {
  /** Two different forms are never compared. */
  formId?: string;
  v: number;
  form: Question[];
  /** null: not one of this subscription's weeks, or not known; `on` is said instead. */
  week: number | null;
  on?: string | null;
  a: Record<string, unknown>;
  /** Questions this person was not asked that time, by the form's own conditions. */
  skipped?: string[];
};
export type Sheet = {
  now: Sent;
  was: Sent | null;
  /** Comes with the opened one only. undefined: the row has it already. */
  phone?: string | null;
  /** It stopped waiting between the list and this press. */
  ended?: 'done' | 'taken' | 'gone';
};
const skipped = (x: Sent, id: string) =>
  x.skipped?.includes(id) ??
  x.form.some((q) => q.id === id && q.only && x.a[q.only.of] === q.only.not);

export type Line = {
  id: string;
  q: string;
  kind: 'words' | 'number' | 'pick';
  now: string | null;
  was: string | null;
  /** Why there is nothing to put beside it. */
  no: null | 'first' | 'newQuestion' | 'notAsked' | 'blank';
  same: boolean;
  delta: number | null;
  unit: string | null;
  /** Both ends of the form's own scale, only for a scale. */
  scale: {
    lo: number;
    hi: number;
    now: number | null;
    was: number | null;
  } | null;
  /** Asked last time, not any more. */
  gone: boolean;
};
export type Read = {
  lines: Line[];
  /** What stood before: its week or its day. null: nothing to compare with. */
  was: { week: number | null; on: string | null } | null;
  newForm: boolean;
};

const form = (x: Sent, l: 'ar' | 'en') => ({
  formId: x.formId ?? 'weekly',
  version: x.v,
  questions: readCheckinQuestions({ questions: x.form }, l),
});
export function read(sheet: Sheet, ar: boolean): Read {
  const l = ar ? 'ar' : 'en',
    now = form(sheet.now, l),
    old = sheet.was ? form(sheet.was, l) : null,
    got = old
      ? compareCheckins(
          { answers: sheet.now.a, form: now },
          { answers: sheet.was!.a, form: old },
        )
      : null,
    items: CompareItem[] = got?.comparable
      ? got.items
      : now.questions.map((q) => ({
          id: q.id,
          label: q.label,
          state: 'new',
          current: formatCheckinAnswer(q, sheet.now.a[q.id]),
          previous: null,
          delta: null,
          unit: q.unit,
          typeChanged: false,
        }));
  const lines = items.flatMap((i): Line[] => {
    const q = [...sheet.now.form, ...(sheet.was?.form ?? [])].find(
      (x) => x.id === i.id,
    )!;
    /* A question nobody was asked this week is not an empty answer. */
    if (skipped(sheet.now, i.id)) return [];
    const n = (x: unknown) =>
        x === null || x === '' || !Number.isFinite(Number(x))
          ? null
          : Number(x),
      kind =
        q.type === 'longText' || q.type === 'shortText'
          ? 'words'
          : q.type === 'number' || q.type === 'slider'
            ? 'number'
            : 'pick';
    return [
      {
        id: i.id,
        q: i.label,
        kind,
        now: i.current,
        was: i.previous,
        no: !got?.comparable
          ? 'first'
          : i.state === 'new'
            ? 'newQuestion'
            : i.previous === null
              ? skipped(sheet.was!, i.id)
                ? 'notAsked'
                : 'blank'
              : null,
        same: i.state === 'unchanged',
        delta: i.delta,
        unit: i.unit,
        scale:
          q.type === 'slider'
            ? {
                lo: q.validation?.min ?? 0,
                hi: q.validation?.max ?? 10,
                now: n(sheet.now.a[q.id]),
                was: n(sheet.was?.a[q.id]),
              }
            : null,
        gone: i.state === 'removed',
      },
    ];
  });
  return {
    lines,
    was:
      got?.comparable && sheet.was
        ? { week: sheet.was.week, on: sheet.was.on ?? null }
        : null,
    newForm: !!got && (!got.comparable || !got.sameVersion),
  };
}
