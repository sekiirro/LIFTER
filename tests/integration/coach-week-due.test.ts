import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { coverOf } from '../../lib/trainer-portal/coach-today';
import { sql } from './harness';
import { COACH as KARIM, GYM, ownerGym } from './owner-gym-fixture';

/**
 * `due` on a waiting week of the coach's file (20270331011000) is the number Today and the queue give the same check-in, and a
 * colleague's check-in earns cover only when it was opened on its own. Makes its own check-ins, inside a rolled-back transaction.
 */
const db = sql();
const OMAR = 'd5d79724-9a68-4c82-8efe-603f8694a811';
type Tx = TransactionSql;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- database JSON, read key by key in assertions
type J = Record<string, any>;

const undo = new Error('undo');
const inRollback = (fn: (tx: Tx) => Promise<void>) =>
  expect(
    db.begin(async (tx) => {
      await fn(tx);
      throw undo;
    }),
  ).rejects.toBe(undo);
const as = async (tx: Tx, user: string) => {
  await tx.unsafe('reset role');
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user, role: 'authenticated' })}, true)`;
  await tx.unsafe('set local role authenticated');
};
const call = async (tx: Tx, text: string, args: unknown[] = []) =>
  (await tx.unsafe(`select ${text} as v`, args as never))[0]!.v as J;

/** A client of `coach` with a running subscription, who was never `never`'s client. */
const clientOf = async (tx: Tx, coach: string, never = coach, nth = 0) => {
  await tx.unsafe('reset role');
  const [c] =
    await tx`select a.client_id as id from public.client_trainer_assignments a
    join public.subscriptions s on s.client_id = a.client_id
    join public.subscription_activations x on x.subscription_id = s.id and x.activated_at between now() - interval '25 days' and now() - interval '8 days'
    where a.workspace_id = ${GYM} and a.trainer_user_id = ${coach} and a.ended_at is null
      and (${never} = ${coach} or not exists (select 1 from public.client_trainer_assignments m where m.client_id = a.client_id and m.trainer_user_id = ${never}))
    group by a.client_id order by a.client_id offset ${nth} limit 1`;
  expect(c, 'the gym has such a client').toBeDefined();
  return c!.id as string;
};
/** A check-in this client sent `hoursAgo`; with `coach`, its open window. */
const sent = async (
  tx: Tx,
  client: string,
  hoursAgo: number,
  coach: string | null,
) => {
  await tx.unsafe('reset role');
  await tx.unsafe('set local session_replication_role = replica');
  const [made] = await tx`
    with day as (select d::date as d from generate_series(current_date - 1, current_date - 7, interval '-1 day') d
      where not exists (select 1 from public.form_assignments a where a.client_id = ${client}
        and a.occurrence_key = 'weekly_checkin:' || to_char(d, 'YYYY-MM-DD')) limit 1),
    a as (insert into public.form_assignments (workspace_id, client_id, form_id, version_number, terms_policy_version,
        version_snapshot, occurrence_key, client_deadline_at, policy_id, configured_by, created_at)
      select p.workspace_id, ${client}, p.form_id, p.version_number, 'test', ${tx.json({ questions: [] })},
        'weekly_checkin:' || to_char(day.d, 'YYYY-MM-DD'), now(), p.id, p.configured_by, now() - interval '8 days'
      from app_private.form_assignment_policies p, day
      where p.workspace_id = ${GYM} and p.trigger_kind = 'weekly_checkin' limit 1 returning id),
    s as (insert into app_private.form_submissions (workspace_id, assignment_id, revision, submitted_at)
      select ${GYM}, id, 1, now() - ${hoursAgo} * interval '1 hour' from a)
    insert into public.form_answer_revisions (workspace_id, assignment_id, revision, answer_values)
    select ${GYM}, id, 1, '{}' from a returning assignment_id as id`;
  const id = made!.id as string;
  if (coach)
    await tx`insert into app_private.responsibility_windows (workspace_id, client_id, task_kind, task_id, window_no,
        responsible_trainer_id, started_at, deadline_at, start_reason)
      values (${GYM}, ${client}, 'checkin', ${id}, 1, ${coach}, now() - ${hoursAgo} * interval '1 hour',
        now() + interval '5 hours', 'sent')`;
  await tx.unsafe('set local session_replication_role = origin');
  return id;
};
/** `due` of this week in the list's rows and in the file, which must agree. */
const weekDue = async (tx: Tx, client: string, id: string) => {
  const rows = await call(tx, 'public.coach_client_rows($1::uuid,$2::uuid[])', [
    GYM,
    [client],
  ]);
  const file = await call(tx, 'public.coach_client_file($1::uuid,$2::uuid)', [
    GYM,
    client,
  ]);
  const [a, b] = [rows.rows[0].weeks, file.weeks].map((weeks: J[]) =>
    weeks.find((w) => w.id === id),
  );
  expect(a, 'the week is in the rows').toBeDefined();
  expect(b, 'the week is in the file').toBeDefined();
  expect(a!.due).toBe(b!.due);
  return a!.due as string | undefined;
};
const onTodayAndQueue = async (tx: Tx, id: string) => {
  const list = await call(
    tx,
    `public.coach_work_list($1::uuid,$2::text[],'item',null,null,null,null,30,null,null,null)`,
    [GYM, ['late', 'today', 'later', 'undated']],
  );
  const given = [list.rows.find((r: J) => r.ref === id)?.due_at];
  /* The queue (20270331011100) goes to the Lab in a step of its own, which may come later. */
  const [queued] =
    await tx`select to_regprocedure('public.coach_checkin_queue(uuid,text,text[],text,text,integer,uuid)') is not null as is`;
  if (queued!.is) {
    const queue = await call(
      tx,
      `public.coach_checkin_queue($1::uuid,'mine',null,null,null,30,$2::uuid)`,
      [GYM, id],
    );
    given.push(queue.rows.find((r: J) => r.ref === id)?.due_at);
  }
  return given;
};
const claims = async (tx: Tx, id: string) => {
  await tx.unsafe('reset role');
  return (
    await tx`select status from app_private.checkin_coverage_claims where assignment_id = ${id}`
  ).map((r) => r.status);
};
const review = (tx: Tx, id: string) =>
  call(tx, 'public.confirm_trainer_checkin_followup($1::uuid,$2::uuid)', [
    GYM,
    id,
  ]);

describe('a waiting week and a colleague’s check-in in the coach’s client file', () => {
  beforeAll(ownerGym);
  afterAll(() => db.end());

  it.each([
    ['with its window', KARIM],
    ['without any window', null],
  ])('gives one due time everywhere, %s', async (_what, window) => {
    await inRollback(async (tx) => {
      const client = await clientOf(tx, KARIM);
      const id = await sent(tx, client, 3, window);
      await as(tx, KARIM);
      const due = await weekDue(tx, client, id);
      expect(due).toBeDefined();
      for (const other of await onTodayAndQueue(tx, id))
        expect(Date.parse(other)).toBe(Date.parse(due!));
      await review(tx, id);
      expect(await weekDue(tx, client, id)).toBeUndefined();
    });
  });

  it('follows the new window after a transfer', async () => {
    await inRollback(async (tx) => {
      const client = await clientOf(tx, KARIM);
      const id = await sent(tx, client, 3, KARIM);
      await tx.unsafe('set local session_replication_role = replica');
      await tx`update app_private.responsibility_windows set ended_at = now(), end_reason = 'transferred' where task_id = ${id}`;
      await tx`insert into app_private.responsibility_windows (workspace_id, client_id, task_kind, task_id, window_no,
          responsible_trainer_id, started_at, deadline_at, start_reason)
        values (${GYM}, ${client}, 'checkin', ${id}, 2, ${OMAR}, now(), now() + interval '24 hours', 'transfer')`;
      await tx`update public.client_trainer_assignments set trainer_user_id = ${OMAR},
          workspace_membership_id = (select m.id from public.workspace_memberships m
            where m.workspace_id = ${GYM} and m.user_id = ${OMAR} and m.revoked_at is null)
        where client_id = ${client} and ended_at is null`;
      await tx.unsafe('set local session_replication_role = origin');
      await as(tx, OMAR);
      const due = await weekDue(tx, client, id);
      expect(Date.parse(due!)).toBeGreaterThan(Date.now() + 23 * 3600e3);
      for (const other of await onTodayAndQueue(tx, id))
        expect(Date.parse(other)).toBe(Date.parse(due!));
    });
  });

  it('counts cover only for a check-in that was opened, never for the list of answers', async () => {
    await inRollback(async (tx) => {
      const client = await clientOf(tx, OMAR, KARIM);
      const [listed, opened] = [
        await sent(tx, client, 3, OMAR),
        await sent(tx, client, 2, OMAR),
      ];
      await as(tx, KARIM);
      await call(
        tx,
        'public.coach_client_answers($1::uuid,$2::uuid,$3::uuid[])',
        [GYM, client, [listed, opened]],
      );
      await review(tx, listed);
      expect(await claims(tx, listed)).toEqual([]);
      await as(tx, KARIM);
      await call(tx, 'public.coach_checkin_open($1::uuid,$2::uuid)', [
        GYM,
        opened,
      ]);
      await review(tx, opened);
      expect(await claims(tx, opened)).toEqual(['earned']);
    });
  });

  it('answers a repeated press with the cover that is recorded, earned or held', async () => {
    await inRollback(async (tx) => {
      const pressed = async (coach: string, id: string) => {
        await as(tx, coach);
        await call(tx, 'public.coach_checkin_open($1::uuid,$2::uuid)', [
          GYM,
          id,
        ]);
        const said = await review(tx, id);
        /* The first answer was lost: the same press again. */
        const again = await review(tx, id);
        expect(again.replayed).toBe(true);
        expect(coverOf(again.coverage, true)).toEqual(
          coverOf(said.coverage, false),
        );
        return coverOf(said.coverage, false);
      };
      const ofOmar = await sent(tx, await clientOf(tx, OMAR, KARIM), 3, OMAR);
      expect(await pressed(KARIM, ofOmar)).toEqual({
        status: 'earned',
        points: 0.5,
      });
      const ofKarim = await sent(tx, await clientOf(tx, KARIM, OMAR), 2, KARIM);
      expect(await pressed(OMAR, ofKarim)).toEqual({
        status: 'held',
        points: 0,
        reason: 'waiting_for_check',
      });
      /* Somebody else's press afterwards says nothing of anybody's cover. */
      await as(tx, KARIM);
      const late = await review(tx, ofKarim);
      expect(late.status).toBe('already_answered');
      expect(late.coverage).toBeUndefined();
    });
  });
});
