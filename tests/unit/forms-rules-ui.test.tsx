// @vitest-environment jsdom

import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
const mockRouter = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => mockRouter }));
import { StudioDelivery } from '../../components/tp/forms-studio/StudioDelivery';
import type { CheckinConfigurationResult } from '../../lib/progress-coaching/checkins/configuration-types';
import { RuleGroupBuilder } from '../../components/tp/forms-studio/RuleGroupBuilder';
import { DerivedOptionSetsEditor } from '../../components/tp/forms-studio/DerivedOptionSetsEditor';
import { TagInput } from '../../components/ui/TagInput';
import type {
  FormsSendingPolicy,
  FormsSendingRulesResult,
} from '../../lib/forms/sending-rules-reader';
import type {
  StaffFormDraft,
  StaffFormQuestion,
} from '../../lib/forms/staff-contracts';
import type { RuleGroup } from '../../lib/forms/rule-tree';
import { getMessages } from '../../lib/i18n';

const m = getMessages('en');
const ar = getMessages('ar');

const form = (id: string, en: string): StaffFormDraft => ({
  id,
  title: { en, ar: `${en} ع` },
  sections: [{ id: 's', title: { en: 'S', ar: '' } }],
  questions: [],
  deadlineDays: 3,
  status: 'published',
  revision: 1,
});

const policy = (
  over: Partial<FormsSendingPolicy> = {},
): FormsSendingPolicy => ({
  formId: 'f1',
  versionNumber: 2,
  audienceKind: 'all_active_clients',
  specificClientIds: [],
  triggerKind: 'manual',
  timing: { client_deadline_days: 5 },
  stopConditions: { frozen: true, inactive: true },
  configuredAt: '2027-01-08T10:00:00Z',
  updatedAt: '2027-01-09T10:00:00Z',
  ...over,
});

const ok = (
  policies: FormsSendingPolicy[],
  approvedClients: { id: string; name: string }[] = [],
  schedulerActive = true,
): FormsSendingRulesResult => ({
  status: 'ok',
  rules: { policies, approvedClients, schedulerActive },
});

describe('P11W-R rules UI (jsdom)', () => {
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    window.matchMedia ??= ((q: string) => ({
      matches: false,
      media: q,
      addEventListener() {},
      removeEventListener() {},
    })) as unknown as typeof window.matchMedia;
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    Element.prototype.scrollIntoView ??= () => {};
    HTMLDialogElement.prototype.showModal ??= function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function () {
      this.open = false;
    };
  });
  afterEach(async () => {
    await act(async () => root?.unmount());
    container?.remove();
    root = undefined;
    container = undefined;
  });
  async function render(node: React.ReactElement) {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root!.render(node));
    await act(async () => {});
  }
  const text = () => container?.textContent ?? '';
  const click = async (el: Element | null | undefined) => {
    expect(el).toBeTruthy();
    await act(async () => (el as HTMLElement).click());
  };

  const noWeekly: CheckinConfigurationResult = {
    status: 'ok',
    current: null,
    forms: [],
  };
  const sending = (
    policies: FormsSendingRulesResult | undefined,
    {
      locale = 'en' as 'en' | 'ar',
      forms = [form('f1', 'Onboarding'), form('f2', 'Weekly check-in')],
      refresh = vi.fn(async () => {}),
    } = {},
  ) =>
    createElement(StudioDelivery, {
      locale,
      forms,
      defaultId: null,
      policies,
      weekly: noWeekly,
      workspaceId: 'w1',
      actions: {},
      refresh,
    });
  const rulesShown = () =>
    Array.from(container!.querySelectorAll('article.fs-block')).filter((a) =>
      /days? to answer/.test(a.textContent ?? ''),
    );
  const retryButton = () =>
    Array.from(container!.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === m['states.retry'],
    );

  describe('Sending rules in the shared studio (FR-042 read seam)', () => {
    it('shows a status while loading, never an empty claim', async () => {
      await render(sending(undefined));
      expect(
        container?.querySelector('[role="status"]')?.textContent,
      ).toContain('Loading delivery rules');
      expect(text()).not.toContain('No delivery rule.');
    });

    it('populated: persisted values, form titles and scheduler status', async () => {
      await render(
        sending(
          ok([
            policy(),
            policy({
              formId: 'f2',
              versionNumber: 1,
              audienceKind: 'new_clients',
              triggerKind: 'recurring',
              timing: {
                client_deadline_days: 1,
                recurrence_interval_days: 7,
                recurrence_starts_on: '2027-02-01',
              },
            }),
          ]),
        ),
      );
      expect(text()).toContain('Onboarding');
      expect(text()).toContain('Weekly check-in');
      expect(text()).toContain('All active clients');
      expect(text()).toContain('Manually');
      expect(text()).toContain('5 days to answer');
      expect(text()).toContain('1 day to answer');
      expect(text()).toContain('Every 7 days, starting');
      expect(text()).toContain(m['s93.fr.stopsValue']);
      expect(text()).toContain('Automatic sending is on');
      expect(rulesShown()).toHaveLength(2);
      // No write seam wired: nothing can be edited or activated.
      expect(container?.querySelector('input,select,textarea')).toBeNull();
      expect(container?.querySelectorAll('button:not(:disabled)')).toHaveLength(
        0,
      );
    });

    it('scheduler inactive is reported without any activate control', async () => {
      await render(sending(ok([policy()], [], false)));
      expect(text()).toContain('Automatic sending is off');
      expect(text()).toContain('Saved rules are not sending automatically.');
      expect(container?.querySelectorAll('button:not(:disabled)')).toHaveLength(
        0,
      );
    });

    it('resolves specific clients by approved name, never inventing unknown ones, and collapses long lists', async () => {
      const ids = Array.from({ length: 12 }, (_, i) => `c${i}`);
      await render(
        sending(
          ok(
            [
              policy({
                audienceKind: 'specific_clients',
                specificClientIds: [...ids, 'ghost'],
              }),
            ],
            ids.map((id, i) => ({ id, name: `Client ${i}` })),
          ),
        ),
      );
      expect(text()).toContain('Specific clients');
      expect(
        container?.querySelector('[data-rule-clients]')?.textContent,
      ).toContain('Client 0');
      expect(text()).toContain(m['s93.fr.unknownClient']);
      expect(
        container?.querySelector('details summary')?.textContent,
      ).toContain('Show 8 more clients');
    });

    it('worst case: many forms and a rule whose form is missing from the list', async () => {
      const forms = Array.from({ length: 25 }, (_, i) =>
        form(`f${i}`, `Form number ${i}`),
      );
      await render(
        sending(
          ok([
            ...forms.map((f) => policy({ formId: f.id })),
            policy({ formId: 'abcdef12-0000' }),
          ]),
          { forms },
        ),
      );
      expect(rulesShown()).toHaveLength(26);
      expect(
        container?.querySelector('[data-orphan-rule]')?.textContent,
      ).toContain('Form abcdef12');
    });

    it('empty: says there is no rule for each form', async () => {
      await render(sending(ok([])));
      expect(text()).toContain('No delivery rule.');
      expect(rulesShown()).toHaveLength(0);
    });

    it.each(['not_found', 'unavailable'] as const)(
      '%s: shows no rule data and offers retry',
      async (status) => {
        const refresh = vi.fn(async () => {});
        await render(sending({ status }, { refresh }));
        expect(
          container?.querySelector('[role="alert"]')?.textContent,
        ).toContain('Delivery rules are unavailable.');
        expect(rulesShown()).toHaveLength(0);
        await click(retryButton());
        expect(refresh).toHaveBeenCalledTimes(1);
      },
    );

    it('Arabic: Egyptian copy, Western digits', async () => {
      await render(sending(ok([policy()]), { locale: 'ar' }));
      expect(text()).toContain('كل العملاء النشطين');
      expect(text()).toContain('5 أيام للإجابة');
      expect(text()).not.toMatch(/[٠-٩]/);
    });
  });

  describe('RuleGroupBuilder (FR-037 nested groups)', () => {
    const questions: StaffFormQuestion[] = [
      {
        id: 'a',
        sectionId: 's',
        type: 'boolean',
        required: false,
        label: { en: 'Takes medication?', ar: 'بتاخد أدوية؟' },
      },
      {
        id: 'b',
        sectionId: 's',
        type: 'singleChoice',
        required: false,
        label: { en: 'Budget', ar: 'الميزانية' },
        choices: ['low', 'high'],
        optionLabels: [
          { en: 'Low', ar: 'قليلة' },
          { en: 'High', ar: 'عالية' },
        ],
      },
      {
        id: 'target',
        sectionId: 's',
        type: 'shortText',
        required: false,
        label: { en: 'Details', ar: 'تفاصيل' },
      },
    ];
    const draft: StaffFormDraft = {
      ...form('f', 'F'),
      status: 'draft',
      questions,
    };
    const target = questions[2]!;
    const candidates = questions.slice(0, 2);
    let latest: RuleGroup | undefined;

    function Harness({
      initial,
      locale = 'en' as const,
    }: {
      initial: RuleGroup;
      locale?: 'en' | 'ar';
    }) {
      const [rule, setRule] = useState<RuleGroup | undefined>(initial);
      latest = rule;
      if (!rule) return createElement('p', { 'data-cleared': true }, 'cleared');
      return createElement(RuleGroupBuilder, {
        locale,
        form: draft,
        question: target,
        rule,
        candidates,
        onChange: setRule,
      });
    }
    const flat: RuleGroup = {
      mode: 'all',
      conditions: [{ questionId: 'a', operator: 'equals', value: true }],
    };
    const byText = (label: string) =>
      Array.from(
        container!.querySelectorAll<HTMLButtonElement>('button'),
      ).filter((b) => b.textContent?.includes(label));

    it('renders a legacy flat rule unchanged with its plain-words summary and count', async () => {
      await render(createElement(Harness, { initial: flat }));
      expect(
        container?.querySelector('[data-testid="rule-summary"]')?.textContent,
      ).toBe('All of: Takes medication? equals Yes');
      expect(text()).toContain('1 of 16 conditions');
      expect(latest).toEqual(flat);
    });

    it('adds a condition and a nested group; nests four levels deep', async () => {
      await render(createElement(Harness, { initial: flat }));
      await click(byText(m['s93.fr.addCondition'])[0]);
      expect(latest?.conditions).toHaveLength(2);
      await click(byText(m['s93.fr.addGroup'])[0]);
      expect(latest?.groups).toHaveLength(1);
      // opposite mode for the new group
      expect(latest?.groups?.[0]?.mode).toBe('any');
      for (let level = 0; level < 3; level += 1) {
        const add = container!.querySelectorAll('[data-rule-add-group]');
        await click(add[0]);
      }
      const depth = (g: RuleGroup | undefined): number =>
        g ? 1 + Math.max(0, ...(g.groups ?? []).map(depth)) : 0;
      expect(depth(latest)).toBe(5);
      expect(
        container?.querySelectorAll('[role="group"][data-depth]').length,
      ).toBe(5);
      expect(text()).toContain('Nesting depth 5');
      expect(text()).toContain('6 of 16 conditions');
    });

    it('toggles All / Any on a group via the C35 radiogroup', async () => {
      await render(createElement(Harness, { initial: flat }));
      const anyRadio = Array.from(
        container!.querySelectorAll('[role="radio"]'),
      ).find((t) => t.textContent === m['s93.fr.modeAny']);
      await click(anyRadio);
      expect(latest?.mode).toBe('any');
      expect(
        container?.querySelector('[role="radio"][aria-checked="true"]')
          ?.textContent,
      ).toBe(m['s93.fr.modeAny']);
    });

    it('removing the only condition clears the rule (question always shows) and announces it', async () => {
      await render(createElement(Harness, { initial: flat }));
      await click(
        container!.querySelector(
          `button[aria-label="${m['forms.staffRemoveCondition']}"]`,
        ),
      );
      expect(latest).toBeUndefined();
      expect(container?.querySelector('[data-cleared]')).not.toBeNull();
    });

    it('removing a group with several conditions asks for confirmation first; keeping it changes nothing', async () => {
      const nested: RuleGroup = {
        ...flat,
        groups: [
          {
            mode: 'any',
            conditions: [
              { questionId: 'a', operator: 'isAnswered' },
              { questionId: 'b', operator: 'isAnswered' },
            ],
          },
        ],
      };
      await render(createElement(Harness, { initial: nested }));
      await click(
        container!.querySelector(
          `button[aria-label="${m['s93.fr.removeGroup']}"]`,
        ),
      );
      const dialog =
        container!.querySelector('dialog') ?? document.querySelector('dialog');
      expect(dialog?.textContent).toContain(m['s93.fr.removeGroupTitle']);
      expect(dialog?.textContent).toContain('2 conditions');
      expect(latest?.groups).toHaveLength(1);
      await click(
        Array.from(dialog!.querySelectorAll('button')).find(
          (b) => b.textContent === m['s93.fr.removeGroupConfirm'],
        ),
      );
      expect(latest?.groups).toBeUndefined();
      expect(latest?.conditions).toHaveLength(1);
    });

    it('a single-condition group is removed without a dialog', async () => {
      const nested: RuleGroup = {
        ...flat,
        groups: [
          {
            mode: 'any',
            conditions: [{ questionId: 'b', operator: 'isAnswered' }],
          },
        ],
      };
      await render(createElement(Harness, { initial: nested }));
      await click(
        container!.querySelector(
          `button[aria-label="${m['s93.fr.removeGroup']}"]`,
        ),
      );
      expect(latest?.groups).toBeUndefined();
    });

    it('stops at the 16-condition bound: add buttons disable and the limit is explained', async () => {
      const full: RuleGroup = {
        mode: 'all',
        conditions: Array.from({ length: 16 }, () => ({
          questionId: 'a',
          operator: 'isAnswered' as const,
        })),
      };
      await render(createElement(Harness, { initial: full }));
      expect(byText(m['s93.fr.addCondition'])[0]!.disabled).toBe(true);
      expect(byText(m['s93.fr.addGroup'])[0]!.disabled).toBe(true);
      expect(text()).toContain('16 condition limit');
    });

    it('Arabic with long labels keeps Western digits', async () => {
      await render(createElement(Harness, { initial: flat, locale: 'ar' }));
      expect(text()).toContain(ar['s93.fr.modeAll']);
      expect(text()).not.toMatch(/[٠-٩]/);
      expect(
        container?.querySelector('[role="group"]')?.getAttribute('aria-label'),
      ).toBe(ar['s93.fr.showWhen']);
    });
  });

  describe('TagInput (C57)', () => {
    function Tags({
      max = 3,
      initial = ['a'],
    }: {
      max?: number;
      initial?: string[];
    }) {
      const [value, setValue] = useState<string[]>(initial);
      return createElement(
        'div',
        null,
        createElement(TagInput, {
          value,
          onChange: setValue,
          max,
          ariaLabel: 'tags',
        }),
        createElement('output', null, value.join('|')),
      );
    }
    const type = async (
      input: HTMLInputElement,
      value: string,
      key = 'Enter',
    ) => {
      await act(async () => {
        const set = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          'value',
        )!.set!;
        set.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => {
        input.dispatchEvent(
          new KeyboardEvent('keydown', {
            key,
            bubbles: true,
            cancelable: true,
          }),
        );
      });
    };
    it('Enter adds, duplicates (exact) are refused, the max is enforced, Backspace twice removes', async () => {
      await render(createElement(Tags));
      const input = container!.querySelector('input')!;
      await type(input, 'b');
      expect(container?.querySelector('output')?.textContent).toBe('a|b');
      await type(input, 'b');
      expect(container?.querySelector('output')?.textContent).toBe('a|b');
      await type(input, 'B');
      expect(container?.querySelector('output')?.textContent).toBe('a|b|B');
      await type(input, 'c');
      expect(container?.querySelector('output')?.textContent).toBe('a|b|B');
      expect(container?.textContent).toContain('3 / 3');
      await type(input, '', 'Backspace');
      await type(input, '', 'Backspace');
      expect(container?.querySelector('output')?.textContent).toBe('a|b');
      expect(
        container?.querySelector('[role="status"]')?.textContent,
      ).toContain('removed');
    });
  });

  describe('DerivedOptionSetsEditor (budget-derived option sets)', () => {
    const budget: StaffFormQuestion = {
      id: 'N08',
      sectionId: 's',
      type: 'singleChoice',
      required: false,
      label: { en: 'Budget', ar: 'الميزانية' },
      choices: ['low', 'high'],
      optionLabels: [
        { en: 'Low', ar: 'قليلة' },
        { en: 'High', ar: 'عالية' },
      ],
    };
    const foods: StaffFormQuestion = {
      id: 'N08.foods',
      sectionId: 's',
      type: 'multiChoice',
      required: false,
      label: { en: 'Foods', ar: 'أكل' },
      choices: ['eggs', 'steak'],
      optionLabels: [
        { en: 'Eggs', ar: 'بيض' },
        { en: 'Steak', ar: 'ستيك' },
      ],
    };
    let latest: StaffFormQuestion = foods;
    function Harness() {
      const [q, setQ] = useState<StaffFormQuestion>(foods);
      latest = q;
      const f: StaffFormDraft = {
        ...form('f', 'F'),
        status: 'draft',
        questions: [budget, q],
      };
      return createElement(DerivedOptionSetsEditor, {
        locale: 'en',
        form: f,
        question: q,
        onChange: setQ,
      });
    }
    it('enabling seeds one valid set per source answer, then editing a set rebuilds choices as the union', async () => {
      await render(createElement(Harness));
      expect(container?.querySelector('[data-option-set]')).toBeNull();
      await click(container!.querySelector('[role="group"]'));
      expect(latest.derivedOptions?.sourceQuestionId).toBe('N08');
      expect(latest.derivedOptions?.optionSets).toEqual({
        low: ['eggs', 'steak'],
        high: ['eggs', 'steak'],
      });
      expect(container?.querySelectorAll('[data-option-set]')).toHaveLength(2);
      // client preview for the low answer
      expect(
        container?.querySelector('[data-option-set="low"]')?.textContent,
      ).toContain('Eggs, Steak');
      const input = container!.querySelector<HTMLInputElement>(
        '[data-option-set="high"] input',
      )!;
      await act(async () => {
        const set = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          'value',
        )!.set!;
        set.call(input, 'ribeye');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => {
        input.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            bubbles: true,
            cancelable: true,
          }),
        );
      });
      expect(latest.derivedOptions?.optionSets?.high).toEqual([
        'eggs',
        'steak',
        'ribeye',
      ]);
      expect(latest.choices).toEqual(['eggs', 'steak', 'ribeye']);
      expect(latest.optionLabels?.[2]).toEqual({ en: '', ar: '' });
      expect(latest.optionLabels?.[0]).toEqual({ en: 'Eggs', ar: 'بيض' });
    });
    it('turning it off asks for confirmation, then removes the dependency and keeps choices (SOL-P11WR-03)', async () => {
      await render(createElement(Harness));
      await click(container!.querySelector('[role="group"]'));
      await click(container!.querySelector('[role="group"]'));
      // Confirmation dialog prevents accidental branch loss
      expect(latest.derivedOptions).toBeDefined();
      const confirmBtn = Array.from(
        container!.querySelectorAll('dialog button'),
      ).find((b) => b.textContent === m['s93.fr.derivedDisableConfirm']);
      await click(confirmBtn);
      expect(latest.derivedOptions).toBeUndefined();
      expect(latest.choices).toEqual(['eggs', 'steak']);
    });

    it('includes derivedChoice questions as legal derived sources (SOL-P11WR-02)', async () => {
      const derivedSrc: StaffFormQuestion = {
        id: 'Q_DERIVED',
        sectionId: 's',
        type: 'derivedChoice',
        label: { en: 'Derived tier', ar: 'مستوى مشتق' },
        required: true,
        choices: ['basic', 'pro'],
        optionLabels: [
          { en: 'Basic', ar: 'أساسي' },
          { en: 'Pro', ar: 'احترافي' },
        ],
      };
      const target: StaffFormQuestion = {
        id: 'Q_TARGET',
        sectionId: 's',
        type: 'multiChoice',
        label: { en: 'Meals', ar: 'الوجبات' },
        required: false,
        choices: ['oats'],
        optionLabels: [{ en: 'Oats', ar: 'شوفان' }],
        derivedOptions: {
          sourceQuestionId: 'Q_DERIVED',
          optionSets: { basic: ['oats'] },
        },
      };
      const f: StaffFormDraft = {
        ...form('f-derived', 'Derived test'),
        status: 'draft',
        questions: [derivedSrc, target],
      };
      await render(
        createElement(DerivedOptionSetsEditor, {
          locale: 'en',
          form: f,
          question: target,
          onChange: vi.fn(),
        }),
      );
      expect(
        container?.querySelector('[data-option-set="basic"]'),
      ).not.toBeNull();
      expect(
        container?.querySelector('[data-option-set="pro"]'),
      ).not.toBeNull();
    });
  });

  describe('S93 Neon fixes (weekly_checkin AR, RTL TagInput arrows)', () => {
    it('renders weekly_checkin in Arabic with zero English leakage (SOL-P11WR-01)', async () => {
      await render(
        sending(
          ok([
            policy({
              formId: 'f-wk',
              triggerKind:
                'weekly_checkin' as unknown as FormsSendingPolicy['triggerKind'],
            }),
          ]),
          { locale: 'ar', forms: [form('f-wk', 'Weekly')] },
        ),
      );
      expect(text()).toContain(ar['s93.fr.trigger.weekly_checkin']);
      expect(text()).not.toContain('Weekly checkin');
    });

    it('mirrors TagInput ArrowRight/ArrowLeft in RTL (SOL-P11WR-06)', async () => {
      await render(
        createElement(TagInput, {
          dir: 'rtl',
          defaultValue: ['a', 'b'],
          ariaLabel: 'Tags',
        }),
      );
      const input = container!.querySelector('input')!;
      await act(async () => {
        input.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'ArrowRight',
            bubbles: true,
            cancelable: true,
          }),
        );
      });
      expect(
        container?.querySelector('[role="status"]')?.textContent,
      ).toContain('b selected');
      await act(async () => {
        input.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'ArrowLeft',
            bubbles: true,
            cancelable: true,
          }),
        );
      });
      // Disarmed: pressing Backspace should arm 'b' again rather than delete it
      await act(async () => {
        input.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Backspace',
            bubbles: true,
            cancelable: true,
          }),
        );
      });
      expect(container?.querySelectorAll('[role="listitem"]')).toHaveLength(2);
    });
  });
});
