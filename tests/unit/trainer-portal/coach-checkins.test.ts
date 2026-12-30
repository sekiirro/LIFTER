import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ session: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: mocks.session,
}));

import { GET } from '../../../app/api/coach-checkins/route';
import { parseMyWork } from '../../../lib/trainer-portal/me-load';
import {
  boardFrom,
  FIRST,
  openedFrom,
  sampleBoard,
  type Sample,
} from '../../../lib/trainer-portal/review-board';

const WS = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const ID = '00c81b49-eec4-4a39-8322-56a9a28047fc';
const row = {
  id: ID,
  client_id: 'c1',
  name: 'Mariam Adel',
  telegram: null,
  mine: true,
  scheduled_at: '2026-12-20T10:00:00Z',
  submitted_at: '2026-12-21T10:00:00Z',
  reviewed_at: null,
  form_status: 'Submitted',
  tab: 'review',
  rejected: null,
};
const answer = {
  status: 'ok',
  open: { gym: 9519, mine: 1989 },
  buckets: { overdue: 9000, awaiting: 519 },
  tabs: { review: 9519 },
  total: 9519,
  slots: { o72: 9000, h24: 519 },
  cells: [
    {
      id: ID,
      name: 'Mariam Adel',
      slot: 'o72',
      submitted_at: row.submitted_at,
      mine: true,
    },
  ],
  rows: [row],
};

describe('the coach’s Check-ins answer', () => {
  it('keeps the totals of the database, whatever the page holds', () => {
    const b = boardFrom(answer)!;
    expect(b.total).toBe(9519);
    expect(b.open).toEqual({ gym: 9519, mine: 1989 });
    expect(b.tabs).toEqual({ review: 9519, waiting: 0, done: 0, disputed: 0 });
    expect(b.rows[0]).toMatchObject({ mine: true, clientName: 'Mariam Adel' });
  });

  it('an answer that is not whole is no answer', () => {
    for (const bad of [
      null,
      { ...answer, open: { gym: 5 } },
      { ...answer, total: null },
      { ...answer, tabs: { review: 1, other: 2 } },
      { ...answer, rows: [{ ...row, mine: undefined }] },
      { ...answer, rows: [{ ...row, tab: 'x' }] },
    ])
      expect(boardFrom(bad)).toBeNull();
    expect(openedFrom({ status: 'gone' })).toBe('gone');
    expect(openedFrom({ status: 'ok', row })).toBeNull();
  });

  it('Mine narrows the list and its numbers; what waits in the gym is still said', () => {
    const now = Date.parse('2026-12-30T10:00:00Z');
    const rows: Sample[] = Array.from({ length: 20 }, (_, i) => ({
      assignmentId: `a${i}`,
      clientId: `c${i}`,
      clientName: `Client ${String(i).padStart(2, '0')}`,
      telegram: null,
      mine: i % 4 === 0,
      scheduledAt: new Date(now - (30 - i) * 86_400_000).toISOString(),
      submittedAt: new Date(now - (30 - i) * 86_400_000).toISOString(),
      followupAt: null,
      formStatus: 'Submitted',
      tab: 'review',
      rejected: null,
      answers: null,
    }));
    const gym = sampleBoard(rows, FIRST, now);
    expect([gym.total, gym.rows.length]).toEqual([20, 8]);
    const mine = sampleBoard(rows, { ...FIRST, mine: true }, now);
    expect(mine.total).toBe(5);
    expect(mine.open).toEqual({ gym: 20, mine: 5 });
    const last = sampleBoard(rows, { ...FIRST, sort: 'newest' }, now);
    expect(last.rows[0]!.assignmentId).toBe('a19');
  });
});

describe('the call behind the page', () => {
  const get = (q: string) =>
    GET(new Request(`http://x/api/coach-checkins?${q}`));
  const page = `workspace=${WS}&read=page&view=review&sort=urgent`;

  it('asks the database for one page of eight, with Mine only when it is asked for', async () => {
    const rpc = vi.fn<(name: string, args: object) => Promise<object>>(
      async () => ({ data: answer, error: null }),
    );
    mocks.session.mockResolvedValue({ rpc });
    expect((await get(`${page}&page=3`)).status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith(
      'coach_checkin_page',
      expect.objectContaining({ p_mine: false, p_limit: 8, p_offset: 16 }),
    );
    await get(`${page}&mine=1`);
    expect(rpc.mock.lastCall![1]).toMatchObject({ p_mine: true });
  });

  it('says what went wrong: a wrong question, no access, gone, not read', async () => {
    expect((await get('workspace=x&read=page')).status).toBe(400);
    expect((await get(`${page}&page=0`)).status).toBe(400);
    const gives = (data: unknown, code?: string) =>
      mocks.session.mockResolvedValue({
        rpc: async () => ({ data, error: code ? { code } : null }),
      });
    gives(null, '42501');
    expect((await get(page)).status).toBe(403);
    gives({ status: 'gone' });
    expect((await get(`workspace=${WS}&read=one&id=${ID}`)).status).toBe(404);
    gives(null, '57014');
    expect((await get(page)).status).toBe(503);
    gives({ ...answer, rows: 'x' });
    expect((await get(page)).status).toBe(503);
  });
});

describe('My work', () => {
  const work = {
    status: 'ok',
    clients: { active: 655, frozen: 2, expired: 6 },
    open: { plan: 14, checkin: 1989, swap: 0, overdue: 1369 },
    month: { sent: 1989, done: 700, on_time: 650 },
    opens: '2026-11-30T22:00:00+00:00',
    weeks: [{ i: 4, done: 700, on_time: 650 }],
  };
  it('counts beyond a hundred clients and five hundred check-ins', () => {
    const got = parseMyWork(work)!;
    expect(got.mine!.clients.total).toBe(663);
    expect(got.mine!.open.followup).toBe(1989);
    expect(got.followups).toMatchObject({ submitted: 1989, done: 700 });
    if (got.followups.status !== 'ok') throw new Error('unread');
    expect(got.followups.weeks.map((w) => w.done)).toEqual([0, 0, 0, 0, 700]);
  });
  it('a coach without clients has nothing, and a broken answer is not nothing', () => {
    const none = parseMyWork({
      ...work,
      clients: {},
      open: { plan: 0, checkin: 0, swap: 0, overdue: 0 },
      month: { sent: 0, done: 0, on_time: 0 },
      weeks: [],
    })!;
    expect(none.mine!.clients.total).toBe(0);
    for (const bad of [
      null,
      { ...work, clients: null },
      { ...work, weeks: [{ i: 9, done: 1, on_time: 0 }] },
      { ...work, month: { sent: '3' } },
    ])
      expect(parseMyWork(bad)).toBeNull();
  });
});
