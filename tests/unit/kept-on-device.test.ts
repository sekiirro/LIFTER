// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Every tab has its own copy of the module and shares the storage. */
const tab = async () => {
  vi.resetModules();
  return import('../../lib/device/kept');
};
const here = () => Object.keys(localStorage).sort();

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('what a page keeps in this browser', () => {
  it('is there again for the same person, also in a second tab', async () => {
    const one = await tab();
    one.keptFor('a');
    one.writeNote('a', 'questions', 'copied');
    const two = await tab();
    two.keptFor('a');
    expect(two.readNote('a', 'questions')).toBe('copied');
    expect(one.readNote('a', 'questions')).toBe('copied');
  });

  it('goes at sign-out, for everybody and with the old names', async () => {
    const one = await tab();
    one.keptFor('a');
    one.writeNote('a', 'questions', 'copied');
    localStorage.setItem('fs-questions', 'old');
    localStorage.setItem('lifter.wt.recent', 'old');
    localStorage.setItem('lifter.kept:b:questions', 'b');
    localStorage.setItem('lifter.shell.sidebar-collapsed', 'true');
    await one.forgetKept();
    expect(here()).toEqual(['lifter.shell.sidebar-collapsed']);
  });

  it('is not written again by a tab that was left open', async () => {
    const left = await tab();
    left.keptFor('a');
    const other = await tab();
    other.keptFor('a');
    await other.forgetKept();
    left.keptFor('a');
    left.writeNote('a', 'questions', 'late');
    expect(left.stillFor('a')).toBe(false);
    expect(here()).toEqual([]);
  });

  it('is not written by an answer that arrives after sign-out in the same tab', async () => {
    const one = await tab();
    one.keptFor('a');
    await one.forgetKept();
    one.writeNote('a', 'questions', 'late');
    expect(here()).toEqual([]);
  });

  it('is never shown to the next person when the first one did not sign out', async () => {
    const left = await tab();
    left.keptFor('a');
    left.writeNote('a', 'questions', 'a');
    localStorage.setItem('fs-questions', 'nobody knows whose');
    const next = await tab();
    next.keptFor('b');
    expect(next.readNote('b', 'questions')).toBeNull();
    expect(here()).toEqual(['lifter.kept-for']);
    left.writeNote('a', 'questions', 'late');
    expect(left.readNote('a', 'questions')).toBeNull();
    expect(here()).toEqual(['lifter.kept-for']);
  });

  it('takes the clients opened last and the ticked ones along at sign-out', async () => {
    const one = await tab();
    localStorage.setItem('lifter.tp.recent.a.gym1', '[]');
    localStorage.setItem('lifter.tp.recent.b.gym1', '[]');
    sessionStorage.setItem('clients:ticked', '["c1"]');
    sessionStorage.setItem('clients:drafts:a', 'unsaved');
    localStorage.setItem('lifter.nx.backup.a.plan', 'unsaved');
    // Also when no such page was open before.
    await one.forgetKept();
    expect(here()).toEqual(['lifter.nx.backup.a.plan']);
    expect(Object.keys(sessionStorage)).toEqual(['clients:drafts:a']);
  });

  it('leaves them to the same person, and takes them from the next one', async () => {
    const one = await tab();
    one.keptFor('a');
    localStorage.setItem('lifter.tp.recent.a.gym1', '[]');
    sessionStorage.setItem('clients:ticked', '["c1"]');
    (await tab()).keptFor('a');
    expect(here()).toContain('lifter.tp.recent.a.gym1');
    expect(sessionStorage.getItem('clients:ticked')).toBe('["c1"]');
    (await tab()).keptFor('b');
    expect(here()).toEqual(['lifter.kept-for']);
    expect(sessionStorage.getItem('clients:ticked')).toBeNull();
  });

  it('works for a person who signs in again in the same tab', async () => {
    const one = await tab();
    one.keptFor('a');
    await one.forgetKept();
    one.keptFor('a');
    one.writeNote('a', 'questions', 'new');
    expect(one.readNote('a', 'questions')).toBe('new');
  });

  it('one thing that cannot be removed keeps neither the others nor the sign-out', async () => {
    const one = await tab();
    one.keptFor('a');
    one.writeNote('a', 'first', '1');
    one.writeNote('a', 'second', '2');
    const real = Storage.prototype.removeItem;
    const spy = vi
      .spyOn(Storage.prototype, 'removeItem')
      .mockImplementation(function (this: Storage, key: string) {
        if (key.endsWith('first')) throw new Error('closed');
        real.call(this, key);
      });
    await expect(one.forgetKept()).resolves.toBeUndefined();
    spy.mockRestore();
    expect(here()).toEqual(['lifter.kept:a:first']);
  });

  it('keeps nothing where nobody is known', async () => {
    const one = await tab();
    one.keptFor('');
    one.writeNote('', 'questions', 'x');
    expect(here()).toEqual([]);
  });
});
