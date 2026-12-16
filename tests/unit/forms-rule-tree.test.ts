import { describe, expect, it } from 'vitest';
import {
  addCondition,
  addGroup,
  applyOptionSets,
  canAddCondition,
  countConditions,
  getGroup,
  MAX_RULE_CONDITIONS,
  optionSetIssues,
  optionSetUnion,
  pruneEmpty,
  removeCondition,
  removeGroup,
  ruleDepth,
  setCondition,
  setMode,
  summarizeRule,
  syncDerivedOptionSetsForSource,
  ungroup,
  type RuleGroup,
} from '../../lib/forms/rule-tree';
import {
  validateFormDefinition,
  type FormQuestion,
} from '../../lib/forms/validation';

const isAnswered = (questionId: string) =>
  ({ questionId, operator: 'isAnswered' }) as const;

const flat: RuleGroup = { mode: 'all', conditions: [isAnswered('a')] };

function deep(levels: number): RuleGroup {
  let node: RuleGroup = { mode: 'any', conditions: [isAnswered('a')] };
  for (let i = 1; i < levels; i += 1)
    node = {
      mode: i % 2 ? 'all' : 'any',
      conditions: [isAnswered('a')],
      groups: [node],
    };
  return node;
}

function asQuestions(when: RuleGroup): FormQuestion[] {
  return [
    { id: 'a', sectionId: 's', type: 'boolean', required: false },
    { id: 'b', sectionId: 's', type: 'shortText', required: false, when },
  ];
}

describe('rule tree (FR-037 nested groups)', () => {
  it('counts conditions and depth across the whole tree', () => {
    expect(countConditions(undefined)).toBe(0);
    expect(countConditions(flat)).toBe(1);
    expect(ruleDepth(flat)).toBe(1);
    expect(countConditions(deep(4))).toBe(4);
    expect(ruleDepth(deep(4))).toBe(4);
  });

  it('adds a nested group and a condition at an exact path, immutably', () => {
    const withGroup = addGroup(flat, [], isAnswered('b'), 'any');
    expect(withGroup).not.toBe(flat);
    expect(flat.groups).toBeUndefined();
    expect(withGroup.groups).toEqual([
      { mode: 'any', conditions: [isAnswered('b')] },
    ]);
    const deeper = addGroup(withGroup, [0], isAnswered('c'), 'all');
    const more = addCondition(deeper, [0, 0], isAnswered('d'));
    expect(getGroup(more, [0, 0])?.conditions).toEqual([
      isAnswered('c'),
      isAnswered('d'),
    ]);
    expect(ruleDepth(more)).toBe(3);
  });

  it('refuses to add past the 16-condition bound and for unknown paths (same reference)', () => {
    let rule: RuleGroup = flat;
    while (canAddCondition(rule))
      rule = addCondition(rule, [], isAnswered('a'));
    expect(countConditions(rule)).toBe(MAX_RULE_CONDITIONS);
    expect(addCondition(rule, [], isAnswered('a'))).toBe(rule);
    expect(addGroup(rule, [], isAnswered('a'))).toBe(rule);
    expect(addCondition(flat, [3], isAnswered('a'))).toBe(flat);
  });

  it('bound counts conditions inside nested groups too', () => {
    let rule: RuleGroup = deep(4);
    while (canAddCondition(rule))
      rule = addCondition(rule, [0, 0], isAnswered('a'));
    expect(countConditions(rule)).toBe(16);
    expect(addGroup(rule, [], isAnswered('a'))).toBe(rule);
  });

  it('toggles All/Any at any level without touching siblings', () => {
    const rule = addGroup(flat, [], isAnswered('b'), 'any');
    const next = setMode(rule, [0], 'all');
    expect(getGroup(next, [0])?.mode).toBe('all');
    expect(next.mode).toBe('all');
    expect(setMode(next, [0], 'all')).toBe(next);
  });

  it('edits one condition by index', () => {
    const rule = addCondition(flat, [], isAnswered('b'));
    const next = setCondition(rule, [], 1, {
      questionId: 'b',
      operator: 'equals',
      value: 'x',
    });
    expect(next.conditions[1]).toEqual({
      questionId: 'b',
      operator: 'equals',
      value: 'x',
    });
    expect(next.conditions[0]).toEqual(isAnswered('a'));
    expect(setCondition(rule, [], 9, isAnswered('z'))).toBe(rule);
  });

  it('removing the last condition of a nested group removes the group; the root clears the rule', () => {
    const rule = addGroup(flat, [], isAnswered('b'));
    const afterGroupEmpty = removeCondition(rule, [0], 0);
    expect(afterGroupEmpty?.groups).toBeUndefined();
    expect(afterGroupEmpty?.conditions).toEqual([isAnswered('a')]);
    expect(removeCondition(flat, [], 0)).toBeUndefined();
  });

  it('a root with only child groups stays valid (BE-15: conditions or groups)', () => {
    const rule = addGroup(flat, [], isAnswered('a'));
    const rootOnlyGroups = removeCondition(rule, [], 0);
    expect(rootOnlyGroups?.conditions).toEqual([]);
    expect(rootOnlyGroups?.groups).toHaveLength(1);
    expect(validateFormDefinition(asQuestions(rootOnlyGroups!))).toEqual([]);
  });

  it('removes a nested group with all its descendants and never the root', () => {
    const rule = deep(4);
    expect(countConditions(removeGroup(rule, [0, 0])!)).toBe(2);
    expect(removeGroup(rule, [])).toBeUndefined();
    expect(removeGroup(rule, [5])).toBe(rule);
  });

  it('prunes empty groups bottom-up', () => {
    const tree: RuleGroup = {
      mode: 'all',
      conditions: [isAnswered('a')],
      groups: [
        {
          mode: 'any',
          conditions: [],
          groups: [{ mode: 'all', conditions: [] }],
        },
      ],
    };
    expect(pruneEmpty(tree)).toEqual({
      mode: 'all',
      conditions: [isAnswered('a')],
    });
    expect(pruneEmpty({ mode: 'all', conditions: [] })).toBeUndefined();
  });

  it('ungroup lifts a same-mode group into its parent, refuses a different mode', () => {
    const same: RuleGroup = {
      mode: 'all',
      conditions: [isAnswered('a')],
      groups: [{ mode: 'all', conditions: [isAnswered('b')] }],
    };
    expect(ungroup(same, [0])).toEqual({
      mode: 'all',
      conditions: [isAnswered('a'), isAnswered('b')],
    });
    const other = setMode(same, [0], 'any');
    expect(ungroup(other, [0])).toBe(other);
  });

  it('every tree the builder can produce passes the BE-15 definition validator (4+ levels)', () => {
    let rule = deep(5);
    rule = addCondition(rule, [0, 0, 0], {
      questionId: 'a',
      operator: 'equals',
      value: true,
    });
    expect(ruleDepth(rule)).toBe(5);
    expect(validateFormDefinition(asQuestions(rule))).toEqual([]);
  });

  it('summarizes nested rules in one sentence', () => {
    const rule: RuleGroup = {
      mode: 'all',
      conditions: [{ questionId: 'a', operator: 'equals', value: 'yes' }],
      groups: [{ mode: 'any', conditions: [isAnswered('b'), isAnswered('c')] }],
    };
    expect(
      summarizeRule(rule, {
        all: 'All of',
        any: 'Any of',
        question: (id) => id.toUpperCase(),
        operator: (op) => (op === 'isAnswered' ? 'has an answer' : op),
        value: (c) => ('value' in c ? `"${String(c.value)}"` : ''),
      }),
    ).toBe(
      'All of: A equals "yes"; (Any of: B has an answer; C has an answer)',
    );
  });
});

describe('derived option sets (FR-037 budget-derived)', () => {
  const sets = {
    low: ['low:eggs', 'low:bread'],
    medium: ['medium:eggs', 'medium:fish'],
    high: ['high:steak'],
  };
  it('unions choices in source order without duplicates', () => {
    expect(optionSetUnion(sets, ['high', 'low', 'medium'])).toEqual([
      'high:steak',
      'low:eggs',
      'low:bread',
      'medium:eggs',
      'medium:fish',
    ]);
    expect(optionSetUnion({ a: ['x'], b: ['x', 'y'] }, ['a', 'b'])).toEqual([
      'x',
      'y',
    ]);
  });

  it('applyOptionSets keeps choices equal to the union and preserves surviving labels', () => {
    const question = {
      id: 'foods',
      sectionId: 's',
      type: 'multiChoice' as const,
      required: false,
      label: { en: 'Foods', ar: '' },
      choices: ['low:eggs', 'old'],
      optionLabels: [
        { en: 'Eggs', ar: 'بيض' },
        { en: 'Old', ar: 'قديم' },
      ],
      derivedOptions: { sourceQuestionId: 'budget' },
    };
    const next = applyOptionSets(
      question,
      sets,
      ['low', 'medium', 'high'],
      () => ({
        en: '',
        ar: '',
      }),
    );
    expect(next.choices).toEqual([
      'low:eggs',
      'low:bread',
      'medium:eggs',
      'medium:fish',
      'high:steak',
    ]);
    expect(next.optionLabels?.[0]).toEqual({ en: 'Eggs', ar: 'بيض' });
    expect(next.optionLabels?.[1]).toEqual({ en: '', ar: '' });
    expect(next.derivedOptions).toEqual({
      sourceQuestionId: 'budget',
      optionSets: sets,
    });
    const definition: FormQuestion[] = [
      {
        id: 'budget',
        sectionId: 's',
        type: 'singleChoice',
        required: false,
        choices: ['low', 'medium', 'high'],
      },
      {
        id: 'foods',
        sectionId: 's',
        type: 'multiChoice',
        required: false,
        choices: [...next.choices!],
        derivedOptions: next.derivedOptions as never,
      },
    ];
    expect(validateFormDefinition(definition)).toEqual([]);
  });

  it('reports empty sets and over-large unions as inline hints', () => {
    expect(optionSetIssues({ low: ['a'] }, ['low', 'high'])).toEqual([
      { sourceValue: 'high', issue: 'empty_set' },
    ]);
    const big = {
      a: Array.from({ length: 30 }, (_, i) => `a${i}`),
      b: Array.from({ length: 30 }, (_, i) => `b${i}`),
    };
    expect(optionSetIssues(big, ['a', 'b'])).toContainEqual({
      sourceValue: '',
      issue: 'union_too_large',
    });
  });

  it('syncDerivedOptionSetsForSource prunes removed source answers and rekeys renamed answers (SOL-P11WR-03)', () => {
    const questions = [
      {
        id: 'budget',
        sectionId: 's',
        type: 'singleChoice' as const,
        required: true,
        label: { en: 'Budget', ar: 'الميزانية' },
        choices: ['low', 'high'],
        optionLabels: [
          { en: 'Low', ar: 'منخفض' },
          { en: 'High', ar: 'عالي' },
        ],
      },
      {
        id: 'foods',
        sectionId: 's',
        type: 'multiChoice' as const,
        required: false,
        label: { en: 'Foods', ar: 'الأكل' },
        choices: ['oats', 'fish', 'steak'],
        optionLabels: [
          { en: 'Oats', ar: 'شوفان' },
          { en: 'Fish', ar: 'سمك' },
          { en: 'Steak', ar: 'ستيك' },
        ],
        derivedOptions: {
          sourceQuestionId: 'budget',
          optionSets: { low: ['oats'], medium: ['fish'], high: ['steak'] },
        },
      },
    ];
    const pruned = syncDerivedOptionSetsForSource(questions, 'budget', () => ({
      en: '',
      ar: '',
    }));
    expect(pruned[1]?.derivedOptions?.optionSets).toEqual({
      low: ['oats'],
      high: ['steak'],
    });
    expect(pruned[1]?.choices).toEqual(['oats', 'steak']);
    expect(
      validateFormDefinition(
        pruned.map(({ optionLabels: _o, label: _l, ...rest }) => {
          void _o;
          void _l;
          return rest;
        }),
      ),
    ).toEqual([]);

    const renamedSource = [
      { ...pruned[0]!, choices: ['economy', 'high'] },
      pruned[1]!,
    ];
    const rekeyed = syncDerivedOptionSetsForSource(
      renamedSource,
      'budget',
      () => ({ en: '', ar: '' }),
      { from: 'low', to: 'economy' },
    );
    expect(rekeyed[1]?.derivedOptions?.optionSets).toEqual({
      economy: ['oats'],
      high: ['steak'],
    });
  });
});

import {
  humanizeKind,
  readPolicyTiming,
} from '../../lib/forms/sending-rules-view';

describe('sending-rules view helpers', () => {
  it('humanizes unknown kind tokens instead of hiding them', () => {
    expect(humanizeKind('weekly_checkin')).toBe('Weekly checkin');
    expect(humanizeKind('')).toBe('');
  });
  it('reads timing defaults and recurrence only for recurring policies', () => {
    const base = {
      formId: 'f',
      versionNumber: 1,
      audienceKind: 'new_clients' as const,
      specificClientIds: [],
      triggerKind: 'recurring' as const,
      timing: {
        recurrence_interval_days: 7,
        recurrence_starts_on: '2027-02-01',
      },
      stopConditions: {},
      configuredAt: '',
      updatedAt: '',
    };
    expect(readPolicyTiming(base)).toEqual({
      deadlineDays: 3,
      recurrence: { intervalDays: 7, startsOn: '2027-02-01' },
    });
    expect(
      readPolicyTiming({ ...base, triggerKind: 'manual' }).recurrence,
    ).toBeNull();
  });
});
