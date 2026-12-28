import { describe, expect, it, vi } from 'vitest';
import { COMMANDS } from '../../components/plans/nutrition/nx/commands';
import {
  comboNow,
  comboOf,
  KEYS,
  meant,
  RESERVED,
  STAY,
} from '../../components/plans/nutrition/nx/keys';
import { validateCoachSettings } from '../../lib/nutrition-lab/server';
import {
  BROWSER,
  give,
  judge,
  pressOf,
} from '../../lib/nutrition-lab/shortcuts';

vi.mock('server-only', () => ({}));

const press = (key: string, code: string, mods: Partial<KeyboardEvent> = {}) =>
  pressOf({
    key,
    code,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...mods,
  })!;

describe('the keys of the lab', () => {
  it('each is free, used once, and belongs to a command', () => {
    expect(new Set(KEYS.map((entry) => entry.key)).size).toBe(KEYS.length);
    const taken = new Set([...RESERVED, ...BROWSER].map((entry) => entry.key));
    for (const entry of KEYS) {
      expect(taken.has(entry.key), entry.id).toBe(false);
      expect(COMMANDS.some((command) => command.id === entry.id)).toBe(true);
    }
  });
  it('mean the same as in the Exercise Lab', () => {
    const by = Object.fromEntries(KEYS.map((entry) => [entry.key, entry.id]));
    expect(by).toMatchObject({
      D: 'density',
      V: 'view',
      Z: 'focus',
      C: 'calculator',
      I: 'client',
      P: 'plans',
      H: 'shortcuts',
    });
  });
  it('are read by their place, so an Arabic keyboard presses the same ones', () => {
    const map = meant({ singleKeys: true });
    expect(map.get(press('ب', 'KeyF'))?.id).toBe('add');
    expect(map.get(press('F', 'KeyF', { shiftKey: true }))).toBeUndefined();
    expect(map.get(press('ي', 'KeyD', { ctrlKey: true }))?.id).toBe(
      'duplicate',
    );
    expect(map.get(press('Enter', 'Enter', { metaKey: true }))?.id).toBe(
      'publish',
    );
  });
  it('letters on their own can be off while the rest go on', () => {
    const map = meant({ singleKeys: false });
    expect(map.get('F')).toBeUndefined();
    expect(map.get('Shift+R')).toBeUndefined();
    expect(map.get('Ctrl+D')?.id).toBe('duplicate');
    expect(comboNow('f', { singleKeys: false })).toBeNull();
    expect(comboNow('mod+d', { singleKeys: false })).toBe('mod+d');
  });
  it('a key that was changed is the one that is shown and heard', () => {
    const keys = give('add', 'J', KEYS, {});
    const settings = { singleKeys: true, keys };
    expect(comboNow('f', settings)).toBe('j');
    expect(meant(settings).get('J')?.id).toBe('add');
    expect(meant(settings).get('F')).toBeUndefined();
    // Taking a key leaves the one that had it without any, and it says so.
    const taken = { singleKeys: true, keys: give('add', 'S', KEYS, {}) };
    expect(comboNow('s', taken)).toBeNull();
    expect(comboNow('f', taken)).toBe('s');
    // The usual key is not written down.
    expect(give('add', 'F', KEYS, keys)).toEqual({});
    // Keys that are not in the list are left as they are.
    expect(comboNow('esc', taken)).toBe('esc');
  });
  it('says who has a key', () => {
    expect(judge('add', 'W', KEYS, {}, RESERVED)).toMatchObject({
      ok: false,
      why: 'reserved',
    });
    expect(judge('add', 'Ctrl+T', KEYS, {}, RESERVED)).toMatchObject({
      ok: false,
      by: { en: 'the browser' },
    });
    expect(judge('add', 'S', KEYS, {}, RESERVED)).toMatchObject({
      ok: false,
      why: 'taken',
      by: { id: 'swap' },
    });
    expect(judge('add', 'J', KEYS, {}, RESERVED)).toEqual({ ok: true });
  });
  it('are written the way the lab writes them', () => {
    expect(comboOf('Ctrl+Shift+S')).toBe('mod+shift+s');
    expect(comboOf('Alt+ArrowUp')).toBe('alt+up');
    expect(STAY.every(([combo]) => combo === combo.toLowerCase())).toBe(true);
  });
});

describe('what is kept of them', () => {
  const base = {
    preset: null,
    swaps: {},
    favourites: [],
    quickActions: [],
    singleKeys: true,
  };
  it('settings saved before keys could be changed are still good', () => {
    expect(validateCoachSettings(base)).toEqual(base);
    expect(validateCoachSettings({ ...base, keys: {} })).toEqual(base);
  });
  it('a changed key and a command without one are kept', () => {
    const keys = { add: 'J', swap: null, publish: 'Ctrl+Shift+S', view: 'F2' };
    expect(validateCoachSettings({ ...base, keys })?.keys).toEqual(keys);
  });
  it('anything else is refused', () => {
    for (const keys of [
      [],
      'F',
      { add: 1 },
      { add: 'Ctrl+' },
      { add: 'a b' },
      { add: '<script>alert(1)</script>' },
      { 'Not an id': 'F' },
      Object.fromEntries(
        Array.from({ length: 61 }, (_, i) => [
          `c-${'abcdefgh'[i % 8]}${'ijklmnop'[Math.floor(i / 8)]}`,
          'F',
        ]),
      ),
    ])
      expect(
        validateCoachSettings({ ...base, keys }),
        JSON.stringify(keys),
      ).toBe(null);
  });
});
