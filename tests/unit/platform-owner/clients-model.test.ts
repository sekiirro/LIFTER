import { describe, expect, it } from 'vitest';
import {
  add,
  cellsFor,
  isOwed,
  scaleOf,
  spentOf,
  termLeft,
  usableDays,
  weekState,
  type Client,
} from '../../../components/po/clients/model';
import { weeksFrom } from '../../../components/po/clients/live';
import { runs } from '../../../components/po/clients/vis';
import {
  readListAddress,
  writeListAddress,
} from '../../../lib/client-directory/list-address';
import { DEFAULT_SORT } from '../../../lib/client-directory/table-model';
import {
  clientsCsv,
  CSV_COLUMNS,
} from '../../../lib/platform-owner/clients-csv';

const pack = { id: 'p', version: 'v', name: 'P', days: 30, tier: 1 };
const today = '2026-12-27',
  now = Date.parse('2026-12-27T10:00:00Z');
const asked = (on: string, more = {}) => ({
  id: on,
  on,
  until: `${add(on, 3)}T21:59:59Z`,
  sent: null,
  seen: null,
  by: null,
  mark: null,
  why: null,
  open: false,
  ...more,
});
const client = (terms: object[]) =>
  ({ today, now, terms }) as unknown as Client;
const term = (start: string, end: string, freezes: object[] = []) => ({
  start,
  end,
  freezes,
  payments: [],
});

describe('the weeks of a subscription', () => {
  it('counts seven days that are not frozen', () => {
    const { cells } = cellsFor(
      { start: '2026-11-01', end: '2026-12-06', pack },
      '2026-11-01',
      [['2026-11-10', 5]],
      [],
      today,
      now,
    );
    const weeks = cells.filter((c) => c.type === 'week');
    expect(weeks.map((w) => w.from)).toEqual([
      '2026-11-01',
      '2026-11-08',
      '2026-11-20',
      '2026-11-27',
      '2026-12-04',
    ]);
    expect(cells.filter((c) => c.type === 'ice')).toHaveLength(1);
  });
  it('keeps the count of the first activation through a renewal', () => {
    const { cells } = cellsFor(
      { start: '2026-12-01', end: '2026-12-31', pack },
      '2026-11-01',
      [],
      [],
      today,
      now,
    );
    expect(cells[0]).toMatchObject({
      type: 'week',
      from: '2026-12-01',
      to: '2026-12-05',
      len: 5,
    });
  });
  it('puts a check-in into the week it asks about, and into one term only', () => {
    const x = [asked('2026-12-06', { sent: '2026-12-06T10:00:00Z' })];
    const a = cellsFor(
        { start: '2026-11-01', end: '2026-12-01', pack },
        '2026-11-01',
        [],
        x,
        today,
        now,
      ),
      b = cellsFor(
        { start: '2026-12-01', end: '2026-12-31', pack },
        '2026-11-01',
        [],
        x,
        today,
        now,
      );
    expect([a.checkins.length, b.checkins.length]).toEqual([0, 1]);
  });
  it('says how a check-in stands', () => {
    const s = (m: object) =>
      weekState({ ...asked('2026-12-21'), k: 1, ...m }, now);
    expect(s({})).toBe('missed');
    expect(s({ until: '2026-12-28T00:00:00Z' })).toBe('now');
    expect(s({ sent: '2026-12-27T00:00:00Z' })).toBe('waiting');
    expect(s({ sent: '2026-12-26T00:00:00Z' })).toBe('late');
    expect(
      s({ sent: '2026-12-20T00:00:00Z', seen: '2026-12-21T00:00:00Z' }),
    ).toBe('answered');
    expect(
      s({
        sent: '2026-12-20T00:00:00Z',
        seen: '2026-12-21T00:00:00Z',
        mark: 'rejected',
      }),
    ).toBe('late');
  });
  it('gives a new coach the time the database says, not 24 hours from sending', () => {
    /* Sent two days ago; the client changed coach this morning. */
    const x = {
      ...asked('2026-12-21'),
      k: 1,
      sent: '2026-12-25T10:00:00Z',
      due: '2026-12-28T04:00:00Z',
    };
    expect(weekState(x, now)).toBe('waiting');
    expect(spentOf(x, now)).toBeCloseTo(6 / 24);
    expect(weekState(x, Date.parse('2026-12-28T04:00:01Z'))).toBe('late');
    /* Without a time of its own it is what it always was. */
    expect(weekState({ ...x, due: null }, now)).toBe('late');
    expect(spentOf({ ...x, due: null }, now)).toBeCloseTo(2);
    expect(
      weeksFrom([{ id: 'a', on: '2026-12-21', sent: x.sent, due: x.due }])[0],
    ).toMatchObject({ due: x.due });
  });
});

describe('what still has to be reviewed', () => {
  it('leaves out a review that was judged as not done', () => {
    const x = {
      ...asked('2026-12-20'),
      k: 1,
      sent: '2026-12-20T00:00:00Z',
      seen: '2026-12-21T00:00:00Z',
    };
    expect(isOwed({ ...x, seen: null }, now)).toBe(true);
    expect(isOwed({ ...x, mark: 'rejected' }, now)).toBe(false);
  });
});

describe('days left', () => {
  it('knows this subscription from the renewed one', () => {
    const c = client([
      term('2026-12-01', '2026-12-31'),
      term('2026-12-31', '2027-01-30'),
    ]);
    expect([termLeft(c, c.terms[0]!), usableDays(c)]).toEqual([4, 34]);
  });
  it('counts today and never a frozen day', () => {
    expect(usableDays(client([term('2026-12-01', '2026-12-31')]))).toBe(4);
    const ice = [
      {
        id: 'f',
        on: '2026-12-25',
        days: 7,
        held: 7,
        stopped: null,
        removed: false,
      },
    ];
    expect(usableDays(client([term('2026-12-01', '2027-01-07', ice)]))).toBe(6);
  });
  it('leaves out the days between two subscriptions', () => {
    expect(
      usableDays(
        client([
          term('2026-12-01', '2026-12-31'),
          term('2027-01-10', '2027-01-20'),
        ]),
      ),
    ).toBe(14);
  });
});

describe('measurements', () => {
  const r = (on: string, value = 80) => ({ id: on, on, value }) as never;
  it('breaks the line where nobody measured for long', () => {
    expect(
      runs([
        r('2026-01-01'),
        r('2026-01-08'),
        r('2026-06-01'),
        r('2026-06-08'),
      ]),
    ).toHaveLength(2);
  });
  it('shows a small change as a small one', () => {
    expect(scaleOf('weight', [80, 80.2])).toEqual([78.1, 82.1]);
    expect(scaleOf('weight', [70, 90])).toEqual([70, 90]);
  });
});

describe('the address of the list', () => {
  const back = (a: ReturnType<typeof readListAddress>) => {
    const o: Record<string, string[]> = {};
    for (const [k, v] of writeListAddress(
      new URLSearchParams(),
      a,
      DEFAULT_SORT,
    ))
      (o[k] ??= []).push(v);
    return readListAddress(o);
  };
  it('comes back the same', () => {
    const a = readListAddress({
      q: ['mona', '010'],
      is: 'frozen',
      sort: 'expiry',
      dir: 'desc',
      page: '4',
    });
    expect(a).toMatchObject({ tokens: ['mona', '010'], page: 3 });
    expect(back(a)).toEqual(a);
  });
  it('understands the links of other pages', () => {
    expect(readListAddress({ state: 'other' })).toMatchObject({
      within: 336,
      filters: { status: ['refunded', 'other'] },
    });
    expect(readListAddress({ coach: 'none' }).filters.trainerIds).toEqual([
      'unassigned',
    ]);
    expect(readListAddress({ trainer: 'x' }).filters.trainerIds).toEqual([]);
  });
  it('drops what the list does not know', () => {
    const a = readListAddress({
      is: ['frozen', 'bogus'],
      in: "1' or 1=1",
      ends: 'constructor',
      page: '-2',
      within: '99999',
    });
    expect(a.filters).toMatchObject({
      status: ['frozen'],
      workspaceIds: [],
      expiry: [],
    });
    expect(a.page).toBe(0);
    expect(a.within).toBeUndefined();
  });
});

describe('the file of clients', () => {
  it('has readable columns, opens Arabic in Excel and runs no formula', () => {
    const csv = clientsCsv(
      [
        {
          name: '=HYPERLINK("http://x")',
          life: 'frozen',
          last_day: '2027-01-26',
        },
      ],
      'ar',
    );
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const [head, row] = csv.slice(1).split('\r\n');
    expect(head!.split(',')).toHaveLength(18);
    expect(head).toContain('آخر يوم متاح');
    expect(row).toContain(`"'=HYPERLINK`);
    expect(row).toContain('2027-01-26');
  });
  it('never names a private note', () => {
    expect(
      CSV_COLUMNS.map((c) => c.en)
        .join()
        .toLowerCase(),
    ).not.toMatch(/note|password|token/);
  });
});
