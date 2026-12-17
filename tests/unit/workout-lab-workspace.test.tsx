/** @vitest-environment happy-dom */
import { act, createElement } from 'react';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkoutDocumentV1 } from '../../lib/workout-planner/document';

const save = vi.hoisted(() => vi.fn());
const publish = vi.hoisted(() => vi.fn());
const searchExercises = vi.hoisted(() =>
  vi.fn(async () => ({
    status: 'ok' as const,
    data: [] as {
      label: string;
      value: string;
      reference: { source: 'global'; identity_id: string; version: number };
    }[],
  })),
);
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
}));
vi.mock('next/link', () => ({
  default: (props: Record<string, unknown> & { children?: React.ReactNode }) =>
    createElement('a', { href: props.href as string }, props.children),
}));
vi.mock('../../components/workout-planner/workout-lab-actions', () => ({
  saveWorkoutLabDraft: save,
  writeWorkoutLabTemplate: vi.fn(),
}));
vi.mock('../../app/(app)/plans/publish-actions', () => ({
  publishWorkoutPlanAction: publish,
}));
vi.mock('../../app/(app)/exercise-library/actions', () => ({
  searchWorkoutLabExercisesAction: searchExercises,
}));

import { WorkoutLabWorkspace } from '../../components/workout-planner/lab/WorkoutLabWorkspace';

let dom: JSDOM;
let root: { render: (node: React.ReactNode) => void; unmount: () => void };
let container: HTMLElement;
let globals: Map<string, PropertyDescriptor | undefined>;

beforeEach(async () => {
  dom = new JSDOM(
    '<!doctype html><html><body><div id="root"></div></body></html>',
    { url: 'http://localhost/' },
  );
  const current: Record<string, unknown> = {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    HTMLFormElement: dom.window.HTMLFormElement,
    HTMLInputElement: dom.window.HTMLInputElement,
    HTMLButtonElement: dom.window.HTMLButtonElement,
    HTMLTextAreaElement: dom.window.HTMLTextAreaElement,
    HTMLSelectElement: dom.window.HTMLSelectElement,
    SVGElement: dom.window.SVGElement,
    Element: dom.window.Element,
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    MutationObserver: dom.window.MutationObserver,
    DocumentFragment: dom.window.DocumentFragment,
    Text: dom.window.Text,
    Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent,
    FocusEvent: dom.window.FocusEvent,
    KeyboardEvent: dom.window.KeyboardEvent,
    MouseEvent: dom.window.MouseEvent,
    Node: dom.window.Node,
    navigator: dom.window.navigator,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  globals = new Map(
    Object.keys(current).map((k) => [
      k,
      Object.getOwnPropertyDescriptor(globalThis, k),
    ]),
  );
  for (const [k, v] of Object.entries(current))
    Object.defineProperty(globalThis, k, { configurable: true, value: v });
  class FakeResizeObserver {
    constructor(
      private cb: (entries: { contentRect: { width: number } }[]) => void,
    ) {}
    observe() {
      this.cb([{ contentRect: { width: 1280 } }]);
    }
    disconnect() {}
  }
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    value: FakeResizeObserver,
  });
  const { createRoot } = await import('react-dom/client');
  container = dom.window.document.getElementById('root') as HTMLElement;
  root = createRoot(container);
  save.mockReset();
  publish.mockReset();
  searchExercises.mockReset();
  searchExercises.mockResolvedValue({ status: 'ok', data: [] });
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [k, d] of globals ?? []) {
    if (d) Object.defineProperty(globalThis, k, d);
    else Reflect.deleteProperty(globalThis, k);
  }
  vi.useRealTimers();
});

const ref = {
  source: 'global' as const,
  identity_id: '11111111-1111-4111-8111-111111111111',
  version: 1,
};
const initial: WorkoutDocumentV1 = {
  schema_version: 1,
  days: [
    {
      id: '21111111-1111-4111-8111-111111111111',
      kind: 'session',
      title: 'Push',
      items: [
        {
          id: '31111111-1111-4111-8111-111111111111',
          exercise: ref,
          name: 'Bench press',
          reps: { value: 8 },
          alternatives: [],
          sets: [
            {
              id: '41111111-1111-4111-8111-111111111111',
              type: 'working',
              load: { mode: 'bodyweight' },
            },
          ],
        },
      ],
    },
  ],
};

async function mount() {
  await act(async () =>
    root.render(
      createElement(WorkoutLabWorkspace, {
        locale: 'en',
        workspaceId: '61111111-1111-4111-8111-111111111111',
        userId: 'u1',
        base: '/clients/c?tab=workout',
        plans: [
          {
            id: '51111111-1111-4111-8111-111111111111',
            createdLabel: 'Dec 4',
            published: false,
            version: 1,
          },
        ],
        selectedPlanId: '51111111-1111-4111-8111-111111111111',
        revisions: [],
        createAction: async () => {},
        workout: {
          initial,
          exercises: [
            { label: 'Back squat', value: 'sq', reference: ref },
            { label: 'Deadlift', value: 'dl', reference: ref },
          ],
          version: 1,
          published: 0,
        },
      }),
    ),
  );
}

const q = (sel: string) => container.querySelector(sel) as HTMLElement | null;
const click = (el: Element | null) =>
  act(async () => {
    el?.dispatchEvent(
      new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }),
    );
  });
function type(el: HTMLInputElement, value: string) {
  return act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      dom.window.HTMLInputElement.prototype,
      'value',
    )!.set!;
    setter.call(el, value);
    el.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

describe('WorkoutLabWorkspace', () => {
  it('renders the three resizable panels with the plan summary', async () => {
    await mount();
    expect(container.querySelectorAll('[role="separator"]').length).toBe(2);
    expect(q('[data-testid="plan-summary"]')?.textContent).toBe(
      '1 session · 1 exercise · 1 set',
    );
    expect(
      q('[data-testid="exercise-31111111-1111-4111-8111-111111111111"]'),
    ).not.toBeNull();
  });

  it('provides Exercise Lab focus mode and keeps alternatives and notes in compact header popovers', async () => {
    await mount();
    const row = q(
      '[data-testid="exercise-31111111-1111-4111-8111-111111111111"]',
    );
    expect(row?.querySelector('.wl-alts')).toBeNull();
    expect(row?.querySelector('.wl-ex-foot .wl-note-trigger')).toBeNull();
    expect(row?.querySelector('.wl-note-trigger-compact')).not.toBeNull();
    await click(q('[data-testid="workout-focus-mode"]'));
    expect(q('.lab-frame')?.hasAttribute('data-focus')).toBe(true);
    await click(q('[data-testid="workout-focus-mode"]'));
    expect(q('.lab-frame')?.hasAttribute('data-focus')).toBe(false);
  });

  it('adding a set updates the summary and autosaves the validated document', async () => {
    vi.useFakeTimers();
    save.mockResolvedValue({
      status: 'ok',
      receipt: { draftVersion: 2 },
    });
    await mount();
    await click(
      q('[data-testid="add-set-31111111-1111-4111-8111-111111111111"]'),
    );
    expect(q('[data-testid="plan-summary"]')?.textContent).toContain('2 sets');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    expect(save).toHaveBeenCalledTimes(1);
    const call = save.mock.calls[0]![0];
    expect(call.expectedDraftVersion).toBe(1);
    expect(call.intent).toBe('autosave');
    expect(call.content.document.days[0].items[0].sets).toHaveLength(2);
  });

  it('adds an exercise from the library search', async () => {
    await mount();
    searchExercises.mockResolvedValue({
      status: 'ok',
      data: [{ label: 'Deadlift', value: 'dl', reference: ref }],
    });
    await click(q('[data-testid="add-exercise-toggle"]'));
    const search = q('[data-testid="exercise-search"]') as HTMLInputElement;
    await type(search, 'dead');
    await act(
      async () => new Promise((resolve) => window.setTimeout(resolve, 220)),
    );
    const buttons = [...container.querySelectorAll('.wl-result')];
    expect(buttons).toHaveLength(1);
    await click(buttons[0]!);
    expect(q('[data-testid="plan-summary"]')?.textContent).toContain(
      '2 exercises',
    );
  });

  it('keeps invalid reps out of the document, shows the error and blocks publish', async () => {
    await mount();
    const reps = q(
      '[data-testid="reps-value-31111111-1111-4111-8111-111111111111"]',
    ) as HTMLInputElement;
    await type(reps, '0');
    expect(reps.getAttribute('aria-invalid')).toBe('true');
    expect(container.textContent).toContain('Reps must be whole numbers');
    expect(container.textContent).toContain('Fix invalid values before saving');
    await type(reps, '10');
    expect(reps.getAttribute('aria-invalid')).toBeNull();
  });

  it('requires C34 AlertConfirm before removing a single set or alternative (AR-1 / P07-S04)', async () => {
    const docWithAlt: WorkoutDocumentV1 = {
      schema_version: 1,
      days: [
        {
          id: '21111111-1111-4111-8111-111111111111',
          kind: 'session',
          title: 'Push',
          items: [
            {
              id: '31111111-1111-4111-8111-111111111111',
              exercise: ref,
              name: 'Bench press',
              description: 'Controlled tempo with coach-reviewed form.',
              reps: { value: 8 },
              alternatives: [
                {
                  source: 'global',
                  identity_id: '91111111-1111-4111-8111-111111111111',
                  version: 1,
                },
              ],
              sets: [
                {
                  id: '41111111-1111-4111-8111-111111111111',
                  type: 'working',
                  load: { mode: 'bodyweight' },
                },
              ],
            },
          ],
        },
      ],
    };
    await act(async () =>
      root.render(
        createElement(WorkoutLabWorkspace, {
          locale: 'en',
          workspaceId: '61111111-1111-4111-8111-111111111111',
          userId: 'u1',
          base: '/clients/c?tab=workout',
          plans: [
            {
              id: '51111111-1111-4111-8111-111111111111',
              createdLabel: 'Dec 4',
              published: false,
              version: 1,
            },
          ],
          selectedPlanId: '51111111-1111-4111-8111-111111111111',
          revisions: [],
          createAction: async () => {},
          workout: {
            initial: docWithAlt,
            exercises: [{ label: 'Back squat', value: 'sq', reference: ref }],
            version: 1,
            published: 0,
          },
        }),
      ),
    );
    // P07-S05: saved snapshot description rendered
    expect(
      q('[data-testid="exercise-desc-31111111-1111-4111-8111-111111111111"]')
        ?.textContent,
    ).toContain('Controlled tempo with coach-reviewed form.');

    // AR-4: shared reps displayed in the set row
    expect(
      q('[data-testid="set-41111111-1111-4111-8111-111111111111"] .wl-set-reps')
        ?.textContent,
    ).toContain('8');

    // AR-1: remove set opens alertdialog; Cancel preserves set
    const removeSetBtn = container.querySelector(
      '[aria-label="Remove set 1"]',
    ) as HTMLElement;
    expect(removeSetBtn).not.toBeNull();
    await click(removeSetBtn);
    const dialog1 = dom.window.document.querySelector(
      '[data-testid="confirm-dialog"]',
    );
    expect(dialog1).not.toBeNull();
    expect(
      q('[data-testid="set-41111111-1111-4111-8111-111111111111"]'),
    ).not.toBeNull();
    await click(
      dom.window.document.querySelector('[data-testid="dialog-cancel"]'),
    );
    expect(
      q('[data-testid="set-41111111-1111-4111-8111-111111111111"]'),
    ).not.toBeNull();

    // Confirm removes the set
    await click(removeSetBtn);
    await click(
      dom.window.document.querySelector('[data-testid="dialog-confirm"]'),
    );
    expect(
      q('[data-testid="set-41111111-1111-4111-8111-111111111111"]'),
    ).toBeNull();

    // AR-1: alternatives are managed from the compact card action; removal confirms.
    await click(q('[aria-label="Add alternatives"]'));
    const removeAltBtn = container.querySelector(
      '[aria-label="Remove alternative 1"]',
    ) as HTMLElement;
    expect(removeAltBtn).not.toBeNull();
    await click(removeAltBtn);
    const dialog3 = dom.window.document.querySelector(
      '[data-testid="confirm-dialog"]',
    );
    expect(dialog3).not.toBeNull();
    await click(
      dom.window.document.querySelector('[data-testid="dialog-confirm"]'),
    );
    expect(container.querySelector('.wl-alts')).toBeNull();
  });

  it('navigates across days to focus the first invalid field and prunes errors when an invalid day is deleted (P07-S03)', async () => {
    const twoDays: WorkoutDocumentV1 = {
      schema_version: 1,
      days: [
        initial.days[0]!,
        {
          id: '22222222-2222-4222-8222-222222222222',
          kind: 'session',
          title: 'Pull',
          items: [],
        },
      ],
    };
    await act(async () =>
      root.render(
        createElement(WorkoutLabWorkspace, {
          locale: 'en',
          workspaceId: '61111111-1111-4111-8111-111111111111',
          userId: 'u1',
          base: '/clients/c?tab=workout',
          plans: [
            {
              id: '51111111-1111-4111-8111-111111111111',
              createdLabel: 'Dec 4',
              published: false,
              version: 1,
            },
          ],
          selectedPlanId: '51111111-1111-4111-8111-111111111111',
          revisions: [],
          createAction: async () => {},
          workout: {
            initial: twoDays,
            exercises: [{ label: 'Back squat', value: 'sq', reference: ref }],
            version: 1,
            published: 0,
          },
        }),
      ),
    );
    const restInput = q(
      '[data-testid="rest-31111111-1111-4111-8111-111111111111"]',
    ) as HTMLInputElement;
    await type(restInput, '100');
    expect(restInput.getAttribute('aria-invalid')).toBe('true');

    // Switch to Day 2
    await click(
      q(
        '[data-testid="day-22222222-2222-4222-8222-222222222222"] .wl-day-main',
      ),
    );
    expect(
      q('[data-testid="rest-31111111-1111-4111-8111-111111111111"]'),
    ).toBeNull();
    // Day 1 row is marked invalid
    expect(
      q(
        '[data-testid="day-21111111-1111-4111-8111-111111111111"]',
      )?.getAttribute('data-invalid'),
    ).toBe('true');

    // Clicking toolbar Fix errors jumps back to Day 1 and focuses the invalid input
    const fixBtn = container.querySelector(
      '[aria-label="Fix errors"]',
    ) as HTMLElement;
    await click(fixBtn);
    const jumpedRest = q(
      '[data-testid="rest-31111111-1111-4111-8111-111111111111"]',
    ) as HTMLInputElement;
    expect(jumpedRest).not.toBeNull();
    expect(dom.window.document.activeElement).toBe(jumpedRest);

    // Deleting Day 1 clears the invalid state
    const removeDayBtn = container.querySelector(
      '[aria-label="Remove Push"]',
    ) as HTMLElement;
    expect(removeDayBtn).not.toBeNull();
    await click(removeDayBtn);
    await click(
      dom.window.document.querySelector('[data-testid="dialog-confirm"]'),
    );
    expect(container.textContent).not.toContain(
      'Fix invalid values before saving',
    );
  });

  it('uses Arabic pluralization for search scope and localized sortable handle role description (P07-S08)', async () => {
    const fiveExercises = Array.from({ length: 5 }, (_, i) => ({
      label: `تمرين ${i + 1}`,
      value: `ex-${i + 1}`,
      reference: ref,
    }));
    await act(async () =>
      root.render(
        createElement(WorkoutLabWorkspace, {
          locale: 'ar',
          workspaceId: '61111111-1111-4111-8111-111111111111',
          userId: 'u1',
          base: '/clients/c?tab=workout',
          plans: [
            {
              id: '51111111-1111-4111-8111-111111111111',
              createdLabel: '4 ديسمبر',
              published: false,
              version: 1,
            },
          ],
          selectedPlanId: '51111111-1111-4111-8111-111111111111',
          revisions: [],
          createAction: async () => {},
          workout: {
            initial,
            exercises: fiveExercises,
            version: 1,
            published: 0,
          },
        }),
      ),
    );
    const handle = container.querySelector('.wl-handle');
    expect(handle?.getAttribute('aria-roledescription')).toBe(
      'مقبض إعادة الترتيب',
    );
    await click(q('[data-testid="add-exercise-toggle"]'));
    expect(container.textContent).toContain('بتدوّر في 5 تمارين من المكتبة');
  });
});
