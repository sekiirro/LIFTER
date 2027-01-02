/** Everything that would stop a form from working, found while writing and shown on the line itself. */
import { findInvalidDependencies } from '../forms/builder-model';
import type {
  StaffFormDraft,
  StaffFormQuestion,
} from '../forms/staff-contracts';
import { validateFormDefinition } from '../forms/validation';
import { kindOf } from '../forms/engine/kinds';
import type { Lang } from './dates';
import { same } from './same';

export type Issue = {
  questionId?: string;
  sectionId?: string;
  code:
    | 'empty'
    | 'options'
    | 'option-empty'
    | 'order'
    | 'title'
    | 'section'
    | 'no-questions'
    | 'adherence'
    | 'setup'
    | 'loose';
};
export type Untranslated = {
  questionId?: string;
  sectionId?: string;
  title?: true;
  missing: Lang;
};

const filled = (s: string | undefined) => Boolean(s?.trim());

export function issuesOf(
  form: StaffFormDraft,
  opts: { checkin?: boolean } = {},
): Issue[] {
  const out: Issue[] = [];
  if (!filled(form.title.ar) && !filled(form.title.en))
    out.push({ code: 'title' });
  if (form.questions.length === 0) out.push({ code: 'no-questions' });
  for (const q of form.questions) {
    if (!filled(q.label.ar) && !filled(q.label.en))
      out.push({ code: 'empty', questionId: q.id });
    const kind = kindOf(q);
    if (kind.adjustable.includes('options')) {
      if ((q.choices?.length ?? 0) < 2)
        out.push({ code: 'options', questionId: q.id });
      else if (q.optionLabels?.some((l) => !filled(l.ar) && !filled(l.en)))
        out.push({ code: 'option-empty', questionId: q.id });
    }
  }
  for (const d of findInvalidDependencies(form))
    out.push({ code: 'order', questionId: d.questionId });
  if (opts.checkin)
    for (const id of ['workoutAdherence', 'dietAdherence']) {
      const q = form.questions.find((x) => x.id === id);
      if (!q || q.validation?.min !== 0 || q.validation?.max !== 10)
        out.push({ code: 'adherence' });
    }
  if (form.questions.length > 0) {
    const seen = new Set(out.map((i) => i.questionId));
    for (const issue of validateFormDefinition(
      form.questions.map(({ label: _l, ...q }) => {
        void _l;
        return q;
      }),
    ))
      if (issue.questionId && !seen.has(issue.questionId)) {
        seen.add(issue.questionId);
        out.push({ code: 'setup', questionId: issue.questionId });
      }
  }
  return out;
}

/** Whether a client's page would refuse this form. The same check, in the same order, as that page. */
export const refused = (form: StaffFormDraft): boolean =>
  validateFormDefinition(
    form.questions.map(({ label: _l, ...q }) => {
      void _l;
      return q;
    }),
  ).length > 0;

/** Questions that stand in no section of their form. */
export const lostIn = (form: StaffFormDraft): number => {
  const known = new Set(form.sections.map((s) => s.id));
  return form.questions.filter((q) => !known.has(q.sectionId)).length;
};

/** A question in no section stands nowhere in the editor either: it joins the last one, where it can be seen and kept or removed. */
export function housed(form: StaffFormDraft): StaffFormDraft {
  const known = new Set(form.sections.map((s) => s.id));
  const last = form.sections.at(-1);
  return !last || form.questions.every((q) => known.has(q.sectionId))
    ? form
    : {
        ...form,
        questions: form.questions.map((q) =>
          known.has(q.sectionId) ? q : { ...q, sectionId: last.id },
        ),
      };
}

/**
 * The part of a draft that a client could answer today. A question that is still being written would make the client's
 * page refuse the whole form, so it stays out of the trial, with whatever depends on it, and is counted.
 */
export function trialOf(form: StaffFormDraft): {
  form: StaffFormDraft;
  left: number;
} {
  // Read in the order a client meets them: section by section.
  const place = new Map(form.sections.map((s, i) => [s.id, i]));
  const at = (q: StaffFormQuestion) => place.get(q.sectionId) ?? place.size;
  let questions = [...form.questions].sort((a, b) => at(a) - at(b));
  for (;;) {
    const broken = new Set(
      validateFormDefinition(
        questions.map(({ label: _l, ...q }) => {
          void _l;
          return q;
        }),
      ).flatMap((i) => i.questionId ?? []),
    );
    const next = questions.filter((q) => !broken.has(q.id));
    if (next.length === questions.length) break;
    questions = next;
  }
  return questions.length === form.questions.length
    ? { form, left: 0 }
    : {
        form: { ...form, questions },
        left: form.questions.length - questions.length,
      };
}

/** Texts that exist in one language only. The server needs both before publishing. */
export function untranslated(form: StaffFormDraft): Untranslated[] {
  const out: Untranslated[] = [];
  const look = (
    t: { en: string; ar: string },
    where: Omit<Untranslated, 'missing'>,
  ) => {
    if (filled(t.ar) && !filled(t.en)) out.push({ ...where, missing: 'en' });
    if (filled(t.en) && !filled(t.ar)) out.push({ ...where, missing: 'ar' });
  };
  look(form.title, { title: true });
  for (const s of form.sections)
    if (form.questions.some((q) => q.sectionId === s.id))
      look(s.title, { sectionId: s.id });
  for (const q of form.questions) {
    look(q.label, { questionId: q.id });
    if (kindOf(q).adjustable.includes('options'))
      q.optionLabels?.forEach((l) => look(l, { questionId: q.id }));
  }
  return out;
}

export type Change = {
  type:
    | 'added'
    | 'removed'
    | 'reworded'
    | 'answer'
    | 'moved'
    | 'condition'
    | 'required';
  question: StaffFormQuestion;
  before?: StaffFormQuestion;
};

/** What a client would notice between the published form and the draft. */
export function changesBetween(
  before: StaffFormDraft | null,
  after: StaffFormDraft,
): Change[] {
  if (!before) return [];
  const old = new Map(before.questions.map((q) => [q.id, q]));
  const now = new Map(after.questions.map((q) => [q.id, q]));
  const out: Change[] = [];
  for (const q of after.questions) {
    const b = old.get(q.id);
    if (!b) out.push({ type: 'added', question: q });
    else if (
      kindOf(b).id !== kindOf(q).id ||
      !same(b.choices, q.choices) ||
      !same(b.optionLabels, q.optionLabels) ||
      !same(b.validation, q.validation)
    )
      out.push({ type: 'answer', question: q, before: b });
    else if (!same(b.label, q.label))
      out.push({ type: 'reworded', question: q, before: b });
    else if (!same(b.when, q.when))
      out.push({ type: 'condition', question: q, before: b });
    else if (b.required !== q.required)
      out.push({ type: 'required', question: q, before: b });
  }
  for (const q of before.questions)
    if (!now.has(q.id)) out.push({ type: 'removed', question: q });
  const kept = after.questions.filter((q) => old.has(q.id)).map((q) => q.id);
  const was = before.questions.filter((q) => now.has(q.id)).map((q) => q.id);
  if (!same(kept, was)) {
    // The fewest questions that explain the new order.
    const at = new Map(was.map((id, i) => [id, i]));
    const seq = kept.map((id) => at.get(id)!);
    const best: number[][] = [];
    seq.forEach((n) => {
      let i = best.length - 1;
      while (i >= 0 && best[i]!.at(-1)! > n) i -= 1;
      const run = [...(best[i] ?? []), n];
      if (!best[i + 1] || best[i + 1]!.at(-1)! > n) best[i + 1] = run;
    });
    const stay = new Set(best.at(-1));
    for (const id of kept)
      if (!stay.has(at.get(id)!) && !out.some((c) => c.question.id === id))
        out.push({ type: 'moved', question: now.get(id)! });
  }
  return out;
}
