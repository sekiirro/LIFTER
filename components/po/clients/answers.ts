/** The answers of a check-in, question by question, in the words of the form version it was sent with. */
import {
  formatCheckinAnswer,
  readCheckinQuestions,
} from '../../../lib/client-record/checkin-compare';
import { KNOWN, type Bi } from './model';

export type Answer = {
  id: string;
  label: Bi;
  /** number: drawn on its own scale. text: the client's own words. pick: one or more choices, or anything else said in words. */
  kind: 'number' | 'text' | 'pick';
  value: number | null;
  /** What was sent, when the measurement was corrected since. */
  first?: number | null;
  said: Bi | null;
  unit: Bi | null;
  /** The form's own limits, for a question that is a scale. */
  lo: number | null;
  hi: number | null;
};
export type Said = { form: string; answers: Answer[] };

const TEXT = new Set(['shortText', 'longText']);
/** Limits wide enough to mean "a scale": 0 to 10, not 20 to 400. */
const isScale = (lo: number | null, hi: number | null) =>
  lo !== null && hi !== null && hi > lo && hi - lo <= 100 && lo <= 1;

export function answersFrom(
  form: string,
  questions: unknown,
  raw: unknown,
): Said {
  const snapshot = { questions },
    en = readCheckinQuestions(snapshot, 'en'),
    ar = new Map(readCheckinQuestions(snapshot, 'ar').map((q) => [q.id, q])),
    said = (raw && typeof raw === 'object' ? raw : {}) as Record<
      string,
      unknown
    >,
    full = new Map(
      (Array.isArray(questions) ? questions : []).map((q) => [
        (q as { id?: unknown }).id,
        q as { validation?: { min?: unknown; max?: unknown } },
      ]),
    );
  const answers = en.map((q): Answer => {
    const a = ar.get(q.id) ?? q,
      v = said[q.id],
      number = q.type === 'number' || q.type === 'slider',
      n = number ? (typeof v === 'string' ? Number(v) : v) : null,
      limits = full.get(q.id)?.validation,
      lo = typeof limits?.min === 'number' ? limits.min : null,
      hi = typeof limits?.max === 'number' ? limits.max : null,
      sEn = formatCheckinAnswer(q, v),
      sAr = formatCheckinAnswer(a, v);
    return {
      id: q.id,
      label: KNOWN[q.id]?.name ?? { en: q.label, ar: a.label },
      kind: number ? 'number' : TEXT.has(q.type) ? 'text' : 'pick',
      value: typeof n === 'number' && Number.isFinite(n) ? n : null,
      said: sEn || sAr ? { en: sEn ?? sAr!, ar: sAr ?? sEn! } : null,
      unit:
        q.unit || a.unit
          ? { en: q.unit ?? a.unit!, ar: a.unit ?? q.unit! }
          : null,
      lo: isScale(lo, hi) ? lo : null,
      hi: isScale(lo, hi) ? hi : null,
    };
  });
  return { form, answers };
}
/** The client's own words, the longest first: that is where they say how it went. */
export const wordsOf = (s: Said | undefined): string[] =>
  (s?.answers ?? [])
    .filter((a) => a.kind === 'text' && a.said)
    .map((a) => a.said!.en)
    .sort((a, b) => b.length - a.length);
