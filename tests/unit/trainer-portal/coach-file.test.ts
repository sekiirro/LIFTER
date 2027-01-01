import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as actions from '../../../app/(app)/coach-file-actions';
import { clientFrom, weeksFrom } from '../../../components/po/clients/live';
import { isOwed, weekState } from '../../../components/po/clients/model';
import {
  coachFileFrom,
  coachRowsFrom,
  coachTermPageFrom,
  type CoachMore,
} from '../../../lib/client-file/coach';
import {
  coachPlaceFrom,
  readCoachFile,
} from '../../../lib/client-file/coach-read.server';
import { coachAnswer } from '../../../lib/trainer-portal/coach-answer';

const mocks = vi.hoisted(() => ({
  readNotes: vi.fn(),
  readPlans: vi.fn(),
  getActor: vi.fn(),
  createSessionClient: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('../../../lib/client-file/read.server', () => ({
  noteFrom: vi.fn(),
  readNotes: mocks.readNotes,
  readPlans: mocks.readPlans,
}));
vi.mock('../../../lib/auth/actor', () => ({ getActor: mocks.getActor }));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: mocks.createSessionClient,
}));

const WS = '10000000-0000-4000-8000-000000000001';
const ID = '20000000-0000-4000-8000-000000000001';
const ME = '30000000-0000-4000-8000-000000000001';
const t = { ws: WS, id: ID };
const asker = (role: string | null, ws: string[], more = {}) => ({
  userId: ME,
  role,
  activeWorkspaceIds: ws,
  ...more,
});

const every: [string, () => Promise<unknown>][] = [
  ['read', () => actions.readCoachClientAction(t)],
  ['answers', () => actions.coachAnswersAction(t, [ID])],
  ['terms', () => actions.coachTermsAction(t, ID)],
  ['readings', () => actions.coachReadingsAction(t, '2026-12-01', null)],
  [
    'freeze',
    () =>
      actions.coachFreezeAction(t, 'apply', {
        subscription: ID,
        revision: 1,
        key: ID,
        days: 3,
      }),
  ],
  [
    'renew',
    () =>
      actions.coachRenewAction(t, {
        subscription: ID,
        revision: 1,
        key: ID,
        offer: ID,
      }),
  ],
  [
    'add reading',
    () => actions.coachAddReadingAction(t, 'weight', 80, '2026-12-01'),
  ],
  ['correct', () => actions.coachCorrectReadingAction(t, ID, 80, 'x')],
  ['open', () => actions.coachOpenCheckinAction(t, ID)],
  ['reviewed', () => actions.coachReviewedAction(t, ID)],
  ['add note', () => actions.coachAddNoteAction(t, 'x', ID, false)],
  ['edit note', () => actions.coachEditNoteAction(t, ID, 'x')],
  ['pin note', () => actions.coachPinNoteAction(t, ID, true)],
  ['search notes', () => actions.coachSearchNotesAction(t, 'x')],
  ['older notes', () => actions.coachOlderNotesAction(t, { on: 'x', id: ID })],
  ['goal', () => actions.coachGoalAction(t, 'fat_loss')],
  ['intake', () => actions.coachIntakeAction(t, ID, 1)],
  ['recovery', () => actions.coachRecoveryLinkAction(t)],
];

describe('the coach’s actions, called directly', () => {
  beforeEach(() => vi.clearAllMocks());

  it('has a case for every action', () => {
    expect(every).toHaveLength(Object.keys(actions).length);
  });

  it.each([
    ['nobody signed in', null],
    ['a client', asker(null, [])],
    ['Sales', asker('sales', [WS])],
    ['a coach of another gym', asker('trainer', [ME])],
    ['a coach who left', asker('trainer', [])],
    [
      'a coach in a suspended gym',
      asker('trainer', [], { suspendedWorkspaceIds: [WS] }),
    ],
    ['a closed account', asker('trainer', [WS], { deleted: true })],
  ])('opens nothing for %s', async (_who, actor) => {
    mocks.getActor.mockResolvedValue(actor);
    for (const [name, call] of every) {
      const got = await call();
      expect(got === null || (got as { ok?: boolean }).ok === false, name).toBe(
        true,
      );
    }
    expect(mocks.createSessionClient).not.toHaveBeenCalled();
  });
});

describe('opening one check-in', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    [
      { data: { status: 'ok', answers: { note: 'private' } }, error: null },
      { ok: true },
    ],
    [
      { data: { status: 'gone' }, error: null },
      { ok: false, why: 'changed' },
    ],
    [
      { data: null, error: { code: '42501' } },
      { ok: false, why: 'denied' },
    ],
    [
      { data: null, error: { code: 'XX000' } },
      { ok: false, why: 'failed' },
    ],
  ])('says only whether it was opened or why not', async (opened, said) => {
    const rpc = vi.fn(async (name: string) =>
      name === 'coach_checkin_open' ? opened : { data: true, error: null },
    );
    mocks.getActor.mockResolvedValue(asker('trainer', [WS]));
    mocks.createSessionClient.mockResolvedValue({ rpc });
    expect(await actions.coachOpenCheckinAction(t, ID)).toStrictEqual(said);
    expect(rpc).toHaveBeenLastCalledWith('coach_checkin_open', {
      p_workspace_id: WS,
      p_assignment_id: ID,
    });
  });
});

describe('the notes and plans readers', () => {
  beforeEach(() => vi.clearAllMocks());

  /* They check nothing themselves: the coach door must have said yes for this gym and this client first. */
  it.each([
    ['refuses', { data: null, error: { code: '42501' } }, 'denied'],
    [
      'has no such client',
      { data: { status: 'not_found' }, error: null },
      'not_found',
    ],
    ['cannot be read', { data: null, error: { code: 'XX000' } }, 'failed'],
    ['answers with nothing', { data: null, error: null }, 'failed'],
  ])('are never called when the database %s', async (_what, answer, status) => {
    const rpc = vi.fn().mockResolvedValue(answer);
    mocks.getActor.mockResolvedValue(asker('trainer', [WS]));
    mocks.createSessionClient.mockResolvedValue({ rpc });
    expect(await readCoachFile(WS, ID)).toEqual({ status });
    expect(rpc).toHaveBeenCalledWith('coach_client_file', {
      p_workspace_id: WS,
      p_client_id: ID,
    });
    expect(mocks.readNotes).not.toHaveBeenCalled();
    expect(mocks.readPlans).not.toHaveBeenCalled();
  });
});

const more: CoachMore = {
  goal: null,
  near: null,
  notes: [],
  moreNotes: false,
  notesFailed: false,
  workout: null,
  nutrition: null,
  plansFailed: false,
  intake: { state: 'none', form: null, choices: [], failed: false },
  events: [],
  eventsFailed: false,
  sub: null,
};

const row = {
  clientId: ID,
  platformUsername: 'u',
  telegramUsername: null,
  firstName: 'F',
  lastName: 'L',
  lifecycleState: 'active',
  effectiveExpiry: null,
  remainingSeconds: null,
  elapsedSeconds: null,
  resumptionDate: null,
  packageVersionId: null,
  packageName: null,
  packageTierRank: null,
  purchasedDuration: null,
  responsibleTrainerName: null,
  isAssignedToMe: false,
  hasResponsibleTrainer: true,
  initialWorkoutDeliveredAt: null,
  initialNutritionDeliveredAt: null,
  joinedAt: '2026-01-01T00:00:00Z',
  urgency: 'LOW',
  pendingActivation: false,
  urgencyKind: null,
  urgencyDueAt: null,
  urgencyRemainingSeconds: null,
  urgencySourceAssignmentId: null,
  urgencySourceSubmissionId: null,
};

describe('the coach’s shapes', () => {
  const answer = {
    status: 'ok',
    now: '2026-12-31T00:00:00Z',
    today: '2026-12-31',
    life: 'active',
    client: { id: ID, ws: WS, name: 'N', joined: '2026-01-01' },
    coach: { mine: false, assigned: true },
    terms: [
      {
        id: ID,
        start: '2026-12-01',
        end: '2026-12-31',
        pack: { id: 'p', version: 'v', name: 'Gold', days: 30 },
      },
    ],
    past: { terms: 0, count: 1 },
    refund: { on: '2026-12-02T00:00:00Z' },
    people: { [ME]: { name: 'Me', role: 'trainer', here: true } },
    weeks: [],
  };

  it('reads a file that holds no money, and puts no money, no zero and no role into it', () => {
    const got = coachFileFrom(answer, ME, more);
    expect(got).not.toBeNull();
    expect(got?.coach).toBeNull();
    expect(got?.assigned).toBe(true);
    expect(got?.refund).toEqual({ on: '2026-12-02' });
    for (const key of ['minor', 'cur', 'payments', 'money', 'pays', 'role'])
      expect(JSON.stringify(got)).not.toContain(`"${key}"`);
  });

  /* Not cleaned: money in a coach's answer is a fault of the database, and the page says it could not be read. */
  it.each([
    ['a price', { terms: [{ ...answer.terms[0], price: 987654 }] }],
    ['payments', { terms: [{ ...answer.terms[0], payments: [] }] }],
    ['what was received', { past: { money: [] } }],
    ['open payments', { past: { pays: 0 } }],
    ['the sum given back', { refund: { on: '2026-12-02', minor: 1 } }],
  ])('does not open a file with %s in it, and says so in the log', (_, bad) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(coachFileFrom({ ...answer, ...bad }, ME, more)).toBeNull();
    if ('terms' in bad)
      expect(
        coachTermPageFrom({ status: 'ok', more: 0, weeks: [], ...bad }, ME),
      ).toBeNull();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it('leaves the owners’ reader strict: a subscription without its money is unreadable', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const owners = { ...more, sub: null };
    expect(clientFrom({ ...answer, coach: null }, ME, owners)).toBeNull();
    expect(
      clientFrom(
        {
          ...answer,
          coach: null,
          terms: [{ ...answer.terms[0], price: 5, cur: 'EGP' }],
        },
        ME,
        owners,
      )?.terms[0],
    ).toMatchObject({ minor: 5, cur: 'EGP', payments: [] });
    log.mockRestore();
  });

  it('keeps a coach’s list row readable, names no colleague and keeps the phone', () => {
    const sent: Partial<typeof row> = { ...row };
    delete sent.responsibleTrainerName;
    const got = coachPlaceFrom({
      status: 'ok',
      total: 1,
      clients: [{ ...sent, phone: '+201000000000' }],
    });
    if (!got || got === 'invalid_input') throw new Error('unreadable');
    expect(got.opened?.rows[0]?.responsibleTrainerName).toBeNull();
    expect(got.opened?.phones).toEqual({ [ID]: '+201000000000' });
    /* Months stand beside the rows; without them, as before turn 36, everybody's package is told in days. */
    expect(got.opened?.months).toEqual({});
    const sold = coachPlaceFrom({
      status: 'ok',
      total: 1,
      clients: [{ ...sent, phone: null }],
      months: { [ID]: 3, other: 'x' },
    });
    expect(sold !== 'invalid_input' && sold?.opened?.months).toEqual({
      [ID]: 3,
    });
    expect(coachRowsFrom({ status: 'nope' })).toBeNull();
  });

  /* The database sends no `due` for a disputed week: it must not count as "a day after sending". */
  const waiting = (on: string, due?: string) => ({
    id: ID,
    on,
    until: '2026-12-09T00:00:00Z',
    sent: '2026-12-02T00:00:00Z',
    seen: null,
    by_me: false,
    ...(due ? { due } : {}),
  });
  const DUE = '2026-12-03T00:00:00Z',
    NOW = Date.parse('2026-12-31T00:00:00Z');

  it.each([
    ['a waiting week is due', DUE, DUE],
    ['a disputed week is nobody’s work', undefined, null],
  ])('says that %s', (_what, sentDue, due) => {
    const weeks = [waiting('2026-12-02', sentDue)];
    const file = coachFileFrom(
      {
        status: 'ok',
        now: '2026-12-31T00:00:00Z',
        today: '2026-12-31',
        life: 'active',
        client: { id: ID, ws: WS, name: 'N', joined: '2026-01-01' },
        coach: { mine: true, assigned: true },
        terms: [],
        past: {},
        people: {},
        weeks,
      },
      ME,
      more,
    );
    const older = coachTermPageFrom(
      { status: 'ok', terms: [], weeks, more: 0, at: null },
      ME,
    );
    for (const week of [file!.weeks[0]!, older!.weeks[0]!]) {
      expect(week.due).toBe(due);
      expect(week.idle).toBe(due ? undefined : true);
      const x = { ...week, k: 1 };
      expect(weekState(x, NOW)).toBe(due ? 'late' : 'waiting');
      expect(isOwed(x, NOW)).toBe(!!due);
    }
    /* The same week in an owner's answer: 24 hours from sending, and never idle, whatever else it says. */
    const theirs = weeksFrom([
      { ...waiting('2026-12-02'), due: null, idle: 'yes' },
    ])[0]!;
    expect(theirs).not.toHaveProperty('idle');
    expect(weekState({ ...theirs, k: 1 }, NOW)).toBe('late');
    expect(isOwed({ ...theirs, k: 1 }, NOW)).toBe(true);

    /* A list row hands over only its picture: the week is late after its deadline, and asks for nothing without one. */
    const rows = coachRowsFrom({
      status: 'ok',
      today: '2026-12-31',
      now: '2026-12-31T00:00:00Z',
      rows: [
        {
          id: ID,
          from: '2026-12-01',
          ice: [],
          line: null,
          mine: true,
          assigned: true,
          term: {
            id: ID,
            how: 'first',
            pack: { id: 'p', version: 'v', name: 'Gold', days: 30 },
            was: [],
            start: '2026-12-01',
            end: '2026-12-31',
            freezes: [],
          },
          /* The first week asks on the day after its seventh. */
          weeks: [waiting('2026-12-08', sentDue)],
        },
      ],
    });
    expect(rows?.rows[ID]?.picture?.weeks[0]?.s).toBe(due ? 'late' : 'sent');
  });

  it('tells signed out, not yours, not there and failed apart', () => {
    expect(
      ['signed_out', 'denied', 'not_found', 'invalid_input', null, {}].map(
        (x) => coachAnswer(x).status,
      ),
    ).toEqual([401, 403, 404, 400, 503, 200]);
  });
});
