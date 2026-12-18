// @vitest-environment jsdom
// M6 deleting a section or question asks first and names the dependent questions.
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  $,
  button,
  click,
  draft,
  fakeAdapter,
  flush,
  installDom,
  openForm,
  render,
  snapshotOf,
  unmount,
} from './harness';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

/** Radix dropdown triggers open on pointerdown / Enter. */
async function openMenu(id: string) {
  await act(async () => {
    $(`[data-menu-for="${id}"]`)!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
  });
  await flush();
}
const item = (text: string) =>
  Array.from(document.querySelectorAll('[role="menuitem"]')).find(
    (el) => el.textContent?.trim() === text,
  );
const cards = () =>
  Array.from(document.querySelectorAll('[data-qid]'), (el) =>
    el.getAttribute('data-qid'),
  );

describe('forms studio delete confirmation', () => {
  beforeAll(installDom);
  afterEach(unmount);

  it('keeps the question until confirmed and warns about dependents', async () => {
    await render(fakeAdapter(snapshotOf([draft])));
    await openForm('f-draft');
    await openMenu('q1');
    await click(item('Delete'));
    const dialog = () => $('dialog[open]');
    expect(dialog()?.textContent).toContain('Delete this question?');
    expect(dialog()?.textContent).toContain('Which one?');
    expect(cards()).toEqual(['q1', 'q2', 'q3']);
    await click(button('Cancel'));
    expect(cards()).toEqual(['q1', 'q2', 'q3']);
    const questionMenu = $('[data-menu-for="q1"]');
    await act(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => resolve());
        }),
    );
    expect(document.activeElement).toBe(questionMenu);
    await openMenu('q1');
    await click(item('Delete'));
    await click(
      Array.from($('dialog[open]')!.querySelectorAll('button')).at(-1),
    );
    expect(cards()).toEqual(['q2', 'q3']);
  });

  it('confirms section deletion with the number of questions', async () => {
    await render(fakeAdapter(snapshotOf([draft])));
    await openForm('f-draft');
    await openMenu('s2');
    await click(item('Delete section'));
    expect($('dialog[open]')?.textContent).toContain('(1)');
    expect(cards()).toContain('q3');
    await click(
      Array.from($('dialog[open]')!.querySelectorAll('button')).at(-1),
    );
    expect(cards()).toEqual(['q1', 'q2']);
  });
});
