import { describe, expect, it } from 'vitest';
import {
  byPress,
  give,
  judge,
  keyFor,
  keyText,
  pressOf,
  type Command,
  type Press,
} from '../../../lib/workout-lab/shortcuts';
import {
  ASK_AFTER,
  askAbout,
  hide,
  like,
  NO_TASTE,
  PRESETS,
  presetIn,
  swappedAway,
  usualOf,
} from '../../../lib/workout-lab/taste';
import type { Item, Program } from '../../../lib/workout-lab/types';

const e = (p: Partial<Press>): Press => ({
  key: '',
  code: '',
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...p,
});
const list: Command[] = [
  { id: 'dup', ar: 'كرر', en: 'Duplicate', group: 'x', key: 'Ctrl+D' },
  { id: 'swap', ar: 'بدّل', en: 'Replace', group: 'x', key: 'R' },
  { id: 'note', ar: 'ملحوظة', en: 'Note', group: 'x', key: 'N' },
];

describe('keys a coach can change', () => {
  it('reads letters by their place, so an Arabic layout works', () => {
    expect(pressOf(e({ key: 'ق', code: 'KeyR' }))).toBe('R');
    expect(pressOf(e({ key: 'ي', code: 'KeyD', ctrlKey: true }))).toBe(
      'Ctrl+D',
    );
    expect(pressOf(e({ key: ' ', code: 'Space', shiftKey: true }))).toBe(
      'Shift+Space',
    );
    expect(pressOf(e({ key: 'ArrowUp', code: 'ArrowUp', altKey: true }))).toBe(
      'Alt+ArrowUp',
    );
    expect(pressOf(e({ key: 'ظ', code: 'Slash' }))).toBe('/');
    expect(
      pressOf(e({ key: 'Shift', code: 'ShiftLeft', shiftKey: true })),
    ).toBeNull();
    expect(keyText('Ctrl+Shift+ArrowUp')).toBe('Ctrl Shift ↑');
  });
  it('gives a key away and leaves the other command without one', () => {
    const c = give('swap', 'N', list, {});
    expect(c).toEqual({ swap: 'N', note: null });
    expect(byPress(list, c).get('N')?.id).toBe('swap');
    expect(byPress(list, c).get('R')).toBeUndefined();
    /* Back to the usual one: nothing is kept about it. */
    expect(give('swap', 'R', list, c)).toEqual({ note: null });
    expect(keyFor(list[2]!, c)).toBeNull();
  });
  it('says who stands in the way', () => {
    const deck = [{ key: 'W', ar: 'البرنامج', en: 'the app' }];
    expect(judge('swap', 'W', list, {}, deck)).toMatchObject({
      ok: false,
      why: 'reserved',
    });
    expect(judge('swap', 'Ctrl+T', list, {}, deck)).toMatchObject({
      ok: false,
      why: 'reserved',
      by: { en: 'the browser' },
    });
    expect(judge('swap', 'N', list, {}, deck)).toMatchObject({
      ok: false,
      why: 'taken',
      by: { id: 'note' },
    });
    expect(judge('swap', 'R', list, {}, deck)).toEqual({ ok: true });
    expect(judge('swap', 'X', list, {}, deck)).toEqual({ ok: true });
  });
  it('can rest the single letters', () => {
    expect([...byPress(list, {}, false).keys()]).toEqual(['Ctrl+D']);
  });
});

const item = (
  ex: string,
  sets: number,
  min: number,
  max: number,
  rest: number | null,
): Item => ({
  id: `${ex}${sets}${min}${rest}${Math.random()}`,
  ex,
  reps: { min, max },
  seconds: null,
  rir: 1,
  rest,
  note: '',
  alts: [],
  sets: Array.from({ length: sets }, (_, i) => ({
    id: `${i}`,
    kind: 'working',
    load: { mode: 'bodyweight' },
  })),
});
const plan = (...items: Item[]): Program => ({
  note: '',
  days: [{ id: 'd', kind: 'session', title: '', note: '', items }],
});

describe('what the coach usually does', () => {
  it('takes the numbers written most often, and the newest on a tie', () => {
    const u = usualOf([
      plan(item('a', 3, 8, 12, 90), item('b', 4, 6, 8, 180)),
      plan(item('a', 3, 8, 12, 90)),
      plan(item('a', 5, 5, 5, 200), item('b', 3, 10, 12, 60)),
    ]);
    expect(u.get('a')).toMatchObject({
      sets: 3,
      reps: { min: 8, max: 12 },
      rest: 90,
      times: 2,
      of: 3,
    });
    expect(u.get('b')).toMatchObject({ sets: 4, times: 1, of: 2 });
  });
  it('learns nothing from an exercise without sets', () =>
    expect(usualOf([plan(item('a', 0, 8, 12, 90))]).size).toBe(0));
  it('finds a preset as a word of its own, in both scripts', () => {
    expect(presetIn('هاك سكوات قوه', PRESETS.ar)?.preset.id).toBe('strength');
    expect(presetIn('hack squat STRENGTH rest 90', PRESETS.en)).toMatchObject({
      from: 11,
      to: 19,
    });
    expect(presetIn('strengthen the back', PRESETS.en)).toBeNull();
    expect(presetIn('بنش مايل', PRESETS.ar)).toBeNull();
  });
  it('liking and hiding exclude each other', () => {
    const t = hide(like(NO_TASTE, 'a', true), 'a', true);
    expect(t).toMatchObject({ liked: [], hidden: ['a'] });
    expect(like(t, 'a', true)).toMatchObject({ liked: ['a'], hidden: [] });
  });
  it('asks only after a pattern, and only once', () => {
    let t = NO_TASTE;
    for (let i = 0; i < ASK_AFTER - 1; i++) t = swappedAway(t, 'a');
    expect(askAbout(t)).toEqual([]);
    t = swappedAway(t, 'a');
    expect(askAbout(t)).toEqual(['a']);
    expect(askAbout({ ...t, dismissed: ['a'] })).toEqual([]);
    expect(askAbout(hide(t, 'a', true))).toEqual([]);
  });
});
