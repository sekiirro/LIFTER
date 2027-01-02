import { randomUUID } from 'node:crypto';
import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { ownerGym } from './owner-gym-fixture';

/** The staff's check-in read picks its rows first (20270330030000). Everything is made inside a transaction that is taken back. */
const db = sql();
const GYM = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const OTHER_GYM = '7c19edce-0357-4f7b-939d-3cd591cb4c5a';
const OWNER = '87ead29a-4e7a-40f1-8d5e-940d4d593c8d';
const PLATFORM_OWNER = '926bf3d6-d98e-4531-ac27-325aa4c04534';
const KARIM = '575f6dac-3a6c-432b-9b98-4090711a6f41';
const YASMIN = '2bc0d8c9-180e-44ca-bb2b-49bb8d5c0218';
type Tx = TransactionSql;
type Line = {
  assignment_id: string;
  client_id: string;
  responsible_trainer_id: string | null;
  answer_history: { answers: unknown }[];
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
const read = (
  tx: Tx,
  {
    coach = null,
    client = null,
    limit = 100,
    offset = 0,
    gym = GYM,
  }: {
    coach?: string | null;
    client?: string | null;
    limit?: number;
    offset?: number;
    gym?: string;
  } = {},
) =>
  tx<
    Line[]
  >`select * from public.get_staff_checkins(${gym}::uuid, current_date - 60, current_date + 1, ${limit}, ${offset}, ${coach}::uuid, ${client}::uuid)`;

/** One client of Karim, moved to Yasmin after the first of three weeks was sent; and a client who stayed with Karim. */
async function three(tx: Tx) {
  await tx.unsafe('set local session_replication_role = replica');
  await tx`delete from public.form_assignments where workspace_id = ${GYM} and occurrence_key like 'weekly%'`;
  const [moved, stayed] = await tx<{ id: string; at: Date }[]>`
    select c.id from public.clients c join public.client_trainer_assignments a on a.client_id = c.id and a.ended_at is null
    where c.workspace_id = ${GYM} and c.approval_state = 'approved' and a.trainer_user_id = ${KARIM} order by c.id limit 2`;
  const week = async (
    client: string,
    back: number,
    sentDaysAgo: number | null,
  ) => {
    const [a] = await tx`
      insert into public.form_assignments (workspace_id, client_id, form_id, version_number, terms_policy_version, version_snapshot,
        occurrence_key, client_deadline_at, policy_id, configured_by, created_at)
      select p.workspace_id, ${client}, p.form_id, p.version_number, '1', '{}'::jsonb,
        'weekly_checkin:' || to_char(now() - ${back} * interval '1 day', 'YYYY-MM-DD'), now() + interval '1 day', p.id, p.configured_by, now()
      from app_private.form_assignment_policies p where p.workspace_id = ${GYM} and p.trigger_kind = 'weekly_checkin' returning id`;
    if (sentDaysAgo !== null) {
      await tx`insert into app_private.form_submissions (workspace_id, assignment_id, revision, submitted_at)
        values (${GYM}, ${a!.id}, 1, now() - ${sentDaysAgo} * interval '1 day')`;
      await tx`insert into public.form_answer_revisions (workspace_id, assignment_id, revision, answer_values)
        values (${GYM}, ${a!.id}, 1, ${tx.json({ n: back })})`;
    }
    return a!.id as string;
  };
  await tx`update public.client_trainer_assignments set assigned_at = now() - interval '50 days', ended_at = now() - interval '10 days', ended_by = ${OWNER}
    where client_id = ${moved!.id} and ended_at is null`;
  await tx`insert into public.client_trainer_assignments (workspace_id, client_id, trainer_user_id, workspace_membership_id, assigned_by, assigned_at)
    select ${GYM}, ${moved!.id}, ${YASMIN}, m.id, ${OWNER}, now() - interval '10 days'
    from public.workspace_memberships m where m.workspace_id = ${GYM} and m.user_id = ${YASMIN} and m.revoked_at is null`;
  await tx`update public.client_trainer_assignments set assigned_at = now() - interval '50 days' where client_id = ${stayed!.id} and ended_at is null`;
  const ids = {
    before: await week(moved!.id, 21, 20),
    after: await week(moved!.id, 7, 6),
    open: await week(moved!.id, 0, null),
    his: await week(stayed!.id, 7, 5),
  };
  await tx.unsafe('set local session_replication_role = origin');
  return { ids, moved: moved!.id, stayed: stayed!.id };
}
const idsOf = (rows: Line[]) => rows.map((r) => r.assignment_id).sort();

describe('the staff’s check-in read', () => {
  beforeAll(ownerGym);
  afterAll(() => db.end());

  it('one coach gets the weeks that were theirs when they were sent, and what is open now', async () => {
    await inRollback(async (tx) => {
      const { ids } = await three(tx);
      await as(tx, KARIM);
      const karim = await read(tx, { coach: KARIM });
      expect(idsOf(karim)).toEqual([ids.before, ids.his].sort());
      const yasmin = await read(tx, { coach: YASMIN });
      expect(idsOf(yasmin)).toEqual([ids.after, ids.open].sort());
      /* Asked for or not, it is the coach the row itself names. */
      for (const r of karim) expect(r.responsible_trainer_id).toBe(KARIM);
      for (const r of yasmin) expect(r.responsible_trainer_id).toBe(YASMIN);
      expect(await read(tx)).toHaveLength(4);
    });
  });

  it('one client gets only their own weeks, in the order of the whole list', async () => {
    await inRollback(async (tx) => {
      const { ids, moved } = await three(tx);
      await as(tx, KARIM);
      const rows = await read(tx, { client: moved });
      expect(rows.map((r) => r.assignment_id)).toEqual([
        ids.before,
        ids.after,
        ids.open,
      ]);
      expect(await read(tx, { client: randomUUID() })).toHaveLength(0);
    });
  });

  it('works out and writes down only the answers it hands over', async () => {
    await inRollback(async (tx) => {
      const { ids } = await three(tx);
      const viewed = async () =>
        (
          await tx`select target_id from public.audit_events where action = 'form.answer_viewed' and occurred_at = now()`
        ).map((r) => r.target_id as string);
      for (const name of ['get_staff_checkins', 'get_trainer_checkins']) {
        await tx.unsafe('savepoint s');
        await as(tx, PLATFORM_OWNER);
        const [first] = await tx.unsafe(
          `select * from public.${name}('${GYM}', current_date - 60, current_date + 1, 1, 0)`,
        );
        expect(first!.assignment_id).toBe(ids.before);
        expect(first!.answer_history).toEqual([{ answers: { n: 21 } }]);
        await tx.unsafe('reset role');
        expect(await viewed(), name).toEqual([ids.before]);
        await tx.unsafe('rollback to savepoint s');
      }
    });
  });

  it('is for coaches of this gym and the platform owner, not for its owner or another gym', async () => {
    await inRollback(async (tx) => {
      const refused = async (user: string, gym = GYM, limit = 100) => {
        await tx.unsafe('savepoint s');
        await as(tx, user);
        const code = await read(tx, { gym, limit }).then(
          () => null,
          (e: { code: string }) => e.code,
        );
        await tx.unsafe('rollback to savepoint s');
        return code;
      };
      expect(await refused(KARIM)).toBeNull();
      expect(await refused(PLATFORM_OWNER)).toBeNull();
      expect(await refused(OWNER)).toBe('42501');
      expect(await refused(KARIM, OTHER_GYM)).toBe('42501');
      expect(await refused(randomUUID())).toBe('42501');
      expect(await refused(KARIM, GYM, 101)).toBe('22023');
    });
  });
});
