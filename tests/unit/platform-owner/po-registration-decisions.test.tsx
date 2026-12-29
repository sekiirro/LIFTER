// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('../../../app/(app)/po-registration-approvals', () => ({}));
import {
  ApprovalsContext,
  Stories,
  useReview,
  type Approval,
  type ApprovalsPort,
  type Outcome,
  type Review,
} from '../../../components/po/approvals/store';
import type {
  Detail,
  Item,
} from '../../../lib/platform-owner/registration-approvals';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/* What happens to a decision when its answer is late, lost, or no longer fits: with money, that is where mistakes are made. */
const story = (over: Partial<Detail> = {}) =>
  ({
    id: 'p1',
    name: 'Nour',
    signup: '2026-12-20T10:00:00Z',
    tab: 'pending',
    pkg: 'Strength',
    total: '1000',
    currency: 'EGP',
    parts: [{ seq: 1, minor: '1000', offset: 0 }],
    leaving: false,
    receipt: null,
    decided: null,
    started: null,
    subscription: null,
    dues: null,
    ...over,
  }) as Detail;
const item = {
  id: 'p1',
  name: 'Nour',
  signup: '2026-12-20T10:00:00Z',
  tab: 'pending',
  pkg: 'Strength',
  minor: '1000',
  currency: 'EGP',
} as Item;
const DAY = '2026-12-21';

function world() {
  const sent: Approval[] = [];
  const answers: ((x: unknown) => void)[] = [];
  const detail = vi.fn(async (): Promise<Detail | null> => story());
  const port = {
    ways: { resume: true, seats: true, correct: true },
    list: async () => null,
    detail,
    approve: (a: Approval) => {
      sent.push(a);
      return new Promise((done, fail) =>
        answers.push((x) => (x instanceof Error ? fail(x) : done(x))),
      );
    },
    reject: async () => ({ status: 'ok', value: { id: 'p1' } }),
  } as unknown as ApprovalsPort;
  const stories = new Stories(port);
  stories.learn([story()]);
  const outcomes: Outcome[] = [];
  const roots: Root[] = [];
  const open = async () => {
    const seen: { now: Review } = { now: null! };
    const root = createRoot(document.createElement('div'));
    roots.push(root);
    const settle = (_: Item, o: Outcome) => void outcomes.push(o);
    function Card() {
      const review = useReview(item, settle, DAY);
      useEffect(() => {
        seen.now = review;
      });
      return null;
    }
    await act(async () =>
      root.render(
        <ApprovalsContext
          value={{
            ws: 'w',
            port,
            stories,
            query: {} as never,
            first: null,
            old: false,
            tell: () => {},
          }}
        >
          <Card />
        </ApprovalsContext>,
      ),
    );
    return { seen, close: () => act(async () => root.unmount()) };
  };
  return { sent, answers, detail, stories, outcomes, open, roots };
}
let w: ReturnType<typeof world>;
afterEach(async () => {
  for (const r of w.roots) await act(async () => r.unmount());
});

describe('a decision on its way', () => {
  it('stays locked after leaving, and goes again as the same request on the same day', async () => {
    w = world();
    const first = await w.open();
    await act(async () => void first.seen.now.approve());
    await first.close();
    await act(async () => w.answers[0]!(new Error('no_answer')));
    const back = await w.open();
    expect(back.seen.now).toMatchObject({
      trouble: 'unavailable',
      locked: true,
      day: DAY,
    });
    await act(async () => {
      back.seen.now.setDay('2026-12-22');
      back.seen.now.setAsking(true);
    });
    expect(back.seen.now).toMatchObject({ day: DAY, asking: false });
    await act(async () => void back.seen.now.approve());
    expect(w.sent.map((a) => [a.key, a.day])).toEqual([
      [w.sent[0]!.key, DAY],
      [w.sent[0]!.key, DAY],
    ]);
    await act(async () =>
      w.answers[1]!({
        status: 'ok',
        value: { id: 'p1', minor: '1000', currency: 'EGP', day: DAY, at: 0 },
      }),
    );
    expect(w.outcomes).toMatchObject([
      { kind: 'approved', receipt: { day: DAY } },
    ]);
    expect(w.stories.flights.size).toBe(0);
  });

  it('says "checking" only while it asks again, and stays unsure however often no answer comes', async () => {
    w = world();
    const { seen } = await w.open();
    await act(async () => void seen.now.approve());
    expect(seen.now).toMatchObject({ unsure: null, checking: false });
    for (const i of [0, 1, 2]) {
      await act(async () => w.answers[i]!(new Error('no_answer')));
      expect(seen.now).toMatchObject({
        unsure: 'approve',
        checking: false,
        locked: true,
        day: DAY,
      });
      await act(async () => void seen.now.check());
      expect(seen.now).toMatchObject({ unsure: 'approve', checking: true });
    }
    expect(w.outcomes).toEqual([]);
    expect(
      new Set(w.sent.map((a) => `${a.key} ${a.day} ${a.minor}`)).size,
    ).toBe(1);
    await act(async () =>
      w.answers[3]!({
        status: 'ok',
        value: { id: 'p1', minor: '1', currency: 'EGP', day: DAY, at: 1 },
      }),
    );
    expect(w.outcomes).toHaveLength(1);
  });
  it('is heard once, by whoever has the person open when the answer comes', async () => {
    w = world();
    const first = await w.open();
    await act(async () => void first.seen.now.approve());
    await first.close();
    const back = await w.open();
    expect(back.seen.now.busy).toBe('approve');
    await act(async () => void back.seen.now.approve());
    expect(w.sent).toHaveLength(1);
    await act(async () =>
      w.answers[0]!({
        status: 'ok',
        value: { id: 'p1', minor: '1000', currency: 'EGP', day: DAY, at: 0 },
      }),
    );
    expect(w.outcomes).toHaveLength(1);
  });

  it('claims nothing about someone else’s decision it cannot read', async () => {
    w = world();
    const card = await w.open();
    w.detail.mockResolvedValue(null);
    await act(async () => void card.seen.now.approve());
    await act(async () => w.answers[0]!({ status: 'stale_state' }));
    expect(w.outcomes).toEqual([{ kind: 'taken', detail: null }]);
  });

  it('shows a corrected amount before it can be sent, and sends it as a new request', async () => {
    w = world();
    const { seen } = await w.open();
    await act(async () => void seen.now.approve());
    await act(async () => w.answers[0]!({ status: 'invalid_input' }));
    expect(seen.now.due.minor).toBe('1000');
    w.detail.mockResolvedValue(
      story({ total: '900', parts: [{ seq: 1, minor: '900', offset: 0 }] }),
    );
    await act(async () => seen.now.reload());
    expect(seen.now).toMatchObject({
      due: { minor: '900' },
      was: { minor: '1000' },
      day: null,
    });
    expect(w.sent).toHaveLength(1);
    await act(async () => seen.now.setDay(DAY));
    await act(async () => void seen.now.approve());
    expect(w.sent.map((a) => a.minor)).toEqual(['1000', '900']);
    expect(w.sent[1]!.key).not.toBe(w.sent[0]!.key);
  });

  it('asks for the day again when the page reads another amount, and changes nothing about an open request', async () => {
    w = world();
    const dearer = story({
      total: '900',
      parts: [{ seq: 1, minor: '900', offset: 0 }],
    });
    const { seen } = await w.open();
    await act(async () => seen.now.take(story()));
    expect(seen.now).toMatchObject({ day: DAY, was: null });
    await act(async () => void seen.now.approve());
    await act(async () => seen.now.take(dearer));
    expect(seen.now.due.minor).toBe('1000');
    await act(async () => w.answers[0]!(new Error('no_answer')));
    await act(async () => seen.now.take(dearer));
    expect(seen.now).toMatchObject({ due: { minor: '1000' }, day: DAY });
    w = world();
    const other = await w.open();
    await act(async () => other.seen.now.take(dearer));
    expect(other.seen.now).toMatchObject({
      due: { minor: '900' },
      was: { minor: '1000' },
      day: null,
    });
  });

  it('sends the amount that is on the screen', async () => {
    w = world();
    w.stories.learn([
      story({ parts: [{ seq: 1, minor: '900', offset: 0 }] as never }),
    ]);
    const card = await w.open();
    await act(async () => void card.seen.now.approve());
    expect(w.sent[0]!.minor).toBe('1000');
    await act(async () => w.answers[0]!({ status: 'invalid_input' }));
    expect(w.outcomes).toEqual([]);
  });
});
