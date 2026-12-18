// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ClientNotes } from '../../components/client-notes/ClientNotes';
import { getMessages } from '../../lib/i18n';
const m = getMessages('en');
let root: Root | null = null;
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.innerHTML = '';
});
function setValue(el: HTMLTextAreaElement, v: string) {
  Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype,
    'value',
  )?.set?.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
const click = (el: Element) =>
  el.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }),
  );
describe('ClientNotes create dialog Stay', () => {
  it('Stay on the create dialog warning is not undone by a same-task dismissal (UI-14b)', async () => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(
        createElement(ClientNotes, {
          locale: 'en',
          messages: m,
          status: 'ready',
          notes: [],
          variant: 'record',
          actorId: 'u1',
          clientId: 'c',
          workspaceId: 'w',
          canEdit: true,
          canCreate: true,
        } as never),
      );
    });
    await act(async () =>
      click(document.querySelector('[data-testid="add-client-note"]')!),
    );
    await act(async () =>
      setValue(document.querySelector('textarea')!, 'keep me'),
    );
    const link = document.createElement('a');
    link.href = '/home';
    document.body.append(link);
    await act(async () => {
      click(link);
    });
    await act(() => new Promise((d) => setTimeout(d, 50)));
    const b = document.querySelector<HTMLButtonElement>(
      '[data-testid="dialog-cancel"]',
    )!;
    await act(async () => {
      b.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          button: 0,
          pointerType: 'mouse',
        }),
      );
    });
    // Stay commits synchronously; the create dialog's layer may then report
    // the same interaction as an outside dismissal in the same task.
    await act(async () => {
      click(b);
      document.body.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          button: 0,
          pointerType: 'mouse',
        }),
      );
    });
    await act(() => new Promise((d) => setTimeout(d, 400)));
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  });
});
