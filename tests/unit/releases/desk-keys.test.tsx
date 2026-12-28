// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onKeys } from '../../../components/po/releases-desk/keys';

const press = (code: string, o: KeyboardEventInit & { on?: Element } = {}) => {
  const { on = document.body, ...rest } = o;
  const e = new KeyboardEvent('keydown', {
    code,
    bubbles: true,
    cancelable: true,
    ...rest,
  });
  on.dispatchEvent(e);
  return e;
};

describe('keys of the Releases page', () => {
  const make = vi.fn();
  const save = vi.fn();
  const next = vi.fn();
  let off = () => {};
  beforeEach(() => {
    window.localStorage.clear();
    document.body.innerHTML =
      '<input id="in"><div id="ed" contenteditable="true"></div>';
    Object.defineProperty(document.getElementById('ed')!, 'isContentEditable', {
      value: true,
    });
    off = onKeys({ KeyN: make }, { F8: next, 'Mod+KeyS': save });
  });
  afterEach(() => {
    off();
    vi.clearAllMocks();
  });

  it('goes by the place of the key, so an Arabic keyboard works too', () => {
    press('KeyN', { key: 'ى' });
    expect(make).toHaveBeenCalledTimes(1);
  });

  it.each(['in', 'ed'])('stays silent while somebody types in #%s', (id) => {
    press('KeyN', { on: document.getElementById(id)! });
    expect(make).not.toHaveBeenCalled();
  });

  it('stays silent while a word is being composed', () => {
    press('KeyN', { isComposing: true });
    press('F8', { isComposing: true });
    expect(make).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('saves and goes to the next gap from inside a field', () => {
    const on = document.getElementById('ed')!;
    expect(press('KeyS', { on, ctrlKey: true }).defaultPrevented).toBe(true);
    press('KeyS', { on, metaKey: true });
    press('F8', { on });
    expect(save).toHaveBeenCalledTimes(2);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('leaves the shell its own keys: G and a letter, and every combination', () => {
    // The shell shows that it waits for the letter after its G.
    const shell = document.createElement('div');
    shell.setAttribute('data-platform-shell', '');
    shell.setAttribute('data-hinting', '');
    document.body.append(shell);
    press('KeyN');
    expect(make).not.toHaveBeenCalled();
    shell.removeAttribute('data-hinting');
    press('KeyN', { ctrlKey: true });
    press('KeyN', { altKey: true });
    press('KeyN', { shiftKey: true });
    expect(make).not.toHaveBeenCalled();
    press('KeyN');
    expect(make).toHaveBeenCalledTimes(1);
  });

  it('stays silent under a dialog and a menu', () => {
    const d = document.createElement('div');
    d.setAttribute('role', 'menu');
    document.body.append(d);
    press('KeyN');
    expect(make).not.toHaveBeenCalled();
    d.remove();
    press('KeyN');
    expect(make).toHaveBeenCalledTimes(1);
  });

  it('respects the switch that turns single keys off', () => {
    // What this person chose, from the shell that is open; not what somebody else left in the browser.
    window.localStorage.setItem(
      'lifter.po.deck:somebody-else',
      JSON.stringify({ single: false }),
    );
    press('KeyN');
    expect(make).toHaveBeenCalledTimes(1);
    make.mockClear();
    const shell = document.createElement('div');
    shell.setAttribute('data-platform-shell', '');
    shell.setAttribute('data-single-keys', 'off');
    document.body.append(shell);
    press('KeyN');
    expect(make).not.toHaveBeenCalled();
    press('F8');
    expect(next).toHaveBeenCalledTimes(1);
  });
});
