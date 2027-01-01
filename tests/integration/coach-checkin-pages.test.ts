import { randomUUID } from 'node:crypto';
import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { ownerGym } from './owner-gym-fixture';

/** The coach's Check-ins page and My work (20270330033000). Everything is made inside a transaction that is taken back. */
const db = sql();
const GYM = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const OTHER_GYM = '7c19edce-0357-4f7b-939d-3cd591cb4c5a';
const OWNER = '87ead29a-4e7a-40f1-8d5e-940d4d593c8d';
const PLATFORM_OWNER = '926bf3d6-d98e-4531-ac27-325aa4c04534';
const KARIM = '575f6dac-3a6c-432b-9b98-4090711a6f41';
const OMAR = 'd5d79724-9a68-4c82-8efe-603f8694a811';
const YASMIN = '2bc0d8c9-180e-44ca-bb2b-49bb8d5c0218';
type Tx = TransactionSql;
type Row = {
  id: string;
  mine: boolean;
  name: string;
  rejected: string | null;
  tab: string;
};
type Page = {
  open: { gym: number; mine: number };
  tabs: Record<string, number>;
  buckets: Record<string, number>;
  slots: Record<string, number>;
  total: number;
  rows: Row[];
  cells: { id: string }[];
};
type Work = {
  clients: Record<string, number>;
  open: Record<string, number>;
  month: { sent: number; done: number; on_time: number };
  weeks: { done: number }[];
};

const undo = new Error('undo');
const inRollback = (fn: (tx: Tx) => Promise<void>) =>
  expect(
    db.begin(async (tx) => {
      await fn(tx);
      throw undo;
    }),
  ).rejects.toBe(undo);
const as = async (tx: Tx, user: string) => {
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user, role: 'authenticated' })}, true)`;
  await tx.unsafe('set local role authenticated');
};
const page = async (
  tx: Tx,
  {
    gym = GYM,
    mine = false,
    view = 'all',
    search = null,
    sort = 'urgent',
    limit = 100,
    offset = 0,
  }: {
    gym?: string;
    mine?: boolean;
    view?: string;
    search?: string | null;
    sort?: string;
    limit?: number;
    offset?: number;
  } = {},
) =>
  (
    await tx`select public.coach_checkin_page(${gym}, ${mine}, ${view}, ${search}, ${sort}, ${limit}, ${offset}) as j`
  )[0]!.j as Page;
const open = async (tx: Tx, id: string, gym = GYM, mine = false) =>
  (
    await tx`select public.coach_checkin_open(${gym}, ${id}, ${mine}, null) as j`
  )[0]!.j as {
    status: string;
    row: Row;
    next: { id: string } | null;
    history: { id: string }[];
    answers: unknown;
    previous: { id: string; answers: unknown } | null;
  };
const work = async (tx: Tx, month: string, gym = GYM) =>
  (await tx`select public.coach_my_work(${gym}, ${month}::date) as j`)[0]!
    .j as Work;
const ids = (p: Page) => p.rows.map((r) => r.id).sort();

/**
 * One client of Karim who went to Yasmin ten days ago, and one who stayed with him. Of the first: a week sent and reviewed in
 * time while he was the coach, one sent after that, one not sent. Of the second: one that waits, one that has waited for 199
 * days, and an old reviewed one, which is no longer in the period.
 */
async function gym(tx: Tx) {
  await tx.unsafe('set local session_replication_role = replica');
  await tx`delete from public.form_assignments where workspace_id = ${GYM} and occurrence_key like 'weekly%'`;
  const [moved, stayed] = await tx<{ id: string; phone: string }[]>`
    select c.id, c.phone_e164 as phone from public.clients c join public.client_trainer_assignments a on a.client_id = c.id and a.ended_at is null
    where c.workspace_id = ${GYM} and c.approval_state = 'approved' and a.trainer_user_id = ${KARIM} order by c.id limit 2`;
  const week = async (
    client: string,
    back: number,
    sentDaysAgo: number | null,
    reviewed = false,
  ) => {
    const [a] = await tx`
      insert into public.form_assignments (workspace_id, client_id, form_id, version_number, terms_policy_version, version_snapshot,
        occurrence_key, client_deadline_at, policy_id, configured_by, created_at)
      select p.workspace_id, ${client}, p.form_id, p.version_number, '1', '{}'::jsonb,
        'weekly_checkin:' || to_char(now() - ${back} * interval '1 day', 'YYYY-MM-DD'), now() + interval '1 day', p.id, p.configured_by, now()
      from app_private.form_assignment_policies p where p.workspace_id = ${GYM} and p.trigger_kind = 'weekly_checkin' limit 1 returning id`;
    if (sentDaysAgo !== null) {
      await tx`insert into app_private.form_submissions (workspace_id, assignment_id, revision, submitted_at)
        values (${GYM}, ${a!.id}, 1, now() - ${sentDaysAgo} * interval '1 day')`;
      await tx`insert into public.form_answer_revisions (workspace_id, assignment_id, revision, answer_values)
        values (${GYM}, ${a!.id}, 1, ${tx.json({ n: back })})`;
    }
    if (reviewed)
      await tx`insert into app_private.workforce_checkin_transitions (workspace_id, assignment_id, status, actor_user_id, occurred_at)
        values (${GYM}, ${a!.id}, 'Followed Up', ${KARIM}, now() - ${sentDaysAgo} * interval '1 day' + interval '2 hours')`;
    return a!.id as string;
  };
  await tx`update public.client_trainer_assignments set assigned_at = now() - interval '50 days', ended_at = now() - interval '10 days', ended_by = ${OWNER}
    where client_id = ${moved!.id} and ended_at is null`;
  await tx`insert into public.client_trainer_assignments (workspace_id, client_id, trainer_user_id, workspace_membership_id, assigned_by, assigned_at)
    select ${GYM}, ${moved!.id}, ${YASMIN}, m.id, ${OWNER}, now() - interval '10 days'
    from public.workspace_memberships m where m.workspace_id = ${GYM} and m.user_id = ${YASMIN} and m.revoked_at is null`;
  await tx`update public.client_trainer_assignments set assigned_at = now() - interval '50 days' where client_id = ${stayed!.id} and ended_at is null`;
  const at = {
    before: await week(moved!.id, 21, 20, true),
    after: await week(moved!.id, 7, 6),
    unsent: await week(moved!.id, 0, null),
    his: await week(stayed!.id, 7, 5),
    old: await week(stayed!.id, 200, 199),
    oldDone: await week(stayed!.id, 150, 149, true),
  };
  await tx.unsafe('set local session_replication_role = origin');
  const [m] =
    await tx`select to_char(now() - interval '21 days', 'YYYY-MM-01') as then, to_char(now() - interval '7 days', 'YYYY-MM-01') as later`;
  return {
    at,
    moved: moved!,
    stayed: stayed!,
    then: m!.then as string,
    later: m!.later as string,
  };
}

describe('the coach’s check-ins and own work', () => {
  beforeAll(ownerGym);
  afterAll(() => db.end());

  it('shows the whole gym, says which clients are the coach’s now, and Mine is those alone', async () => {
    await inRollback(async (tx) => {
      const { at } = await gym(tx);
      const everyone = [at.before, at.after, at.unsent, at.his, at.old].sort();
      for (const [coach, own, waits] of [
        [KARIM, [at.his, at.old], 2],
        [YASMIN, [at.before, at.after, at.unsent], 1],
      ] as const) {
        await as(tx, coach);
        const all = await page(tx);
        expect(ids(all)).toEqual(everyone);
        expect(all.open).toEqual({ gym: 3, mine: waits });
        expect(all.tabs).toEqual({ review: 3, waiting: 1, done: 1 });
        const marked = all.rows.filter((r) => r.mine).map((r) => r.id);
        expect(marked.sort()).toEqual([...own].sort());
        const mine = await page(tx, { mine: true });
        expect(ids(mine)).toEqual([...own].sort());
        expect(mine.open).toEqual(all.open);
        expect(mine.total).toBe(own.length);
        await tx.unsafe('reset role');
      }
    });
  });

  it('never drops what waits for a review however old it is, and reaches both ends a page at a time', async () => {
    await inRollback(async (tx) => {
      const { at } = await gym(tx);
      await as(tx, KARIM);
      const one = async (sort: string, offset = 0) =>
        (await page(tx, { view: 'review', sort, limit: 1, offset })).rows.map(
          (r) => r.id,
        );
      expect(await one('oldest')).toEqual([at.old]);
      expect(await one('urgent')).toEqual([at.old]);
      expect(await one('newest')).toEqual([at.his]);
      expect(await one('newest', 2)).toEqual([at.old]);
      const p = await page(tx, { view: 'review', limit: 1 });
      expect(p.total).toBe(3);
      expect(p.buckets).toEqual({ overdue: 3, onTime: 1, missing: 1 });
      expect(p.slots).toEqual({ o72: 3 });
      expect(p.cells).toHaveLength(3);
      expect((await page(tx, { view: 'onTime' })).rows[0]!.id).toBe(at.before);
    });
  });

  it('finds a client by name or phone, and hands out no phone', async () => {
    await inRollback(async (tx) => {
      const { at, stayed } = await gym(tx);
      await as(tx, KARIM);
      const hers = await page(tx, { search: stayed.phone });
      expect(ids(hers)).toEqual([at.his, at.old].sort());
      expect(ids(await page(tx, { search: hers.rows[0]!.name }))).toEqual(
        ids(hers),
      );
      /* The totals of the page stay; only the list and its tabs follow the search. */
      expect(hers.open).toEqual({ gym: 3, mine: 2 });
      expect(hers.tabs).toEqual({ review: 2 });
      const said = JSON.stringify([await page(tx), await open(tx, at.his)]);
      expect(said).not.toContain(stayed.phone.slice(-9));
      expect(said).not.toContain(YASMIN);
    });
  });

  it('writes down only the check-in that is opened and the one shown beside it', async () => {
    await inRollback(async (tx) => {
      const { at } = await gym(tx);
      const viewed = async () => {
        await tx.unsafe('reset role');
        const rows =
          await tx`select target_id from public.audit_events where action = 'form.answer_viewed' and occurred_at = now()`;
        return rows.map((r) => r.target_id as string).sort();
      };
      await as(tx, KARIM);
      await page(tx);
      expect(await viewed()).toEqual([]);
      await as(tx, KARIM);
      const seen = await open(tx, at.after);
      expect(seen.answers).toEqual({ n: 7 });
      expect(seen.previous).toEqual({ id: at.before, answers: { n: 21 } });
      expect(seen.history.map((h) => h.id)).toEqual([at.unsent, at.before]);
      /* Oldest first; after the last one it begins again. */
      expect(seen.next!.id).toBe(at.his);
      expect((await open(tx, at.his)).next!.id).toBe(at.old);
      expect((await open(tx, at.old, GYM, true)).next!.id).toBe(at.his);
      expect(await viewed()).toEqual(
        expect.arrayContaining([at.after, at.before]),
      );
      expect(await viewed()).not.toContain(at.unsent);
    });
  });

  it('My work: open by whose coach I am now, done by who it was when it was sent', async () => {
    await inRollback(async (tx) => {
      const { at, then, later } = await gym(tx);
      const same = then === later;
      await as(tx, KARIM);
      const his = await work(tx, then);
      expect(his.month).toEqual({ sent: same ? 2 : 1, done: 1, on_time: 1 });
      expect(his.weeks.reduce((n, w) => n + w.done, 0)).toBe(1);
      expect(his.open.checkin).toBe(2);
      expect((await work(tx, '2020-01-01')).open.checkin).toBe(2);
      await tx.unsafe('reset role');
      await as(tx, YASMIN);
      const hers = await work(tx, later);
      expect(hers.month).toEqual({ sent: 1, done: 0, on_time: 0 });
      expect(hers.open.checkin).toBe(1);
      expect((await page(tx, { mine: true, view: 'review' })).total).toBe(1);
      await tx.unsafe('reset role');
      const count = async (coach: string) =>
        (
          await tx`select count(*)::int as n from public.client_trainer_assignments where workspace_id = ${GYM} and trainer_user_id = ${coach} and ended_at is null`
        )[0]!.n as number;
      const sum = (w: Work) =>
        Object.values(w.clients).reduce((a, b) => a + b, 0);
      expect(sum(his)).toBe(await count(KARIM));
      expect(sum(hers)).toBe(await count(YASMIN));
      /* A coach whose clients all went: the gym is there, and nothing of it is called theirs.
       * Reassign Karim's clients through assign_client_responsible_trainer (the real app RPC)
       * so U4/U5 responsibility_windows triggers run rather than bypassing triggers in replica mode. */
      const karimClients = await tx<{ client_id: string }[]>`
        select client_id from public.client_trainer_assignments
        where workspace_id = ${GYM} and trainer_user_id = ${KARIM} and ended_at is null`;
      await as(tx, PLATFORM_OWNER);
      for (const row of karimClients) {
        await tx`select public.assign_client_responsible_trainer(${GYM}, ${row.client_id}, ${YASMIN})`;
      }
      await tx.unsafe('reset role');
      await as(tx, KARIM);
      const none = await work(tx, later);
      expect(none.clients).toEqual({});
      expect(none.open).toEqual({ plan: 0, swap: 0, checkin: 0, overdue: 0 });
      const all = await page(tx);
      expect(all.open).toEqual({ gym: 3, mine: 0 });
      expect(all.rows.some((r) => r.mine)).toBe(false);
      expect(ids(all)).toContain(at.his);
      expect((await page(tx, { mine: true })).total).toBe(0);
    });
  });

  it('tells why a review was not accepted to the client’s coach, and to who wrote it', async () => {
    await inRollback(async (tx) => {
      const { at, then } = await gym(tx);
      await tx.unsafe('set local session_replication_role = replica');
      await tx`insert into app_private.checkin_followup_confirmations (workspace_id, assignment_id, outcome, reason, confirmed_by, confirmed_at)
        values (${GYM}, ${at.before}, 'rejected', 'No call was made', ${PLATFORM_OWNER}, now())`;
      await tx.unsafe('set local session_replication_role = origin');
      for (const [coach, why] of [
        [KARIM, 'No call was made'],
        [YASMIN, 'No call was made'],
        [OMAR, null],
      ] as const) {
        await as(tx, coach);
        expect((await open(tx, at.before)).row.rejected, coach).toBe(why);
        expect(
          (await page(tx)).rows.find((r) => r.id === at.before)!.rejected,
        ).toBe(why);
        await tx.unsafe('reset role');
      }
      await as(tx, KARIM);
      expect((await page(tx)).buckets.late).toBe(1);
      expect((await work(tx, then)).month).toMatchObject({
        done: 1,
        on_time: 0,
      });
    });
  });

  it('is for the coaches of this gym alone', async () => {
    await inRollback(async (tx) => {
      const { at } = await gym(tx);
      const refused = async (
        user: string,
        ask: (t: Tx) => Promise<unknown>,
      ) => {
        await tx.unsafe('savepoint s');
        await as(tx, user);
        const code = await ask(tx).then(
          () => null,
          (e: { code: string }) => e.code,
        );
        await tx.unsafe('rollback to savepoint s');
        return code;
      };
      const asks = (g: string) => [
        (t: Tx) => page(t, { gym: g }),
        (t: Tx) => open(t, at.his, g),
        (t: Tx) => work(t, '2026-12-01', g),
      ];
      for (const ask of asks(GYM)) {
        expect(await refused(KARIM, ask)).toBeNull();
        for (const user of [OWNER, PLATFORM_OWNER, randomUUID()])
          expect(await refused(user, ask), user).toBe('42501');
      }
      for (const ask of asks(OTHER_GYM))
        expect(await refused(KARIM, ask)).toBe('42501');
      expect(await refused(KARIM, (t) => page(t, { limit: 101 }))).toBe(
        '22023',
      );
      expect(await refused(KARIM, (t) => page(t, { view: 'x' }))).toBe('22023');
      expect(await refused(KARIM, (t) => work(t, '2026-12-02'))).toBe('22023');
      await tx.unsafe('set local session_replication_role = replica');
      await tx`update public.workspace_memberships set revoked_at = now(), revoked_by = ${OWNER} where workspace_id = ${GYM} and user_id = ${KARIM} and revoked_at is null`;
      await tx.unsafe('set local session_replication_role = origin');
      for (const ask of asks(GYM))
        expect(await refused(KARIM, ask)).toBe('42501');
      await tx.unsafe('set local role anon');
      const [who] =
        await tx`select has_function_privilege('anon', 'public.coach_my_work(uuid,date)', 'execute') as w,
        has_function_privilege('anon', 'public.coach_checkin_page(uuid,boolean,text,text,text,integer,integer)', 'execute') as p,
        has_function_privilege('anon', 'public.coach_checkin_open(uuid,uuid,boolean,text)', 'execute') as o`;
      expect(who).toEqual({ w: false, p: false, o: false });
    });
  });
});
