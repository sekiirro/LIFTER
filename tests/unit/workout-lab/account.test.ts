import { describe, expect, it, vi } from 'vitest';
import {
  createOwnSync,
  merge,
  NOTHING,
  own,
  sameOwn,
  type Own,
  type OwnReply,
} from '../../../lib/workout-lab/account';
import type { Preset } from '../../../lib/workout-lab/taste';

const preset = (id: string, sets = 3): Preset => ({
  id,
  name: `P ${id}`,
  sets,
  reps: { min: 8, max: 12 },
  rir: 1,
  rest: 90,
});
const like = (...liked: string[]): Own => ({
  ...NOTHING,
  taste: { ...NOTHING.taste, liked },
});

describe('what was kept is read with care', () => {
  it('nothing at all is the lab as it comes', () => {
    for (const v of [null, undefined, 'x', [], 7])
      expect(own(v)).toEqual(NOTHING);
  });
  it('keeps what a browser wrote before the account did, and leaves out what means nothing', () => {
    const o = own({
      keys: { 'add-set': 'Shift+Q', undo: null, bad: 7, 'no way!': 'Q' },
      singles: false,
      presets: [
        { ...preset('a'), tempo: [3, 1, 1, 0], sets: 99 },
        { id: 'b' },
        preset('a'),
        { ...preset('c'), rir: [2, 1, 0], rest: -1 },
      ],
      taste: { liked: ['x', 'x', 4], swapped: { y: 2, z: 'n' } },
      notFor: { c1: ['x'], c2: [] },
      settings: { hours: 72, dataset: 'nope', repeats: true },
      other: 1,
    });
    expect(o.keys).toEqual({ 'add-set': 'Shift+Q', undo: null });
    expect(o.singles).toBe(false);
    expect(o.learn).toBe(true);
    expect(o.presets).toEqual([
      { ...preset('a'), tempo: [3, 1, 1, 0], sets: null },
      { ...preset('c'), rir: [2, 1, 0], rest: null },
    ]);
    expect(o.taste).toEqual({
      liked: ['x'],
      hidden: [],
      swapped: { y: 2 },
      dismissed: [],
    });
    expect(o.notFor).toEqual({ c1: ['x'] });
    expect(o.settings).toEqual({ ...NOTHING.settings, hours: 72 });
    expect(o).not.toHaveProperty('other');
  });
  it('an empty list of presets is a choice, not the ones that come with the lab', () => {
    expect(own({ presets: [] }).presets).toEqual([]);
    expect(own({ presets: null }).presets).toBeNull();
  });
  it('says the same thing in the same words whatever the order it was written in', () => {
    expect(
      sameOwn(
        { ...NOTHING, keys: { a: 'Q', b: 'W' } },
        { ...NOTHING, keys: { b: 'W', a: 'Q' } },
      ),
    ).toBe(true);
  });
});

describe('two devices', () => {
  it('both sides keep what they added, and what one took out is gone', () => {
    const out = merge(like('a', 'b'), like('b', 'c'), like('a', 'b', 'd'));
    expect(out.taste.liked).toEqual(['b', 'd', 'c']);
  });
  it('changes to different things stand side by side', () => {
    const base = { ...NOTHING, keys: { a: 'Q' } };
    const out = merge(
      base,
      { ...base, keys: { a: 'Q', b: 'W' }, singles: false },
      { ...base, keys: {}, learn: false },
    );
    expect(out).toMatchObject({
      keys: { b: 'W' },
      singles: false,
      learn: false,
    });
  });
  it('the same thing changed on both is as the one who saves last left it', () => {
    const at = (key: string | null): Own => ({ ...NOTHING, keys: { a: key } });
    expect(merge(at('Q'), at('W'), at('E')).keys).toEqual({ a: 'W' });
    expect(merge(at('Q'), at(null), at('E')).keys).toEqual({ a: null });
  });
  it('an exercise is never both liked and hidden', () => {
    const hid: Own = {
      ...NOTHING,
      taste: { ...NOTHING.taste, hidden: ['x'] },
    };
    expect(merge(NOTHING, like('x'), hid).taste).toMatchObject({
      liked: ['x'],
      hidden: [],
    });
    expect(merge(NOTHING, hid, like('x')).taste).toMatchObject({
      liked: [],
      hidden: ['x'],
    });
  });
  it('counts of swaps add up', () => {
    const n = (y: number): Own => ({
      ...NOTHING,
      taste: { ...NOTHING.taste, swapped: { y } },
    });
    expect(merge(n(2), n(3), n(4)).taste.swapped).toEqual({ y: 5 });
  });
  it('presets are put together one by one', () => {
    const p = (...list: Preset[]): Own => ({ ...NOTHING, presets: list });
    expect(
      merge(
        p(preset('a'), preset('b')),
        p(preset('a', 5), preset('b'), preset('c')),
        p(preset('b'), preset('a'), preset('d')),
      ).presets,
    ).toEqual([preset('a', 5), preset('b'), preset('c'), preset('d')]);
    expect(
      merge(
        p(preset('a'), preset('b')),
        p(preset('b')),
        p(preset('a'), preset('b')),
      ).presets,
    ).toEqual([preset('b')]);
    /* Back to the ones that come with the lab. */
    expect(merge(p(preset('a')), NOTHING, p(preset('a'))).presets).toBeNull();
  });
});

/** A server that keeps one row and says no to the older of two saves. */
function account(at = { version: 0, own: NOTHING }) {
  let held = at,
    down = false;
  return {
    get held() {
      return held;
    },
    down: (v: boolean) => (down = v),
    put: (o: Own) => (held = { version: held.version + 1, own: o }),
    send: vi.fn(async (o: Own, version: number): Promise<OwnReply> => {
      if (down) throw new Error('no connection');
      if (version !== held.version)
        return { status: 'stale', version: held.version, own: held.own };
      held = { version: version + 1, own: o };
      return { status: 'ok', version: held.version };
    }),
  };
}
function device(server: ReturnType<typeof account>, copy: unknown = null) {
  let kept: unknown = copy;
  const shown = vi.fn();
  const open = (reached = true) =>
    createOwnSync(
      {
        send: server.send,
        read: () => kept,
        write: (v) => (kept = JSON.parse(JSON.stringify(v))),
        show: shown,
        wait: 0,
      },
      reached ? { ...server.held } : null,
    );
  return {
    open,
    shown,
    get kept() {
      return kept;
    },
  };
}
describe('keeping it on the account', () => {
  it('what one device saved is there on the next', async () => {
    const server = account(),
      desk = device(server).open();
    desk.change(like('a'));
    await desk.flush();
    expect(device(server).open().now()).toEqual(like('a'));
  });
  it('nothing is sent when nothing changed', async () => {
    const server = account();
    await device(server).open().flush();
    expect(server.send).not.toHaveBeenCalled();
  });
  it('what a browser kept before there was an account goes up once, beside what is there', async () => {
    const server = account();
    server.put({ ...like('b'), singles: false });
    const old = { ...like('a'), keys: { undo: 'Q' } },
      desk = device(server, old),
      first = desk.open();
    expect(first.now()).toMatchObject({
      singles: false,
      keys: { undo: 'Q' },
      taste: { liked: ['b', 'a'] },
    });
    await first.flush();
    expect(server.held.own.taste.liked).toEqual(['b', 'a']);
    /* Unliked on another device: this browser's old copy does not bring it back. */
    server.put(like('b'));
    expect(desk.open().now().taste.liked).toEqual(['b']);
    expect(server.send).toHaveBeenCalledTimes(1);
  });
  it('two devices open at the same time lose nothing', async () => {
    const server = account(),
      one = device(server),
      two = device(server),
      a = one.open(),
      b = two.open();
    a.change(like('a'));
    await a.flush();
    b.change({ ...NOTHING, keys: { undo: 'Q' } });
    await b.flush();
    expect(two.shown).toHaveBeenCalledOnce();
    expect(server.held.own).toEqual({ ...like('a'), keys: { undo: 'Q' } });
    expect(b.dirty()).toBe(false);
  });
  it('a change made without a connection waits on the device and goes up later', async () => {
    const server = account(),
      desk = device(server),
      a = desk.open();
    server.down(true);
    a.change(like('a'));
    await a.flush();
    expect(a.dirty()).toBe(true);
    server.down(false);
    server.put(like('b'));
    /* The page could not read the account either. */
    const later = desk.open(false);
    expect(later.now()).toEqual(like('a'));
    await later.flush();
    expect(server.held.own.taste.liked).toEqual(['b', 'a']);
  });
  it('a page read before the last save does not bring the old one back', async () => {
    const server = account(),
      desk = device(server),
      page = { ...server.held };
    const a = desk.open();
    a.change(like('a'));
    await a.flush();
    const again = createOwnSync(
      {
        send: server.send,
        read: () => desk.kept,
        write: () => {},
        show: () => {},
      },
      page,
    );
    expect(again.now()).toEqual(like('a'));
    expect(again.dirty()).toBe(false);
  });
  it('a change made while another one is on its way goes up too', async () => {
    const server = account(),
      a = device(server).open();
    a.change(like('a'));
    const going = a.flush();
    a.change(like('a', 'b'));
    await going;
    expect(server.held.own).toEqual(like('a', 'b'));
  });
});
