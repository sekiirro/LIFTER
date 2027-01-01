import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { ownerGym } from './owner-gym-fixture';

const db = sql();
const WS_CAIRO = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const WS_ALEX = '7c19edce-0357-4f7b-939d-3cd591cb4c5a';
const WO_UID = '87ead29a-4e7a-40f1-8d5e-940d4d593c8d';
const PO_UID = '926bf3d6-d98e-4531-ac27-325aa4c04534';
const TR_UID = '575f6dac-3a6c-432b-9b98-4090711a6f41';

const rollback = new Error('rollback_wo_home_v4_test');

async function inRollback(
  fn: (tx: ReturnType<typeof sql>) => Promise<void>,
): Promise<void> {
  await expect(
    db.begin(async (tx) => {
      await fn(tx as unknown as ReturnType<typeof sql>);
      throw rollback;
    }),
  ).rejects.toBe(rollback);
}

async function asRole(tx: ReturnType<typeof sql>, userId: string | null) {
  await tx`select set_config('request.jwt.claims', ${
    userId ? JSON.stringify({ sub: userId, role: 'authenticated' }) : '{}'
  }, true)`;
  await tx.unsafe('set local role authenticated');
}

beforeAll(ownerGym);
afterAll(() => db.end());

describe('Home v4 bounded reads & 7-day ending-soon integration (20270329001000..20270330001000)', () => {
  it('wo_home_turns: count vs actionable list, instalment behind unpaid one, own gym, other gym, trainer, signed-out', async () => {
    await inRollback(async (tx) => {
      const [todayRow] = await tx`
        select (statement_timestamp() at time zone 'Africa/Cairo')::date as today`;
      const today = todayRow!.today as Date;
      const [sub] = await tx`
        select s.id, s.client_id
        from public.subscriptions s
        join public.clients c on c.id = s.client_id and c.workspace_id = s.workspace_id
        where s.workspace_id = ${WS_CAIRO}::uuid and c.approval_state = 'approved'
          -- Somebody who owes nothing yet: an older unpaid instalment would rightly come before the two below.
          and not exists (select 1 from app_private.ending_refunds r where r.subscription_id = s.id)
          and not exists (select 1 from public.subscription_installments i where i.subscription_id = s.id
            and not exists (select 1 from public.payment_events e where e.obligation_id = i.id and e.kind = 'collection'))
        order by s.id
        limit 1`;
      const inst1 = randomUUID();
      const inst2 = randomUUID();

      await tx`set local session_replication_role = replica`;
      // Two due unpaid installments on the same subscription: seq 910 (overdue -3d, payable)
      // and seq 911 (overdue -1d, blocked behind seq 910 — MUST be counted in payments, NOT listed!).
      await tx`
        insert into public.subscription_installments
          (id, workspace_id, subscription_id, seq, amount_minor, currency, source_kind, due_on, issued_day_offset)
        values
          (${inst1}::uuid, ${WS_CAIRO}::uuid, ${sub!.id}::uuid, 910, 40000, 'EGP', 'renewal_schedule', ${today}::date - 3, 0),
          (${inst2}::uuid, ${WS_CAIRO}::uuid, ${sub!.id}::uuid, 911, 40000, 'EGP', 'renewal_schedule', ${today}::date - 1, 0)`;
      await tx`set local session_replication_role = origin`;

      // Own gym WO
      await asRole(tx, WO_UID);
      const [turnsRow] =
        await tx`select public.wo_home_turns(${WS_CAIRO}::uuid) as v`;
      const [prioRow] =
        await tx`select public.read_priorities_summary(${WS_CAIRO}::uuid) as v`;
      const turns = turnsRow!.v as {
        status: string;
        you: {
          count: number;
          approvals: number;
          payments: number;
          works: number;
          installments: Array<{ id: string }>;
        };
      };
      const prio = prioRow!.v as {
        kind_counts: { approval: number; payment: number };
        your_turn: number;
        owner_kind_counts: Record<string, number>;
      };
      expect(turns.status).toBe('ok');
      expect(turns.you.approvals).toBe(prio.kind_counts.approval);
      expect(turns.you.payments).toBe(prio.kind_counts.payment);
      const ownerSum = Object.values(prio.owner_kind_counts ?? {}).reduce(
        (acc, n) => acc + n,
        0,
      );
      expect(ownerSum).toBe(turns.you.count);
      expect(prio.your_turn).toBe(turns.you.count);
      expect(turns.you.payments).toBeGreaterThanOrEqual(2);
      const listedIds = turns.you.installments.map((x) => x.id);
      expect(listedIds).toContain(inst1);
      expect(listedIds).not.toContain(inst2);

      // Other gym refused
      const [otherGym] =
        await tx`select public.wo_home_turns(${WS_ALEX}::uuid) as v`;
      expect((otherGym!.v as { status: string }).status).toBe('not_permitted');

      // Trainer refused
      await tx.unsafe('reset role');
      await asRole(tx, TR_UID);
      const [trRes] =
        await tx`select public.wo_home_turns(${WS_CAIRO}::uuid) as v`;
      expect((trRes!.v as { status: string }).status).toBe('not_permitted');

      // Signed-out refused
      await tx.unsafe('reset role');
      await asRole(tx, null);
      const [anonRes] =
        await tx`select public.wo_home_turns(${WS_CAIRO}::uuid) as v`;
      expect((anonRes!.v as { status: string }).status).toBe('not_permitted');
    });
  });

  it('wo_home_month: refund, correction reversal, fractional FX, unrated currency, and exact sum(days)=paid_minor', async () => {
    await inRollback(async (tx) => {
      const [dates] = await tx`
        select
          date_trunc('month', (statement_timestamp() at time zone 'Africa/Cairo')::date)::date as mstart,
          (statement_timestamp() at time zone 'Africa/Cairo')::date as today`;
      const mstart = dates!.mstart as Date;
      const today = dates!.today as Date;
      const [sub] = await tx`
        select id from public.subscriptions where workspace_id = ${WS_CAIRO}::uuid limit 1`;
      const ev1 = randomUUID();
      const ev2 = randomUUID();
      const ev3 = randomUUID();
      const ev4 = randomUUID();
      const evRev = randomUUID();
      const ob1 = randomUUID();
      const ob2 = randomUUID();
      const ob3 = randomUUID();
      const ob4 = randomUUID();
      const refOp = randomUUID();
      const refAlloc = randomUUID();

      await tx`set local session_replication_role = replica`;
      // 2 fractional USD payments (rate 49.333333), 1 unrated EUR payment, 1 EGP collection + same-month reversal, 1 EGP refund
      await tx`
        insert into public.payment_events
          (id, workspace_id, subscription_id, obligation_id, installment_seq, revision, previous_event_id, kind, reverses_event_id, amount_minor, commission_minor, currency, collected_on, effective_on, recorded_at, recorded_by, operation_id)
        values
          (${ev1}::uuid, ${WS_CAIRO}::uuid, ${sub!.id}::uuid, ${ob1}::uuid, 1, 1, null, 'collection', null, 10000, 1000, 'USD', ${mstart}::date, ${mstart}::date, (${mstart}::date::timestamp at time zone 'Africa/Cairo') + interval '2 hours', ${WO_UID}::uuid, gen_random_uuid()),
          (${ev2}::uuid, ${WS_CAIRO}::uuid, ${sub!.id}::uuid, ${ob2}::uuid, 2, 1, null, 'collection', null, 10000, 1000, 'USD', least(${mstart}::date + 1, ${today}::date), least(${mstart}::date + 1, ${today}::date), (least(${mstart}::date + 1, ${today}::date)::timestamp at time zone 'Africa/Cairo') + interval '2 hours', ${WO_UID}::uuid, gen_random_uuid()),
          (${ev3}::uuid, ${WS_CAIRO}::uuid, ${sub!.id}::uuid, ${ob3}::uuid, 3, 1, null, 'collection', null, 25000, 2500, 'EUR', least(${mstart}::date + 2, ${today}::date), least(${mstart}::date + 2, ${today}::date), (least(${mstart}::date + 2, ${today}::date)::timestamp at time zone 'Africa/Cairo') + interval '2 hours', ${WO_UID}::uuid, gen_random_uuid()),
          (${ev4}::uuid, ${WS_CAIRO}::uuid, ${sub!.id}::uuid, ${ob4}::uuid, 4, 1, null, 'collection', null, 50000, 5000, 'EGP', least(${mstart}::date + 2, ${today}::date), least(${mstart}::date + 2, ${today}::date), (least(${mstart}::date + 2, ${today}::date)::timestamp at time zone 'Africa/Cairo') + interval '3 hours', ${WO_UID}::uuid, gen_random_uuid()),
          (${evRev}::uuid, ${WS_CAIRO}::uuid, ${sub!.id}::uuid, ${ob4}::uuid, 4, 2, ${ev4}::uuid, 'correction_reversal', ${ev4}::uuid, -50000, -5000, 'EGP', null, least(${mstart}::date + 2, ${today}::date), (least(${mstart}::date + 2, ${today}::date)::timestamp at time zone 'Africa/Cairo') + interval '4 hours', ${WO_UID}::uuid, gen_random_uuid())`;
      await tx`
        insert into app_private.package_reporting_fx_snapshots
          (workspace_id, payment_event_id, source_currency, status, provider_key, rate, exact_egp_minor, publication_date, transaction_at)
        values
          (${WS_CAIRO}::uuid, ${ev1}::uuid, 'USD', 'ready', 'CBE', 49.333333, 493333.33, ${mstart}::date, (${mstart}::date::timestamp at time zone 'Africa/Cairo') + interval '2 hours'),
          (${WS_CAIRO}::uuid, ${ev2}::uuid, 'USD', 'ready', 'CBE', 49.333333, 493333.33, least(${mstart}::date + 1, ${today}::date), (least(${mstart}::date + 1, ${today}::date)::timestamp at time zone 'Africa/Cairo') + interval '2 hours')`;
      await tx`
        insert into public.refund_allocation_events
          (id, workspace_id, subscription_id, obligation_id, refund_operation_id, source_collection_event_id, amount_minor, commission_minor, currency, effective_on, recorded_at, recorded_by)
        values
          (${refAlloc}::uuid, ${WS_CAIRO}::uuid, ${sub!.id}::uuid, ${ob4}::uuid, ${refOp}::uuid, ${ev4}::uuid, -10000, -1000, 'EGP', least(${mstart}::date + 1, ${today}::date), now(), ${PO_UID}::uuid)`;
      await tx`set local session_replication_role = origin`;

      await asRole(tx, WO_UID);
      const [mRow] =
        await tx`select public.wo_home_month(${WS_CAIRO}::uuid) as v`;
      const m = (
        mRow!.v as {
          status: string;
          month: {
            paid_minor: string;
            share_minor: string;
            stays_minor: string;
            back_minor: string;
            previous_minor: string | null;
            unrated: Array<{
              currency: string;
              amount_minor: string;
              count: number;
            }>;
            days: string[];
            before: string[];
          };
        }
      ).month;

      const sumDays = m.days.reduce((acc, x) => acc + BigInt(x), 0n);
      expect(sumDays.toString()).toBe(m.paid_minor);
      expect(BigInt(m.stays_minor)).toBe(
        BigInt(m.paid_minor) - BigInt(m.share_minor),
      );
      expect(BigInt(m.back_minor)).toBeGreaterThanOrEqual(10000n);
      expect(m.unrated.find((u) => u.currency === 'EUR')?.amount_minor).toBe(
        '25000',
      );

      // Exact PO Finance parity for same gym & month
      await tx.unsafe('reset role');
      await asRole(tx, PO_UID);
      const [poRow] = await tx`
        select public.po_finance_month_summary(${mstart}::date, ${WS_CAIRO}::uuid) as v`;
      const poTotals = (
        poRow!.v as { totals: { net_egp: string; commission_egp: string } }
      ).totals;
      expect(Math.round(Number(poTotals.net_egp)).toString()).toBe(
        m.paid_minor,
      );
      expect(Math.round(Number(poTotals.commission_egp)).toString()).toBe(
        m.share_minor,
      );
    });
  });

  it('wo_home_clients: excludes frozen clients, respects exact 7-day and 72h urgent boundaries', async () => {
    await inRollback(async (tx) => {
      const [todayRow] = await tx`
        select (statement_timestamp() at time zone 'Africa/Cairo')::date as today`;
      const today = todayRow!.today as Date;
      const [pkg] = await tx`
        select id from public.package_versions where workspace_id = ${WS_CAIRO}::uuid limit 1`;
      const cUrgent = randomUUID();
      const sUrgent = randomUUID();
      const cDay6 = randomUUID();
      const sDay6 = randomUUID();
      const cDay8 = randomUUID();
      const sDay8 = randomUUID();
      const cFrozen = randomUUID();
      const sFrozen = randomUUID();

      await tx`set local session_replication_role = replica`;
      for (const [cid, sid, code, name, endOffset, phone] of [
        [cUrgent, sUrgent, 'URG22334', 'End Urgent', 2, '+201009910001'],
        [cDay6, sDay6, 'DY622334', 'End Day6', 7, '+201009910002'],
        [cDay8, sDay8, 'DY822334', 'End Day8 Out', 8, '+201009910003'],
        [cFrozen, sFrozen, 'FRZ22334', 'End Frozen Out', 3, '+201009910004'],
      ] as const) {
        await tx`
          insert into public.clients
            (id, workspace_id, auth_user_id, client_code, name, email_normalized, phone_e164, username_normalized, approval_state, deletion_state, package_version_id, created_at)
          values
            (${cid}::uuid, ${WS_CAIRO}::uuid, gen_random_uuid(), ${code}, ${name}, ${code.toLowerCase() + '@example.test'}, ${phone}, ${code.toLowerCase()}, 'approved', 'active', ${pkg!.id}::uuid, now() - interval '25 days')`;
        await tx`
          insert into public.subscriptions
            (id, workspace_id, client_id, package_version_id, price_minor, currency, duration_days, commission_rate_bp, kind, created_by, created_at)
          values
            (${sid}::uuid, ${WS_CAIRO}::uuid, ${cid}::uuid, ${pkg!.id}::uuid, 100000, 'EGP', 30, 500, 'initial', ${WO_UID}::uuid, now() - interval '25 days')`;
        await tx`
          insert into public.subscription_activations (workspace_id, subscription_id, activated_at, delivery_event_id)
          values (${WS_CAIRO}::uuid, ${sid}::uuid, app_private.f23_cairo_date_start(${today}::date + ${endOffset}::integer - 30), gen_random_uuid())`;
      }
      // Freeze cFrozen starting today for 5 days so its status is 'frozen'
      await tx`
        insert into public.subscription_freezes
          (id, workspace_id, subscription_id, applied_on, duration_days, applied_by, recorded_at)
        values
          (gen_random_uuid(), ${WS_CAIRO}::uuid, ${sFrozen}::uuid, ${today}::date, 5, ${WO_UID}::uuid, now())`;
      await tx`set local session_replication_role = origin`;

      await asRole(tx, WO_UID);
      const [resRow] =
        await tx`select public.wo_home_clients(${WS_CAIRO}::uuid) as v`;
      const ends = (
        resRow!.v as {
          ends: {
            count: number;
            urgent_count: number;
            by_day: Array<{
              day: string;
              urgent: boolean;
              count: number;
              people: Array<{ client_id: string }>;
            }>;
          };
        }
      ).ends;
      expect(ends.by_day).toHaveLength(7);
      const allIds = ends.by_day.flatMap((d) =>
        d.people.map((p) => p.client_id),
      );
      expect(allIds).toContain(cUrgent);
      expect(allIds).toContain(cDay6);
      expect(allIds).not.toContain(cDay8);
      expect(allIds).not.toContain(cFrozen);
      expect(ends.urgent_count).toBeGreaterThanOrEqual(1);
    });
  });

  it('Priorities parity: read_priorities, read_priorities_summary, and read_priorities_filtered match across all kinds and mark-read', async () => {
    await inRollback(async (tx) => {
      await asRole(tx, WO_UID);
      const [fullRow] =
        await tx`select public.read_priorities(${WS_CAIRO}::uuid, null, 100) as v`;
      const [sumRow] =
        await tx`select public.read_priorities_summary(${WS_CAIRO}::uuid) as v`;
      const [fltRow] =
        await tx`select public.read_priorities_filtered(${WS_CAIRO}::uuid, null, 100, false, null, null) as v`;

      const full = fullRow!.v as {
        total_count: number;
        unread_count: number;
        items: unknown[];
      };
      const sum = sumRow!.v as {
        total_count: number;
        unread_count: number;
        kind_counts: Record<string, number>;
      };
      const flt = fltRow!.v as {
        total_count: number;
        unread_count: number;
        matched_count: number;
        items: unknown[];
      };

      expect(full.total_count).toBe(sum.total_count);
      expect(flt.total_count).toBe(sum.total_count);
      expect(flt.matched_count).toBe(sum.total_count);
      expect(flt.items).toEqual(full.items);

      for (const kind of [
        'approval',
        'payment',
        'plan',
        'review',
        'replacement',
        'exp_soon',
        'expired',
      ]) {
        const [kf] =
          await tx`select public.read_priorities_filtered(${WS_CAIRO}::uuid, null, 100, false, ${kind}, null) as v`;
        expect((kf!.v as { matched_count: number }).matched_count).toBe(
          sum.kind_counts[kind],
        );
      }

      // Search Salma (replacement with NULL n.client_id) & mark read
      const [salmaRow] =
        await tx`select public.read_priorities_filtered(${WS_CAIRO}::uuid, null, 50, false, null, 'سلمى محمد') as v`;
      const salmaItems = (
        salmaRow!.v as {
          items: Array<{ event_key: string; read_at: string | null }>;
        }
      ).items;
      expect(salmaItems.length).toBeGreaterThanOrEqual(1);
      const key = salmaItems[0]!.event_key;
      const [markRow] =
        await tx`select public.set_priority_read_state(${WS_CAIRO}::uuid, ${key}, true) as v`;
      expect((markRow!.v as { status: string }).status).toBe('ok');
      const [afterSum] =
        await tx`select public.read_priorities_summary(${WS_CAIRO}::uuid) as v`;
      expect((afterSum!.v as { unread_count: number }).unread_count).toBe(
        sum.unread_count - 1,
      );
    });
  });
});
