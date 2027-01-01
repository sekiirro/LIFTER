import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { FAR_GYM as PERF_GYM, ownerGym } from './owner-gym-fixture';

/** The coach's doors on the one client file (20270331010500): the owner's file, less money and colleagues. */
const db = sql();
const GYM = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const OWNER = '87ead29a-4e7a-40f1-8d5e-940d4d593c8d';
const KARIM = '575f6dac-3a6c-432b-9b98-4090711a6f41';
type Tx = ReturnType<typeof sql>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- database JSON, read key by key in assertions
type J = Record<string, any>;
const undo = new Error('undo');
async function inRollback(fn: (tx: Tx) => Promise<void>) {
  await expect(
    db.begin(async (tx) => {
      await fn(tx as unknown as Tx);
      throw undo;
    }),
  ).rejects.toBe(undo);
}
async function as(tx: Tx, user: string | null) {
  await tx.unsafe('reset role');
  await tx`select set_config('request.jwt.claims', ${user ? JSON.stringify({ sub: user, role: 'authenticated' }) : ''}, true)`;
  await tx.unsafe(`set local role ${user ? 'authenticated' : 'anon'}`);
}
const ask = async (tx: Tx, call: string, args: unknown[]) =>
  (await tx.unsafe(`select public.${call} as v`, args as never))[0]!.v as J;
const file = (tx: Tx, door: 'owner' | 'coach', id: string, ws = GYM) =>
  ask(tx, `${door}_client_file($1::uuid, $2::uuid)`, [ws, id]);
const code = (tx: Tx, fn: (s: Tx) => Promise<unknown>) =>
  (tx as unknown as TransactionSql)
    .savepoint((s) => fn(s as unknown as Tx))
    .then(
      () => null,
      (e: { code: string }) => e.code,
    );
const keys = (x: unknown, out = new Set<string>()) => {
  if (Array.isArray(x)) x.forEach((y) => keys(y, out));
  else if (x && typeof x === 'object')
    for (const [k, v] of Object.entries(x)) {
      out.add(k);
      keys(v, out);
    }
  return out;
};
const MONEY = [
  'price',
  'cur',
  'money',
  'minor',
  'payments',
  'extra',
  'parts',
  'pays',
  'role',
  'by_name',
];

/** A client whose money was taken once, and who has never renewed. */
async function somebody(tx: Tx) {
  await tx.unsafe('reset role');
  const [r] =
    await tx`select s.id, s.client_id from public.subscriptions s join public.clients c on c.id = s.client_id
    where s.workspace_id = ${GYM}::uuid and c.deletion_state = 'active' and c.approval_state = 'approved'
      and not exists (select 1 from public.subscription_renewals r where r.subscription_id = s.id) order by s.created_at, s.id limit 1`;
  return { sub: r!.id as string, id: r!.client_id as string };
}
/** Forty monthly renewals, each paid in one go, one of them given back in part, and a weekly weight for eight years. */
async function longHistory(tx: Tx) {
  const c = await somebody(tx);
  await tx`set local session_replication_role = replica`;
  await tx`update public.subscriptions set created_at = now() - interval '1230 days', duration_days = 30 where id = ${c.sub}::uuid`;
  await tx`update public.subscription_activations set activated_at = now() - interval '1230 days' where subscription_id = ${c.sub}::uuid`;
  await tx`delete from public.subscription_manual_date_adjustments where subscription_id = ${c.sub}::uuid`;
  await tx`delete from app_private.subscription_entitlement_projection where subscription_id = ${c.sub}::uuid`;
  await tx`create temp table rn on commit drop as select n, gen_random_uuid() as id, gen_random_uuid() as inst, gen_random_uuid() as ev, current_date - 1230 + n * 30 as d from generate_series(1, 40) n`;
  await tx`insert into public.subscription_renewals(id, workspace_id, client_id, predecessor_subscription_id, subscription_id, package_offer_id, package_version_id, expected_revision, recording_date, service_start_date, service_end_exclusive, recorded_by, recorded_at)
    select rn.id, s.workspace_id, s.client_id, s.id, s.id, v.offer_id, v.id, n - 1, d, d, d + 30, s.created_by, d + time '09:00' from rn, public.subscriptions s join public.package_versions v on v.id = s.package_version_id where s.id = ${c.sub}::uuid`;
  await tx`insert into public.subscription_installments(id, workspace_id, subscription_id, seq, amount_minor, currency, issued_day_offset, source_kind, due_on, renewal_id, renewal_commission_rate_bp)
    select inst, s.workspace_id, s.id, 100 + n, 120000, s.currency, 0, 'renewal_schedule', d, rn.id, 500 from rn, public.subscriptions s where s.id = ${c.sub}::uuid`;
  await tx`insert into public.payment_events(id, workspace_id, subscription_id, obligation_id, installment_seq, revision, kind, amount_minor, currency, commission_minor, collected_on, effective_on, recorded_by, recorded_at, operation_id)
    select ev, s.workspace_id, s.id, inst, 100 + n, 1, 'collection', 120000, s.currency, 6000, d, d, s.created_by, d + time '10:00', gen_random_uuid() from rn, public.subscriptions s where s.id = ${c.sub}::uuid`;
  await tx`insert into public.refund_allocation_events(workspace_id, subscription_id, obligation_id, refund_operation_id, source_collection_event_id, amount_minor, commission_minor, currency, effective_on, recorded_by)
    select s.workspace_id, s.id, inst, gen_random_uuid(), ev, -50000, -2500, s.currency, d + 3, s.created_by from rn, public.subscriptions s where s.id = ${c.sub}::uuid and n = 7`;
  /* Whatever this client still had open is settled: an open payment or an unread check-in would rightly bring the old subscriptions along. */
  await tx`insert into public.payment_events(workspace_id, subscription_id, obligation_id, installment_seq, revision, kind, amount_minor, currency, commission_minor, collected_on, effective_on, recorded_by, recorded_at, operation_id)
    select x.workspace_id, x.subscription_id, x.id, x.seq, x.revision + 1, 'collection', x.amount_minor, x.currency, x.commission_minor, current_date - 1230, current_date - 1230, ${OWNER}::uuid, now() - interval '1230 days', gen_random_uuid()
    from app_private.po_plan_steps(array[${c.sub}]::uuid[]) x where not x.paid`;
  await tx`delete from app_private.form_submissions s using public.form_assignments a where a.id = s.assignment_id and a.client_id = ${c.id}::uuid and a.occurrence_key like 'weekly_checkin:%'`;
  await tx`delete from public.progress_measurements where client_id = ${c.id}::uuid`;
  await tx`insert into public.progress_measurements(workspace_id, client_id, measurement_type, value, unit_en, unit_ar, recorded_on, source_kind, entered_by, updated_by)
    select ${GYM}::uuid, ${c.id}::uuid, 'bodyWeight', 80 + (g % 9), 'kg', 'كجم', current_date - g * 7, 'manual', ${OWNER}::uuid, ${OWNER}::uuid from generate_series(1, 420) g`;
  await tx`set local session_replication_role = origin`;
  return c;
}

beforeAll(ownerGym);
afterAll(() => db.end());

describe('the coach’s client file', () => {
  it('is the owner’s file without money, and names colleagues only as authors', async () => {
    await inRollback(async (tx) => {
      const { id } = await longHistory(tx);
      await as(tx, OWNER);
      const own = await file(tx, 'owner', id);
      await as(tx, KARIM);
      const coach = await file(tx, 'coach', id);
      for (const k of [
        'status',
        'today',
        'life',
        'from',
        'readings',
        'kinds',
        'asked',
        'intake',
        'forms',
      ])
        expect([k, coach[k]]).toEqual([k, own[k]]);
      expect(coach.client).toMatchObject(own.client);
      expect(coach.client).toHaveProperty('phone');
      expect(coach.terms.map((t: J) => [t.id, t.start, t.end])).toEqual(
        own.terms.map((t: J) => [t.id, t.start, t.end]),
      );
      expect(coach.weeks.map((w: J) => [w.id, w.sent, w.seen])).toEqual(
        own.weeks.map((w: J) => [w.id, w.sent, w.seen]),
      );
      expect(coach.past).toEqual({
        terms: own.past.terms,
        count: own.past.count,
        since: own.past.since,
        reviews: own.past.reviews,
        ice: own.past.ice,
        readings: own.past.readings,
      });
      const all = keys({
        ...coach,
        asked: null,
        kinds: null,
        forms: null,
        intake: null,
      });
      expect(MONEY.filter((k) => all.has(k))).toEqual([]);
      expect(coach.coach).toEqual({
        mine: coach.coach.mine,
        assigned: coach.coach.assigned,
      });
      expect(Object.keys(coach.people).sort()).toEqual([KARIM, OWNER].sort());

      /* Older terms and readings, as the owner pages to them. */
      const before = coach.terms[0].id;
      const terms = await ask(
        tx,
        'coach_client_terms($1::uuid, $2::uuid, $3::uuid)',
        [GYM, id, before],
      );
      await as(tx, OWNER);
      const ownTerms = await ask(
        tx,
        'owner_client_terms($1::uuid, $2::uuid, $3::uuid)',
        [GYM, id, before],
      );
      const older = await ask(
        tx,
        'owner_client_readings($1::uuid, $2::uuid, $3::date)',
        [GYM, id, own.past.readings],
      );
      expect([
        terms.more,
        terms.terms.map((t: J) => t.id),
        terms.weeks.length,
      ]).toEqual([
        ownTerms.more,
        ownTerms.terms.map((t: J) => t.id),
        ownTerms.weeks.length,
      ]);
      expect(MONEY.filter((k) => keys(terms).has(k))).toEqual([]);
      await as(tx, KARIM);
      const readings = await ask(
        tx,
        'coach_client_readings($1::uuid, $2::uuid, $3::date)',
        [GYM, id, own.past.readings],
      );
      expect([readings.readings, readings.from]).toEqual([
        older.readings,
        older.from,
      ]);
      expect(Object.keys(readings.people)).toContain(OWNER);
    });
  });

  it('records the reading of measurements and answers, and reading here never counts as opening a check-in', async () => {
    await inRollback(async (tx) => {
      const [row] =
        await tx`select a.id, a.client_id from public.form_assignments a
        join app_private.form_assignment_policies p on p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
        join app_private.form_submissions s on s.assignment_id = a.id where a.workspace_id = ${GYM} limit 1`;
      const count = async (sqlText: string) =>
        Number((await tx.unsafe(sqlText))[0]!.n);
      const viewed = `select count(*) as n from public.audit_events where actor_user_id = '${KARIM}' and action = 'form.answer_viewed'`;
      const read = `select count(*) as n from public.audit_events where actor_user_id = '${KARIM}' and action = 'progress.measurements_read'`;
      const opens =
        'select count(*) as n from app_private.checkin_answer_opens';
      const was = [await count(viewed), await count(read), await count(opens)];
      await as(tx, KARIM);
      await file(tx, 'coach', row!.client_id);
      const got = await ask(
        tx,
        'coach_client_answers($1::uuid, $2::uuid, $3::uuid[])',
        [GYM, row!.client_id, [row!.id]],
      );
      expect(Object.keys(got.answers)).toEqual([row!.id]);
      await tx.unsafe('reset role');
      expect([
        await count(viewed),
        await count(read),
        await count(opens),
      ]).toEqual([was[0]! + 1, was[1]! + 1, was[2]]);
    });
  });

  it('opens no other gym’s client and nothing for anybody who is not a working coach', async () => {
    await inRollback(async (tx) => {
      const { id } = await somebody(tx);
      const [far] =
        await tx`select id from public.clients where workspace_id = ${PERF_GYM} limit 1`;
      const doors = (who: string, ws = GYM) => [
        (s: Tx) => file(s, 'coach', who, ws),
        (s: Tx) =>
          ask(s, 'coach_client_terms($1::uuid, $2::uuid, $2::uuid)', [ws, who]),
        (s: Tx) =>
          ask(s, 'coach_client_readings($1::uuid, $2::uuid, current_date)', [
            ws,
            who,
          ]),
        (s: Tx) =>
          ask(
            s,
            'coach_client_answers($1::uuid, $2::uuid, array[$2]::uuid[])',
            [ws, who],
          ),
      ];
      await as(tx, KARIM);
      expect((await file(tx, 'coach', far!.id)).status).toBe('not_found');
      for (const door of doors(far!.id, PERF_GYM))
        expect(await code(tx, door)).toBe('42501');
      for (const who of [OWNER, null]) {
        await as(tx, who);
        for (const door of doors(id))
          expect(await code(tx, door)).toBe('42501');
      }
      await tx.unsafe('reset role');
      await tx.unsafe('set local session_replication_role = replica');
      await tx`update public.workspace_memberships set revoked_at = now(), revoked_by = ${OWNER} where workspace_id = ${GYM} and user_id = ${KARIM}`;
      await as(tx, KARIM);
      for (const door of doors(id)) expect(await code(tx, door)).toBe('42501');
    });
  });
});
