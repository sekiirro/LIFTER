import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as a from '../../app/(app)/coach-file-actions';
import { keep } from './coach-restore';
import { admin, anonClient, createStaff, sql } from './harness';
import {
  COACH,
  GYM,
  OTHER_GYM,
  OWNER,
  PLATFORM_OWNER,
  ownerGym,
} from './owner-gym-fixture';

/**
 * Every coach function and action of Lab turn 30, called with each role's own sign-in. Commits: a throwaway database only, and puts it back.
 */
const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: async () => session.client,
}));

const db = sql();
const who: Record<string, SupabaseClient> = {};
let mine: string;
let putBack: (() => Promise<void>) | undefined;

const signIn = async (user: string) => {
  await db`update auth.users set confirmation_token = coalesce(confirmation_token, ''), recovery_token = coalesce(recovery_token, ''),
    email_change = coalesce(email_change, ''), email_change_token_new = coalesce(email_change_token_new, '') where id = ${user}`;
  const password = `It-${randomUUID()}-aA1!`;
  const set = await admin().auth.admin.updateUserById(user, {
    password,
    email_confirm: true,
  });
  if (set.error) throw new Error(set.error.message);
  const [u] = await db`select email from auth.users where id = ${user}`;
  const client = anonClient();
  const got = await client.auth.signInWithPassword({
    email: u!.email as string,
    password,
  });
  if (got.error) throw new Error(got.error.message);
  return client;
};
const staff = async (role: 'trainer' | 'sales', gym: string, label: string) => {
  const made = await createStaff(role, label);
  await db`insert into public.workspace_memberships (workspace_id, user_id, granted_by) values (${gym}, ${made.userId}, ${OWNER})`;
  return made;
};

beforeAll(async () => {
  await ownerGym();
  putBack = await keep(db, GYM, [COACH, OWNER, PLATFORM_OWNER]);
  const [c] = await db`select c.id from public.clients c
    join public.client_trainer_assignments m on m.client_id = c.id and m.trainer_user_id = ${COACH} and m.ended_at is null
    where c.workspace_id = ${GYM} and c.approval_state = 'approved' and c.deletion_state = 'active' order by c.id limit 1`;
  mine = c!.id as string;
  who.coach = await signIn(COACH);
  who.otherCoach = (await staff('trainer', OTHER_GYM, 'other-coach')).client;
  const former = await staff('trainer', GYM, 'former-coach');
  await db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`update public.workspace_memberships set revoked_at = now(), revoked_by = ${OWNER} where user_id = ${former.userId}`;
  });
  who.formerCoach = former.client;
  who.gymOwner = await signIn(OWNER);
  who.platformOwner = await signIn(PLATFORM_OWNER);
  who.sales = (await staff('sales', GYM, 'sales')).client;
  const person = await createStaff(null, 'gym-client');
  await db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`update public.clients set auth_user_id = ${person.userId} where id = ${mine}`;
  });
  who.client = person.client;
  /* One who registered and still waits for the gym's answer. */
  const waiting = await createStaff(null, 'waiting-client');
  await db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    const done =
      await tx`update public.clients set auth_user_id = ${waiting.userId}, approval_state = 'pending-approval'
      where id = (select id from public.clients where workspace_id = ${GYM} and id <> ${mine} and approval_state = 'approved'
        order by id desc limit 1) returning id`;
    if (done.length !== 1) throw new Error('no client to make pending');
  });
  who.pendingClient = waiting.client;
  who.signedOut = anonClient();
});
afterAll(async () => {
  await putBack?.();
  await db.end();
});

const day = '2026-12-01';
const rpcs = (): Array<[string, Record<string, unknown>]> => {
  const gym = { p_workspace_id: GYM };
  const one = { ...gym, p_client_id: mine };
  return [
    ['coach_overdue_forms', gym],
    ['coach_leaderboard_month', gym],
    ['coach_my_salary', { p_from: day, p_to: day }],
    [
      'coach_client_place',
      {
        ...gym,
        p_query: {
          search_tokens: [],
          filters: {},
          sort: { field: 'urgency', direction: 'asc' },
          page: { limit: 15, cursor: null },
        },
      },
    ],
    ['coach_client_rows', { ...gym, p_ids: [mine] }],
    ['coach_client_file', one],
    ['coach_client_terms', { ...one, p_before: mine }],
    ['coach_client_readings', { ...one, p_before: '2027-01-01' }],
    ['coach_client_answers', { ...one, p_ids: [mine] }],
    ['coach_client_has_checkin', { ...one, p_assignment_id: mine }],
    ['coach_work_summary', {}],
    ['coach_today', gym],
    ['coach_work_list', { ...gym, p_bands: ['late', 'today'] }],
    ['coach_checkin_preview', { ...gym, p_assignment_id: mine }],
    ['coach_after_task', one],
    ['coach_my_work', { ...gym, p_month: day }],
    ['coach_my_points', { p_from: day, p_to: day }],
  ];
};
/* These ask about the signed-in person, not about one gym: they may answer anybody, with nothing of this gym. */
const OWN = ['coach_work_summary', 'coach_my_salary', 'coach_my_points'];
const OTHERS = [
  'otherCoach',
  'formerCoach',
  'gymOwner',
  'platformOwner',
  'sales',
  'client',
  'pendingClient',
  'signedOut',
];

describe('who gets through the coach’s doors', () => {
  it('lets the coach of the gym through every one', async () => {
    for (const [name, args] of rpcs()) {
      const { data, error } = await who.coach!.rpc(name, args);
      expect([name, error?.code ?? null]).toEqual([name, null]);
      expect([name, (data as { status?: string } | null)?.status]).not.toEqual([
        name,
        'not_permitted',
      ]);
    }
  });

  it.each(OTHERS)('refuses or gives nothing of the gym to %s', async (role) => {
    const said: string[] = [];
    for (const [name, args] of rpcs()) {
      const { data, error } = await who[role]!.rpc(name, args);
      const text = JSON.stringify(data ?? null);
      const refused =
        error?.code === '42501' ||
        (data as { status?: string } | null)?.status === 'not_permitted';
      said.push(`${name}=${refused ? 'refused' : (error?.code ?? 'answered')}`);
      /* coach_work_summary answers a coach of another gym with their own; nobody who is not a coach. */
      const theirOwn =
        role !== 'signedOut' &&
        OWN.includes(name) &&
        !(name === 'coach_work_summary' && !/Coach/.test(role));
      if (!theirOwn) expect([name, refused]).toEqual([name, true]);
      else {
        expect(text).not.toContain(GYM);
        expect(text).not.toContain(mine);
      }
    }
    console.log(role, said.join(' '));
  });

  it.each(OTHERS)(
    'lets %s change and read nothing by an action',
    async (role) => {
      session.client = who[role];
      const t = { ws: GYM, id: mine };
      const key = () => randomUUID();
      const sub = { subscription: key(), revision: 0, key: key() };
      const writes = {
        freeze: await a.coachFreezeAction(t, 'apply', { ...sub, days: 2 }),
        stop: await a.coachFreezeAction(t, 'stop', { ...sub, freeze: key() }),
        remove: await a.coachFreezeAction(t, 'remove', {
          ...sub,
          freeze: key(),
        }),
        renew: await a.coachRenewAction(t, { ...sub, offer: key() }),
        reading: await a.coachAddReadingAction(t, 'bodyWeight', 70, day),
        correct: await a.coachCorrectReadingAction(t, key(), 70, day),
        reviewed: await a.coachReviewedAction(t, key()),
        add: await a.coachAddNoteAction(t, 'x', key(), false),
        edit: await a.coachEditNoteAction(t, key(), 'x'),
        pin: await a.coachPinNoteAction(t, key(), true),
        goal: await a.coachGoalAction(t, 'fat_loss'),
        intake: await a.coachIntakeAction(t, key(), 1),
        recovery: await a.coachRecoveryLinkAction(t),
      };
      expect(Object.entries(writes).filter(([, v]) => v.ok)).toEqual([]);
      expect([
        await a.readCoachClientAction(t),
        await a.coachAnswersAction(t, [key()]),
        await a.coachTermsAction(t, key()),
        await a.coachReadingsAction(t, '2100-01-01', null),
        await a.coachSearchNotesAction(t, 'a'),
        await a.coachOlderNotesAction(t, { on: day, id: key() }),
      ]).toEqual([null, null, null, null, null, null]);
    },
  );
});
