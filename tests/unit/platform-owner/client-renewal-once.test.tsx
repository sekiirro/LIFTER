/** @vitest-environment happy-dom */
/** A renewal whose answer was lost is never recorded a second time. The server below keeps the rules of `record_renewal`: a known key gets its first receipt back before anything else is compared. */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFile, type File } from '../../../components/po/clients/kit';
import { Subscription } from '../../../components/po/clients/Subscription';
import { LiveClient } from '../../../components/po/clients/LiveClient';
import type { Client } from '../../../components/po/clients/model';
import type { Done } from '../../../components/po/clients/port';

type Ask = {
  subscription: string;
  revision: number;
  key: string;
  offer: string;
};
const at = vi.hoisted(() => ({
  file: null as unknown,
  /** Draws the real subscription section, with its renewal window. */
  window: false,
  sub: 's1',
  rev: 0,
  clock: 1,
  written: [] as {
    subscription: string;
    offer: string;
    key: string;
    revision: number;
  }[],
  /** The keys of every freeze and every agreement for a smaller package. */
  keys: [] as string[],
  /** What goes wrong with the next presses, in order. */
  trouble: [] as ('answer lost' | 'never arrived' | 'database silent')[],
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/clients/c1',
}));
vi.mock('../../../components/shell/wo/hooks', () => ({
  useShellCopy: () => ({ locale: 'en' }),
}));
vi.mock('../../../components/po/clients/Record', async (real) => ({
  ...(await real<object>()),
  Record: () => {
    const f = useFile();
    at.file = f;
    return at.window ? createElement(Subscription, { c: f.c }) : null;
  },
}));
const file = () =>
  ({
    id: 'c1',
    ws: 'w1',
    now: at.clock++,
    today: '2026-12-29',
    name: 'Nadia Hassan',
    username: 'nadia',
    wsName: 'Iron Gym',
    life: 'active',
    approved: true,
    closed: false,
    twins: [],
    people: {},
    weeks: [],
    events: [],
    refund: null,
    past: {
      terms: 0,
      count: at.rev + 1,
      since: '2026-12-01',
      money: [],
      pays: 0,
      reviews: 0,
      ice: [],
      readings: null,
    },
    metrics: [],
    asked: [],
    from: null,
    terms: Array.from({ length: at.rev + 1 }, (_, i) => ({
      id: `t${i}`,
      how: i ? 'renewal' : 'first',
      pack: { id: 'gold', version: 'v1', name: 'Gold', days: 30, tier: 1 },
      start: '2026-12-01',
      end: '2026-12-31',
      contract: '2026-12-31',
      minor: 100,
      cur: 'EGP',
      was: [],
      payments: [],
      freezes: [],
      checkins: [],
      cells: [],
    })),
    sub: {
      known: true,
      id: at.sub,
      renewRev: at.rev,
      freezeRev: 0,
      next: null,
      offers: [
        { id: 'gold', name: 'Gold', days: 30, minor: 100, cur: 'EGP' },
        { id: 'silver', name: 'Silver', days: 30, minor: 50, cur: 'EGP' },
      ],
    },
  }) as unknown as Client;
vi.mock('../../../app/(app)/client-file-actions', () => ({
  /* Not pressed here. */
  ...Object.fromEntries(
    'addNote addReading clientAnswers correctReading editNote olderNotes olderReadings olderTerms pinNote recoveryLink reviewCheckin searchNotes setGoal setIntake'
      .split(' ')
      .map((x) => [`${x}Action`, vi.fn()]),
  ),
  readClientAction: async () => file(),
  freezeClientAction: async (_: unknown, __: unknown, ask: Ask) => {
    at.keys.push(ask.key);
    throw new Error('no answer');
  },
  renewClientAction: async (_: unknown, ask: Ask): Promise<Done> => {
    const wrong = at.trouble.shift();
    if (wrong === 'never arrived') throw new Error('offline');
    const before = at.written.find((x) => x.key === ask.key);
    /* A key belongs to one request. With anything else in it, it is refused, every time. */
    if (
      before &&
      (before.subscription !== ask.subscription ||
        before.offer !== ask.offer ||
        before.revision !== ask.revision)
    )
      return { ok: false, why: 'changed' };
    if (!before) {
      if (ask.subscription !== at.sub || ask.revision !== at.rev)
        return { ok: false, why: 'changed' };
      at.written.push({
        subscription: ask.subscription,
        offer: ask.offer,
        key: ask.key,
        revision: ask.revision,
      });
      at.rev++;
    }
    if (wrong === 'answer lost') throw new Error('no answer');
    if (wrong === 'database silent') return { ok: false, why: 'failed' };
    return { ok: true };
  },
}));
vi.mock('../../../app/(app)/po-clients', () => ({
  ...Object.fromEntries(
    'dropDowngrade dropNote moveToSmaller setCoach smallerPackages'
      .split(' ')
      .map((x) => [`${x}Action`, vi.fn()]),
  ),
  planDowngradeAction: async (_: unknown, ask: Ask) => {
    at.keys.push(ask.key);
    throw new Error('no answer');
  },
}));

let root: Root;
const now = () => at.file as File;
const press = async (offer: string) => {
  let done!: Done;
  await act(async () => {
    done = await now().act(() => now().port.renew(offer));
  });
  return done;
};
beforeEach(async () => {
  sessionStorage.clear();
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(at, {
    sub: 's1',
    rev: 0,
    written: [],
    keys: [],
    trouble: [],
    window: false,
  });
  root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      createElement(LiveClient, {
        first: file(),
        said: {},
        place: null,
        list: '',
      }),
    ),
  );
});
afterEach(() => act(async () => root.unmount()));

describe('a renewal whose answer was lost', () => {
  it('written, then the same package again: the first receipt, one renewal', async () => {
    at.trouble = ['answer lost'];
    expect(await press('gold')).toEqual({ ok: false, why: 'unsure' });
    expect(now().c.sub!.renewRev).toBe(1);
    expect(await press('gold')).toEqual({ ok: true });
    expect(at.written).toHaveLength(1);
  });
  it('stays one renewal when the answer is lost again and again', async () => {
    at.trouble = ['answer lost', 'answer lost', 'never arrived'];
    while (at.trouble.length)
      expect(await press('gold')).toMatchObject({ why: 'unsure' });
    expect(await press('gold')).toEqual({ ok: true });
    expect(at.written).toHaveLength(1);
  });
  it('never written, then the same package again: one renewal', async () => {
    at.trouble = ['never arrived'];
    expect(await press('gold')).toMatchObject({ why: 'unsure' });
    expect(at.written).toHaveLength(0);
    expect(await press('gold')).toEqual({ ok: true });
    expect(at.written).toHaveLength(1);
  });
  it('another package is refused as stale, the page shows the truth, and a deliberate renewal then works', async () => {
    at.trouble = ['answer lost'];
    await press('gold');
    expect(await press('silver')).toEqual({ ok: false, why: 'changed' });
    expect(at.written.map((x) => x.offer)).toEqual(['gold']);
    expect(now().c.sub!.renewRev).toBe(1);
    expect(await press('silver')).toEqual({ ok: true });
    expect(at.written.map((x) => x.offer)).toEqual(['gold', 'silver']);
  });
  it('a database that did not answer settles nothing either, also after the page was read again', async () => {
    at.trouble = ['database silent'];
    expect(await press('gold')).toEqual({ ok: false, why: 'failed' });
    /* Any other change reads the file again. */
    await act(async () => {
      await now().act(async () => ({ ok: true }));
    });
    expect(now().c.sub!.renewRev).toBe(1);
    expect(await press('gold')).toEqual({ ok: true });
    expect(at.written).toHaveLength(1);
  });
  it('is forgotten when the client’s subscription is another one by now', async () => {
    at.trouble = ['never arrived'];
    at.rev = 3;
    await press('gold');
    Object.assign(at, { sub: 's2', rev: 0 });
    await act(async () => {
      await now().act(async () => ({ ok: true }));
    });
    expect(await press('gold')).toEqual({ ok: true });
    expect(at.written).toMatchObject([{ revision: 0 }]);
  });
  it('never sends the old key for another subscription, also at the same revision', async () => {
    at.trouble = ['answer lost'];
    await press('gold');
    Object.assign(at, { sub: 's2', rev: 0 });
    await act(async () => {
      await now().act(async () => ({ ok: true }));
    });
    expect(now().c.sub).toMatchObject({ id: 's2', renewRev: 0 });
    expect(await press('gold')).toEqual({ ok: true });
    expect(at.written).toMatchObject([
      { subscription: 's1', revision: 0 },
      { subscription: 's2', revision: 0 },
    ]);
  });
});
describe('the browser’s Back brings the page from before the press', () => {
  const open = async (first: Client) => {
    await act(async () => root.unmount());
    root = createRoot(document.createElement('div'));
    await act(async () =>
      root.render(
        createElement(LiveClient, { first, said: {}, place: null, list: '' }),
      ),
    );
  };
  it('is read again at once, so the renewal shows before anything can be pressed', async () => {
    const old = now().c;
    at.trouble = ['answer lost'];
    await press('gold');
    await open(old);
    expect(now().c.sub!.renewRev).toBe(1);
  });
  it('is not read again when nothing was pressed since', async () => {
    const same = file();
    at.rev = 5;
    await open(same);
    expect(now().c).toBe(same);
  });
});
describe('the tick for the received money, in the real window', () => {
  let host: HTMLElement;
  const tick = () => document.querySelector<HTMLInputElement>('.rn-got input')!;
  const click = (el: Element) =>
    act(async () => {
      (el as HTMLElement).click();
      await new Promise((r) => setTimeout(r, 0));
    });
  const go = () => click(document.querySelector('.cd-main')!);
  beforeEach(async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    vi.stubGlobal(
      'matchMedia',
      () =>
        ({
          matches: true,
          addEventListener() {},
          removeEventListener() {},
        }) as unknown as MediaQueryList,
    );
    /* Nothing is drawn here, so nothing moves either. */
    Element.prototype.animate = vi.fn(() => ({
      cancel() {},
      finish() {},
      pause() {},
      play() {},
      addEventListener() {},
      removeEventListener() {},
      finished: Promise.resolve(),
      ready: Promise.resolve(),
      currentTime: 0,
      startTime: 0,
      playbackRate: 1,
      playState: 'finished',
    })) as unknown as typeof Element.prototype.animate;
    at.window = true;
    host = document.createElement('div');
    document.body.append(host);
    await act(async () => root.unmount());
    root = createRoot(host);
    await act(async () =>
      root.render(
        createElement(LiveClient, {
          first: file(),
          said: {},
          place: null,
          list: '',
        }),
      ),
    );
    await click(
      [...document.querySelectorAll('button')].find((x) =>
        x.textContent!.includes('Record a renewal'),
      )!,
    );
    await click(tick());
  });
  afterEach(() => {
    host.remove();
    vi.unstubAllGlobals();
  });
  it('goes after “changed”: one press sends nothing, a new tick sends one deliberate renewal', async () => {
    /* A colleague was faster. */
    at.rev = 1;
    await go();
    expect(at.written).toHaveLength(0);
    expect(tick().checked).toBe(false);
    expect(document.querySelector('#rn-e')).toBeNull();
    await go();
    expect(at.written).toHaveLength(0);
    expect(document.querySelector('#rn-e')).not.toBeNull();
    await click(tick());
    await go();
    expect(at.written).toMatchObject([{ offer: 'gold', revision: 1 }]);
  });
  it('after a lost answer the file is asked: what was written closes the window, and nothing is left to press', async () => {
    at.trouble = ['answer lost'];
    await go();
    expect(at.written).toHaveLength(1);
    expect(tick()).toBeNull();
    expect(now().told).toContain('Renewal recorded: Gold');
  });
  it('stays when it was never written, and the same press is sent again', async () => {
    at.trouble = ['never arrived'];
    await go();
    expect(at.written).toHaveLength(0);
    expect(tick().checked).toBe(true);
    await go();
    expect(at.written).toMatchObject([{ offer: 'gold', revision: 0 }]);
    expect(tick()).toBeNull();
  });
});
it.each([
  ['a freeze', () => now().port.freeze(7)],
  [
    'an agreed smaller package',
    () =>
      now().port.less!.plan({
        id: 'gold',
        minor: 100,
        cur: 'EGP',
      } as Parameters<NonNullable<File['port']['less']>['plan']>[0]),
  ],
])(
  '%s repeats its key for one subscription and takes a new one for the next',
  async (_, go) => {
    const send = () => act(async () => void (await now().act(go)));
    await send();
    await send();
    at.sub = 's2';
    await act(async () => {
      await now().act(async () => ({ ok: true }));
    });
    await send();
    expect(at.keys[1]).toBe(at.keys[0]);
    expect(at.keys[2]).not.toBe(at.keys[0]);
  },
);
it('after a normal success a deliberate second renewal still works', async () => {
  expect(await press('gold')).toEqual({ ok: true });
  expect(await press('gold')).toEqual({ ok: true });
  expect(at.written).toHaveLength(2);
  expect(at.written.map((x) => x.revision)).toEqual([0, 1]);
});
