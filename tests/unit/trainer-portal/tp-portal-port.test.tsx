/** @vitest-environment happy-dom */
/* The coach's live frame (T02-C-frame, phase 09): the port asks the closed bell for one number only, gives no open-work
   number until T02-B's read exists, the old /priority address maps one to one, and Settings has only the coach's part. */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const read = vi.hoisted(() => vi.fn());
vi.mock('../../../app/(app)/trainer-actions', () => ({
  readTrainerNoticesAction: read,
  markTrainerNoticeReadAction: vi.fn(async () => true),
  searchTrainerClientsAction: vi.fn(),
}));
vi.mock('../../../app/(app)/wo-deck-actions', () => ({
  findOwnWorkspacesAction: vi.fn(),
  resolveOwnWorkspaceAction: vi.fn(),
}));
vi.mock('../../../app/(app)/settings/password-actions', () => ({
  changePasswordAction: vi.fn(),
}));
vi.mock('../../../components/po/deck/leave', () => ({ leave: vi.fn() }));
const deck = vi.hoisted(() => ({
  locale: 'en',
  profile: { name: 'Mona Coach', email: 'mona@example.test' },
  signing: 'idle',
  signOut: () => {},
  single: true,
  setSingle: () => {},
  setHelp: () => {},
}));
vi.mock('../../../components/po/deck/context', () => ({
  useDeckContext: () => deck,
}));

import { GET } from '../../../app/api/trainer-notices/route';
import { coachNews } from '../../../components/tp/shell/TrainerPortal';
import { tpPlan } from '../../../components/po/deck/tpPlan';
import { Settings } from '../../../components/po/settings/PoSettings';
import { priorityToToday } from '../../../lib/trainer-portal/priority-to-today';
import { TP_STAGE } from '../../../lib/trainer-portal/stage';

const NOTICE = (id: string, readAt: string | null) => ({
  noticeId: id,
  workspaceId: 'ws-a',
  requestId: `r-${id}`,
  kind: 'food_replacement_open',
  createdAt: '2026-12-30T08:00:00.000Z',
  readAt,
  dismissedAt: null,
  clientName: 'Mariam Adel',
});

describe('the closed bell asks one number', () => {
  it('?count=1 answers how many are unread, without the notices', async () => {
    read.mockResolvedValueOnce({
      status: 'ok',
      notices: [
        NOTICE('a', null),
        NOTICE('b', '2026-12-30T09:00:00.000Z'),
        NOTICE('c', null),
      ],
    });
    const body = await (
      await GET(
        new Request('http://x/api/trainer-notices?workspace=ws-a&count=1'),
      )
    ).json();
    expect(body).toEqual({ status: 'ok', unread: 2 });
    expect(read).toHaveBeenCalledWith('ws-a');
  });
  it('a failed read is unavailable (503), never zero', async () => {
    read.mockResolvedValueOnce({ status: 'unavailable' });
    const answer = await GET(
      new Request('http://x/api/trainer-notices?workspace=ws-a&count=1'),
    );
    expect(answer.status).toBe(503);
  });
  it('without count, the list as before', async () => {
    read.mockResolvedValueOnce({ status: 'ok', notices: [NOTICE('a', null)] });
    const body = await (
      await GET(new Request('http://x/api/trainer-notices?workspace=ws-a'))
    ).json();
    expect(body.notices).toHaveLength(1);
  });
});

describe("the coach's port", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());
  const json = (body: unknown, ok = true) => ({
    ok,
    type: 'basic',
    json: async () => body,
  });

  it('counts unread only and carries no open work until T02-B, so no card or menu number appears', async () => {
    fetchMock.mockResolvedValueOnce(json({ status: 'ok', unread: 3 }));
    const tally = await coachNews('en').count('ws-a');
    expect(fetchMock.mock.calls[0]![0]).toBe(
      '/api/trainer-notices?workspace=ws-a&count=1',
    );
    expect(tally).toEqual({ unread: 3, kinds: {} });
    const plan = tpPlan('frame');
    expect(plan.waits([], { 'ws-a': tally as never }).size).toBe(0);
    for (const key of ['followups', 'requests'] as const)
      expect(plan.count(key, [], 'ws-a', { 'ws-a': tally as never })).toBe(0);
  });
  it('a failed or odd answer is no number; an ended session says so', async () => {
    fetchMock.mockResolvedValueOnce(json({}, false));
    expect(await coachNews('en').count('ws-a')).toBeNull();
    fetchMock.mockResolvedValueOnce(json({ status: 'ok', unread: -1 }));
    expect(await coachNews('en').count('ws-a')).toBeNull();
    fetchMock.mockResolvedValueOnce({ ok: false, type: 'opaqueredirect' });
    expect(await coachNews('en').count('ws-a')).toBe('signed_out');
  });
  it('asks R1 once for all gyms at the coach summary address; failed is null, an ended session says so', async () => {
    const body = { status: 'ok', as_of: '2027-01-01T08:00:00Z', gyms: [] };
    fetchMock.mockResolvedValueOnce(json(body));
    expect(await coachNews('en').summary!()).toEqual(body);
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/coach-summary');
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({
      cache: 'no-store',
      redirect: 'manual',
    });
    fetchMock.mockResolvedValueOnce(json({}, false));
    expect(await coachNews('en').summary!()).toBeNull();
    fetchMock.mockResolvedValueOnce({ ok: false, type: 'basic', status: 401 });
    expect(await coachNews('en').summary!()).toBe('signed_out');
    fetchMock.mockResolvedValueOnce({ ok: false, type: 'opaqueredirect' });
    expect(await coachNews('en').summary!()).toBe('signed_out');
  });
  it('opened, reads the notices and gives each its exact address', async () => {
    fetchMock.mockResolvedValueOnce(
      json({ status: 'ok', notices: [NOTICE('a', null)] }),
    );
    const list = await coachNews('ar').list('ws-a');
    expect(fetchMock.mock.calls[0]![0]).toBe(
      '/api/trainer-notices?workspace=ws-a',
    );
    expect(Array.isArray(list) && list[0]!.href).toContain('request=r-a');
  });
});

describe('the old /priority address', () => {
  it('is live: the frame is the one with Today', () => {
    expect(TP_STAGE).toBe('today');
  });
  it('goes to Today with the same gym, kind, item, scope, view and way back; unknown values are dropped', () => {
    expect(
      priorityToToday({
        workspace: 'ws-a',
        kind: 'followup',
        item: 'followup:abc-123',
        scope: 'all',
        view: 'notices',
        at: 'back',
        tab: 'x',
      }),
    ).toBe(
      '/?workspace=ws-a&kind=followup&item=followup%3Aabc-123&scope=all&view=notices&at=back',
    );
    expect(
      priorityToToday({
        kind: 'nope',
        scope: 'everyone',
        item: ['a', 'b'],
        workspace: '../x',
      }),
    ).toBe('/');
  });
});

describe("Settings, only the coach's own part", () => {
  let root: Root;
  let host: HTMLDivElement;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }));
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });
  const port = { changePassword: vi.fn() };

  it('without the workspace part: no second section, no jump, one column, the coach named', () => {
    act(() => root.render(createElement(Settings, { port, who: 'Coach' })));
    expect(host.querySelector('#ps-looks')).toBeNull();
    expect(host.querySelector('.ps-jump')).toBeNull();
    expect(host.querySelector('main.ps')!.hasAttribute('data-alone')).toBe(
      true,
    );
    expect(host.querySelector('.ps-top p span')!.textContent).toBe('Coach');
    expect(host.querySelector('#ps-keys')).not.toBeNull();
  });
  it("an owner's page is as before: two parts, the owners' role words, no data-alone", () => {
    act(() =>
      root.render(
        // eslint-disable-next-line react/no-children-prop -- a render function, as the owner pages pass it
        createElement(Settings, {
          port,
          first: 'look',
          children: () => createElement('p', null, 'look'),
        }),
      ),
    );
    expect(host.querySelector('#ps-looks')).not.toBeNull();
    expect(host.querySelector('main.ps')!.hasAttribute('data-alone')).toBe(
      false,
    );
    expect(host.querySelector('.ps-top p span')!.textContent).toBe(
      'Workspace owner',
    );
  });
});

describe('priorityToToday: item forms (COORDINATION 23)', () => {
  const item = (v: string) =>
    new URLSearchParams(priorityToToday({ item: v }).slice(2)).get('item');
  it.each([
    'followup:a1',
    'plan:3f2c-9',
    'food:r_7',
    'awaiting:a1',
    'checkin:c-1',
    'followup:dir:client-1',
    'awaiting:dir:client-1',
  ])('keeps %s', (v) => expect(item(v)).toBe(v));
  it.each([
    'abc-123',
    'plan:dir:client-1',
    'food:dir:x',
    'other:1',
    'followup:',
    'followup:a b',
    'followup:dir:',
    'followup:a:b',
    `plan:${'x'.repeat(101)}`,
  ])('drops %s', (v) => expect(item(v)).toBeNull());
});
