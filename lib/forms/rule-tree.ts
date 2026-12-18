/**
 * Pure, immutable helpers for the nested applicability-rule builder (spec 015 FR-037, BE-15) and
 * for budget-derived option sets. No React, no I/O. Every operation returns the same reference when
 * it is refused (bound reached, invalid path) so callers can detect a no-op.
 */
import { APPROVED_FORM_BOUNDS } from './validation';
import type { ApplicabilityCondition, ApplicabilityRule } from './validation';
import type { StaffFormQuestion } from './staff-contracts';

export type RuleGroup = ApplicabilityRule;
/** Indices of child groups from the root, e.g. [1, 0] = first child of the second child of the root. */
export type RulePath = readonly number[];

export const MAX_RULE_CONDITIONS =
  APPROVED_FORM_BOUNDS.maxConditionsPerQuestion;

export function countConditions(group: RuleGroup | undefined): number {
  if (!group) return 0;
  let total = group.conditions.length;
  for (const child of group.groups ?? []) total += countConditions(child);
  return total;
}

/** 1 for a flat rule, +1 for each level of nested groups. */
export function ruleDepth(group: RuleGroup | undefined): number {
  if (!group) return 0;
  let deepest = 0;
  for (const child of group.groups ?? [])
    deepest = Math.max(deepest, ruleDepth(child));
  return 1 + deepest;
}

export function canAddCondition(group: RuleGroup | undefined): boolean {
  return countConditions(group) < MAX_RULE_CONDITIONS;
}

export function getGroup(
  root: RuleGroup,
  path: RulePath,
): RuleGroup | undefined {
  let current: RuleGroup | undefined = root;
  for (const index of path) current = current?.groups?.[index];
  return current;
}

function withGroups(group: RuleGroup, groups: readonly RuleGroup[]): RuleGroup {
  const { groups: _drop, ...rest } = group;
  void _drop;
  return groups.length === 0 ? rest : { ...rest, groups };
}

/** Replace the group at `path` with `update(group)`; returns `root` unchanged when the path is invalid. */
export function updateGroup(
  root: RuleGroup,
  path: RulePath,
  update: (group: RuleGroup) => RuleGroup,
): RuleGroup {
  if (path.length === 0) return update(root);
  const [head, ...rest] = path as [number, ...number[]];
  const child = root.groups?.[head];
  if (!child) return root;
  const nextChild = updateGroup(child, rest, update);
  if (nextChild === child) return root;
  const groups = [...(root.groups ?? [])];
  groups[head] = nextChild;
  return withGroups(root, groups);
}

export function setMode(
  root: RuleGroup,
  path: RulePath,
  mode: 'all' | 'any',
): RuleGroup {
  return updateGroup(root, path, (group) =>
    group.mode === mode ? group : { ...group, mode },
  );
}

export function addCondition(
  root: RuleGroup,
  path: RulePath,
  condition: ApplicabilityCondition,
): RuleGroup {
  if (!canAddCondition(root) || !getGroup(root, path)) return root;
  return updateGroup(root, path, (group) => ({
    ...group,
    conditions: [...group.conditions, condition],
  }));
}

export function addGroup(
  root: RuleGroup,
  path: RulePath,
  condition: ApplicabilityCondition,
  mode: 'all' | 'any' = 'any',
): RuleGroup {
  if (!canAddCondition(root) || !getGroup(root, path)) return root;
  return updateGroup(root, path, (group) => ({
    ...group,
    groups: [...(group.groups ?? []), { mode, conditions: [condition] }],
  }));
}

export function setCondition(
  root: RuleGroup,
  path: RulePath,
  index: number,
  next: ApplicabilityCondition,
): RuleGroup {
  return updateGroup(root, path, (group) =>
    index < 0 || index >= group.conditions.length
      ? group
      : {
          ...group,
          conditions: group.conditions.map((c, i) => (i === index ? next : c)),
        },
  );
}

/** A group needs at least one condition or child group (BE-15); drop empty descendants bottom-up. */
export function pruneEmpty(group: RuleGroup): RuleGroup | undefined {
  const groups = (group.groups ?? []).flatMap((child) => {
    const pruned = pruneEmpty(child);
    return pruned ? [pruned] : [];
  });
  if (group.conditions.length === 0 && groups.length === 0) return undefined;
  return withGroups(group, groups);
}

/** Removes a condition; empty non-root groups disappear; an emptied root returns `undefined` (rule cleared). */
export function removeCondition(
  root: RuleGroup,
  path: RulePath,
  index: number,
): RuleGroup | undefined {
  const target = getGroup(root, path);
  if (!target || index < 0 || index >= target.conditions.length) return root;
  const next = updateGroup(root, path, (group) => ({
    ...group,
    conditions: group.conditions.filter((_, i) => i !== index),
  }));
  return pruneEmpty(next);
}

/** Removes a nested group (never the root). */
export function removeGroup(
  root: RuleGroup,
  path: RulePath,
): RuleGroup | undefined {
  if (path.length === 0) return undefined;
  const parentPath = path.slice(0, -1);
  const index = path[path.length - 1]!;
  const parent = getGroup(root, parentPath);
  if (!parent?.groups?.[index]) return root;
  const next = updateGroup(root, parentPath, (group) =>
    withGroups(
      group,
      (group.groups ?? []).filter((_, i) => i !== index),
    ),
  );
  return pruneEmpty(next);
}

/** Moves the nested group's content to be a sibling of its parent's other content: ungroup one level. */
export function ungroup(
  root: RuleGroup,
  path: RulePath,
): RuleGroup | undefined {
  if (path.length === 0) return root;
  const parentPath = path.slice(0, -1);
  const index = path[path.length - 1]!;
  const child = getGroup(root, path);
  const parent = getGroup(root, parentPath);
  if (!child || !parent) return root;
  // Only valid when the child's mode matches the parent's (otherwise meaning changes).
  if (child.mode !== parent.mode) return root;
  const next = updateGroup(root, parentPath, (group) =>
    withGroups(
      {
        ...group,
        conditions: [...group.conditions, ...child.conditions],
      },
      [
        ...(group.groups ?? []).slice(0, index),
        ...(child.groups ?? []),
        ...(group.groups ?? []).slice(index + 1),
      ],
    ),
  );
  return pruneEmpty(next);
}

export type RuleSummaryLabels = {
  all: string;
  any: string;
  question: (questionId: string) => string;
  operator: (operator: ApplicabilityCondition['operator']) => string;
  value: (condition: ApplicabilityCondition) => string;
};

/** One plain-language sentence for a rule tree, e.g. `All of (Q1 equals Yes, any of (Q2 is answered, Q3 equals No))`. */
export function summarizeRule(
  group: RuleGroup,
  labels: RuleSummaryLabels,
): string {
  const parts = [
    ...group.conditions.map((condition) =>
      [
        labels.question(condition.questionId),
        labels.operator(condition.operator),
        condition.operator === 'isAnswered' ? '' : labels.value(condition),
      ]
        .filter(Boolean)
        .join(' '),
    ),
    ...(group.groups ?? []).map((child) => `(${summarizeRule(child, labels)})`),
  ];
  return `${group.mode === 'all' ? labels.all : labels.any}: ${parts.join('; ')}`;
}

/** Condition value as a string for display; numbers/booleans stringified in Western digits. */
export function conditionValueText(condition: ApplicabilityCondition): string {
  if (condition.operator === 'isAnswered') return '';
  const raw = (condition as { value: string | number | boolean }).value;
  return typeof raw === 'number'
    ? new Intl.NumberFormat('en-US', {
        useGrouping: false,
        maximumFractionDigits: 6,
      }).format(raw)
    : String(raw);
}

/* ------------------------------ derived option sets ------------------------------ */

export type DerivedOptionSets = Readonly<Record<string, readonly string[]>>;

/** Union of every set's choices, first-seen order following `sourceOrder`, then any remaining keys. */
export function optionSetUnion(
  sets: DerivedOptionSets,
  sourceOrder: readonly string[],
): string[] {
  const ordered = [
    ...sourceOrder.filter((key) => key in sets),
    ...Object.keys(sets).filter((key) => !sourceOrder.includes(key)),
  ];
  const seen = new Set<string>();
  const union: string[] = [];
  for (const key of ordered)
    for (const choice of sets[key] ?? []) {
      if (!seen.has(choice)) {
        seen.add(choice);
        union.push(choice);
      }
    }
  return union;
}

export type OptionSetIssue =
  'empty_set' | 'union_too_large' | 'choice_too_long' | 'missing_source_value';

/** Client-side mirror of the BE-15 rules, for inline hints only (the server RPC stays authoritative). */
export function optionSetIssues(
  sets: DerivedOptionSets,
  sourceChoices: readonly string[],
): { sourceValue: string; issue: OptionSetIssue }[] {
  const issues: { sourceValue: string; issue: OptionSetIssue }[] = [];
  const enc = new TextEncoder();
  for (const sourceValue of sourceChoices) {
    const choices = sets[sourceValue];
    if (!choices || choices.length === 0)
      issues.push({ sourceValue, issue: 'empty_set' });
    else if (
      choices.some(
        (choice) =>
          enc.encode(choice).length > APPROVED_FORM_BOUNDS.maxTextBytes,
      )
    )
      issues.push({ sourceValue, issue: 'choice_too_long' });
  }
  if (
    optionSetUnion(sets, sourceChoices).length > APPROVED_FORM_BOUNDS.maxChoices
  )
    issues.push({ sourceValue: '', issue: 'union_too_large' });
  return issues;
}

/**
 * Applies new option sets to a question: sets stored, `choices` rebuilt as the union (BE-15 requires the
 * question's choice list to equal the union), labels kept for surviving values, empty copy for new ones.
 */
export function applyOptionSets(
  question: StaffFormQuestion,
  sets: DerivedOptionSets,
  sourceOrder: readonly string[],
  emptyCopy: () => { en: string; ar: string },
): StaffFormQuestion {
  const union = optionSetUnion(sets, sourceOrder);
  const previous = new Map(
    (question.choices ?? []).map((choice, i) => [
      choice,
      question.optionLabels?.[i],
    ]),
  );
  return {
    ...question,
    choices: union,
    optionLabels: union.map((choice) => previous.get(choice) ?? emptyCopy()),
    derivedOptions: {
      ...(question.derivedOptions ?? { sourceQuestionId: '' }),
      sourceQuestionId: question.derivedOptions?.sourceQuestionId ?? '',
      optionSets: sets,
    },
  };
}

/**
 * Prunes or rekeys dependent questions' `derivedOptions.optionSets` whenever a source question's
 * choices change (removed or renamed). Keeps dependent `choices` equal to the surviving union.
 */
export function syncDerivedOptionSetsForSource(
  questions: readonly StaffFormQuestion[],
  sourceQuestionId: string,
  emptyCopy: () => { en: string; ar: string },
  renamed?: { from: string; to: string },
): StaffFormQuestion[] {
  const source = questions.find((q) => q.id === sourceQuestionId);
  const validChoices = source?.choices ?? [];
  const validSet = new Set(validChoices);
  return questions.map((item) => {
    const opts = item.derivedOptions;
    if (!opts?.optionSets || opts.sourceQuestionId !== sourceQuestionId) {
      return item;
    }
    const nextSets: Record<string, readonly string[]> = {};
    for (const [key, values] of Object.entries(opts.optionSets)) {
      const targetKey = renamed && key === renamed.from ? renamed.to : key;
      if (validSet.has(targetKey) && values.length > 0) {
        nextSets[targetKey] = values;
      }
    }
    return applyOptionSets(item, nextSets, validChoices, emptyCopy);
  });
}
