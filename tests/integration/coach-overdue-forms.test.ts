import { randomUUID } from 'node:crypto';
import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { FAR_GYM as PERF_GYM, ownerGym } from './owner-gym-fixture';

/** The coach's overdue forms (20270331010100). Everything is made inside a transaction that is taken back. */
const db = sql();
const GYM = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const OWNER = '87ead29a-4e7a-40f1-8d5e-940d4d593c8d';
const KARIM = '575f6dac-3a6c-432b-9b98-4090711a6f41';
const OMAR = 'd5d79724-9a68-4c82-8efe-603f8694a811';
type Tx = TransactionSql;
type Answer = {
  total: number;
  matched: number;
  next: string | null;
  rows: {
    assignment: string;
    required: boolean;
    client: { id: string; name: string };
  }[];
};

const undo = new Error('undo');
const inRollback = (fn: (tx: Tx) => Promise<void>) =>
  expect(
    db.begin(async (tx) => {
      await fn(tx);
      throw undo;
    }),
  ).rejects.toBe(undo);
const as = async (tx: Tx, user: string | null) => {
  await tx.unsafe('reset role');
  await tx`select set_config('request.jwt.claims', ${user ? JSON.stringify({ sub: user, role: 'authenticated' }) : ''}, true)`;
  await tx.unsafe(`set local role ${user ? 'authenticated' : 'anon'}`);
};
const read = async (
  tx: Tx,
  {
    gym = GYM,
    search = null as string | null,
    after = null as string | null,
    limit = 30,
  } = {},
) =>
  (
    await tx`select public.coach_overdue_forms(${gym}, ${search}, ${after}, ${limit}) as j`
  )[0]!.j as Answer;
const refused = (tx: Tx, gym = GYM) =>
  tx
    .savepoint((s) => s`select public.coach_overdue_forms(${gym})`)
    .then(
      () => null,
      (e: { code: string }) => e.code,
    );

/** Karim's client with every kind of form, and Omar's client with one overdue form. */
async function forms(tx: Tx) {
  await tx.unsafe('set local session_replication_role = replica');
  await tx`delete from public.form_assignments where workspace_id = ${GYM}`;
  const of = async (coach: string) =>
    (
      await tx<
        { id: string }[]
      >`select client_id as id from public.client_trainer_assignments
        where workspace_id = ${GYM} and trainer_user_id = ${coach} and ended_at is null order by client_id limit 1`
    )[0]!.id;
  const mine = await of(KARIM),
    theirs = await of(OMAR);
  /* The intake form needs its own rule; a gym built from nothing has only the weekly one. */
  await tx`with f as (insert into public.forms (workspace_id, name)
        select ${GYM}, 'Intake' where not exists (select 1 from app_private.form_assignment_policies
          where workspace_id = ${GYM} and trigger_kind = 'onboarding') returning id),
      v as (insert into public.form_versions (workspace_id, form_id, version_number, terms_policy_version, definition, status, published_at)
        select ${GYM}, f.id, 1, 'test', '{}', 'published', now() from f returning form_id)
    insert into app_private.form_assignment_policies (workspace_id, form_id, version_number, audience_kind, trigger_kind, timing, stop_conditions, configured_by)
    select ${GYM}, v.form_id, 1, 'all_active_clients', 'onboarding', '{"client_deadline_days":3}', '{"frozen":true,"inactive":true}', ${OWNER} from v`;
  const add = async (
    client: string,
    kind: 'onboarding' | 'weekly_checkin' | null,
    daysAgo: number,
  ) => {
    const id = randomUUID();
    await tx`insert into public.form_assignments (id, workspace_id, client_id, form_id, version_number, terms_policy_version,
        version_snapshot, occurrence_key, client_deadline_at, policy_id, configured_by, created_at)
      select ${id}, p.workspace_id, ${client}, p.form_id, p.version_number, '1', '{"title":{"en":"Form","ar":"Form"}}'::jsonb,
        ${kind === 'weekly_checkin' ? 'weekly_checkin:2026-01-' : 'k:'} || ${id}, now() - ${daysAgo} * interval '1 day',
        case when ${kind}::text is null then gen_random_uuid() else p.id end, p.configured_by, now()
      from app_private.form_assignment_policies p
      where p.workspace_id = ${GYM} and p.trigger_kind = ${kind ?? 'onboarding'} limit 1`;
    return id;
  };
  const at = {
    newer: await add(mine, null, 1),
    older: await add(mine, null, 9),
    intake: await add(mine, 'onboarding', 3),
    weekly: await add(mine, 'weekly_checkin', 5),
    future: await add(mine, null, -1),
    sent: await add(mine, null, 4),
    replaced: await add(mine, null, 6),
    theirs: await add(theirs, null, 2),
  };
  await tx`insert into app_private.form_submissions (workspace_id, assignment_id, revision, submitted_at)
    values (${GYM}, ${at.sent}, 1, now())`;
  await tx`insert into app_private.superseded_form_assignments (workspace_id, assignment_id) values (${GYM}, ${at.replaced})`;
  await tx.unsafe('set local session_replication_role = origin');
  return { at, mine, theirs };
}

describe('the coach’s overdue forms', () => {
  beforeAll(ownerGym);
  afterAll(() => db.end());

  it('lists my clients’ unsent forms past the stored deadline, required first then oldest, and no weekly check-in', async () => {
    await inRollback(async (tx) => {
      const { at } = await forms(tx);
      await as(tx, KARIM);
      const all = await read(tx);
      expect(all.rows.map((r) => r.assignment)).toEqual([
        at.intake,
        at.older,
        at.newer,
      ]);
      expect(all.rows.map((r) => r.required)).toEqual([true, false, false]);
      expect([all.total, all.matched, all.next]).toEqual([3, 3, null]);
      await as(tx, OMAR);
      expect((await read(tx)).rows.map((r) => r.assignment)).toEqual([
        at.theirs,
      ]);
    });
  });

  it('pages without a gap or a repeat, and the total does not follow the page or the search', async () => {
    await inRollback(async (tx) => {
      const { at } = await forms(tx);
      await as(tx, KARIM);
      const seen: string[] = [];
      let after: string | null = null;
      do {
        const p: Answer = await read(tx, { after, limit: 1 });
        expect(p.total).toBe(3);
        seen.push(...p.rows.map((r) => r.assignment));
        after = p.next;
      } while (after);
      expect(seen).toEqual([at.intake, at.older, at.newer]);
      const none = await read(tx, { search: 'no such person' });
      expect([none.total, none.matched, none.rows.length]).toEqual([3, 0, 0]);
    });
  });

  it('refuses everybody who is not an active coach of this gym', async () => {
    await inRollback(async (tx) => {
      await forms(tx);
      await as(tx, KARIM);
      expect(await refused(tx, PERF_GYM)).toBe('42501');
      await as(tx, OWNER);
      expect(await refused(tx)).toBe('42501');
      await as(tx, null);
      expect(await refused(tx)).toBe('42501');
      await tx.unsafe('reset role');
      await tx.unsafe('set local session_replication_role = replica');
      await tx`update public.workspaces set suspended_at = now() where id = ${GYM}`;
      await as(tx, KARIM);
      expect(await refused(tx)).toBe('42501');
      await tx.unsafe('reset role');
      await tx`update public.workspaces set suspended_at = null where id = ${GYM}`;
      await tx`update public.workspace_memberships set revoked_at = now(), revoked_by = ${OWNER}
        where workspace_id = ${GYM} and user_id = ${KARIM}`;
      await as(tx, KARIM);
      expect(await refused(tx)).toBe('42501');
    });
  });
});
