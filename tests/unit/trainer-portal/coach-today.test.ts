import { beforeEach, describe, expect, it, vi } from 'vitest';

const { rpc, confirm } = vi.hoisted(() => ({ rpc: vi.fn(), confirm: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'ar' }) }),
}));
vi.mock('../../../lib/auth/actor', () => ({
  getActor: async () => ({ userId: 'me' }),
}));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: async () => ({ rpc }),
}));
vi.mock('../../../lib/workforce/checkins', () => ({
  confirmTrainerCheckinFollowup: confirm,
}));

import {
  afterFrom,
  checkinItems,
  previewFrom,
  summaryFrom,
  todayFrom,
  weeksOf,
  workListFrom,
} from '../../../lib/trainer-portal/coach-today';
import {
  coachReviewed,
  readCoachPreview,
  readCoachToday,
} from '../../../lib/trainer-portal/coach-today.server';

const gym = {
  ws: 'w',
  unread: 0,
  open: null,
  late: null,
  checkin: null,
  plan: 1,
  food: 0,
  sources: { checkin: 'failed', plan: 'ok', food: 'ok' },
};
const summary = { status: 'ok', as_of: 't', at_least: true, gyms: [gym] };
const today = {
  status: 'ok',
  ws: 'w',
  as_of: 't',
  sources: {},
  totals: {},
  heads: {},
  clients: {},
  people: [],
  hours: [],
};
const after = {
  status: 'ok',
  summary,
  totals: {},
  heads: {},
  day: { day: '2026-12-31', count: 2 },
  client: { id: 'c', items: [] },
};
const answered = (data: unknown) => ({ data, error: null });
const refused = (code: string) => ({ data: null, error: { code } });

beforeEach(() => {
  rpc.mockReset();
  confirm.mockReset();
});

describe('what the coach’s Today accepts', () => {
  it('keeps a part that failed as no number, and refuses a missing one', () => {
    expect(summaryFrom(summary)?.gyms[0]!.open).toBeNull();
    const without: Record<string, unknown> = { ...gym };
    delete without.open;
    expect(summaryFrom({ ...summary, gyms: [without] })).toBeNull();
    expect(summaryFrom({ status: 'ok', as_of: 't' })).toBeNull();
  });
  it('refuses an answer that is not whole', () => {
    expect(todayFrom(today)).toBe(today);
    expect(todayFrom({ ...today, people: null })).toBeNull();
    expect(workListFrom({ status: 'ok', rows: [] })).toBeNull();
    expect(afterFrom({ ...after, summary: null })).toBeNull();
    expect(afterFrom(after)?.day.count).toBe(2);
  });
  it('sends a choice and a unit in the reader’s language only', () => {
    const got = previewFrom(
      {
        status: 'ok',
        ws: 'w',
        assignment: 'a',
        answers: [
          {
            q: { ar: 'س', en: 'Q' },
            a: { ar: 'أيوه', en: 'Yes' },
            type: 'boolean',
          },
          {
            q: { ar: 'الوزن', en: 'Weight' },
            a: 84.2,
            type: 'number',
            unit: { ar: 'كجم', en: 'kg' },
          },
        ],
      },
      'ar',
    ) as { answers: Array<{ a: unknown; unit?: string }> };
    expect(got.answers[0]!.a).toBe('أيوه');
    expect(got.answers[1]).toMatchObject({ a: 84.2, unit: 'كجم' });
    expect(previewFrom({ status: 'answered', answers: [] }, 'ar')).toEqual({
      status: 'answered',
    });
  });
});

describe('the coach’s reads', () => {
  it('gives Today with no summary rather than zeros when the summary fails', async () => {
    rpc.mockImplementation(async (name: string) =>
      name === 'coach_today' ? answered(today) : refused('XX000'),
    );
    const got = await readCoachToday('w', {
      people: 30,
      marks: 40,
      sources: null,
    });
    expect(got).toMatchObject({ status: 'ok', summary: null });
  });
  it('tells refused from failed', async () => {
    rpc.mockResolvedValue(refused('42501'));
    expect(await readCoachPreview('w', 'a')).toBe('denied');
    rpc.mockResolvedValue(refused('22023'));
    expect(await readCoachPreview('w', 'a')).toBe('invalid_input');
    rpc.mockResolvedValue(refused('XX000'));
    expect(await readCoachPreview('w', 'a')).toBeNull();
  });
});

describe('"reviewed"', () => {
  it('returns the counts from the same request', async () => {
    confirm.mockResolvedValue({ status: 'ok' });
    rpc.mockResolvedValue(answered(after));
    const got = await coachReviewed('w', 'c', 'a');
    expect(got.result).toBe('done');
    expect(got.after?.client.id).toBe('c');
    expect(rpc).toHaveBeenCalledWith('coach_after_task', {
      p_workspace_id: 'w',
      p_client_id: 'c',
    });
  });
  it('gives "somebody else answered" its own result', async () => {
    confirm.mockResolvedValue({ status: 'already_answered', answeredAt: null });
    rpc.mockResolvedValue(answered(after));
    expect((await coachReviewed('w', 'c', 'a')).result).toBe(
      'already_answered',
    );
  });
  it('keeps a write that stands when the counts cannot be read', async () => {
    confirm.mockResolvedValue({ status: 'ok' });
    rpc.mockResolvedValue(refused('XX000'));
    expect(await coachReviewed('w', 'c', 'a')).toEqual({
      result: 'done',
      after: null,
    });
  });
  const pressed = async (coverage: unknown, replayed = false) => {
    confirm.mockResolvedValue({ status: 'ok', coverage, replayed });
    rpc.mockResolvedValue(refused('XX000'));
    return (await coachReviewed('w', 'c', 'a')).coverage;
  };
  const none = (reason?: string) => ({
    eligible: false,
    status: 'none',
    points: 0,
    ...(reason ? { reason } : {}),
  });
  it('says what a cover counted for, first press and repeat alike', async () => {
    const earned = { eligible: true, status: 'earned', points: 0.5 };
    for (const replayed of [false, true])
      expect(await pressed(earned, replayed)).toEqual({
        status: 'earned',
        points: 0.5,
      });
    expect(
      await pressed({
        eligible: true,
        status: 'held',
        reason: 'mutual_cover',
        points: 0,
      }),
    ).toEqual({ status: 'held', points: 0, reason: 'waiting_for_check' });
  });
  it.each([
    'was_clients_coach',
    'no_responsible_coach',
    'not_client_submitted',
    'answers_not_opened',
  ])('says why there is no cover: %s', async (reason) => {
    expect(await pressed(none(reason))).toEqual({
      status: 'none',
      points: 0,
      reason,
    });
  });
  it('says nothing of cover for one’s own check-in, and keeps an unknown reason back', async () => {
    expect(await pressed(none('own_client'))).toBeUndefined();
    expect(await pressed(none('own_responsibility'))).toBeUndefined();
    expect(await pressed(none(), true)).toBeUndefined();
    expect(await pressed(undefined)).toBeUndefined();
    expect(await pressed(none('actor_not_coach'))).toEqual({
      status: 'none',
      points: 0,
    });
  });
  it('reads nothing after a write that did not happen', async () => {
    confirm.mockResolvedValue({ status: 'denied' });
    expect((await coachReviewed('w', 'c', 'a')).result).toBe('not_permitted');
    confirm.mockRejectedValue(new Error('gone'));
    expect((await coachReviewed('w', 'c', 'a')).result).toBe('lost');
    expect(rpc).not.toHaveBeenCalled();
  });
});

/* A subscription of four weeks whose first plans arrived on its first day, frozen for a week in the second. */
const clientRows = {
  status: 'ok',
  today: '2026-12-31',
  now: '2026-12-31T08:00:00Z',
  rows: [
    {
      id: 'c',
      term: {
        id: 't',
        start: '2026-12-01',
        end: '2027-01-05',
        pack: { id: 'p', version: 'v', name: 'Gold', days: 28 },
        freezes: [],
      },
      from: '2026-12-01',
      ice: [['2026-12-08', 7]],
      weeks: [
        { id: 'first', on: '2026-12-15', sent: null, seen: null },
        { id: 'second', on: '2026-12-22', sent: null, seen: null },
      ],
    },
  ],
};

describe('the week of a check-in', () => {
  it('counts as the client’s file does, and says nothing outside it', () => {
    const got = weeksOf(clientRows);
    expect(got.get('second')!.k).toBeGreaterThan(got.get('first')!.k);
    expect(got.get('first')!.first).toBe(true);
    expect(got.get('second')!.weeks).toContain('frozen');
    expect(got.get('second')!.weeks.length).toBeLessThanOrEqual(8);
    expect(got.get('older')).toBeUndefined();
    expect(weeksOf({ status: 'failed' }).size).toBe(0);
  });
  it('has a week also for one asked on a day that is no ask day any more', () => {
    const [row] = clientRows.rows;
    const got = weeksOf({
      ...clientRows,
      rows: [
        {
          ...row,
          weeks: [
            ...row!.weeks,
            {
              id: 'stray',
              on: '2026-12-17',
              sent: '2026-12-18T00:00:00Z',
              seen: null,
            },
          ],
        },
      ],
    });
    expect(got.get('stray')).toBeDefined();
  });
  it('finds every check-in item with whose it is', () => {
    const item = (ref: string) => ({ kind: 'checkin', ref, week: null });
    expect(
      checkinItems({
        people: [{ client: 'a', lead: item('1'), more: [item('2')] }],
        next_due: { client: 'b', item: item('3') },
        marks: [{ client: 'c', kind: 'checkin', ref: '4', state: 'done' }],
      }).map((i) => `${i.client}${String(i.item.ref)}`),
    ).toEqual(['a1', 'a2', 'b3']);
  });
  it('is filled by the reads, and left null when the rows fail', async () => {
    const first = () => ({
      ...today,
      people: [
        {
          client: 'c',
          lead: { kind: 'checkin', ref: 'second', week: null },
          more: [],
        },
      ],
    });
    rpc.mockImplementation(async (name: string) =>
      answered(
        name === 'coach_today'
          ? first()
          : name === 'coach_client_rows'
            ? clientRows
            : summary,
      ),
    );
    const read = async () =>
      (await readCoachToday('w', {
        people: 30,
        marks: 40,
        sources: null,
      })) as unknown as { people: Array<{ lead: { week: number | null } }> };
    expect((await read()).people[0]!.lead.week).toBeGreaterThan(0);
    rpc.mockImplementation(async (name: string) =>
      name === 'coach_client_rows'
        ? refused('XX000')
        : answered(name === 'coach_today' ? first() : summary),
    );
    expect((await read()).people[0]!.lead.week).toBeNull();
  });
});
