import type postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { GYM, OWNER, ownerGym, PLATFORM_OWNER } from './owner-gym-fixture';

/**
 * The Platform Owner's client numbers read every plan of a gym together. One question per client took longer than a page may
 * wait in a gym of 10,000 (W04-12, W04-13), so the questions are counted here, not the seconds.
 */
const db = sql();
type Tx = postgres.TransactionSql;
beforeAll(ownerGym);
afterAll(() => db.end());

/** Everything here is undone at the end. */
async function undone(fn: (tx: Tx) => Promise<void>) {
  const stop = new Error('undone');
  await db
    .begin(async (tx) => {
      await fn(tx);
      throw stop;
    })
    .catch((e) => {
      if (e !== stop) throw e;
    });
}
const as = (tx: Tx, user: string) =>
  tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user, role: 'authenticated' })}, true)`;

/** Counts how often the rules of one client, or of one plan, are asked for. */
async function count(tx: Tx) {
  await tx`create temp sequence asked_client`;
  await tx`create temp sequence asked_plan`;
  await tx`alter function app_private.f22_subscription_core(uuid, uuid) rename to f22_core_counted`;
  await tx.unsafe(`create function app_private.f22_subscription_core(a uuid, b uuid) returns jsonb language plpgsql volatile security definer set search_path to '' as
    $$ begin perform nextval('pg_temp.asked_client'); return app_private.f22_core_counted(a, b); end $$`);
  await tx`alter function app_private.f13_project_entitlement(uuid, uuid, date) rename to f13_counted`;
  await tx.unsafe(`create function app_private.f13_project_entitlement(a uuid, b uuid, c date) returns jsonb language plpgsql volatile security definer set search_path to '' as
    $$ begin perform nextval('pg_temp.asked_plan'); return app_private.f13_counted(a, b, c); end $$`);
}
async function asked(tx: Tx, run: () => Promise<unknown>) {
  const now = async () => {
    const [r] = await tx`select
      (select case when is_called then last_value else 0 end from pg_temp.asked_client)::integer as clients,
      (select case when is_called then last_value else 0 end from pg_temp.asked_plan)::integer as plans`;
    return r as { clients: number; plans: number };
  };
  const a = await now();
  await run();
  const b = await now();
  return { clients: b.clients - a.clients, plans: b.plans - a.plans };
}
const today = `(statement_timestamp() at time zone 'Africa/Cairo')::date`;

describe('the Platform Owner’s client numbers', () => {
  it('ask for all plans together, never for one client at a time', () =>
    undone(async (tx) => {
      await count(tx);
      await as(tx, PLATFORM_OWNER);
      const [n] =
        await tx`select count(*)::integer as n from public.clients where workspace_id = ${GYM}`;
      expect(n!.n).toBeGreaterThan(20);
      /* The shared reading asks by itself only for the plans it can't tell alone. Nobody may add to that. */
      const least = await asked(
        tx,
        () =>
          tx`select * from app_private.client_entitlements(array[${GYM}]::uuid[], ${tx.unsafe(today)})`,
      );
      expect(least.clients).toBeLessThan(n!.n);
      expect(
        await asked(
          tx,
          () => tx`select public.po_workspace_client_stats(${GYM})`,
        ),
        'the studio',
      ).toEqual(least);
      expect(
        await asked(
          tx,
          () =>
            tx`select public.po_platform_client_counts(null, 10, ${GYM}, 336)`,
        ),
        'the first page',
      ).toEqual(least);
      expect(
        (
          await asked(
            tx,
            () => tx`select public.po_preview_client_overage(${GYM}, 1)`,
          )
        ).clients,
        'a smaller limit',
      ).toBe(least.clients);
      /* A plan the shared reading does not answer for is asked for by itself: an older one of the same client. */
      const [other] =
        await tx`select count(*)::integer as n from public.subscriptions s
          join public.clients c on c.id = s.client_id and c.workspace_id = s.workspace_id
          where s.workspace_id = ${GYM} and s.kind = 'initial' and s.id not in
            (select e.subscription_id from app_private.client_entitlements(array[${GYM}]::uuid[], ${tx.unsafe(today)}) e where e.subscription_id is not null)`;
      const people = await asked(
        tx,
        () => tx`select * from app_private.po_package_people(${GYM})`,
      );
      expect(people.clients, 'packages').toBe(least.clients);
      expect(people.plans, 'packages').toBeLessThanOrEqual(
        least.plans + other!.n,
      );
    }));

  it('say what the full rules say about each client, a frozen one too', () =>
    undone(async (tx) => {
      await as(tx, PLATFORM_OWNER);
      const [runs] =
        await tx`select e.subscription_id as id from app_private.client_entitlements(array[${GYM}]::uuid[], ${tx.unsafe(today)}) e
          where e.status = 'active' order by e.end_exclusive desc limit 1`;
      await tx`set local session_replication_role = replica`;
      await tx`insert into public.subscription_freezes (workspace_id, subscription_id, applied_on, duration_days, applied_by, recorded_at)
        values (${GYM}, ${runs!.id}, ${tx.unsafe(today)}, 5, ${OWNER}, now())`;
      await tx`set local session_replication_role = origin`;
      const [each] = await tx`
        with p as (select c.approval_state as a, case when c.approval_state <> 'pending-approval' then app_private.f22_subscription_core(c.workspace_id, c.id) end as v
          from public.clients c where c.workspace_id = ${GYM} and c.deletion_state = 'active'),
        w as (select case when a = 'pending-approval' then 'pending_approval'
            when v->>'status' in ('awaiting_activation', 'expired', 'frozen') then v->>'status'
            when v->>'status' = 'active' and app_private.f23_cairo_date_start((v->>'effective_end_exclusive')::date) <= statement_timestamp() + interval '336 hours' then 'expiring'
            when v->>'status' in ('active', 'future') then 'active' else 'other' end as word from p)
        select (select count(*) from w)::integer as clients, (select jsonb_object_agg(word, n) from (select word, count(*) as n from w group by word) x) as words`;
      const words = each!.words as Record<string, number>;
      expect(words.frozen).toBeGreaterThan(0);
      expect(words.expired).toBeGreaterThan(0);

      const [studio] =
        await tx`select public.po_workspace_client_stats(${GYM}) as v`;
      const { clients, ...totals } = studio!.v.totals as Record<string, number>;
      expect(clients).toBe(each!.clients);
      for (const [word, n] of Object.entries(totals))
        expect(n, word).toBe(words[word] ?? 0);

      const [first] =
        await tx`select public.po_platform_client_counts(null, 10, ${GYM}, 336) as v`;
      const all = first!.v.totals as Record<string, number>;
      for (const word of [
        'active',
        'expiring',
        'frozen',
        'expired',
        'awaiting_activation',
      ])
        expect(all[word], word).toBe(words[word] ?? 0);
      expect(all.pending_approvals).toBe(words.pending_approval ?? 0);

      const people = await tx<
        { state: string; last: string | null; e: string }[]
      >`
        select p.state, p.last_day::text as last, ((app_private.f22_subscription_core(${GYM}, p.id)->>'effective_end_exclusive')::date - 1)::text as e
        from app_private.po_package_people(${GYM}) p where p.state in ('on', 'frozen', 'ended')`;
      expect(people.length).toBeGreaterThan(0);
      expect(people.filter((p) => p.state === 'frozen').length).toBe(
        words.frozen,
      );
      for (const p of people) expect(p.last).toBe(p.e);
    }));

  it('stay the Platform Owner’s alone', () =>
    undone(async (tx) => {
      await as(tx, OWNER);
      for (const ask of [
        `public.po_workspace_client_stats('${GYM}')`,
        `public.po_platform_client_counts()`,
        `public.po_preview_client_overage('${GYM}', 1)`,
      ])
        await expect(
          tx.savepoint((s) => s.unsafe(`select ${ask}`)),
          ask,
        ).rejects.toThrow('not_permitted');
    }));
});
