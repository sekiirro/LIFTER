/** @vitest-environment happy-dom */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Checkins } from '../../../components/po/clients/Checkins';
import {
  FileProvider,
  LangProvider,
  type File,
} from '../../../components/po/clients/kit';
import type { Client } from '../../../components/po/clients/model';
import type { Done, Port } from '../../../components/po/clients/port';

/* The check-ins of the shared client file: a reader whose openings are written down, and one whose are not. */

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => nav.params,
}));

const NOW = Date.parse('2026-12-27T12:00:00Z');
const sent = (id: string, k: number, on: string, seen: string | null) => ({
  id,
  k,
  asked: on,
  sent: on,
  until: null,
  seen,
  by: seen ? 'me' : null,
  mark: null,
  why: null,
  open: false,
});
const old = sent('old', 1, '2026-12-19T10:00:00Z', '2026-12-19T12:00:00Z'),
  waiting = sent('waiting', 2, '2026-12-27T08:00:00Z', null);
const week = (x: { k: number }, state: string) => ({
  type: 'week',
  k: x.k,
  from: '2026-12-13',
  to: '2026-12-19',
  len: 7,
  part: 1,
  ask: null,
  x,
  state,
});
const client = (over: object = {}) =>
  ({
    id: 'c1',
    me: 'me',
    today: '2026-12-27',
    now: NOW,
    name: 'Nadia Hassan',
    approved: true,
    closed: false,
    coach: null,
    people: {},
    terms: [
      {
        id: 't1',
        how: 'first',
        pack: { id: 'p1', version: 'v1', name: 'Gold', days: 90, tier: 2 },
        start: '2026-12-13',
        end: '2027-03-13',
        checkins: [old, waiting],
        cells: [week(old, 'answered'), week(waiting, 'waiting')],
      },
    ],
    weeks: [],
    metrics: [],
    intake: { state: 'none', form: null, choices: [] },
    past: { terms: 0, readings: null },
    ...over,
  }) as unknown as Client;
const said = { answers: [] } as unknown as File['answers'][string];

let host: HTMLDivElement, root: Root;
const reviewed = vi.fn(async (): Promise<Done> => ({ ok: true }));
const portOf = (open?: (id: string) => Promise<Done>) =>
  ({ reviewed, ...(open && { open }) }) as unknown as Port;
const press = (code: string) =>
  act(async () => {
    window.dispatchEvent(
      new KeyboardEvent('keydown', { code, key: code.slice(3).toLowerCase() }),
    );
  });
const draw = async (
  port: Port,
  over: object = {},
  answers: File['answers'] = { old: said, waiting: said },
  unread: string[] = [],
  look: File['look'] = async () => null,
) => {
  const file = {
    c: client(over),
    port,
    act: (what: () => Promise<Done>) => what(),
    doubt: null,
    past: { terms: '', readings: '' },
    olderTerms: vi.fn(),
    olderReadings: vi.fn(),
    answers,
    unread: new Set(unread),
    ask: vi.fn(),
    drafts: {},
    look: vi.fn(look),
    tell: vi.fn(),
  } as unknown as File;
  await act(async () =>
    root.render(
      createElement(
        MotionConfig,
        { reducedMotion: 'always' },
        createElement(
          LangProvider,
          { value: 'en' },
          createElement(
            FileProvider,
            { value: file },
            createElement(Checkins, { c: file.c }),
          ),
        ),
      ),
    ),
  );
  return file;
};
const mark = () =>
  [...host.querySelectorAll<HTMLButtonElement>('.sky-go')].find((x) =>
    x.textContent!.includes('Mark as reviewed'),
  )!;
const click = (x: HTMLElement) => act(async () => x.click());
const named = (word: string) =>
  [...document.querySelectorAll('button')].find(
    (x) => x.textContent!.trim() === word,
  )!;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  window.matchMedia = vi.fn().mockReturnValue({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  Element.prototype.scrollTo = vi.fn() as never;
  nav.params = new URLSearchParams();
  reviewed.mockClear();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('who coaches the client', () => {
  it('says another coach when somebody does and is not named', async () => {
    await draw(portOf(), { assigned: true });
    expect(host.textContent).toContain('Another coach’s client');
    expect(host.textContent).not.toContain('Nobody coaches');
  });
  it('says nobody when nobody does, and on a file that does not carry the field', async () => {
    await draw(portOf(), { assigned: false });
    expect(host.textContent).toContain('Nobody coaches this client');
    await draw(portOf());
    expect(host.textContent).toContain('Nobody coaches this client');
    expect(host.textContent).not.toContain('Another coach');
  });
  it('still names a coach who is named', async () => {
    await draw(portOf(), {
      assigned: true,
      coach: 'ali',
      people: { ali: { id: 'ali', name: 'Ali Samir', role: 'trainer' } },
    });
    expect(host.textContent!.replace(/\p{Cf}/gu, '')).toContain(
      'Ali coaches Nadia',
    );
  });
});

describe('opening before reviewing', () => {
  it('opens the selected waiting one once, and lets it be marked only after the answer', async () => {
    let yes: (done: Done) => void = () => {};
    const open = vi.fn(() => new Promise<Done>((r) => (yes = r))),
      port = portOf(open);
    await draw(port);
    expect(open.mock.calls).toEqual([['waiting']]);
    expect(mark().disabled).toBe(true);
    await click(mark());
    expect(named('Cancel')).toBeUndefined();
    await act(async () => yes({ ok: true }));
    expect(mark().disabled).toBe(false);
    await click(mark());
    const all = [...document.querySelectorAll<HTMLButtonElement>('.cd-main')];
    await click(all.at(-1)!);
    expect(reviewed.mock.calls).toEqual([['waiting']]);
    /* The file is read again, and the tab left and entered: no second call. */
    await draw(port);
    await act(async () => root.unmount());
    root = createRoot(host);
    await draw(port);
    expect(open).toHaveBeenCalledTimes(1);
    expect(mark().disabled).toBe(false);
  });
  it('waits for the answers, and says so when they cannot be read', async () => {
    const open = vi.fn(async (): Promise<Done> => ({ ok: true })),
      port = portOf(open);
    await draw(port, {}, { old: said });
    expect(open).not.toHaveBeenCalled();
    expect(mark().disabled).toBe(true);
    await draw(port, {}, { old: said }, ['waiting']);
    expect(open).not.toHaveBeenCalled();
    expect(host.textContent).toContain('once its answers are read');
    await draw(port);
    expect(open).toHaveBeenCalledTimes(1);
    expect(mark().disabled).toBe(false);
  });
  it('never opens a reviewed one, nor one that is only pointed at', async () => {
    nav.params = new URLSearchParams('week=1');
    const open = vi.fn(async (): Promise<Done> => ({ ok: true }));
    await draw(portOf(open));
    await act(async () => {
      host.querySelector('button[data-k="2"]')!.dispatchEvent(
        new PointerEvent('pointerover', {
          bubbles: true,
          pointerType: 'mouse',
        }),
      );
    });
    expect(open).not.toHaveBeenCalled();
  });
  for (const [name, fail] of [
    ['is refused', async (): Promise<Done> => ({ ok: false, why: 'failed' })],
    ['gets no reply', () => Promise.reject(new Error('gone'))],
  ] as const)
    it(`tells the coach when it ${name}, marks nothing, and tries again on request`, async () => {
      const open = vi
        .fn<(id: string) => Promise<Done>>()
        .mockImplementationOnce(fail)
        .mockResolvedValue({ ok: true });
      await draw(portOf(open));
      expect(host.querySelector('[role=alert]')!.textContent).toContain(
        'so it can’t be marked yet. Nothing was marked.',
      );
      expect(mark().disabled).toBe(true);
      /* The key for reviewing is closed as well. */
      await act(async () => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { code: 'KeyR', key: 'r' }),
        );
      });
      expect(named('Cancel')).toBeUndefined();
      expect(reviewed).not.toHaveBeenCalled();
      expect(open).toHaveBeenCalledTimes(1);
      await click(named('Try again'));
      expect(open).toHaveBeenCalledTimes(2);
      expect(host.querySelector('[role=alert]')).toBeNull();
      expect(mark().disabled).toBe(false);
    });
});

describe('when trying again cannot help', () => {
  it('reads the file again when somebody was first, and offers no second try', async () => {
    const open = vi.fn(async (): Promise<Done> => ({
        ok: false,
        why: 'changed',
      })),
      port = portOf(open),
      /* Read again: a colleague has reviewed it. */
      done = { ...waiting, seen: '2026-12-27T11:00:00Z' },
      later = client({
        terms: [
          {
            ...client().terms[0]!,
            checkins: [old, done],
            cells: [week(old, 'answered'), week(done, 'answered')],
          },
        ],
      });
    const file = await draw(port, {}, undefined, [], async () => later);
    expect(open).toHaveBeenCalledTimes(1);
    expect(file.look).toHaveBeenCalledTimes(1);
    expect(vi.mocked(file.tell).mock.calls).toEqual([
      ['Somebody changed this first. You see it as it is now.'],
    ]);
    expect(host.textContent).toContain('It changed meanwhile');
    expect(named('Try again')).toBeUndefined();
    expect(mark().disabled).toBe(true);
    await draw(port, { terms: later.terms });
    expect(host.querySelector('[role=alert]')).toBeNull();
    expect(mark()).toBeUndefined();
    expect(open).toHaveBeenCalledTimes(1);
    expect(reviewed).not.toHaveBeenCalled();
  });
  it('may be tried again when the file could not be read either', async () => {
    const open = vi.fn(async (): Promise<Done> => ({
      ok: false,
      why: 'changed',
    }));
    const file = await draw(portOf(open));
    expect(vi.mocked(file.tell).mock.lastCall).toEqual([null]);
    expect(named('Try again')).toBeDefined();
    expect(mark().disabled).toBe(true);
  });
  it('says that the right is gone, reads nothing, and offers no second try', async () => {
    const open = vi.fn(async (): Promise<Done> => ({
      ok: false,
      why: 'denied',
    }));
    const file = await draw(portOf(open));
    expect(host.querySelector('[role=alert]')!.textContent).toBe(
      'Your account cannot do this any more. Sign in again.',
    );
    expect(named('Try again')).toBeUndefined();
    expect(file.look).not.toHaveBeenCalled();
    expect(mark().disabled).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
  });
});

describe('the deadline of a review, where the reader is told', () => {
  const HOUR = 3_600_000;
  const withDue = (due: string | null, now = NOW, over: object = {}) => {
    const x = { ...waiting, due, ...over },
      late =
        now > (due ? Date.parse(due) : Date.parse(waiting.sent) + 24 * HOUR);
    return {
      now,
      terms: [
        {
          ...client().terms[0]!,
          checkins: [old, x],
          cells: [week(old, 'answered'), week(x, late ? 'late' : 'waiting')],
        },
      ],
    };
  };
  const words = () => host.textContent!.replace(/\p{Cf}/gu, '');
  const ok = () => vi.fn(async (): Promise<Done> => ({ ok: true }));

  it('counts what is left from the deadline, not from the sending', async () => {
    /* Sent 40 hours ago and taken over since: six hours are left. */
    const now = NOW + 36 * HOUR;
    await draw(
      portOf(ok()),
      withDue(new Date(now + 6 * HOUR).toISOString(), now),
    );
    expect(words()).toContain('6 hours left to review');
    expect(words()).toContain('Review due 29 Dec, 8:00 am');
    expect(words()).not.toMatch(/\blate\b/);
    expect(mark().disabled).toBe(false);
  });
  it('is late from the deadline on', async () => {
    /* Sent 4 hours ago, the deadline was 3 hours ago. */
    await draw(portOf(ok()), withDue(new Date(NOW - 3 * HOUR).toISOString()));
    expect(words()).toContain('Review is 3 hours late');
    expect(words()).toContain('Review due 27 Dec, 11:00 am');
    expect(mark().disabled).toBe(false);
  });
  it('asks for nothing when nobody has to review it now', async () => {
    const open = ok();
    await draw(portOf(open), {
      ...withDue(null, NOW + 72 * HOUR, { idle: true }),
      coach: 'ali',
      people: { ali: { id: 'ali', name: 'Ali Samir', role: 'trainer' } },
    });
    expect(words()).toContain('Nobody has to review it now');
    /* In the line of weeks too: its own look, and words that wait for nothing. */
    const disc = host.querySelector<HTMLElement>('.rv-week[data-k="2"]')!;
    expect(disc.dataset.s).toBe('sent');
    expect(disc.querySelector('small')!.textContent).toBe('sent');
    expect(disc.textContent).toContain('sent, nobody has to review it now');
    expect(words()).not.toMatch(
      /\blate\b|left to review|Review due|Waiting for/,
    );
    expect(host.querySelector('.ck-seen .c24')).toBeNull();
    /* Three days after the sending, and still not in the colour of a late one. */
    expect(host.querySelector<HTMLElement>('.ck-seen')!.dataset.s).toBe('sent');
    expect(mark()).toBeUndefined();
    expect(open).not.toHaveBeenCalled();
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { code: 'KeyR', key: 'r' }),
      );
    });
    expect(named('Cancel')).toBeUndefined();
    expect(reviewed).not.toHaveBeenCalled();
  });
  for (const [name, over] of [
    ['is not there', {}],
    ['is empty', withDue(null)],
  ] as const)
    it(`gives an owner 24 hours from the sending when it ${name}`, async () => {
      await draw(portOf(), over);
      expect(words()).toContain('20 hours left to review');
      expect(words()).not.toContain('Review due');
      expect(mark().disabled).toBe(false);
      await draw(portOf(), { ...over, now: NOW + 26 * HOUR });
      expect(words()).toContain('Review is 6 hours late');
      expect(mark().disabled).toBe(false);
    });
  it('counts for an owner too, in the words the page always had', async () => {
    await draw(portOf(), withDue(new Date(NOW + 22 * HOUR).toISOString()));
    expect(words()).toContain('22 hours left to review');
    expect(words()).not.toContain('Review due');
  });
});

describe('the client’s own coach reads the file', () => {
  const mine = {
    coach: 'me',
    assigned: true,
    people: { me: { id: 'me', name: 'Karim Mahmoud', role: 'trainer' } },
  };
  const words = () => host.textContent!.replace(/\p{Cf}/gu, '');
  const ok = async (): Promise<Done> => ({ ok: true });
  it('is told that the client is theirs, not who they are', async () => {
    await draw(portOf(ok), mine);
    expect(words()).toContain('You coach Nadia');
    expect(words()).not.toContain('Karim');
    await draw(portOf(ok), { ...mine, now: NOW + 26 * 3_600_000 });
    expect(words()).toContain('Your review is 6 hours late');
    expect(words()).not.toContain('Karim');
  });
  it('hears nothing about cover, before or after', async () => {
    const file = await draw(portOf(ok), mine);
    await click(mark());
    expect(document.body.textContent).not.toContain('cover');
    const all = [...document.querySelectorAll<HTMLButtonElement>('.cd-main')];
    await click(all.at(-1)!);
    expect(reviewed).toHaveBeenCalledTimes(1);
    expect(file.tell).not.toHaveBeenCalled();
  });
});

describe('reviewing for another coach (ACCEPTANCE 53, 54)', () => {
  const ok = async (): Promise<Done> => ({ ok: true });
  const review = async (answer: object, over: object = { assigned: true }) => {
    reviewed.mockResolvedValueOnce(answer as Done);
    const file = await draw(portOf(ok), over);
    await click(mark());
    const before = document.body.textContent!;
    const all = [...document.querySelectorAll<HTMLButtonElement>('.cd-main')];
    await click(all.at(-1)!);
    return { before, told: vi.mocked(file.tell).mock.calls.flat() };
  };
  it('53: says before that it is cover, and promises nothing', async () => {
    const { before } = await review({ ok: true });
    expect(before).toContain(
      'Another coach’s client. This is cover, 0.5 point if accepted.',
    );
  });
  for (const [name, coverage, line] of [
    [
      'earned',
      { eligible: true, status: 'earned', points: 0.5 },
      'Recorded. The cover counted: 0.5 point for you.',
    ],
    [
      'held, without saying why',
      { eligible: true, status: 'held', points: 0, reason: 'mutual_cover' },
      'Recorded. The cover is waiting to be checked before it counts.',
    ],
    [
      'nothing, and the reason',
      {
        eligible: false,
        status: 'none',
        points: 0,
        reason: 'answers_not_opened',
      },
      'Recorded. It did not count as cover: opening it first was not recorded.',
    ],
    [
      'nothing, where no reason came or an unknown one',
      { eligible: false, status: 'none', points: 0, reason: 'new_rule' },
      'Recorded. It did not count as cover.',
    ],
    [
      'that no answer about it came',
      undefined,
      'Recorded. Whether this cover counts did not come back. You will find it in My work.',
    ],
  ] as const)
    it(`54: says after it ${name}`, async () => {
      const { told } = await review({ ok: true, coverage });
      expect(told).toEqual([line]);
    });
  it('says nothing of its own when it was not recorded, or only the answer got lost', async () => {
    expect((await review({ ok: false, why: 'changed' })).told).toEqual([]);
    await act(async () => root.unmount());
    root = createRoot(host);
    expect((await review({ ok: true, late: true })).told).toEqual([]);
  });
  it('is no cover where nobody coaches the client', async () => {
    const { before, told } = await review(
      {
        ok: true,
        coverage: {
          status: 'none',
          points: 0,
          reason: 'no_responsible_coach',
        },
      },
      { assigned: false },
    );
    expect(before).not.toContain('cover');
    expect(told).toEqual([]);
  });
});

describe('a review somebody else reported', () => {
  const reported = {
    ...waiting,
    seen: '2026-12-27T09:00:00Z',
    by: 'ali',
    mark: 'reported',
  };
  const over = {
    people: { ali: { id: 'ali', name: 'Ali Samir', role: 'trainer' } },
    terms: [
      {
        ...client().terms[0]!,
        checkins: [old, reported],
        cells: [week(old, 'answered'), week(reported, 'answered')],
      },
    ],
  };
  beforeEach(() => {
    nav.params = new URLSearchParams('week=2');
  });
  it('is only read where the reader may not confirm it', async () => {
    await draw({ ...portOf(), confirms: false } as unknown as Port, over);
    expect(host.textContent).toContain('Reviewed in');
    expect(host.textContent!.replace(/\p{Cf}/gu, '')).toContain('by Ali Samir');
    expect(host.textContent).not.toContain('Confirm this review');
    await press('KeyR');
    expect(named('Cancel')).toBeUndefined();
    expect(reviewed).not.toHaveBeenCalled();
  });
  it('can be confirmed by an owner, whose port says nothing about it', async () => {
    await draw(portOf(), over);
    await click(named('Confirm this review'));
    const all = [...document.querySelectorAll<HTMLButtonElement>('.cd-main')];
    await click(all.at(-1)!);
    expect(reviewed.mock.calls).toEqual([['waiting']]);
  });
});

describe('an owner’s port, without either', () => {
  it('can mark at once, also before the answers are here, and asks nothing new', async () => {
    const file = await draw(portOf(), {}, {});
    expect(mark().disabled).toBe(false);
    expect(mark().hasAttribute('disabled')).toBe(false);
    expect(host.querySelector('.ck-whose')).toBeNull();
    expect(vi.mocked(file.ask).mock.calls).toEqual([
      [['old', 'waiting', 'old']],
    ]);
    await click(mark());
    expect(document.body.textContent).not.toContain('cover');
    const all = [...document.querySelectorAll<HTMLButtonElement>('.cd-main')];
    await click(all.at(-1)!);
    expect(reviewed.mock.calls).toEqual([['waiting']]);
    expect(file.tell).not.toHaveBeenCalled();
  });
});
