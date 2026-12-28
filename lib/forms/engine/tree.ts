/**
 * Placement is the rule. A question that depends on one earlier question sits inside it; this module
 * reads that shape out of the stored `when` conditions and writes it back, so the editors never
 * keep a second model. Builds on `builder-model`; nothing here touches the server.
 */
import {
  findInvalidDependencies,
  questionsOf,
  uniqueId,
  uniqueSectionId,
} from '../builder-model';
import type { StaffFormDraft, StaffFormQuestion } from '../staff-contracts';
import type {
  ApplicabilityCondition,
  ApplicabilityRule,
  ConditionValue,
  LocalizedFormText,
} from '../types';
import { APPROVED_FORM_BOUNDS, flattenApplicability } from '../validation';
import { fromAccount, kindOf, takenKinds, withKind } from './kinds';

const UTF8 = new TextEncoder();
const bytes = (text: string) => UTF8.encode(text).length;

export type Limit = 'words' | 'options' | 'conditions' | 'size';
/** The first limit of a stored form this one goes over. The server refuses such a form whole, so it never gets that far. */
export function overLimit(form: StaffFormDraft): Limit | null {
  const {
    maxTextBytes,
    maxChoices,
    maxConditionsPerQuestion,
    maxConditions,
    maxDefinitionBytes,
  } = APPROVED_FORM_BOUNDS;
  let conditions = 0;
  const long = (t: LocalizedFormText | undefined) =>
    t !== undefined &&
    (bytes(t.ar) > maxTextBytes || bytes(t.en) > maxTextBytes);
  if (long(form.title) || form.sections.some((s) => long(s.title)))
    return 'words';
  for (const q of form.questions) {
    if (long(q.label) || q.optionLabels?.some(long) || long(q.displayText))
      return 'words';
    if ((q.choices?.length ?? 0) > maxChoices) return 'options';
    const own = q.when ? flattenApplicability(q.when).length : 0;
    conditions += own;
    if (own > maxConditionsPerQuestion || conditions > maxConditions)
      return 'conditions';
  }
  const { title, sections, questions, deadlineDays } = form;
  const text = JSON.stringify({ title, sections, questions, deadlineDays });
  // The database writes a space after every comma and colon.
  return bytes(text) + (text.match(/[,:]/g)?.length ?? 0) > maxDefinitionBytes
    ? 'size'
    : null;
}

export type Trigger =
  | { type: 'answered' }
  | { type: 'values'; values: readonly ConditionValue[] }
  | { type: 'not'; value: ConditionValue };

export type Placed = {
  question: StaffFormQuestion;
  /** 0 for an ordinary question. */
  depth: number;
  parentId: string | null;
  trigger: Trigger | null;
  /** Has a condition that placement cannot express (several sources, distant or nested groups). */
  custom: boolean;
  /** Direct and indirect follow-ups directly below it. */
  descendants: readonly string[];
};

/** A rule that depends on exactly one question, in a form placement can show. */
export function singleSource(
  rule: ApplicabilityRule | undefined,
): { sourceId: string; trigger: Trigger } | null {
  if (!rule || rule.groups?.length || rule.conditions.length === 0) return null;
  const [first] = rule.conditions;
  if (!first || rule.conditions.some((c) => c.questionId !== first.questionId))
    return null;
  if (rule.conditions.length === 1) {
    if (first.operator === 'isAnswered')
      return { sourceId: first.questionId, trigger: { type: 'answered' } };
    if (first.operator === 'notEquals')
      return {
        sourceId: first.questionId,
        trigger: { type: 'not', value: first.value },
      };
    return {
      sourceId: first.questionId,
      trigger: { type: 'values', values: [first.value] },
    };
  }
  if (
    rule.mode !== 'any' ||
    rule.conditions.some(
      (c) => c.operator !== 'equals' && c.operator !== 'contains',
    )
  )
    return null;
  return {
    sourceId: first.questionId,
    trigger: {
      type: 'values',
      values: rule.conditions.flatMap((c) => ('value' in c ? [c.value] : [])),
    },
  };
}

export function ruleFor(
  source: StaffFormQuestion,
  trigger: Trigger,
): ApplicabilityRule {
  const operator = source.type === 'multiChoice' ? 'contains' : 'equals';
  const conditions: ApplicabilityCondition[] =
    trigger.type === 'answered'
      ? [{ questionId: source.id, operator: 'isAnswered' }]
      : trigger.type === 'not'
        ? [
            {
              questionId: source.id,
              operator: 'notEquals',
              value: trigger.value,
            },
          ]
        : trigger.values.map(
            (value) =>
              ({
                questionId: source.id,
                operator,
                value,
              }) as ApplicabilityCondition,
          );
  return { mode: conditions.length > 1 ? 'any' : 'all', conditions };
}

/** The answer that most likely opens a follow-up. */
export function defaultTrigger(source: StaffFormQuestion): Trigger {
  switch (source.type) {
    case 'boolean':
      return { type: 'values', values: [true] };
    case 'slider': {
      const min = source.validation?.min ?? 0;
      const max = source.validation?.max ?? 10;
      const until = min + Math.floor((max - min) * 0.4);
      return { type: 'values', values: range(min, until) };
    }
    case 'singleChoice':
    case 'multiChoice':
    case 'imageChoice':
    case 'mealCount':
    case 'derivedChoice':
      return source.choices?.[0] !== undefined
        ? { type: 'values', values: [source.choices[0]] }
        : { type: 'answered' };
    default:
      return { type: 'answered' };
  }
}

export const range = (from: number, to: number): number[] =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

export const canHaveFollowUp = (q: StaffFormQuestion) =>
  !['displayOnly', 'profileText', 'computedAge'].includes(q.type);

/** Read one section as placed questions. */
export function placeSection(
  form: Pick<StaffFormDraft, 'questions'>,
  sectionId: string,
): Placed[] {
  const list = form.questions.filter((q) => q.sectionId === sectionId);
  const out: (Omit<Placed, 'descendants'> & { descendants: string[] })[] = [];
  const open: number[] = [];
  for (const question of list) {
    const single = singleSource(question.when);
    // Close levels until the source is on the open path; follow-ups must be contiguous.
    let parentAt = -1;
    if (single)
      for (let i = open.length - 1; i >= 0; i -= 1)
        if (out[open[i]!]!.question.id === single.sourceId) {
          parentAt = i;
          break;
        }
    open.length = parentAt + 1;
    const parentIndex = parentAt >= 0 ? open[parentAt]! : -1;
    out.push({
      question,
      depth: parentAt + 1,
      parentId: parentIndex >= 0 ? out[parentIndex]!.question.id : null,
      trigger: parentAt >= 0 ? single!.trigger : null,
      custom: Boolean(question.when) && parentAt < 0,
      descendants: [],
    });
    for (const at of open) out[at]!.descendants.push(question.id);
    open.push(out.length - 1);
  }
  return out;
}

export type PlacedSection = {
  id: string;
  title: LocalizedFormText;
  items: Placed[];
};

export const placeForm = (form: StaffFormDraft): PlacedSection[] =>
  form.sections.map((s) => ({
    id: s.id,
    title: s.title,
    items: placeSection(form, s.id),
  }));

/** Ids with everything that lives inside them, in form order. */
export function withFollowUps(
  form: StaffFormDraft,
  ids: Iterable<string>,
): string[] {
  const wanted = new Set(ids);
  for (const section of placeForm(form))
    for (const item of section.items)
      if (wanted.has(item.question.id))
        for (const id of item.descendants) wanted.add(id);
  return form.questions.filter((q) => wanted.has(q.id)).map((q) => q.id);
}

const regroup = (
  form: StaffFormDraft,
  questions: readonly StaffFormQuestion[],
): StaffFormDraft => ({
  ...form,
  questions: form.sections.flatMap((s) =>
    questions.filter((q) => q.sectionId === s.id),
  ),
});

export type Spot = {
  sectionId: string;
  /** Lands before this question; null means the end of the section. */
  beforeId: string | null;
  /** Lands inside this question, or at the top level. */
  parentId: string | null;
};

export type MoveRefusal =
  | { reason: 'inside-itself' }
  | { reason: 'section-full' }
  /** A moved or remaining question would come before the answer it depends on. */
  | { reason: 'needs-earlier'; questionId: string; sourceId: string };

export type MoveResult =
  | { ok: true; form: StaffFormDraft; moved: string[] }
  | { ok: false; refusal: MoveRefusal };

/**
 * Move questions, taking their follow-ups along. The first moved block takes the parent named by the
 * spot; rules that point outside the block are kept and checked, never dropped in silence.
 */
export function moveTo(
  form: StaffFormDraft,
  ids: readonly string[],
  spot: Spot,
): MoveResult {
  const block = withFollowUps(form, ids);
  const moving = new Set(block);
  if (
    (spot.beforeId && moving.has(spot.beforeId)) ||
    (spot.parentId && moving.has(spot.parentId))
  )
    return { ok: false, refusal: { reason: 'inside-itself' } };

  const placed = new Map(
    placeForm(form).flatMap((s) => s.items.map((i) => [i.question.id, i])),
  );
  const byId = new Map(form.questions.map((q) => [q.id, q]));
  const parent = spot.parentId ? byId.get(spot.parentId) : undefined;
  const taken = block.map((id) => {
    const q = byId.get(id)!;
    const item = placed.get(id)!;
    const isRoot = !item.parentId || !moving.has(item.parentId);
    let when = q.when;
    if (isRoot && item.parentId !== spot.parentId) {
      if (parent) when = ruleFor(parent, defaultTrigger(parent));
      else if (item.parentId) when = undefined;
    }
    const { when: _old, ...rest } = q;
    void _old;
    return { ...rest, ...(when ? { when } : {}), sectionId: spot.sectionId };
  });
  const rest = form.questions.filter((q) => !moving.has(q.id));
  const inSection = rest.filter((q) => q.sectionId === spot.sectionId);
  if (
    inSection.length + taken.length >
    APPROVED_FORM_BOUNDS.maxQuestionsPerSection
  )
    return { ok: false, refusal: { reason: 'section-full' } };
  let at = spot.beforeId ? rest.findIndex((q) => q.id === spot.beforeId) : -1;
  if (at < 0) {
    const last = inSection.at(-1);
    at = last ? rest.indexOf(last) + 1 : rest.length;
  }
  const next = regroup(form, [
    ...rest.slice(0, at),
    ...taken,
    ...rest.slice(at),
  ]);
  const known = new Set(
    findInvalidDependencies(form).map((i) => `${i.questionId}>${i.sourceId}`),
  );
  const broken = findInvalidDependencies(next).find(
    (i) => !known.has(`${i.questionId}>${i.sourceId}`),
  );
  if (broken)
    return {
      ok: false,
      refusal: {
        reason: 'needs-earlier',
        questionId: broken.questionId,
        sourceId: broken.sourceId,
      },
    };
  return { ok: true, form: next, moved: block };
}

/** One step up or down past whole neighbours, entering the next section at the edges. */
export function nudge(
  form: StaffFormDraft,
  ids: readonly string[],
  dir: -1 | 1,
): MoveResult {
  const block = withFollowUps(form, ids);
  const first = form.questions.find((q) => q.id === block[0]);
  if (!first) return { ok: true, form, moved: block };
  const moving = new Set(block);
  const items = placeSection(form, first.sectionId);
  const me = items.find((i) => i.question.id === first.id)!;
  const siblings = items.filter(
    (i) =>
      i.parentId === me.parentId && (i === me || !moving.has(i.question.id)),
  );
  const at = siblings.indexOf(me);
  if (dir === -1) {
    const before = siblings[at - 1];
    if (before)
      return moveTo(form, ids, {
        sectionId: first.sectionId,
        beforeId: before.question.id,
        parentId: me.parentId,
      });
  } else {
    const after = siblings[at + 1];
    if (after) {
      const tail = new Set([after.question.id, ...after.descendants]);
      const list = questionsOf(form, first.sectionId);
      const next = list
        .slice(list.findIndex((q) => q.id === after.question.id))
        .find((q) => !tail.has(q.id) && !moving.has(q.id));
      return moveTo(form, ids, {
        sectionId: first.sectionId,
        beforeId: next?.id ?? null,
        parentId: me.parentId,
      });
    }
  }
  if (me.parentId) return { ok: true, form, moved: block };
  const sAt = form.sections.findIndex((s) => s.id === first.sectionId) + dir;
  const section = form.sections[sAt];
  if (!section) return { ok: true, form, moved: block };
  return moveTo(form, ids, {
    sectionId: section.id,
    beforeId: dir === 1 ? (questionsOf(form, section.id)[0]?.id ?? null) : null,
    parentId: null,
  });
}

/** Put a question inside the one above it (Tab). */
export function nest(form: StaffFormDraft, id: string): MoveResult | null {
  const q = form.questions.find((x) => x.id === id);
  if (!q) return null;
  const items = placeSection(form, q.sectionId);
  const at = items.findIndex((i) => i.question.id === id);
  const me = items[at]!;
  // The nearest earlier question one level up from where it would land.
  let host: Placed | undefined;
  for (let i = at - 1; i >= 0; i -= 1) {
    const item = items[i]!;
    if (item.depth === me.depth && canHaveFollowUp(item.question)) {
      host = item;
      break;
    }
    if (item.depth < me.depth) break;
  }
  if (!host || me.depth >= 3) return null;
  return replaceRule(
    form,
    id,
    ruleFor(host.question, defaultTrigger(host.question)),
  );
}

/** Take a question out one level (Shift+Tab); it lands after the family it leaves. */
export function unnest(form: StaffFormDraft, id: string): MoveResult | null {
  const q = form.questions.find((x) => x.id === id);
  if (!q) return null;
  const items = placeSection(form, q.sectionId);
  const me = items.find((i) => i.question.id === id);
  if (!me?.parentId) return null;
  const parent = items.find((i) => i.question.id === me.parentId)!;
  const family = new Set([parent.question.id, ...parent.descendants]);
  const start = items.findIndex((i) => i.question.id === parent.question.id);
  const after = items.slice(start).find((i) => !family.has(i.question.id));
  return moveTo(form, [id], {
    sectionId: q.sectionId,
    beforeId: after?.question.id ?? null,
    parentId: parent.parentId,
  });
}

export function replaceRule(
  form: StaffFormDraft,
  id: string,
  when: ApplicabilityRule | undefined,
): MoveResult {
  const next = {
    ...form,
    questions: form.questions.map((q) => {
      if (q.id !== id) return q;
      const { when: _old, ...rest } = q;
      void _old;
      return when ? { ...rest, when } : rest;
    }),
  };
  return { ok: true, form: next, moved: [id] };
}

/**
 * After a question changes how it is answered, its follow-ups must open on answers that still exist.
 * Answers that remain are kept; a rule left with nothing falls back to the likeliest answer.
 */
export function settleFollowUps(
  form: StaffFormDraft,
  sourceId: string,
  before?: StaffFormQuestion,
): { form: StaffFormDraft; changed: string[] } {
  const source = form.questions.find((q) => q.id === sourceId);
  if (!source) return { form, changed: [] };
  // A note, or a name or age from the account, has no answer to wait for: what depended on it stands alone.
  if (!canHaveFollowUp(source)) {
    const { questions, loosened } = loosen(form.questions, new Set([sourceId]));
    return loosened.length
      ? { form: { ...form, questions }, changed: loosened }
      : { form, changed: [] };
  }
  // "0 to 5 of 10" on a new 1 to 5 scale is "1 to 3": the same share of the scale, not the same numbers.
  const rescaled = (values: readonly ConditionValue[]) => {
    if (before?.type !== 'slider' || source.type !== 'slider') return null;
    const [a0, a1] = [
      before.validation?.min ?? 0,
      before.validation?.max ?? 10,
    ];
    const [b0, b1] = [
      source.validation?.min ?? 0,
      source.validation?.max ?? 10,
    ];
    if ((a0 === b0 && a1 === b1) || a1 === a0) return null;
    const nums = values.map(Number);
    const to = (n: number) =>
      Math.round(b0 + ((n - a0) / (a1 - a0)) * (b1 - b0));
    const low = to(Math.min(...nums)),
      high = to(Math.max(...nums));
    // A part of the scale must stay a part: it never grows into "any answer".
    const whole = nums.length === a1 - a0 + 1;
    if (!whole && low <= b0 && high >= b1) return range(b0, b1 - 1);
    return range(low, high);
  };
  const fits = (value: ConditionValue) => {
    if (source.type === 'boolean') return typeof value === 'boolean';
    if (source.type === 'slider' || source.type === 'number')
      return (
        typeof value === 'number' &&
        value >= (source.validation?.min ?? -Infinity) &&
        value <= (source.validation?.max ?? Infinity)
      );
    // Words, dates and open lists have no fixed answers to wait for, only "answered at all".
    return source.choices?.includes(String(value)) ?? false;
  };
  /** The same for a condition that shares its rule with others: what no longer fits becomes "answered at all". */
  const refit = (rule: ApplicabilityRule): ApplicabilityRule => ({
    ...rule,
    conditions: rule.conditions.map((c) => {
      if (c.questionId !== sourceId || c.operator === 'isAnswered') return c;
      if (!fits(c.value))
        return { questionId: sourceId, operator: 'isAnswered' };
      if (c.operator === 'notEquals') return c;
      return {
        ...c,
        operator: source.type === 'multiChoice' ? 'contains' : 'equals',
      } as ApplicabilityCondition;
    }),
    ...(rule.groups ? { groups: rule.groups.map(refit) } : {}),
  });
  const changed: string[] = [];
  const questions = form.questions.map((q) => {
    const single = singleSource(q.when);
    if (!single) {
      if (!flattenApplicability(q.when).some((c) => c.questionId === sourceId))
        return q;
      const when = refit(q.when!);
      if (JSON.stringify(when) === JSON.stringify(q.when)) return q;
      changed.push(q.id);
      return { ...q, when };
    }
    if (single.sourceId !== sourceId) return q;
    const { trigger } = single;
    if (trigger.type === 'answered') return q;
    const values = trigger.type === 'not' ? [trigger.value] : trigger.values;
    const kept = rescaled(values) ?? values.filter(fits);
    const next = ruleFor(
      source,
      kept.length === 0
        ? defaultTrigger(source)
        : trigger.type === 'not' && fits(trigger.value)
          ? trigger
          : { type: 'values', values: kept },
    );
    if (JSON.stringify(next) === JSON.stringify(q.when)) return q;
    changed.push(q.id);
    return { ...q, when: next };
  });
  return changed.length
    ? { form: { ...form, questions }, changed }
    : { form, changed };
}

const scaleOf = (q: StaffFormQuestion) =>
  q.type === 'slider'
    ? `${q.validation?.min ?? 0}-${q.validation?.max ?? 10}`
    : '';

/**
 * A question's id is its meaning over time. When a published question comes to store a different kind
 * of answer (or a rating changes its scale), old and new answers can no longer be compared, so the
 * new one starts its own history. The two weekly adherence ratings are fixed and never renamed.
 */
export function freshIdentities(
  live: StaffFormDraft,
  draft: StaffFormDraft,
  checkin = false,
): { form: StaffFormDraft; renamed: Map<string, string> } {
  const old = new Map(live.questions.map((q) => [q.id, q]));
  const renamed = new Map<string, string>();
  const pool: { id: string }[] = [...live.questions, ...draft.questions];
  for (const q of draft.questions) {
    const was = old.get(q.id);
    if (!was || (checkin && ADHERENCE_IDS.includes(q.id))) continue;
    if (was.type === q.type && scaleOf(was) === scaleOf(q)) continue;
    const id = uniqueId(q.id, pool);
    pool.push({ id });
    renamed.set(q.id, id);
  }
  if (renamed.size === 0) return { form: draft, renamed };
  const questions = draft.questions.map((q) => ({
    ...q,
    id: renamed.get(q.id) ?? q.id,
    ...(q.when ? { when: relinked(q.when, renamed) } : {}),
  }));
  return { form: { ...draft, questions }, renamed };
}
export const ADHERENCE_IDS: readonly string[] = [
  'workoutAdherence',
  'dietAdherence',
];

/** Insert questions together, keeping ids stable and unique. */
/** Read from the client's account: nothing to answer, so nothing to require or to ask twice. */
const FROM_ACCOUNT: ReadonlySet<string> = new Set([
  'profileText',
  'computedAge',
]);
/** The gender question chooses which body pictures are shown, so its two answers are fixed and it has to be answered. */
const choosesPictures = (q: StaffFormQuestion) => q.purpose === 'n12-series';
export const mayBeOptional = (q: StaffFormQuestion) => !choosesPictures(q);
export const mayBeRequired = (q: StaffFormQuestion) =>
  q.type !== 'displayOnly' && !FROM_ACCOUNT.has(q.type);

export type ChangeRefusal = 'adherence' | 'pictures' | 'source';
/** Changes the rest of the product depends on not happening. */
export function refuseChange(
  form: StaffFormDraft,
  before: StaffFormQuestion,
  after: StaffFormQuestion,
  checkin = false,
): ChangeRefusal | null {
  const changed = (key: 'type' | 'validation' | 'choices') =>
    JSON.stringify(before[key]) !== JSON.stringify(after[key]);
  if (
    checkin &&
    ADHERENCE_IDS.includes(before.id) &&
    (changed('type') || changed('validation'))
  )
    return 'adherence';
  if (choosesPictures(before) && (changed('type') || changed('choices')))
    return 'pictures';
  if (
    (changed('type') || changed('choices')) &&
    form.questions.some((q) => q.derivedOptions?.sourceQuestionId === before.id)
  )
    return 'source';
  return null;
}

/**
 * Some intake questions are known by their id, and only one of each can exist. Another one, or one whose source is not
 * here, becomes the plain question it looks like.
 */
function plain(q: StaffFormQuestion): StaffFormQuestion {
  const { purpose: _p, derivedOptions, ...rest } = q;
  void _p;
  if (q.type === 'mealCount') return { ...rest, type: 'singleChoice' };
  if (q.type !== 'derivedChoice')
    return derivedOptions ? { ...rest, derivedOptions } : rest;
  return {
    ...rest,
    type: 'singleChoice',
    optionLabels: q.optionLabels?.map((l, i) => ({
      en: l.en.replace('{number}', String(i + 1)),
      ar: l.ar.replace('{number}', String(i + 1)),
    })),
  };
}

export function insertQuestions(
  form: StaffFormDraft,
  questions: readonly StaffFormQuestion[],
  spot: Spot,
): { form: StaffFormDraft; ids: string[] } | null {
  const inSection = questionsOf(form, spot.sectionId);
  if (
    form.questions.length + questions.length >
      APPROVED_FORM_BOUNDS.maxQuestionsPerForm ||
    inSection.length + questions.length >
      APPROVED_FORM_BOUNDS.maxQuestionsPerSection
  )
    return null;
  const parent = form.questions.find((q) => q.id === spot.parentId);
  const pool: { id: string }[] = [...form.questions];
  const renamed = new Map<string, string>();
  const taken = new Set(takenKinds(form.questions));
  const made = questions.map((given) => {
    const kind = kindOf(given).id;
    // The account answers one question of each kind. Another one is an ordinary question with the same words.
    const q = taken.has(kind)
      ? withKind(given, kind === 'age' ? 'number' : 'short')
      : given;
    if (fromAccount(kind)) taken.add(kind);
    const id = uniqueId(q.id, pool);
    pool.push({ id });
    renamed.set(q.id, id);
    const source = q.derivedOptions?.sourceQuestionId;
    const orphan = source !== undefined && !pool.some((x) => x.id === source);
    return {
      ...(id !== q.id || orphan ? plain(q) : q),
      id,
      sectionId: spot.sectionId,
    };
  });
  const ready = made.map((q, i) => {
    const relink = q.when ? relinked(q.when, renamed) : undefined;
    const when =
      relink ??
      (i === 0 && parent ? ruleFor(parent, defaultTrigger(parent)) : undefined);
    const { when: _old, ...rest } = q;
    void _old;
    return when ? { ...rest, when } : rest;
  });
  const rest = [...form.questions];
  let at = spot.beforeId ? rest.findIndex((q) => q.id === spot.beforeId) : -1;
  if (at < 0) {
    const last = inSection.at(-1);
    at = last ? rest.indexOf(last) + 1 : rest.length;
  }
  rest.splice(at, 0, ...ready);
  return { form: regroup(form, rest), ids: ready.map((q) => q.id) };
}

function relinked(
  rule: ApplicabilityRule,
  names: ReadonlyMap<string, string>,
): ApplicabilityRule {
  return {
    ...rule,
    conditions: rule.conditions.map((c) => ({
      ...c,
      questionId: names.get(c.questionId) ?? c.questionId,
    })),
    ...(rule.groups
      ? { groups: rule.groups.map((g) => relinked(g, names)) }
      : {}),
  };
}

/** Copies keep their inner links: a duplicated family still opens its own follow-ups. */
export function duplicateMany(
  form: StaffFormDraft,
  ids: readonly string[],
): { form: StaffFormDraft; ids: string[] } | null {
  const block = withFollowUps(form, ids);
  const chosen = form.questions.filter((q) => block.includes(q.id));
  const last = chosen.at(-1);
  if (!last) return null;
  const list = questionsOf(form, last.sectionId);
  const after = list[list.findIndex((q) => q.id === last.id) + 1];
  const placed = placeSection(form, last.sectionId);
  const parentId =
    placed.find((p) => p.question.id === chosen[0]!.id)?.parentId ?? null;
  return insertQuestions(
    form,
    chosen.map((q) => structuredClone(q)),
    { sectionId: last.sectionId, beforeId: after?.id ?? null, parentId },
  );
}

/** Remove questions with their follow-ups, and clean rules elsewhere that pointed at them. */
export function removeMany(
  form: StaffFormDraft,
  ids: readonly string[],
): { form: StaffFormDraft; removed: string[]; loosened: string[] } {
  const removed = withFollowUps(form, ids);
  const gone = new Set(removed);
  const { questions, loosened } = loosen(
    form.questions
      .filter((q) => !gone.has(q.id))
      .map((q) =>
        gone.has(q.derivedOptions?.sourceQuestionId ?? '') ? plain(q) : q,
      ),
    gone,
  );
  return { form: { ...form, questions }, removed, loosened };
}

/** Takes every condition on `gone` away. A question left without any always shows. */
function loosen(
  list: readonly StaffFormQuestion[],
  gone: ReadonlySet<string>,
): { questions: StaffFormQuestion[]; loosened: string[] } {
  const loosened: string[] = [];
  const clean = (rule: ApplicabilityRule): ApplicabilityRule | undefined => {
    const conditions = rule.conditions.filter((c) => !gone.has(c.questionId));
    const groups = (rule.groups ?? []).flatMap((g) => clean(g) ?? []);
    if (conditions.length === 0 && groups.length === 0) return undefined;
    const { groups: _g, ...rest } = rule;
    void _g;
    return { ...rest, conditions, ...(groups.length ? { groups } : {}) };
  };
  const questions = list.map((q) => {
    if (!flattenApplicability(q.when).some((c) => gone.has(c.questionId)))
      return q;
    loosened.push(q.id);
    const when = clean(q.when!);
    const { when: _old, ...rest } = q;
    void _old;
    return when ? { ...rest, when } : rest;
  });
  return { questions, loosened };
}

export function insertSection(
  form: StaffFormDraft,
  title: LocalizedFormText,
  afterId?: string,
): { form: StaffFormDraft; id: string } {
  const id = uniqueSectionId(form.sections);
  const at = afterId
    ? form.sections.findIndex((s) => s.id === afterId) + 1
    : form.sections.length;
  const sections = [...form.sections];
  sections.splice(at, 0, { id, title });
  return { id, form: regroup({ ...form, sections }, form.questions) };
}

export function reorderSections(
  form: StaffFormDraft,
  id: string,
  toIndex: number,
): MoveResult {
  const sections = form.sections.filter((s) => s.id !== id);
  const me = form.sections.find((s) => s.id === id);
  if (!me) return { ok: true, form, moved: [] };
  sections.splice(toIndex, 0, me);
  const next = regroup({ ...form, sections }, form.questions);
  const broken = findInvalidDependencies(next)[0];
  if (broken && findInvalidDependencies(form).length === 0)
    return {
      ok: false,
      refusal: {
        reason: 'needs-earlier',
        questionId: broken.questionId,
        sourceId: broken.sourceId,
      },
    };
  return { ok: true, form: next, moved: [id] };
}

/** One "when this answer was that" inside a rule that depends on several questions. */
export type Clause = { sourceId: string; trigger: Trigger };

/** Read a combined rule as plain clauses, or null when it is nested deeper than a coach could follow. */
export function readClauses(
  rule: ApplicabilityRule | undefined,
): { mode: 'all' | 'any'; clauses: Clause[] } | null {
  if (!rule) return { mode: 'all', clauses: [] };
  const clauses: Clause[] = [];
  const parts: ApplicabilityRule[] = [];
  if (rule.mode === 'any') {
    // In an "any" rule, several answers of one question are one clause.
    const by = new Map<string, ApplicabilityCondition[]>();
    for (const c of rule.conditions)
      by.set(c.questionId, [...(by.get(c.questionId) ?? []), c]);
    for (const conditions of by.values())
      parts.push({ mode: conditions.length > 1 ? 'any' : 'all', conditions });
  } else
    for (const c of rule.conditions)
      parts.push({ mode: 'all', conditions: [c] });
  for (const part of [...parts, ...(rule.groups ?? [])]) {
    const single = singleSource(part);
    if (!single) return null;
    clauses.push(single);
  }
  return { mode: rule.mode, clauses };
}

/** Write clauses back. Groups are used only when "all of" meets a question with several answers. */
export function writeClauses(
  form: Pick<StaffFormDraft, 'questions'>,
  mode: 'all' | 'any',
  clauses: readonly Clause[],
): ApplicabilityRule | undefined {
  const rules = clauses.flatMap(({ sourceId, trigger }) => {
    const source = form.questions.find((q) => q.id === sourceId);
    return source ? [ruleFor(source, trigger)] : [];
  });
  if (rules.length === 0) return undefined;
  if (rules.length === 1) return rules[0];
  if (mode === 'any')
    return { mode, conditions: rules.flatMap((r) => r.conditions) };
  const flat = rules.filter((r) => r.conditions.length === 1);
  const groups = rules.filter((r) => r.conditions.length > 1);
  return {
    mode,
    conditions: flat.flatMap((r) => r.conditions),
    ...(groups.length ? { groups } : {}),
  };
}

/** Questions a condition may look at: earlier ones that take an answer, so a loop cannot be made. */
export function earlierSources(
  form: Pick<StaffFormDraft, 'questions'>,
  id: string,
): StaffFormQuestion[] {
  const at = form.questions.findIndex((q) => q.id === id);
  return form.questions.slice(0, Math.max(0, at)).filter(canHaveFollowUp);
}

/** "If yes", "0 to 4", "Bloated or Upset": the condition as a coach would say it. */
export function triggerText(
  source: StaffFormQuestion,
  trigger: Trigger,
  locale: 'en' | 'ar',
): string {
  const ar = locale === 'ar';
  const name = (value: ConditionValue): string => {
    if (typeof value === 'boolean')
      return value ? (ar ? 'نعم' : 'yes') : ar ? 'لأ' : 'no';
    const at = source.choices?.indexOf(String(value)) ?? -1;
    const label = at >= 0 ? source.optionLabels?.[at] : undefined;
    return label?.[locale] || label?.ar || label?.en || String(value);
  };
  if (trigger.type === 'answered') return ar ? 'لو جاوب' : 'if answered';
  if (trigger.type === 'not')
    return ar
      ? `لو مش ${name(trigger.value)}`
      : `if not ${name(trigger.value)}`;
  const { values } = trigger;
  if (kindOf(source).id === 'scale' && values.length > 1) {
    const nums = values.map(Number).sort((a, b) => a - b);
    const run = nums.every((n, i) => i === 0 || n === nums[i - 1]! + 1);
    if (run)
      return ar
        ? `لو من ${nums[0]} لـ ${nums.at(-1)}`
        : `if ${nums[0]} to ${nums.at(-1)}`;
  }
  const words = values.map(name);
  const joined =
    words.length <= 2
      ? words.join(ar ? ' أو ' : ' or ')
      : `${words.slice(0, 2).join(ar ? '، ' : ', ')} +${words.length - 2}`;
  return ar ? `لو ${joined}` : `if ${joined}`;
}

/** A custom rule in one plain sentence, whatever its depth. */
export function ruleText(
  form: Pick<StaffFormDraft, 'questions'>,
  rule: ApplicabilityRule,
  locale: 'en' | 'ar',
): string {
  const ar = locale === 'ar';
  const word =
    rule.mode === 'all' ? (ar ? ' و' : ' and ') : ar ? ' أو ' : ' or ';
  const read = readClauses(rule);
  if (read) {
    // "0 to 4", not "0 or 1 or 2 or 3 or 4".
    const said = read.clauses.map(({ sourceId, trigger }) => {
      const source = form.questions.find((q) => q.id === sourceId);
      if (!source) return ar ? 'سؤال اتمسح' : 'a deleted question';
      const title = source.label[locale] || source.label.ar || source.label.en;
      return `«${title}» ${triggerText(source, trigger, locale).replace(ar ? /^لو / : /^if /, '')}`;
    });
    return `${ar ? 'يظهر لو ' : 'Shown if '}${said.join(word)}`;
  }
  const parts = rule.conditions.map((c) => {
    const source = form.questions.find((q) => q.id === c.questionId);
    if (!source) return ar ? 'سؤال اتمسح' : 'a deleted question';
    const trigger: Trigger =
      c.operator === 'isAnswered'
        ? { type: 'answered' }
        : c.operator === 'notEquals'
          ? { type: 'not', value: c.value }
          : { type: 'values', values: [c.value] };
    const title = source.label[locale] || source.label.ar || source.label.en;
    return `«${title}» ${triggerText(source, trigger, locale).replace(ar ? /^لو / : /^if /, '')}`;
  });
  const groups = (rule.groups ?? []).map(
    (g) =>
      `(${ruleText(form, g, locale).replace(ar ? /^يظهر لو / : /^Shown if /, '')})`,
  );
  return `${ar ? 'يظهر لو ' : 'Shown if '}${[...parts, ...groups].join(word)}`;
}
