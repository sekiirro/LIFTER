// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApprovalsContext,
  Stories,
  useQueue,
  useReview,
  type ApprovalsPort,
  type Queue,
  type Review,
} from '../../../components/po/approvals/store';
import {
  isQuery,
  pageFrom,
  queryFrom,
  storyFrom,
  type Detail,
  type Item,
  type Query,
  type Reading,
} from '../../../lib/platform-owner/registration-approvals';

const story = (id: string, more: Record<string, unknown> = {}) => ({
  client_id: id,
  name: 'Salma Adel',
  signup_time: '2026-12-20T08:00:00Z',
  approval_state: 'pending-approval',
  package_name: 'Transform 12',
  price_minor: '402000',
  currency: 'EGP',
  installments: [
    { seq: 1, amount_minor: '150000', day_offset: 0 },
    { seq: 2, amount_minor: '252000', day_offset: 30 },
  ],
  receipt_date: null,
  subscription_id: null,
  leaving: false,
  decided_on: null,
  started_on: null,
  started_by: null,
  dues: null,
  ...more,
});
const answer = (ids: string[], more: Record<string, unknown> = {}) => ({
  status: 'ok',
  tab: 'pending-approval',
  page: 1,
  matched: ids.length,
  totals: { pending: ids.length, approved: 2, rejected: 0 },
  packages: ['Transform 12'],
  currencies: ['EGP'],
  pending_first_payments: [
    { currency: 'EGP', amount_minor: '99999999999999999999' },
  ],
  items: ids.map((id) => ({
    client_id: id,
    name: `Person ${id}`,
    signup_time: '2026-12-20T08:00:00Z',
    approval_state: 'pending-approval',
    package_name: 'Transform 12',
    first_amount_minor: '150000',
    currency: 'EGP',
  })),
  stories: ids.map((id) => story(id)),
  ...more,
});
const reading = (ids: string[], more = {}) => pageFrom(answer(ids, more), 5)!;

describe('what the database says', () => {
  it('reads a page and never loses a digit of a sum', () => {
    const r = reading(['a', 'b']);
    expect(r.list.expected).toEqual([
      { currency: 'EGP', minor: '99999999999999999999' },
    ]);
    expect(r.stories[0]!.parts[1]).toEqual({
      seq: 2,
      minor: '252000',
      offset: 30,
    });
  });

  it('refuses an answer with one damaged amount, date or currency instead of showing part of it', () => {
    for (const bad of [
      { price_minor: 402000 },
      { price_minor: '4020.00' },
      { currency: 'EG' },
      { receipt_date: '20-12-2026' },
      { signup_time: 'yesterday' },
      { installments: [] },
      { approval_state: 'maybe' },
    ])
      expect(storyFrom({ status: 'ok', item: story('a', bad) })).toBeNull();
    expect(pageFrom({ status: 'not_permitted' }, 1)).toBeNull();
    expect(pageFrom(null, 1)).toBeNull();
  });

  it('keeps apart plans that were delivered, a start by the owner, and no start', () => {
    const started = (more: Record<string, unknown>) =>
      storyFrom({ status: 'ok', item: story('a', more) })!.started;
    expect(started({ started_on: '2026-12-22', started_by: 'plans' })).toEqual({
      on: '2026-12-22',
      by: 'plans',
    });
    expect(
      started({ started_on: '2026-12-22', started_by: 'owner' }),
    ).toMatchObject({ by: 'owner' });
    expect(started({})).toBeNull();
  });

  it('has a place for an account whose name was deleted', () => {
    expect(
      storyFrom({ status: 'ok', item: story('a', { name: null }) })!.name,
    ).toBe('');
  });
});

describe('the address', () => {
  const from = (text: string) => {
    const p = new URLSearchParams(text);
    return queryFrom((k) => p.get(k));
  };
  it('never orders amounts of different currencies', () => {
    expect(from('sort=payment_high').sort).toBe('oldest');
    expect(from('sort=payment_high&currency=EGP').sort).toBe('payment_high');
    expect(from('tab=approved').sort).toBe('newest');
  });
  it('forgives nonsense', () => {
    expect(from('tab=x&page=-3&currency=egp&sort=y')).toEqual({
      tab: 'pending',
      q: '',
      pkg: '',
      currency: '',
      sort: 'oldest',
      page: 1,
    });
    expect(isQuery(from(''))).toBe(true);
    expect(isQuery({ ...from(''), page: 1.5 })).toBe(false);
    expect(isQuery({ ...from(''), q: 'x'.repeat(201) })).toBe(false);
    expect(isQuery(null)).toBe(false);
  });
});

describe('deciding', () => {
  let root: Root;
  const port = {
    list: vi.fn<ApprovalsPort['list']>(),
    detail: vi.fn<ApprovalsPort['detail']>(),
    approve: vi.fn<ApprovalsPort['approve']>(),
    reject: vi.fn<ApprovalsPort['reject']>(),
  };
  const whole: ApprovalsPort = {
    ...port,
    ways: { resume: true, seats: true, correct: true },
  };
  const tell = vi.fn();
  let stories: Stories;
  let queue: Queue;
  let review: Review;
  const Q: Query = queryFrom(() => null);
  function Card({ item }: { item: Item }) {
    const r = useReview(item, queue.settle);

    review = r;
    return null;
  }
  function Page({ open }: { open: string | null }) {
    const q = useQueue('Deleted client');

    queue = q;
    const row = q.rows.find((r) => r.item.id === open && !r.outcome);
    return row ? <Card key={row.item.id} item={row.item} /> : null;
  }
  const show = (
    open: string | null,
    first: Reading | null = reading(['a', 'b']),
    query = Q,
    old = false,
  ) =>
    act(async () => {
      const value = {
        ws: 'w',
        port: whole,
        stories,
        query,
        first: Promise.resolve(first),
        old,
        tell,
      };
      root.render(
        <ApprovalsContext value={value}>
          <Page open={open} />
        </ApprovalsContext>,
      );
      await new Promise((r) => setTimeout(r, 0));
    });
  const now = () =>
    new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const receipt = (id: string) => ({
    status: 'ok' as const,
    value: { id, minor: '150000', currency: 'EGP', day: now(), at: 1 },
  });

  beforeEach(() => {
    (
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    for (const f of Object.values(port)) f.mockReset();
    tell.mockReset();
    port.list.mockImplementation(async () => reading(['b']));
    stories = new Stories(whole);
    root = createRoot(document.createElement('div'));
  });
  afterEach(() => act(async () => root.unmount()));

  it('opens with the story that came with the list, without asking again', async () => {
    await show('a');
    expect(review.detail?.total).toBe('402000');
    expect(port.detail).not.toHaveBeenCalled();
    expect(port.list).not.toHaveBeenCalled();
  });

  it('sends the amount that was on the screen, tells the shell, and keeps the person in place', async () => {
    port.approve.mockResolvedValue(receipt('a'));
    await show('a');
    await act(async () => review.setDay(now()));
    await act(() => review.approve());
    expect(port.approve).toHaveBeenCalledTimes(1);
    expect(port.approve.mock.calls[0]![0]).toMatchObject({
      id: 'a',
      minor: '150000',
      currency: 'EGP',
      day: now(),
      confirmed: true,
      again: false,
    });
    expect(tell).toHaveBeenCalledTimes(1);
    expect(queue.rows.map((r) => [r.item.id, r.outcome?.kind])).toEqual([
      ['a', 'approved'],
      ['b', undefined],
    ]);
  });

  it('never approves without a day, for the future, or twice at once', async () => {
    let done: (v: ReturnType<typeof receipt>) => void = () => {};
    port.approve.mockReturnValue(new Promise((r) => (done = r)));
    await show('a');
    await act(() => review.approve());
    await act(async () => review.setDay('2999-01-01'));
    await act(() => review.approve());
    expect(port.approve).not.toHaveBeenCalled();
    await act(async () => review.setDay(now()));
    await act(async () => {
      void review.approve();
      void review.approve();
      void review.reject();
    });
    expect(port.approve).toHaveBeenCalledTimes(1);
    expect(port.reject).not.toHaveBeenCalled();
    await act(async () => done(receipt('a')));
  });

  it('repeats a lost request with the same key, and holds everything still until it is answered', async () => {
    port.approve.mockRejectedValueOnce(new Error('offline'));
    await show('a');
    await act(async () => review.setDay(now()));
    await act(() => review.approve());
    expect(review.trouble).toBe('unavailable');
    expect(review.locked).toBe(true);
    await act(async () => review.setDay('2026-01-01'));
    expect(review.day).toBe(now());
    port.approve.mockResolvedValueOnce(receipt('a'));
    await act(() => review.approve());
    const [one, two] = port.approve.mock.calls.map((c) => c[0].key);
    expect(one).toBe(two);
  });

  it('uses a new key after a definite refusal, and says the reason', async () => {
    port.approve.mockResolvedValueOnce({ status: 'missing_intake' });
    await show('a');
    await act(async () => review.setDay(now()));
    await act(() => review.approve());
    expect(review.trouble).toBe('missing_intake');
    expect(review.locked).toBe(false);
    port.approve.mockResolvedValueOnce({ status: 'workspace_suspended' });
    await act(() => review.approve());
    expect(review.trouble).toBe('suspended');
    const [one, two] = port.approve.mock.calls.map((c) => c[0].key);
    expect(one).not.toBe(two);
  });

  it('says someone else decided first, from what is true now', async () => {
    port.approve.mockResolvedValue({ status: 'stale_state' });
    port.detail.mockResolvedValue(
      storyFrom({
        status: 'ok',
        item: story('a', {
          approval_state: 'approved',
          receipt_date: '2026-12-21',
        }),
      }),
    );
    await show('a');
    await act(async () => review.setDay(now()));
    await act(() => review.approve());
    expect(queue.rows[0]!.outcome).toMatchObject({
      kind: 'taken',
      detail: { receipt: '2026-12-21' },
    });
    expect(queue.tally.n).toBe(0);
  });

  it('says an account is being deleted instead of claiming it was decided', async () => {
    port.approve.mockResolvedValue({ status: 'stale_state' });
    port.detail.mockResolvedValue(
      storyFrom({ status: 'ok', item: story('a', { leaving: true }) }),
    );
    await show('a');
    await act(async () => review.setDay(now()));
    await act(() => review.approve());
    expect(review.trouble).toBe('leaving');
    expect(queue.rows[0]!.outcome).toBeNull();
  });

  it('gives the next person nothing of the last one', async () => {
    await show('a');
    await act(async () => review.setDay(now()));
    await show('b');
    expect(review.day).toBeNull();
    expect(review.detail?.id).toBe('b');
    port.approve.mockResolvedValue(receipt('b'));
    await act(() => review.approve());
    expect(port.approve).not.toHaveBeenCalled();
  });

  it('takes a rejection back as a new decision about the same person', async () => {
    const gone = reading(['a'], {
      tab: 'rejected',
      items: answer(['a']).items.map((i) => ({
        ...i,
        approval_state: 'rejected',
      })),
      stories: [story('a', { approval_state: 'rejected' })],
    });
    port.approve.mockResolvedValue(receipt('a'));
    await show('a', gone, { ...Q, tab: 'rejected', sort: 'newest' });
    expect(review.open).toBe(false);
    await act(async () => review.reconsider());
    await act(async () => review.setDay(now()));
    await act(() => review.approve());
    expect(port.approve.mock.calls[0]![0].again).toBe(true);
  });

  it('answers a link to one person with their list, in one request', async () => {
    const approved = reading(['a'], {
      tab: 'approved',
      page: 2,
      items: answer(['a']).items.map((i) => ({
        ...i,
        approval_state: 'approved',
      })),
      stories: [story('a', { approval_state: 'approved' })],
    });
    await show('a', approved);
    expect(queue.query).toMatchObject({
      tab: 'approved',
      page: 2,
      sort: 'newest',
    });
    expect(port.list).not.toHaveBeenCalled();
    expect((review.detail as Detail).tab).toBe('approved');
  });

  it('keeps the last good list when a refresh fails, and says so', async () => {
    port.list.mockRejectedValue(new Error('offline'));
    await show(null);
    await act(async () => queue.refresh());
    expect(queue.stale).toBe(true);
    expect(queue.rows).toHaveLength(2);
    port.list.mockResolvedValue(reading(['b']));
    await act(async () => queue.refresh());
    expect(queue.stale).toBe(false);
    expect(queue.rows).toHaveLength(1);
  });

  it('shows the page it goes back to at once, then what is true now', async () => {
    await show(null, reading(['a', 'b']), Q, true);
    expect(port.list).toHaveBeenCalledTimes(1);
    expect(queue.rows.map((r) => r.item.id)).toEqual(['b']);
  });

  it('says it did not load when the first answer never came', async () => {
    await show(null, null);
    expect(queue.failed).toBe(true);
    await act(async () => queue.refresh());
    expect(queue.failed).toBe(false);
  });
});
