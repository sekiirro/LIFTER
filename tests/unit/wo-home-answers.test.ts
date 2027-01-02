import { describe, expect, it } from 'vitest';
import { yours } from '../../components/home/day/model';
import {
  answerOf,
  joinDay,
  parseClients,
  parseMonth,
  parseTurns,
} from '../../lib/owner-operations/home-day';

const ID = '11111111-1111-4111-8111-111111111111';
const turns = () => ({
  status: 'ok',
  as_of: '2026-12-28T07:00:00Z',
  today: '2026-12-28',
  you: {
    count: 12,
    approvals: 7,
    payments: 4,
    works: 1,
    registrations: [
      {
        id: ID,
        kind: 'registration',
        client_id: ID,
        name: 'Mariam Adel',
        username: 'mariam_adel',
        days: 5,
        amount_minor: '150000',
        currency: 'EGP',
        package_name: 'Egypt · Level 1',
        signed_up_on: '2026-12-23',
      },
    ],
    installments: [
      {
        id: ID,
        kind: 'installment',
        client_id: ID,
        name: 'Hassan Fathy',
        username: null,
        days: 12,
        amount_minor: '84000',
        currency: 'EGP',
        package_name: 'Egypt · Level 2',
        /* The second of a renewal: the subscription's fifth. */
        part: [2, 3],
        due_on: '2026-12-16',
        subscription_id: ID,
        seq: 5,
        revision: 0,
        tail_event_id: null,
      },
    ],
    own_work: [
      {
        client_id: ID,
        name: 'Omar',
        username: null,
        kind: 'swap',
        days: 1,
        since: '2026-12-27',
      },
    ],
  },
  coaches: {
    total_coaches: 6,
    unassigned_clients: 3,
    waiting_total: 9,
    more: { coaches: 1, waiting: 0 },
    items: [
      {
        id: ID,
        name: 'Karim',
        look: null,
        clients: 20,
        waiting_count: 9,
        oldest_days: 4,
        oldest_items: [
          {
            client_id: ID,
            name: 'A',
            kind: 'checkin',
            days: 4,
            since: '2026-12-24',
          },
        ],
      },
    ],
  },
});
const month = () => ({
  status: 'ok',
  as_of: 'x',
  today: '2026-12-02',
  month: {
    month: '2026-12',
    paid_minor: '140000',
    share_minor: '14000',
    stays_minor: '126000',
    back_minor: '20000',
    previous_minor: '50000',
    unrated: [{ currency: 'USD', amount_minor: '12000', count: 1 }],
    days: ['160000', '-20000'],
    before: ['50000', '0'],
  },
});
const clients = () => ({
  status: 'ok',
  as_of: 'x',
  today: '2026-12-28',
  ends: {
    window_days: 7,
    urgent_hours: 72,
    count: 2,
    urgent_count: 1,
    by_day: Array.from({ length: 7 }, (_, i) => ({
      day: `2027-01-0${i + 1}`,
      days_left: i,
      urgent: i < 3,
      count: i === 1 || i === 5 ? 1 : 0,
      people: [],
    })),
  },
  packs: {
    total_active: 30,
    items: [{ package_id: ID, name_en: 'Egypt', name_ar: null, count: 30 }],
    other_count: 0,
    other_packages: 0,
  },
});

describe('what the server answers', () => {
  it('becomes the page without anything worked out on the way', () => {
    const d = joinDay('gym', 'now', '2026-12-28', {
      turns: turns(),
      month: month(),
      clients: clients(),
    });
    expect(d.missing).toEqual([]);
    expect(yours(d)).toBe(12);
    expect(d.you!.items.map((i) => i.kind)).toEqual([
      'approval',
      'payment',
      'swap',
    ]);
    expect(d.you!.items[0]!.username).toBe('@mariam_adel');
    expect(d.you!.items[1]!.pay).toEqual({
      subscription: ID,
      seq: 5,
      revision: 0,
      event: null,
    });
    expect(d.you!.items[1]!.part).toEqual([2, 3]);
    expect(d.team).toMatchObject({ waiting: 9, rest: 1, unled: 3 });
    expect(d.team!.list[0]!.figure.head).toBeTruthy();
    expect(d.money).toMatchObject({ paid: '140000', previous: '50000' });
    expect(d.ends).toMatchObject({ count: 2, urgent: 1 });
    expect(d.total).toBe(30);
  });
  it('loses one part and keeps the others', () => {
    const d = joinDay('gym', 'now', '2026-12-28', {
      turns: null,
      month: { status: 'not_permitted' },
      clients: clients(),
    });
    expect(d.missing).toEqual(['approvals', 'payments', 'coaches', 'month']);
    expect(yours(d)).toBeNull();
    expect(d.total).toBe(30);
  });
  it('does not guess when a field is not what was agreed', () => {
    const t = turns();
    (t.you as { approvals: unknown }).approvals = '7';
    expect(parseTurns(t)).toBeNull();
    const u = turns();
    delete (u.you.installments[0] as { seq?: number }).seq;
    expect(parseTurns(u)).toBeNull();
    const m = month();
    m.month.stays_minor = '1';
    expect(parseMonth(m)).toBeNull();
    const c = clients();
    c.ends.by_day.pop();
    expect(parseClients(c)).toBeNull();
  });
  it('draws no line that ends somewhere else than the figure', () => {
    const m = month();
    m.month.days = ['1', '2'];
    expect(parseMonth(m)!.money!.days).toBeUndefined();
    expect(parseMonth(m)!.money!.paid).toBe('140000');
  });
  it('knows the first month from a month without money, and no right from no answer', () => {
    const first = month();
    Object.assign(first.month, { previous_minor: null, before: [] });
    expect(parseMonth(first)!.money!.previous).toBeNull();
    const zero = month();
    Object.assign(zero.month, { previous_minor: '0', before: ['0', '0'] });
    expect(parseMonth(zero)!.money!.previous).toBe('0');
    expect(parseMonth({ ...month(), month: null })).toEqual({
      today: '2026-12-02',
      money: null,
    });
    expect(parseMonth(undefined)).toBeNull();
  });
  it('never calls an answer done that is not', () => {
    expect(answerOf('ok')).toBe('done');
    expect(answerOf('stale_state')).toBe('stale');
    expect(answerOf('key_conflict')).toBe('changed');
    expect(answerOf('workspace_suspended')).toBe('denied');
    expect(answerOf('capacity_reached')).toBe('full');
    expect(answerOf('missing_intake')).toBe('open');
    expect(answerOf('unavailable')).toBe('lost');
    expect(answerOf(undefined)).toBe('lost');
  });
});
