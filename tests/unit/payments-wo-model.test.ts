import { describe, expect, it } from 'vitest';
import {
  applyFilters,
  noFilters,
  outstandingByCurrency,
  paginate,
  summarize,
  toItem,
} from '../../components/payments-wo/model';
import type {
  LedgerObligation,
  LedgerRow,
} from '../../lib/registration-approval/ledger';

const TODAY = '2026-12-11';
let id = 0;

const obligation = (
  extra: Partial<LedgerObligation> = {},
): LedgerObligation => ({
  obligation_id: `o${(id += 1)}`,
  seq: 1,
  amount_minor: '1000',
  currency: 'EGP',
  due_on: null,
  paid: false,
  collected_on: null,
  revision: 0,
  tail_event_id: null,
  refunded_minor: '0',
  cancelled: false,
  payable: true,
  ...extra,
});

const row = (name: string, extra: Partial<LedgerRow> = {}): LedgerRow => ({
  client_id: name,
  subscription_id: `s-${name}`,
  name,
  approval_state: 'approved',
  registered_at: '2026-12-01T00:00:00Z',
  package_name: 'Strength',
  price_minor: '2000',
  currency: 'EGP',
  obligations: [],
  events: [],
  ...extra,
});

const rows = [
  row('Overdue', {
    obligations: [
      obligation({ paid: true, payable: false }),
      obligation({ seq: 2, due_on: '2026-12-01' }),
    ],
  }),
  row('Soon', {
    currency: 'USD',
    obligations: [
      obligation({
        currency: 'USD',
        due_on: '2026-12-25',
        amount_minor: '5000',
      }),
    ],
  }),
  row('Undated', { obligations: [obligation()] }),
  row('Paid', {
    obligations: [obligation({ paid: true, refunded_minor: '400' })],
  }),
  row('أحمد', {
    approval_state: 'pending-approval',
    subscription_id: null,
    obligations: [obligation({ due_on: '2026-12-01', amount_minor: '999999' })],
  }),
  row('Rejected', { approval_state: 'rejected', subscription_id: null }),
];
const items = rows.map((r) => toItem(r, TODAY));
const summary = summarize(items, TODAY);

describe('payments ledger model', () => {
  it('never mixes currencies or counts unapproved registrations as money', () => {
    const [egp, usd] = summary.currencies;
    expect(egp).toMatchObject({
      currency: 'EGP',
      outstanding: 2000n,
      overdue: 1000n,
      collected: 1600n,
      clients: 2,
      overdueClients: 1,
      percent: 44,
    });
    expect(usd).toMatchObject({
      currency: 'USD',
      outstanding: 5000n,
      collected: 0n,
      percent: 0,
    });
    expect(items[4]).toMatchObject({
      status: 'notApproved',
      outstanding: 0n,
      percent: null,
      next: null,
    });
  });

  it('classifies like the server queue and dates only what has a date', () => {
    expect(summary.tabs).toEqual({
      all: 6,
      installment: 3,
      paid: 1,
      refunded: 0,
      notApproved: 2,
    });
    expect(summary.quick).toEqual({
      overdue: 1,
      soon: 1,
      noDue: 1,
      pending: 1,
      rejected: 1,
    });
    expect(summary.overdueCount).toBe(1);
    expect(summary.soonCount).toBe(1);
    expect(summary.timeline).toHaveLength(31);
    expect(summary.timeline[14]).toBe(1);
    expect(summary.timeline.reduce((a, b) => a + b)).toBe(1);
  });

  it('filters, searches and sorts the whole dataset before paging', () => {
    const view = (change: object) =>
      applyFilters(items, { ...noFilters, ...change }).map((i) => i.row.name);
    expect(view({ quick: 'overdue' })).toEqual(['Overdue']);
    expect(view({ query: 'احمد' })).toEqual(['أحمد']);
    expect(view({ day: '2026-12-25' })).toEqual(['Soon']);
    expect(view({ currency: 'USD' })).toEqual(['Soon']);
    expect(view({ sort: 'nextDue' }).slice(0, 2)).toEqual(['Overdue', 'Soon']);
    expect(view({ sort: 'outstanding' }).at(-1)).toBe('Soon');
    expect(outstandingByCurrency(items)).toEqual([
      ['EGP', 2000n],
      ['USD', 5000n],
    ]);
    expect(
      paginate(
        Array.from({ length: 45 }, (_, i) => i),
        9,
      ),
    ).toMatchObject({ index: 3, pages: 3 });
  });

  it('reports no percentage for an empty workspace', () => {
    const empty = summarize([], TODAY);
    expect(empty.paidShare).toBeNull();
    expect(
      empty.currencies.map((c) => [c.currency, c.outstanding, c.percent]),
    ).toEqual([
      ['EGP', 0n, null],
      ['USD', 0n, null],
    ]);
  });
});

describe('refunded status (UI-4a)', () => {
  const paidRow = (name: string, refunded: string) =>
    row(name, {
      obligations: [
        obligation({ paid: true, payable: false, refunded_minor: refunded }),
      ],
    });

  it('classifies a fully refunded, nothing-owed subscription as refunded, never paid', () => {
    const item = toItem(paidRow('full', '1000'), TODAY);
    expect(item.status).toBe('refunded');
    expect(item.paid).toBe(0n);
  });

  it('keeps partial refunds and untouched payments as paid', () => {
    expect(toItem(paidRow('part', '400'), TODAY).status).toBe('paid');
    expect(toItem(paidRow('none', '0'), TODAY).status).toBe('paid');
  });

  it('counts refunded in its own tab, outside paid and installment', () => {
    const items = [
      toItem(paidRow('a', '1000'), TODAY),
      toItem(paidRow('b', '0'), TODAY),
      toItem(row('c', { obligations: [obligation()] }), TODAY),
    ];
    const { tabs } = summarize(items, TODAY);
    expect(tabs.refunded).toBe(1);
    expect(tabs.paid).toBe(1);
    expect(tabs.installment).toBe(1);
  });
});
