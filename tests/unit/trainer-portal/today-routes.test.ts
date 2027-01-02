import { beforeEach, describe, expect, it, vi } from 'vitest';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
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
  confirmTrainerCheckinFollowup: vi.fn(),
}));

import { GET as forms } from '../../../app/api/coach-forms/route';
import { GET as preview } from '../../../app/api/coach-preview/route';
import { GET as today } from '../../../app/api/coach-today/route';
import { GET as work } from '../../../app/api/coach-work/route';
import { item, screen } from '../../../components/tp/today/contract-sample';
import { livePort } from '../../../components/tp/today/live-port';
import { dayFrom } from '../../../components/tp/today/read';

const ws = '11111111-1111-4111-8111-111111111111';
const ref = '22222222-2222-4222-8222-222222222222';
const routes: Record<string, (r: Request) => Promise<Response>> = {
  '/api/coach-today': today,
  '/api/coach-work': work,
  '/api/coach-preview': preview,
  '/api/coach-forms': forms,
};
const said: number[] = [];
let answers: Record<string, unknown> = {};
const args = (name: string) =>
  rpc.mock.calls.filter((c) => c[0] === name).at(-1)?.[1];

/** The page's own port against the real routes; only the database is played. */
describe('Today through its routes', () => {
  const day = dayFrom(screen())!;
  const summaries: unknown[] = [];
  const port = livePort(ws, (s) => summaries.push(s));
  beforeEach(() => {
    said.length = 0;
    summaries.length = 0;
    answers = {};
    rpc.mockReset();
    rpc.mockImplementation(async (name: string) =>
      name in answers
        ? { data: answers[name], error: null }
        : { data: null, error: { code: 'XX000' } },
    );
    vi.stubGlobal('fetch', async (url: string) => {
      const u = new URL(url, 'http://lab');
      const r = await routes[u.pathname]!(new Request(u));
      said.push(r.status);
      return r;
    });
  });
  const list = (rows: unknown[] = []) => ({
    status: 'ok',
    ws,
    total: rows.length,
    heads: rows.length,
    matched: rows.length,
    clients: { p1: { name: 'A' } },
    rows,
    next: null,
  });

  it('the first screen, with the numbers of the frame from the same request', async () => {
    const summary = {
      status: 'ok',
      as_of: '2026-12-31T11:40:20Z',
      at_least: false,
      gyms: [],
    };
    answers = { coach_today: screen(), coach_work_summary: summary };
    const got = await port.again(day, null);
    expect(got && got !== 'denied' && got.totals).toEqual(day.totals);
    expect(summaries).toEqual([summary]);
    expect(args('coach_today')).toMatchObject({
      p_workspace_id: ws,
      p_people: 30,
      p_marks: 40,
      p_sources: null,
    });
  });
  it('a failed read is no day, a gym that is gone is said apart', async () => {
    expect(await port.again(day, null)).toBeNull();
    expect(said).toEqual([503]);
    rpc.mockResolvedValue({ data: null, error: { code: '42501' } });
    expect(await port.again(day, null)).toBe('denied');
  });
  it('every question of the page is one the route accepts', async () => {
    answers = {
      coach_work_list: list([{ ...item('checkin', 'c1'), client: 'p1' }]),
    };
    const ask = async (q: Parameters<typeof port.page>[1]) => {
      const p = await port.page(day, q);
      expect(p && p !== 'denied' && p.items.length).toBe(1);
      return args('coach_work_list');
    };
    expect(await ask({ bands: ['later'], by: 'client', limit: 24 })).toEqual(
      expect.objectContaining({
        p_bands: ['later', 'undated'],
        p_by: 'client',
        p_limit: 24,
      }),
    );
    expect(
      await ask({ bands: ['later'], day: 2, by: 'item', limit: 3 }),
    ).toMatchObject({ p_day: '2027-01-02', p_from: null });
    const hour = await ask({
      bands: ['late', 'today'],
      span: { from: 840, to: 900 },
      by: 'item',
    });
    expect(Date.parse(hour.p_to) - Date.parse(hour.p_from)).toBe(3_600_000);
    expect(
      await ask({
        bands: ['late', 'today', 'later'],
        by: 'item',
        kinds: ['food'],
        search: ' محمود ',
        focus: `checkin:${ref}`,
        after: '5|0|checkin:x',
      }),
    ).toMatchObject({
      p_kinds: ['food'],
      p_search: 'محمود',
      p_focus: `checkin:${ref}`,
      p_after: '5|0|checkin:x',
    });
  });
  it('answers of one check-in, in the language of the reader', async () => {
    answers = {
      coach_checkin_preview: {
        status: 'ok',
        ws,
        assignment: ref,
        answers: [
          {
            q: { ar: 'نمت كويس؟', en: 'Slept well?' },
            a: { ar: 'أيوه', en: 'Yes' },
          },
        ],
      },
    };
    const got = await port.preview({
      id: `checkin:${ref}`,
      who: 'p1',
      kind: 'checkin',
      from: 0,
      due: 0,
    });
    expect(got).toMatchObject({ status: 'ok', answers: [{ a: 'أيوه' }] });
  });
  it('no access, gone and failed are three different answers', async () => {
    const one = {
      id: `checkin:${ref}`,
      who: 'p1',
      kind: 'checkin' as const,
      from: 0,
      due: 0,
    };
    expect(await port.preview(one)).toEqual({ status: 'failed' });
    expect(said).toEqual([503]);
    answers = { coach_checkin_preview: { status: 'gone' } };
    expect(await port.preview(one)).toEqual({ status: 'gone' });
    rpc.mockResolvedValue({ data: null, error: { code: '42501' } });
    expect(await port.preview(one)).toEqual({ status: 'denied' });
    expect(said).toEqual([503, 200, 403]);
  });
  it('overdue forms, with the drawing of each client', async () => {
    answers = {
      coach_overdue_forms: {
        status: 'ok',
        ws,
        total: 1,
        matched: 1,
        next: null,
        rows: [
          {
            client: { id: 'p1', name: 'A', telegram: null, drawing: 'sol' },
            title: { ar: 'استمارة', en: 'Form' },
            required: true,
            deadline_at: '2026-12-29T10:00:00Z',
            assignment: ref,
          },
        ],
      },
    };
    const got = await port.owed(day, null);
    expect(got && got !== 'denied' && got.rows[0]!.must).toBe(true);
    const drawn = dayFrom(screen())!.people.p1!.look;
    expect(got && got !== 'denied' && got.people.p1!.look).toEqual(drawn);
  });
});
