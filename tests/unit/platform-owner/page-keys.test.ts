/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageKeyAllowed } from '../../../components/po/deck/pageKeys';
import { onKeys } from '../../../components/po/releases-desk/keys';

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

function press(target: Element = document.body, extra: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', {
    code: 'KeyN',
    key: 'ى',
    bubbles: true,
    cancelable: true,
    ...extra,
  });
  target.dispatchEvent(event);
  return event;
}

describe('Platform Owner page shortcuts', () => {
  it('uses the active Deck setting and releases bindings on navigation', () => {
    const other = 'lifter.po.deck:other';
    localStorage.setItem(other, JSON.stringify({ single: false }));
    document.body.innerHTML =
      '<div data-platform-shell data-single-keys="on"></div>';
    const root = document.body.firstElementChild as HTMLElement;
    const create = vi.fn();
    const leave = onKeys({ KeyN: create });
    try {
      expect(press().defaultPrevented).toBe(true);
      root.dataset.hinting = '';
      press();
      delete root.dataset.hinting;
      root.dataset.singleKeys = 'off';
      press();
      expect(create).toHaveBeenCalledTimes(1);
    } finally {
      leave();
    }
    root.dataset.singleKeys = 'on';
    press();
    expect(create).toHaveBeenCalledTimes(1);
  });
  it('honours open layers while ignoring closed pickers and persistent page results', () => {
    document.body.innerHTML =
      '<div hidden><ul role="listbox"></ul></div><ul role="listbox" data-page-list></ul>';
    expect(pageKeyAllowed(press())).toBe(true);
    document.body.firstElementChild!.removeAttribute('hidden');
    expect(pageKeyAllowed(press())).toBe(false);
    document.body.innerHTML = '<dialog open></dialog><dialog open></dialog>';
    expect(pageKeyAllowed(press())).toBe(false);
    document.body.firstElementChild!.remove();
    expect(pageKeyAllowed(press())).toBe(false);
  });
  it('ignores composing, repeated, edited and handled events', () => {
    for (const init of [
      { isComposing: true },
      { repeat: true },
      { metaKey: true },
      { ctrlKey: true },
      { altKey: true },
      { key: 'Process' },
    ])
      expect(pageKeyAllowed(press(document.body, init))).toBe(false);
    const used = press();
    used.preventDefault();
    expect(pageKeyAllowed(used)).toBe(false);
    document.body.innerHTML =
      '<input><textarea></textarea><select></select><div contenteditable="plaintext-only"><b></b></div><span role="combobox"></span>';
    for (const node of document.body.querySelectorAll(
      'input,textarea,select,b,span',
    ))
      expect(pageKeyAllowed(press(node))).toBe(false);
  });
});
