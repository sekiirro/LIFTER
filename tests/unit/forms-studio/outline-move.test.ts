// @vitest-environment jsdom
// M7 outline (search, missing filter, cross-section moves, announcements) and M9/M10 helpers.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { dropQuestion, stepQuestion } from '../../../lib/forms/builder-model';
import {
  formIssues,
  publishReadiness,
} from '../../../lib/trainer-portal/forms-readiness';
import {
  $,
  click,
  draft,
  fakeAdapter,
  installDom,
  key,
  openForm,
  render,
  selectTab,
  snapshotOf,
  type,
  unmount,
} from './harness';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const order = (form: typeof draft) =>
  form.questions.map((q) => `${q.sectionId}:${q.id}`);
const rows = () =>
  Array.from(document.querySelectorAll('[data-outline]'), (el) =>
    el.getAttribute('data-outline'),
  );

describe('question moves', () => {
  it('drops a question into another section', () => {
    expect(order(dropQuestion(draft, 'q1', 's2', 0))).toEqual([
      's1:q2',
      's2:q1',
      's2:q3',
    ]);
  });
  it('is a no-op for itself or a full section', () => {
    expect(dropQuestion(draft, 'q1', 's1', 0)).toBe(draft);
    const full = {
      ...draft,
      questions: [
        draft.questions[0]!,
        ...Array.from({ length: 20 }, (_, i) => ({
          ...draft.questions[2]!,
          id: `x${i}`,
        })),
      ],
    };
    expect(dropQuestion(full, 'q1', 's2', 0)).toBe(full);
  });
  it('steps across section edges and stops at the ends', () => {
    expect(order(stepQuestion(draft, 'q2', 1))).toEqual([
      's1:q1',
      's2:q2',
      's2:q3',
    ]);
    expect(order(stepQuestion(draft, 'q3', -1))).toEqual([
      's1:q1',
      's1:q2',
      's1:q3',
    ]);
    expect(stepQuestion(draft, 'q1', -1)).toBe(draft);
    expect(stepQuestion(draft, 'q3', 1)).toBe(draft);
  });
  it('reports condition cycles as issues that block publishing', () => {
    const cyclic = {
      ...draft,
      questions: draft.questions.map((q) =>
        q.id === 'q1'
          ? {
              ...q,
              when: {
                mode: 'all' as const,
                conditions: [
                  { questionId: 'q2', operator: 'isAnswered' as const },
                ],
              },
            }
          : q,
      ),
    };
    expect(formIssues(cyclic).map((i) => i.code)).toContain('condition_cycle');
    expect(publishReadiness(cyclic).ready).toBe(false);
  });
});

describe('forms studio outline', () => {
  beforeAll(installDom);
  afterEach(unmount);

  async function openOutline() {
    await render(fakeAdapter(snapshotOf([draft])));
    await openForm('f-draft');
    await selectTab('Outline');
  }

  it('searches and filters to questions missing text', async () => {
    await openOutline();
    await type(
      $<HTMLInputElement>('.tfs-outline input[type="search"]')!,
      'brea',
    );
    expect(rows()).toEqual(['q3']);
    await type($<HTMLInputElement>('.tfs-outline input[type="search"]')!, '');
    await click($('.tfs-outline input[type="checkbox"]'));
    expect(rows()).toEqual(['q2']);
  });

  it('moves with Alt+arrows across sections and announces it', async () => {
    await openOutline();
    await key($('[data-outline="q2"]')!, 'ArrowDown', { altKey: true });
    expect(
      Array.from($('.tfs-outline-list')!.querySelectorAll('section'), (s) =>
        Array.from(s.querySelectorAll('[data-outline]'), (el) =>
          el.getAttribute('data-outline'),
        ),
      ),
    ).toEqual([['q1'], ['q2', 'q3']]);
    expect($('.tfs-sr')?.textContent).toBe(
      '“Which one?” moved to position 1 in Food',
    );
  });
});
