import { randomUUID } from 'node:crypto';
import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { ownerGym } from './owner-gym-fixture';

const db = sql();
const GYM = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const OTHER_GYM = '7c19edce-0357-4f7b-939d-3cd591cb4c5a';
const OWNER = '87ead29a-4e7a-40f1-8d5e-940d4d593c8d';
const PLATFORM = '926bf3d6-d98e-4531-ac27-325aa4c04534';
const COACH = '575f6dac-3a6c-432b-9b98-4090711a6f41';
const rollback = new Error('rollback_wo_client_file_test');
type Tx = ReturnType<typeof sql>;
type Term = { id: string; from: string };
type File = {
  status: string;
  client: { id: string };
  terms: Term[];
  weeks: Record<string, unknown>[];
  readings: { on: string }[];
  twins: { ws: string }[];
  past: {
    terms: number;
    count: number;
    readings: string | null;
    money: { cur: string; minor: number }[];
  };
};

async function inRollback(fn: (tx: Tx) => Promise<void>) {
  let caught: unknown;
  try {
    await db.begin(async (tx) => {
      await fn(tx as unknown as Tx);
      throw rollback;
    });
  } catch (err) {
    caught = err;
  }
  if (caught !== rollback) {
    const pg = caught as {
      code?: string;
      constraint_name?: string;
      detail?: string;
      message?: string;
    };
    if (pg && typeof pg === 'object' && pg.code) {
      throw new Error(
        `Unexpected PostgresError (${pg.code}) constraint=${pg.constraint_name ?? 'unknown'} detail=${pg.detail ?? 'none'}: ${pg.message ?? String(caught)}`,
      );
    }
    throw caught ?? new Error('Expected rollback sentinel to be thrown');
  }
}
async function as(tx: Tx, user: string | null) {
  await tx.unsafe('reset role');
  await tx`select set_config('request.jwt.claims', ${
    user ? JSON.stringify({ sub: user, role: 'authenticated' }) : '{}'
  }, true)`;
  await tx.unsafe(`set local role ${user ? 'authenticated' : 'anon'}`);
}
async function refused(tx: Tx, ask: (t: Tx) => Promise<unknown>) {
  let code = 'none';
  await (tx as unknown as TransactionSql)
    .savepoint((s) => ask(s as unknown as Tx))
    .catch((e: { code?: string }) => {
      code = e.code ?? 'other';
    });
  return code;
}
const file = async (tx: Tx, ws: string, id: string) => {
  const [r] =
    await tx`select public.owner_client_file(${ws}::uuid, ${id}::uuid) as v`;
  return r!.v as File;
};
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

describe('one client file for both owners (20270330011000)', () => {
  it('gives both owners the same file, without what belongs to the Platform Owner', async () => {
    await inRollback(async (tx) => {
      const { id } = await longHistory(tx);
      await as(tx, OWNER);
      const own = await file(tx, GYM, id);
      await as(tx, PLATFORM);
      const all = await file(tx, GYM, id);
      const bare = (f: File) => ({
        ...f,
        now: null,
        people: null,
        twins: null,
        weeks: f.weeks.map((w) => ({ ...w, why: undefined, open: undefined })),
      });
      expect(own.status).toBe('ok');
      expect(bare(own)).toEqual(bare(all));
      for (const w of own.weeks) {
        expect(w).not.toHaveProperty('why');
        expect(w).not.toHaveProperty('open');
      }
      expect(own.twins.every((x) => x.ws === GYM)).toBe(true);
      expect(JSON.stringify(own)).not.toMatch(
        /"(reason|points|objection|rate_bp|commission)[a-z_]*"/,
      );
    });
  });

  it('brings a long history in pieces that join without a gap, and totals over everything', async () => {
    await inRollback(async (tx) => {
      const { id, sub } = await longHistory(tx);
      const [m] =
        await tx`select currency as cur, sum(amount_minor)::float8 as minor from app_private.po_money_lines('2000-01-01', '2100-01-01')
          where subscription_id in (select s.id from public.subscriptions s where s.client_id = ${id}::uuid) group by 1`;
      await as(tx, OWNER);
      const f = await file(tx, GYM, id);
      expect(f.past.count).toBe(41);
      expect(f.past.terms).toBe(41 - f.terms.length);
      expect(f.terms.length).toBeLessThanOrEqual(13);
      expect(f.past.money).toEqual([{ cur: m!.cur, minor: m!.minor }]);

      const terms = [...f.terms];
      for (let turn = 0; terms.length < 41 && turn < 5; turn += 1) {
        const [r] =
          await tx`select public.owner_client_terms(${GYM}::uuid, ${id}::uuid, ${terms[0]!.id}::uuid) as v`;
        const v = r!.v as { status: string; terms: Term[]; more: number };
        expect(v.status).toBe('ok');
        terms.unshift(...v.terms);
        expect(v.more).toBe(41 - terms.length);
      }
      expect(new Set(terms.map((x) => x.id)).size).toBe(41);
      expect(terms.map((x) => x.from)).toEqual(
        terms.map((x) => x.from).toSorted(),
      );

      /* An old payment that a link names: everything back to its term comes at once. */
      const [old] =
        await tx`select public.owner_client_terms(${GYM}::uuid, ${id}::uuid, ${f.terms[0]!.id}::uuid, ${sub}::uuid) as v`;
      const reach = old!.v as { terms: Term[]; more: number; at: string };
      expect(reach.more).toBe(0);
      expect(reach.at).toBe(terms[0]!.id);
      const [gone] =
        await tx`select public.owner_client_terms(${GYM}::uuid, ${id}::uuid, ${randomUUID()}::uuid) as v`;
      expect((gone!.v as File).status).toBe('changed');

      expect(f.readings.length).toBeLessThanOrEqual(301);
      const [r] =
        await tx`select public.owner_client_readings(${GYM}::uuid, ${id}::uuid, ${f.past.readings}::date) as v`;
      const older = r!.v as { readings: { on: string }[]; from: string | null };
      const days = [
        ...older.readings.map((x) => x.on),
        ...f.readings.map((x) => x.on),
      ];
      expect(older.from).toBeNull();
      expect(new Set(days).size).toBe(420);
    });
  });

  it('opens for nobody else: another gym, a coach, Sales, somebody who left, a stranger, nobody', async () => {
    await inRollback(async (tx) => {
      const { id } = await somebody(tx),
        left = randomUUID();
      const doors: [string, (t: Tx, ws: string) => Promise<unknown>][] = [
        ['file', (t, ws) => file(t, ws, id)],
        [
          'terms',
          (t, ws) =>
            t`select public.owner_client_terms(${ws}::uuid, ${id}::uuid, ${id}::uuid)`,
        ],
        [
          'readings',
          (t, ws) =>
            t`select public.owner_client_readings(${ws}::uuid, ${id}::uuid, current_date)`,
        ],
        [
          'answers',
          (t, ws) =>
            t`select public.owner_client_answers(${ws}::uuid, ${id}::uuid, array[${id}]::uuid[])`,
        ],
      ];
      const closed = async (who: string | null, ws = GYM) => {
        await as(tx, who);
        for (const [name, open] of doors)
          expect([name, await refused(tx, (t) => open(t, ws))]).toEqual([
            name,
            '42501',
          ]);
      };
      await closed(OWNER, OTHER_GYM);
      await closed(COACH);
      await closed(left);
      await closed(null);
      await tx.unsafe('reset role');
      await tx`set local session_replication_role = replica`;
      await tx`update public.staff_profiles set role = 'sales' where user_id = ${COACH}::uuid`;
      await closed(COACH);
      await tx.unsafe('reset role');
      await tx`update public.workspace_memberships set revoked_at = now(), revoked_by = ${PLATFORM}::uuid where user_id = ${OWNER}::uuid and workspace_id = ${GYM}::uuid`;
      await closed(OWNER);
    });
  });

  it("does not find another gym's client through the owner's own door", async () => {
    await inRollback(async (tx) => {
      const { id } = await somebody(tx),
        far = randomUUID();
      await tx`set local session_replication_role = replica`;
      await tx`insert into public.clients select (jsonb_populate_record(null::public.clients, to_jsonb(c) || jsonb_build_object('id', ${far}::text, 'workspace_id', ${OTHER_GYM}::text,
        'telegram_username', null, 'phone_e164', '+20119' || floor(1000000 + random() * 8999999)::int, 'auth_user_id', gen_random_uuid(), 'registration_link_id', gen_random_uuid(), 'email_normalized', gen_random_uuid() || '@example.test', 'username_normalized', 'far' || substr(md5(random()::text), 1, 12)))).* from public.clients c where c.id = ${id}::uuid`;
      await as(tx, OWNER);
      expect((await file(tx, GYM, far)).status).toBe('not_found');
      for (const [r] of [
        await tx`select public.owner_client_terms(${GYM}::uuid, ${far}::uuid, ${far}::uuid) as v`,
        await tx`select public.owner_client_readings(${GYM}::uuid, ${far}::uuid, current_date) as v`,
      ])
        expect((r!.v as File).status).toBe('not_found');
      const [a] =
        await tx`select public.owner_client_answers(${GYM}::uuid, ${far}::uuid, array[${far}]::uuid[]) as v`;
      expect(a!.v).toMatchObject({ answers: {}, forms: {} });
      /* Nor does a person with the same name in a gym that is not theirs show up. */
      expect((await file(tx, GYM, id)).twins.map((x) => x.ws)).not.toContain(
        OTHER_GYM,
      );
    });
  });

  it('asks whose gym it is once for each gym, not for every client of it', async () => {
    await inRollback(async (tx) => {
      const { id } = await somebody(tx);
      const runTag = randomUUID().replaceAll('-', '').slice(0, 8);
      const phoneBlock = String(1000 + Math.floor(Math.random() * 8000));
      await tx`set local session_replication_role = replica`;
      /* A gym of 2,000 people: asked for each of them, this read took seconds. */
      await tx`insert into public.clients select (jsonb_populate_record(null::public.clients, to_jsonb(c) || jsonb_build_object(
        'id', gen_random_uuid(),
        'name', 'Person ' || g,
        'telegram_username', null,
        'auth_user_id', gen_random_uuid(),
        'registration_link_id', gen_random_uuid(),
        'email_normalized', gen_random_uuid() || '@example.test',
        'username_normalized', 'wcf_' || ${runTag} || '_' || g,
        'client_code', 'WF' || translate(upper(lpad(to_hex(g + 4096), 6, '2')), '01', 'YZ'),
        'phone_e164', '+2019' || ${phoneBlock} || lpad(g::text, 4, '0')
      ))).* from public.clients c, generate_series(1, 2000) g where c.id = ${id}::uuid`;
      await as(tx, OWNER);
      await file(tx, GYM, id);
      const from = performance.now();
      expect((await file(tx, GYM, id)).status).toBe('ok');
      expect(performance.now() - from).toBeLessThan(600);
    });
  });

  it('refuses a gym owner what belongs to the Platform Owner or to a colleague, however it is sent', async () => {
    await inRollback(async (tx) => {
      const { id, sub } = await somebody(tx);
      const note = randomUUID(),
        [was] =
          await tx`select app_private.current_assigned_trainer(${GYM}::uuid, ${id}::uuid) as v`;
      await tx`set local session_replication_role = replica`;
      await tx`insert into public.client_notes(id, workspace_id, client_id, author_user_id, body, idempotency_key) values (${note}::uuid, ${GYM}::uuid, ${id}::uuid, ${COACH}::uuid, 'Knee is better', 'wo-file-1')`;
      await tx`set local session_replication_role = origin`;
      await as(tx, OWNER);
      const move = {
          workspace_id: GYM,
          client_id: id,
          subscription_id: sub,
          operation_id: randomUUID(),
        },
        writes: [string, (t: Tx) => Promise<unknown>][] = [
          [
            'coach',
            (t) =>
              t`select public.assign_client_responsible_trainer(${GYM}::uuid, ${id}::uuid, ${COACH}::uuid) as v`,
          ],
          [
            'smaller now',
            (t) =>
              t`select public.po_move_to_smaller(${t.json(move)}::jsonb) as v`,
          ],
          [
            'smaller later',
            (t) =>
              t`select public.po_plan_downgrade(${t.json(move)}::jsonb) as v`,
          ],
          [
            'smaller choices',
            (t) =>
              t`select public.po_smaller_packages(${GYM}::uuid, ${id}::uuid, ${sub}::uuid, current_date) as v`,
          ],
          [
            "a colleague's note",
            (t) =>
              t`select public.update_client_note(${note}::uuid, 'Mine now') as v`,
          ],
          [
            'delete',
            (t) => t`select public.delete_client_note(${note}::uuid) as v`,
          ],
        ];
      for (const [name, write] of writes) {
        let said: unknown = null;
        const code = await refused(tx, async (t) => {
          const r = (await write(t)) as { v: unknown }[];
          said = r[0]?.v;
        });
        /* Some of them raise, some answer: neither may be a yes. */
        expect([name, code === 'none' ? JSON.stringify(said) : code]).toEqual([
          name,
          expect.stringMatching(
            /^42501$|not_permitted|forbidden|not_found|denied/,
          ),
        ]);
      }
      await tx.unsafe('reset role');
      const [n] =
        await tx`select body from public.client_notes where id = ${note}::uuid`;
      expect(n!.body).toBe('Knee is better');
      const [now] =
        await tx`select app_private.current_assigned_trainer(${GYM}::uuid, ${id}::uuid) as v`;
      expect(now!.v).toBe(was!.v);
    });
  });
});
