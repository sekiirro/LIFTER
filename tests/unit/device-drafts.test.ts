// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'bbbbbbbb-0000-4000-8000-000000000002';
const PLACE = {
  kind: 'nutrition_plan',
  workspace: '11111111-0000-4000-8000-000000000001',
  client: '22222222-0000-4000-8000-000000000002',
} as const;
const SECRET = 'Chicken for Salma';
const key = (n: number) => new Uint8Array(32).fill(n);

const open: (() => void)[] = [];
/** One tab: its own module memory, the same storage. */
async function tab() {
  vi.resetModules();
  const here = await import('../../lib/device/here');
  const drafts = await import('../../lib/device/drafts');
  open.push(here.depart);
  return { ...here, ...drafts };
}
/** A tab that leaves stops every question of the page for good. Here the page is shared by all tests. */
const leavesQuietly = () => {
  const add = window.addEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation(((
    type: string,
    ...rest: [EventListener]
  ) => {
    if (type !== 'beforeunload') add(type, ...rest);
  }) as typeof window.addEventListener);
};
const gives = (n: number) => async () => key(n);
const everything = () =>
  Object.entries({ ...window.localStorage })
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
const copies = () =>
  Object.keys(window.localStorage).filter((k) => k.startsWith('lifter.draft:'));

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  // Tabs of one test must not answer the question of the next.
  for (const leave of open.splice(0)) leave();
});

describe('unsaved work on a shared browser', () => {
  it('comes back to the same person after a sign-out, and is never readable in storage', async () => {
    const one = await tab();
    const shelf = one.openShelf(A, PLACE, gives(1));
    await shelf.ready(100);
    expect(shelf.write('plan', { meal: SECRET })).toBe(true);
    expect(everything()).not.toContain('Chicken');
    expect(everything()).not.toContain(btoa(SECRET).slice(0, 12));
    one.depart();
    expect(copies()).toHaveLength(1);
    // The tab forgot its key.
    expect(shelf.read('plan')).toBeNull();
    expect(shelf.write('plan', { meal: 'later' })).toBe(false);

    const two = await tab();
    const again = two.openShelf(A, PLACE, gives(1));
    expect(again.waits('plan')).toBe(true);
    await again.ready(100);
    expect(again.read('plan')).toEqual({ meal: SECRET });
    again.drop('plan');
    expect(copies()).toHaveLength(0);
  });

  it('is not found by the next person, nor opened with their key', async () => {
    const one = await tab();
    const shelf = one.openShelf(A, PLACE, gives(1));
    await shelf.ready(100);
    shelf.write('plan', SECRET);
    const name = copies()[0]!;
    const value = window.localStorage.getItem(name)!;
    one.depart();
    const two = await tab();
    const theirs = two.openShelf(B, PLACE, gives(2));
    await theirs.ready(100);
    expect(theirs.waits()).toBe(false);
    expect(theirs.read('plan')).toBeNull();
    // Moved under their own name by hand.
    const moved = name.replace(A, B);
    window.localStorage.setItem(moved, value);
    expect(theirs.read('plan')).toBeNull();
    expect(two.unlock(key(1), moved, value)).toBeNull();
    // Still A's to open.
    expect(two.unlock(key(1), name, value)).toBe(JSON.stringify(SECRET));
  });

  it('writes nothing without a key, says so, and keeps it once the key comes', async () => {
    const { openShelf } = await tab();
    let give: (k: Uint8Array | null) => void = () => undefined;
    const shelf = openShelf(
      A,
      PLACE,
      () => new Promise((resolve) => (give = resolve)),
    );
    expect(shelf.write('plan', SECRET)).toBe(false);
    expect(copies()).toHaveLength(0);
    expect(shelf.standing()).toBe('lost');
    give(key(1));
    await shelf.ready(100);
    expect(copies()).toHaveLength(1);
    expect(shelf.standing()).toBe('kept');
    expect(everything()).not.toContain('Chicken');
  });

  it('stays shut when the right is gone, and opens again when it is back', async () => {
    const one = await tab();
    const shelf = one.openShelf(A, PLACE, gives(1));
    await shelf.ready(100);
    shelf.write('plan', SECRET);
    shelf.close();
    const no = (await tab()).openShelf(A, PLACE, async () => 'refused');
    expect(await no.ready(100)).toBe(false);
    expect(no.read('plan')).toBeNull();
    expect(no.write('plan', 'new')).toBe(false);
    expect(copies()).toHaveLength(1);
    const back = (await tab()).openShelf(A, PLACE, gives(1));
    await back.ready(100);
    expect(back.read('plan')).toBe(SECRET);
  });

  it('refuses a changed, cut, swapped or senseless copy without breaking', async () => {
    const { lock, unlock, openShelf } = await tab();
    const at = 1_800_000_000_000;
    const good = lock(key(1), 'name', at, SECRET);
    expect(unlock(key(1), 'name', good)).toBe(SECRET);
    const [, body] = good.split('.') as [string, string];
    const other = body[40] === 'A' ? 'B' : 'A';
    for (const bad of [
      `${at}.${body.slice(0, 40)}${other}${body.slice(41)}`,
      `${at}.${body.slice(0, -8)}`,
      `${at + 1}.${body}`,
      `${at}.`,
      body,
      '',
      'null',
      '{"mine":1}',
    ])
      expect(unlock(key(1), 'name', bad)).toBeNull();
    expect(unlock(key(1), 'other', good)).toBeNull();
    expect(unlock(key(2), 'name', good)).toBeNull();
    window.localStorage.setItem(
      `lifter.draft:v1:${A}:nutrition_plan:${PLACE.client}:plan:x`,
      'garbage',
    );
    const shelf = openShelf(A, PLACE, gives(1));
    await shelf.ready(100);
    expect(shelf.read('plan')).toBeNull();
    expect(shelf.write('plan', SECRET)).toBe(true);
    expect(shelf.read('plan')).toBe(SECRET);
  });

  it('uses a new nonce every time', async () => {
    const { lock } = await tab();
    const nonces = Array.from({ length: 200 }, () =>
      lock(key(1), 'name', 1, SECRET).slice(2, 34),
    );
    expect(new Set(nonces).size).toBe(200);
  });

  it('leaves the copy of another tab alone', async () => {
    const one = (await tab()).openShelf(A, PLACE, gives(1));
    const two = (await tab()).openShelf(A, PLACE, gives(1));
    await Promise.all([one.ready(100), two.ready(100)]);
    one.write('plan', 'from the first');
    // The second has nothing unsaved and is hidden.
    two.drop('plan');
    expect(one.read('plan')).toBe('from the first');
    two.write('plan', 'from the second');
    one.drop('plan');
    expect(two.read('plan')).toBe('from the second');
  });

  it('takes a copy over once its words are in the new one', async () => {
    const one = (await tab()).openShelf(A, PLACE, gives(1));
    await one.ready(100);
    one.write('plan', 'before');
    one.close();
    const two = (await tab()).openShelf(A, PLACE, gives(1));
    await two.ready(100);
    two.read('plan');
    two.write('plan', 'before and after');
    expect(copies()).toHaveLength(1);
    expect(two.read('plan')).toBe('before and after');
  });

  it('says that work would be lost when there is no room, and keeps the older copy', async () => {
    const { openShelf } = await tab();
    const shelf = openShelf(A, PLACE, gives(1));
    await shelf.ready(100);
    shelf.write('plan', 'first');
    const set = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new DOMException('full', 'QuotaExceededError');
      });
    expect(shelf.write('plan', 'second')).toBe(false);
    expect(shelf.standing()).toBe('lost');
    expect(shelf.read('plan')).toBe('first');
    set.mockRestore();
    expect(shelf.standing()).toBe('kept');
    expect(shelf.read('plan')).toBe('second');
  });
});

describe('who the browser belongs to', () => {
  it('removes what others left readable, and keeps this person’s for encrypting', async () => {
    const ls = window.localStorage;
    ls.setItem(`lifter.nx.backup.${A}.p1`, SECRET);
    ls.setItem(`lifter.nx.backup.${B}.p2`, SECRET);
    ls.setItem(`lifter.ec.kept.${B}.p3`, SECRET);
    ls.setItem(`lifter.ec.template.${B}.w.new`, SECRET);
    ls.setItem('lifter:releases:kept', SECRET);
    ls.setItem('lifter.tours.unsent', SECRET);
    ls.setItem('lifter:releases:tries', 'ids');
    ls.setItem(`lifter.nx.${B}`, 'settings');
    const { arrive, oldCopiesOf } = await tab();
    arrive(A);
    expect(oldCopiesOf(A)).toEqual([`lifter.nx.backup.${A}.p1`]);
    expect(everything().split(SECRET)).toHaveLength(2);
    expect(ls.getItem('lifter:releases:tries')).toBe('ids');
    expect(ls.getItem(`lifter.nx.${B}`)).toBe('settings');
  });

  it('clears what stands in the tab at sign-out and for another person, not for the same one', async () => {
    const ss = window.sessionStorage;
    const fill = () => {
      ss.setItem(`clients:drafts:${A}`, '{"note:1":"half a note"}');
      ss.setItem(`lifter.nx.calc.${A}.c1`, '{"weight":80}');
      ss.setItem('lifter.workspaces.held', '{}');
    };
    (await tab()).arrive(A);
    fill();
    // The session ended; the same person signs in again.
    (await tab()).arrive(A);
    expect(ss.getItem(`clients:drafts:${A}`)).not.toBeNull();
    expect(ss.getItem('lifter.workspaces.held')).not.toBeNull();
    (await tab()).arrive(B);
    for (const k of [
      `clients:drafts:${A}`,
      `lifter.nx.calc.${A}.c1`,
      'lifter.workspaces.held',
    ])
      expect(ss.getItem(k)).toBeNull();
    const last = await tab();
    last.arrive(A);
    fill();
    last.depart();
    expect(ss.length).toBe(0);
  });

  it('stops a tab the moment somebody else is signed in', async () => {
    const one = await tab();
    const shelf = one.openShelf(A, PLACE, gives(1));
    await shelf.ready(100);
    expect(one.stillHere()).toBe(true);
    window.localStorage.setItem('lifter.drafts.here', B);
    expect(one.stillHere()).toBe(false);
    expect(shelf.write('plan', SECRET)).toBe(false);
    expect(copies()).toHaveLength(0);
  });

  it('goes on when the storage was cleared, and stops after a sign-out in another tab', async () => {
    const { arrive, stillHere } = await tab();
    arrive(A);
    window.localStorage.clear();
    expect(stillHere()).toBe(true);
    const other = await tab();
    other.arrive(A);
    other.depart();
    expect(stillHere()).toBe(false);
  });

  it('clears the other tab as well when one tab signs out', async () => {
    leavesQuietly();
    const one = await tab();
    one.arrive(A);
    const ss = window.sessionStorage;
    ss.setItem(`clients:drafts:${A}`, '{"n":"half a note"}');
    ss.setItem('lifter-client-notes-pending-create:v1:w:c', '{"text":"x"}');
    // As the other tab writes it, and the browser tells this one.
    window.localStorage.setItem('lifter.drafts.here', '-');
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'lifter.drafts.here' }),
    );
    expect(Object.keys(ss)).toEqual(['lifter.drafts.tab']);
    expect(one.stillHere()).toBe(false);
  });

  it('hears of it without storage too', async () => {
    leavesQuietly();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('off', 'SecurityError');
    });
    const one = await tab();
    const two = await tab();
    one.arrive(A);
    two.arrive(A);
    await new Promise((r) => setTimeout(r, 30));
    expect(one.stillHere()).toBe(true);
    two.depart();
    await vi.waitFor(() => expect(one.stillHere()).toBe(false));
  });

  it('does not take the browser back for somebody who left while an old copy was being encrypted', async () => {
    window.localStorage.setItem(`lifter.nx.backup.${A}.p1`, '{"mine":1}');
    const one = await tab();
    const old = await import('../../lib/device/old-drafts');
    one.arrive(A);
    let answer: (r: Response) => void = () => undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((r) => (answer = r))),
    );
    const busy = old.protectOldCopies(A);
    one.depart();
    one.arrive(B);
    answer(Response.json({ place: { ...PLACE } }));
    await busy;
    expect(window.localStorage.getItem('lifter.drafts.here')).toBe(B);
    expect(one.stillHere()).toBe(true);
    expect(copies()).toHaveLength(0);
    vi.unstubAllGlobals();
  });

  it('goes on when the browser keeps nothing at all', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('off', 'SecurityError');
    });
    const { arrive, stillHere } = await tab();
    expect(arrive(A)).toBe(true);
    expect(stillHere()).toBe(true);
  });
});

describe('the question before a sign-out', () => {
  it('asks nothing when nothing is unsaved', async () => {
    const { arrive, beforeSignOut } = await tab();
    arrive(A);
    expect(await beforeSignOut(10)).toBeNull();
  });
  it('tells kept work from work that would be lost', async () => {
    const t = await tab();
    const shelf = t.openShelf(A, PLACE, gives(1));
    await shelf.ready(100);
    shelf.write('plan', SECRET);
    expect(await t.beforeSignOut(10)).toBe('kept');
    window.sessionStorage.setItem(`clients:drafts:${A}`, '{"n":"  "}');
    expect(await t.beforeSignOut(10)).toBe('kept');
    window.sessionStorage.setItem(`clients:drafts:${A}`, '{"n":"half"}');
    expect(await t.beforeSignOut(10)).toBe('lost');
  });
  it('hears editors that only know the browser’s own question', async () => {
    const { arrive, beforeSignOut, isSignOut } = await tab();
    arrive(A);
    const stay = (e: Event) => {
      expect(isSignOut(e)).toBe(true);
      e.preventDefault();
    };
    window.addEventListener('beforeunload', stay);
    expect(await beforeSignOut(10)).toBe('lost');
    window.removeEventListener('beforeunload', stay);
  });
});
