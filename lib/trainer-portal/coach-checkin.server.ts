import 'server-only';
/**
 * One check-in opened by a coach: its answers, the ones before it, and the form version each was sent in. The opening itself is
 * `coach_checkin_open`, the only one that counts towards covering a colleague; so it is asked for only after a press.
 */
import { evaluateProgression } from '../forms/progression';
import type { FormAnswerSet, FormQuestion } from '../forms/types';
import { count, raw, text, type Raw } from './coach-today';
import { stateFrom, type ItemState } from './coach-queue';
import { ask } from './coach-today.server';

export type SentAnswers = {
  formId: string;
  version: number;
  questions: unknown[];
  answers: Raw;
  /** The day it belongs to, YYYY-MM-DD in Cairo. */
  on: string | null;
  /** Questions the form's own conditions left out for these answers. */
  skipped: string[];
};
export type OpenedCheckin =
  | {
      status: 'ok';
      ref: string;
      /** The client's number, for the one that is open. null: none on file; absent: not read. */
      phone?: string | null;
      /** Whether it still waits. Absent: not read; the review itself decides in any case. */
      state?: ItemState['state'];
      now: SentAnswers;
      was: SentAnswers | null;
    }
  | { status: 'gone' };

/** What was not asked is not a blank answer. Unreadable conditions leave everything out of this list. */
function skippedOf(questions: unknown[], answers: Raw): string[] {
  try {
    const got = evaluateProgression({
      /* The rules know nothing of the words, and would refuse them. */
      questions: (questions as Raw[]).map((q) =>
        Object.fromEntries(
          Object.entries(q).filter(
            ([k]) => !['title', 'description', 'label'].includes(k),
          ),
        ),
      ) as unknown as FormQuestion[],
      answers: answers as FormAnswerSet,
    });
    if (got.errors.length) return [];
    const asked = new Set<unknown>(got.applicableQuestionIds);
    return (questions as Raw[])
      .map((q) => q.id)
      .filter((id): id is string => text(id) && !asked.has(id));
  } catch {
    return [];
  }
}
/** Older versions name a choice as `{id, label}` and have types of their own; said here in the words of today's forms, so an
 *  answer is shown as it was chosen and never as its key. */
const OLD_TYPES: Record<string, string> = {
  single: 'singleChoice',
  multi: 'multiChoice',
  text: 'longText',
};
const questionOf = (x: unknown): unknown => {
  const q = raw(x);
  if (!q) return x;
  const options = Array.isArray(q.options) ? q.options.map(raw) : null;
  return {
    ...q,
    type: OLD_TYPES[String(q.type)] ?? q.type,
    ...(options && !Array.isArray(q.choices)
      ? {
          choices: options.map((o) => String(o?.id ?? o?.value ?? '')),
          optionLabels: options.map((o) => o?.label ?? null),
        }
      : {}),
  };
};
const cairoDay = (at: unknown) =>
  text(at) && !Number.isNaN(Date.parse(at))
    ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(
        new Date(at),
      )
    : null;

/** `opened`: what `coach_checkin_open` said; `forms`: `coach_client_answers` for the same two; `item`: `coach_item_state`. */
export function checkinFrom(
  ref: string,
  opened: unknown,
  forms: unknown,
  item: (ItemState & { phone?: unknown }) | null = null,
): OpenedCheckin | null {
  const o = raw(opened);
  if (o?.status === 'gone') return { status: 'gone' };
  const row = o && raw(o.row),
    f = raw(forms),
    said = f && raw(f.answers),
    versions = f && raw(f.forms);
  if (!row || row.id !== ref || f?.status !== 'ok' || !said || !versions)
    return null;
  const one = (id: string, answers: unknown, at: unknown) => {
    const a = raw(answers),
      key = raw(said[id])?.form,
      questions = text(key) ? raw(versions[key])?.questions : null,
      [, formId, version] =
        /^(.+):(\d+)$/.exec(text(key) ? key : '') ?? ([] as string[]);
    if (!a || !Array.isArray(questions) || !formId || !count(Number(version)))
      return null;
    return {
      formId,
      version: Number(version),
      questions: questions.map(questionOf),
      answers: a,
      on: cairoDay(at),
      skipped: skippedOf(questions, a),
    };
  };
  const now = one(ref, o.answers, row.scheduled_at);
  if (!now) return null;
  const p = raw(o.previous),
    history = Array.isArray(o.history) ? o.history.map(raw) : [];
  const more = item && {
    state: item.state,
    ...('phone' in item ? { phone: text(item.phone) ? item.phone : null } : {}),
  };
  if (!p || !p.answers) return { status: 'ok', ref, ...more, now, was: null };
  const was =
    text(p.id) &&
    one(
      p.id,
      p.answers,
      history.find((h) => h?.id === p.id)?.scheduled_at ?? null,
    );
  /* Last time was read but not understood: said as a failure, never as "nothing before". */
  return was ? { status: 'ok', ref, ...more, now, was } : null;
}

export async function openCoachCheckin(ws: string, ref: string) {
  const opened = await ask(
    'coach_checkin_open',
    { p_workspace_id: ws, p_assignment_id: ref },
    raw,
  );
  if (!opened || typeof opened === 'string') return opened;
  if (opened.status === 'gone') return { status: 'gone' } as const;
  const client = raw(opened.row)?.client_id,
    before = raw(opened.previous)?.id;
  if (!text(client)) return null;
  const [forms, item] = await Promise.all([
    ask(
      'coach_client_answers',
      {
        p_workspace_id: ws,
        p_client_id: client,
        p_ids: [ref, ...(text(before) ? [before] : [])],
      },
      raw,
    ),
    ask(
      'coach_item_state',
      { p_workspace_id: ws, p_kind: 'checkin', p_ref: ref },
      stateFrom,
    ),
  ]);
  return !forms || typeof forms === 'string'
    ? forms
    : checkinFrom(
        ref,
        opened,
        forms,
        item && typeof item !== 'string' ? item : null,
      );
}
