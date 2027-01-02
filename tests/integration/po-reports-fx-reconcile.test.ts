import { afterAll, beforeAll, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { clientContext, sql } from './client-accounts-fixture';
import { graph, type Context } from './registration-approval-fixture';
import { issue } from './registration-links-fixture';

const db = sql();
let f: Context;
let monthStart: string;

beforeAll(async () => {
  f = await clientContext();
  const linkIds: string[] = [];
  for (let index = 0; index < 3; index += 1) {
    const result = await issue(f);
    if (result.error || typeof result.data !== 'string')
      throw new Error('FX reconciliation registration link unavailable');
    linkIds.push(result.data);
  }
  const ids: { event: string; currency: string }[] = [];
  await db.begin(async (tx) => {
    const readyUsd = await graph(tx, f, {
      amount: '1200',
      currency: 'USD',
      installment: '1200',
      linkId: linkIds[0],
    });
    ids.push({ event: readyUsd.event, currency: 'USD' });
    const secondReadyUsd = await graph(tx, f, {
      amount: '1200',
      currency: 'USD',
      installment: '1200',
      linkId: linkIds[1],
    });
    ids.push({ event: secondReadyUsd.event, currency: 'USD' });
    await graph(tx, f, {
      amount: '1200',
      currency: 'USD',
      installment: '1200',
      linkId: linkIds[2],
    });

    for (const row of ids) {
      const rate = '50.0004166666666666667';
      await tx`update app_private.package_reporting_fx_snapshots
        set status='ready', rate=${rate},
          provider_key=${row.currency === 'USD' ? 'CBE' : 'SAMA'},
          publication_date=(clock_timestamp() at time zone 'Africa/Cairo')::date - 1,
          exact_egp_minor=${rate}::numeric * 1200
        where payment_event_id=${row.event}`;
    }
    const [month] =
      await tx`select to_char(clock_timestamp() at time zone 'Africa/Cairo','YYYY-MM-01') month_start`;
    monthStart = month!.month_start as string;
  });
});

afterAll(async () => {
  await db.end();
});

it('reconciles PO converted collections with the workspace collections report across currencies', async () => {
  const [aggregate, collections] = await Promise.all([
    f.po.client.rpc('po_reporting_aggregate', {
      p_workspace_id: f.wsA.id,
      p_month_start: monthStart,
      p_package_id: null,
    }),
    f.po.client.rpc('package_monthly_collections', {
      workspace_id: f.wsA.id,
      month_start: monthStart,
    }),
  ]);
  expect(aggregate.error).toBeNull();
  expect(collections.error).toBeNull();

  const workspaceRows = aggregate.data.workspaces as {
    workspace_id: string;
    converted_egp_exact: string | null;
    pending_fx_count: number;
  }[];
  const exactTenths = workspaceRows.reduce((sum, row) => {
    const exact = row.converted_egp_exact;
    if (!exact) return sum;
    const [whole, fraction = ''] = exact.split('.');
    return sum + BigInt(whole!) * 10n + BigInt((fraction + '0').slice(0, 1));
  }, 0n);
  const aggregateConvertedMinor = ((exactTenths + 5n) / 10n).toString();
  expect(aggregateConvertedMinor).toBe(collections.data.converted_egp_minor);
  expect(
    workspaceRows.reduce((sum, row) => sum + row.pending_fx_count, 0),
  ).toBe(1);
  expect(aggregateConvertedMinor).toBe('120001');
});

it('returns named platform aggregate rows beyond 1,000 and reconciles their converted total', async () => {
  const fixturePrefix = `X4 scale ${randomUUID()}`;
  await db
    .begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`create temporary table x4_scale_fixture on commit drop as
      select gen_random_uuid() workspace_id, gen_random_uuid() package_id,
        gen_random_uuid() offer_id, gen_random_uuid() version_id,
        gen_random_uuid() client_id, gen_random_uuid() subscription_id,
        gen_random_uuid() event_id, gen_random_uuid() obligation_id,
        gen_random_uuid() operation_id,
        ${fixturePrefix} || ' ' || n::text workspace_name,
        lower(replace(${fixturePrefix},' ','-')) || '-' || n::text slug,
        n
      from generate_series(1,1001) n`;
      await tx`insert into public.workspaces(id,name,slug,created_by)
      select workspace_id,workspace_name,slug,${f.po.userId} from x4_scale_fixture`;
      await tx`insert into public.packages(id,workspace_id,code,created_by,market,type)
      select package_id,workspace_id,lower(replace(${fixturePrefix},' ','-')) || '-' || n::text,
        ${f.po.userId},'International','Year-round' from x4_scale_fixture`;
      await tx`insert into public.package_offers(id,workspace_id,package_id,duration_days,tier_rank)
      select offer_id,workspace_id,package_id,61,1 from x4_scale_fixture`;
      await tx`insert into public.package_versions(id,workspace_id,offer_id,version,name_ar,name_en,
      price_minor,currency,commission_rate_bp,duration_days,published_by,market,type)
      select version_id,workspace_id,offer_id,1,'X4 fixture','X4 fixture',100,'USD',0,61,
        ${f.po.userId},'International','Year-round' from x4_scale_fixture`;
      await tx`update public.package_offers o set current_version_id=x.version_id
      from x4_scale_fixture x where o.id=x.offer_id`;
      await tx`insert into public.clients(id,workspace_id,auth_user_id,package_version_id,
      email_normalized,phone_e164,name,approval_state,client_code)
      select client_id,workspace_id,client_id,version_id,
        lower(replace(${fixturePrefix},' ','-')) || '-' || n::text || '@example.test',
        '+201' || lpad(n::text,9,'0'),'X4 scale client','approved','ABCDEFGH'
        from x4_scale_fixture`;
      await tx`insert into public.subscriptions(id,workspace_id,client_id,package_version_id,
      price_minor,currency,commission_rate_bp,duration_days,created_by)
      select subscription_id,workspace_id,client_id,version_id,100,'USD',0,61,${f.po.userId}
        from x4_scale_fixture`;
      await tx`insert into public.payment_events(id,workspace_id,subscription_id,obligation_id,
      installment_seq,revision,kind,amount_minor,currency,commission_minor,effective_on,
      collected_on,recorded_at,recorded_by,operation_id)
      select event_id,workspace_id,subscription_id,obligation_id,1,1,'collection',100,'USD',0,
        '2026-12-15','2026-12-15','2026-12-15T12:00:00+02:00'::timestamptz,${f.po.userId},operation_id from x4_scale_fixture`;
      await tx`insert into app_private.package_reporting_fx_snapshots(
      workspace_id,payment_event_id,status,source_currency,provider_key,rate,
      publication_date,transaction_at,exact_egp_minor)
      select e.workspace_id,e.id,'ready','USD','CBE',1,'2026-12-14',e.recorded_at,100
      from public.payment_events e join x4_scale_fixture x on x.event_id=e.id`;
      await tx`select set_config('request.jwt.claims',
      ${JSON.stringify({ sub: f.po.userId, role: 'authenticated' })},true)`;
      const [aggregate] = await tx`select public.po_reporting_aggregate(
      null,'2026-12-01'::date,null) as value`;
      const data = aggregate!.value as {
        workspaces: {
          workspace_id: string;
          workspace_name: string | null;
          converted_egp_minor: string | null;
        }[];
        currency_totals: { converted_egp_minor: string | null }[];
      };
      const ownRows = data.workspaces.filter((row) =>
        row.workspace_name?.startsWith(`${fixturePrefix} `),
      );
      expect(ownRows).toHaveLength(1001);
      expect(new Set(ownRows.map((row) => row.workspace_id)).size).toBe(1001);
      expect(ownRows.every((row) => Boolean(row.workspace_name?.trim()))).toBe(
        true,
      );
      expect(
        ownRows.reduce(
          (sum, row) => sum + BigInt(row.converted_egp_minor ?? '0'),
          0n,
        ),
      ).toBe(100100n);
      const workspaceTotal = data.workspaces.reduce(
        (sum, row) => sum + BigInt(row.converted_egp_minor ?? '0'),
        0n,
      );
      const aggregateTotal = data.currency_totals.reduce(
        (sum, row) => sum + BigInt(row.converted_egp_minor ?? '0'),
        0n,
      );
      expect(workspaceTotal).toBe(aggregateTotal);
      throw fixtureRollback;
    })
    .catch((error: unknown) => {
      if (error !== fixtureRollback) throw error;
    });
});

const fixtureRollback = new Error('rollback X4 generated reporting fixture');
