// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ClientNotes } from '../../components/client-notes/ClientNotes';
import { getMessages } from '../../lib/i18n';

const m = getMessages('en');
let root: Root | null = null;
let host: HTMLElement | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  document.body.innerHTML = '';
  root = null;
  host = null;
});

function setValue(element: HTMLTextAreaElement, value: string) {
  Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype,
    'value',
  )?.set?.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}

const click = (el: Element) =>
  el.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }),
  );

describe('ClientNotes Stay on the record alert dialog (UI-14)', () => {
  it('closes the unsaved-note warning and keeps the draft', async () => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(
        createElement(ClientNotes, {
          locale: 'en',
          messages: m,
          status: 'ready',
          notes: [
            {
              id: 'n1',
              workspace_id: 'w',
              client_id: 'c',
              author_user_id: 'u1',
              body: 'original',
              created_at: '2026-11-08T10:00:00Z',
              edited_at: null,
            },
          ],
          variant: 'record',
          actorId: 'u1',
          clientId: 'c',
          workspaceId: 'w',
          canEdit: true,
        } as never),
      );
    });
    const edit = Array.from(host.querySelectorAll('button')).find(
      (b) => b.textContent === m['clientNotes.edit'],
    )!;
    await act(async () => click(edit));
    await act(async () =>
      setValue(host!.querySelector('textarea')!, 'keep me'),
    );
    const link = document.createElement('a');
    link.href = '/home';
    document.body.append(link);
    await act(async () => {
      click(link);
    });
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    const stay = document.querySelector<HTMLButtonElement>(
      '[data-testid="dialog-cancel"]',
    )!;
    expect(stay.textContent).toBe(m['clientNotes.exitWarning.stay']);
    await act(async () => {
      click(stay);
    });
    await act(() => new Promise((done) => setTimeout(done, 300)));
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(host.querySelector('textarea')!.value).toBe('keep me');
  });
});
