// @vitest-environment happy-dom
import {
  act,
  createElement,
  startTransition,
  useDeferredValue,
  useState,
} from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PageTransition } from '../../components/animate-ui/page-transition';

/**
 * A browser drops key presses while a view transition runs. Every page of the workspace owner's shell and of the
 * client portal sits inside PageTransition, so an update inside a page must never start one. Changing the page still does.
 */
vi.mock('next/navigation', () => ({ usePathname: () => '/team' }));

const started = vi.fn();
const doc = document as unknown as Record<string, unknown>;
beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  started.mockReset();
  doc.startViewTransition = (options: { update: () => unknown }) => {
    started();
    const done = Promise.resolve(options.update()).then(() => undefined);
    return {
      ready: done,
      finished: done,
      updateCallbackDone: done,
      skipTransition: () => {},
    };
  };
  // happy-dom measures everything as empty, and nothing off screen is animated.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 400, 300),
  );
});
afterEach(() => {
  delete doc.startViewTransition;
  vi.restoreAllMocks();
});

function Search() {
  const [query, setQuery] = useState('');
  return createElement(
    'div',
    null,
    createElement('input', {
      value: query,
      onChange: (event: { currentTarget: HTMLInputElement }) =>
        setQuery(event.currentTarget.value),
    }),
    createElement('output', null, useDeferredValue(query)),
  );
}
function Shell() {
  const [page, setPage] = useState('/team');
  return createElement(
    'main',
    null,
    createElement('button', {
      onClick: () => startTransition(() => setPage('/forms')),
    }),
    createElement(
      PageTransition,
      { effect: 'fade', pageKey: page },
      createElement(Search),
    ),
  );
}
const type = (input: HTMLInputElement, text: string) => {
  Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value',
  )!.set!.call(input, text);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('PageTransition while somebody types', () => {
  it('starts no view transition for an update inside the page, and one for another page', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(Shell)));
    started.mockClear();

    for (const text of ['n', 'no', 'noo', 'noor'])
      await act(async () => type(host.querySelector('input')!, text));
    expect(host.querySelector('output')!.textContent).toBe('noor');
    expect(started).not.toHaveBeenCalled();

    await act(async () => host.querySelector('button')!.click());
    expect(started).toHaveBeenCalled();
    // Another page, not the same one repainted.
    expect(host.querySelector('output')!.textContent).toBe('');
    await act(async () => root.unmount());
  });
});
