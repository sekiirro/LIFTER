import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { ownerGym } from './owner-gym-fixture';

/** A coach's own points (20270331010800): the sum of the lines, the number that is paid, and nobody else's. */
const db = sql();
const GYM = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const OWNER = '87ead29a-4e7a-40f1-8d5e-940d4d593c8d';
const KARIM = '575f6dac-3a6c-432b-9b98-4090711a6f41';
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
const as = async (tx: Tx, user: string | null) => {
  await tx.unsafe('reset role');
  await tx`select set_config('request.jwt.claims', ${user ? JSON.stringify({ sub: user, role: 'authenticated' }) : ''}, true)`;
  await tx.unsafe(`set local role ${user ? 'authenticated' : 'anon'}`);
};
const points = async (
  tx: Tx,
  ws: string | null = null,
  after: string | null = null,
  limit = 50,
) =>
  (
    await tx`select public.coach_my_points(
      (date_trunc('month', now()) - interval '11 months')::date, date_trunc('month', now())::date,
      ${ws}, ${after}, ${limit}) as j`
  )[0]!.j as J;
const refused = (tx: Tx) =>
  tx
    .savepoint((s) => points(s as unknown as Tx))
    .then(
      () => null,
      (e: { code: string }) => e.code,
    );
const all = async (tx: Tx, limit: number) => {
  const events: J[] = [];
  let after: string | null = null;
  let first: J | null = null;
  do {
    const page: J = await points(tx, null, after, limit);
    first ??= page;
    events.push(...page.events);
    after = page.next;
  } while (after);
  return { events, first: first! };
};
const cents = (xs: J[], key: string) =>
  xs.reduce((a, x) => a + Math.round(Number(x[key]) * 100), 0);

describe('a coach’s own points', () => {
  beforeAll(ownerGym);
  afterAll(() => db.end());

  it('has one number: total, months, gyms, every line and what is paid', async () => {
    await inRollback(async (tx) => {
      /* Three lines of this month, so that there is something to add up and to page through. */
      await tx.unsafe('set local session_replication_role = replica');
      await tx`insert into public.p7_earned_points (workspace_id, staff_user_id, points, effective_month, original_month, trigger_at, rule_version, source_key, source_hash)
        select ${GYM}, ${KARIM}, 1, date_trunc('month', now() at time zone 'Africa/Cairo')::date, date_trunc('month', now() at time zone 'Africa/Cairo')::date, now(), 'p7-test', gen_random_uuid(), 'x'
        from generate_series(1, 3)`;
      await tx.unsafe('set local session_replication_role = origin');
      await as(tx, KARIM);
      const { events, first } = await all(tx, 2);
      const total = Math.round(Number(first.total) * 100);
      expect(events.length).toBeGreaterThan(0);
      expect(new Set(events.map((e) => e.id)).size).toBe(events.length);
      expect(cents(events, 'points')).toBe(total);
      expect(cents(first.gyms, 'net')).toBe(total);
      expect(cents(first.months, 'net')).toBe(total);
      await tx.unsafe('reset role');
      for (const m of first.months as J[]) {
        const [pay] = await tx<
          { net: string }[]
        >`select net::text from app_private.p7_points_pay(array[${KARIM}::uuid], (${`${m.month}-01`})::date)`;
        expect(Number(m.net)).toBe(Number(pay!.net));
      }
    });
  });

  it('says whether a check-in point was for a deadline or for a refusal', async () => {
    await inRollback(async (tx) => {
      await tx.unsafe('set local session_replication_role = replica');
      const line = async (
        key: string,
        points = -0.5,
        of: string | null = null,
      ) =>
        (
          await tx<{ id: string }[]>`insert into public.p7_adjustment_entries
            (workspace_id, staff_user_id, points, effective_month, original_month, source_key, source_hash, reason_code, reversal_of_entry_id)
            select ${GYM}, ${KARIM}, ${points}, m, m, ${key}, 'x', 'checkin_delay', ${of}
            from (select date_trunc('month', now() at time zone 'Africa/Cairo')::date as m) x returning id`
        )[0]!.id;
      const fresh = async () =>
        (await tx<{ id: string }[]>`select gen_random_uuid() as id`)[0]!.id;
      const window = (assignment: string, entry: string) =>
        tx`insert into app_private.responsibility_windows
          (workspace_id, client_id, task_kind, task_id, window_no, responsible_trainer_id, started_at, deadline_at, start_reason, missed_at, deduction_entry_id)
          values (${GYM}, gen_random_uuid(), 'checkin', ${assignment}, 1, ${KARIM}, now() - interval '2 days', now() - interval '1 day', 'sent', now(), ${entry})`;
      const refusedAt = async (assignment: string, hoursAgo: number) => {
        await tx`insert into app_private.workforce_checkin_transitions (workspace_id, assignment_id, status, actor_user_id, occurred_at)
          values (${GYM}, ${assignment}, 'Followed Up', ${KARIM}, now() - ${hoursAgo} * interval '1 hour')`;
        await tx`insert into app_private.checkin_followup_confirmations (workspace_id, assignment_id, confirmed_by, outcome, reason)
          values (${GYM}, ${assignment}, ${OWNER}, 'rejected', 'not done')`;
      };

      const late = await fresh();
      const missed = await line(late);
      await window(late, missed);

      /* In time, then refused, under the check-in's own id. */
      const inTime = await fresh();
      const own = await line(inTime);
      await window(inTime, own);
      await refusedAt(inTime, 30);

      /* Followed up after the deadline and refused: the deadline is what took the point. */
      const after = await fresh();
      const both = await line(after);
      await window(after, both);
      await refusedAt(after, 1);

      const byKey = await fresh();
      const [k] = await tx<{ key: string }[]>`select app_private.uuid_from_md5(
        'reject:' || ${GYM}::text || ':' || ${byKey}::text || ':' || ${KARIM}::text) as key`;
      await refusedAt(byKey, 1);
      const keyed = await line(k!.key);

      /* A refused cover: the claim names the line that takes it back, and the cover line itself. */
      const cover = await line(await fresh());
      const earned = async (who: string) =>
        (
          await tx<{ id: string }[]>`insert into public.p7_earned_points
            (workspace_id, staff_user_id, points, effective_month, original_month, trigger_at, rule_version, source_key, source_hash)
            select ${GYM}, ${who}, 0.50, m, m, now(), 'p7-checkin-coverage-v1', gen_random_uuid(), 'x'
            from (select date_trunc('month', now() at time zone 'Africa/Cairo')::date as m) x returning id`
        )[0]!.id;
      const covered = await earned(KARIM);
      await tx`insert into app_private.checkin_coverage_claims
        (workspace_id, assignment_id, window_id, performer_user_id, covered_trainer_user_id, claim_month, status, earned_point_id, rejection_penalty_id)
        values (${GYM}, gen_random_uuid(), gen_random_uuid(), ${KARIM}, ${OMAR},
          date_trunc('month', now() at time zone 'Africa/Cairo')::date, 'revoked', ${covered}, ${cover})`;
      /* A claim that points at somebody else's line: never shown. */
      const crossed = await line(await fresh());
      await tx`insert into app_private.checkin_coverage_claims
        (workspace_id, assignment_id, window_id, performer_user_id, covered_trainer_user_id, claim_month, status, earned_point_id, rejection_penalty_id)
        values (${GYM}, gen_random_uuid(), gen_random_uuid(), ${KARIM}, ${OMAR},
          date_trunc('month', now() at time zone 'Africa/Cairo')::date, 'revoked', ${await earned(OMAR)}, ${crossed})`;

      const bare = await line(await fresh());
      const back = await line(await fresh(), 0.5, own);
      await tx.unsafe('set local session_replication_role = origin');

      await as(tx, KARIM);
      const { events, first } = await all(tx, 50);
      const of = (id: string) => events.find((e) => e.id === id)?.of;
      expect([of(cover), of(crossed), of(missed)]).toEqual([
        covered,
        null,
        null,
      ]);
      expect((first.pending as J[]).every((p) => !!p.at)).toBe(true);
      const cause = (id: string) => events.find((e) => e.id === id)?.cause;
      expect([missed, own, both, keyed, cover, bare, back].map(cause)).toEqual([
        'missed',
        'refused',
        'missed',
        'refused',
        'refused',
        null,
        'refused',
      ]);
      expect(events.every((e) => 'cause' in e)).toBe(true);
    });
  });

  it('never says who else, and no line of anybody else', async () => {
    await inRollback(async (tx) => {
      await as(tx, KARIM);
      const { events, first } = await all(tx, 50);
      const text = JSON.stringify([first, events]);
      expect(text).not.toContain(OMAR);
      expect(text).not.toContain(KARIM);
      expect(text).not.toMatch(
        /"(by|by_name|other|performer|covered|amount|minor|price)/,
      );
      expect(text).not.toContain('mutual_cover');
      await tx.unsafe('reset role');
      const [n] = await tx<
        { n: string }[]
      >`select count(*) as n from app_private.p7_point_lines where id in ${tx(events.map((e) => e.id as string))}
        and staff_user_id <> ${KARIM}`;
      expect(Number(n!.n)).toBe(0);
    });
  });

  it('opens for the person only, also after a gym was left', async () => {
    await inRollback(async (tx) => {
      for (const who of [OWNER, null]) {
        await as(tx, who);
        expect(await refused(tx)).toBe('42501');
      }
      await as(tx, KARIM);
      const before = await points(tx);
      await tx.unsafe('reset role');
      await tx.unsafe('set local session_replication_role = replica');
      await tx`update public.workspace_memberships set revoked_at = now(), revoked_by = ${OWNER} where user_id = ${KARIM}`;
      await as(tx, KARIM);
      const after = await points(tx, GYM);
      expect(after.total).toBe(before.total);
      expect(after.gyms.every((g: J) => g.left)).toBe(true);
      expect(
        after.events.every(
          (e: J) => e.client === null || e.client === undefined,
        ),
      ).toBe(true);
    });
  });
});
