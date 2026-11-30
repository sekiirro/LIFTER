import { afterAll, beforeAll, expect, it } from 'vitest';
import { resolveFxSnapshots } from '../../workers/cron/src/fx-snapshot-resolver';
import type { Rpc } from '../../workers/cron/src/drain';
import {
  activate,
  bought,
  clientContext,
  sql,
  type Context,
  type Purchase,
} from './registration-approval-payment-fixture';
import { admin } from './harness';

const db = sql();
let f: Context;
let purchases: Purchase[];

beforeAll(async () => {
  f = await clientContext();
  purchases = [];
  for (let index = 0; index < 3; index += 1) {
    const purchase = await bought(f);
    purchases.push(purchase);
    await db.begin((tx) => activate(tx, f, purchase));
  }

  await db.begin(async (tx) => {
    await tx`alter table public.payment_events disable trigger f12_no_update`;
    await tx`alter table app_private.package_reporting_fx_snapshots disable trigger package_reporting_fx_snapshot_no_change`;
    for (const [index, purchase] of purchases.entries()) {
      const recordedAt = `2001-01-0${index + 1}T10:00:00Z`;
      const eventId = purchase.approved.receipt!.event_id as string;
      await tx`update public.payment_events set recorded_at=${recordedAt}::timestamptz
        where workspace_id=${f.wsA.id} and id=${eventId}`;
      await tx`update app_private.package_reporting_fx_snapshots set transaction_at=${recordedAt}::timestamptz
        where workspace_id=${f.wsA.id} and payment_event_id=${eventId}`;
    }
    await tx`alter table app_private.package_reporting_fx_snapshots enable trigger package_reporting_fx_snapshot_no_change`;
    await tx`alter table public.payment_events enable trigger f12_no_update`;
  });
});

afterAll(() => db.end());

it('T080 lists a bounded oldest-first pending batch and denies every non-service caller', async () => {
  const listed = await admin().rpc(
    'list_pending_package_reporting_fx_snapshots',
    { p_limit: 2 },
  );
  expect(listed.error).toBeNull();
  expect(listed.data).toHaveLength(2);
  expect(
    listed.data.map(
      (row: { payment_event_id: string }) => row.payment_event_id,
    ),
  ).toEqual(
    purchases
      .slice(0, 2)
      .map((purchase) => purchase.approved.receipt!.event_id),
  );
  expect(
    listed.data.map((row: { transaction_at: string }) =>
      Date.parse(row.transaction_at),
    ),
  ).toEqual(
    [...listed.data]
      .map((row: { transaction_at: string }) => Date.parse(row.transaction_at))
      .sort((a, b) => a - b),
  );
  const overLimit = await admin().rpc(
    'list_pending_package_reporting_fx_snapshots',
    { p_limit: 101 },
  );
  expect(overLimit.error).toBeNull();
  expect(overLimit.data).toEqual([]);

  for (const [name, client] of [
    ['anon', f.actors.anon.client],
    ['platform_owner', f.actors.po.client],
    ['workspace_owner', f.actors.woA.client],
    ['trainer', f.actors.trainerA.client],
    ['sales', f.actors.salesA.client],
  ] as const) {
    const denied = await client.rpc(
      'list_pending_package_reporting_fx_snapshots',
      {
        p_limit: 2,
      },
    );
    expect(denied.error?.code, name).toBe('42501');
  }

  for (const role of ['anon', 'authenticated']) {
    const deniedAsClaim = await db.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ role })}, true)`;
      return tx`select * from public.list_pending_package_reporting_fx_snapshots(2)`;
    });
    expect(deniedAsClaim).toEqual([]);
  }
});

it('T080 resolves pending rows through the real service RPC and preserves exact lines and half-up aggregate', async () => {
  const eventIds = purchases.map(
    (purchase) => purchase.approved.receipt!.event_id as string,
  );
  const saveCalls = new Map<string, number>();
  const serviceRpc: Rpc = async (name, args) => {
    if (name === 'save_package_reporting_fx_snapshot') {
      const eventId = String(
        (args as unknown as Record<string, unknown>).p_payment_event_id,
      );
      saveCalls.set(eventId, (saveCalls.get(eventId) ?? 0) + 1);
    }
    const result = await admin().rpc(name, args);
    if (result.error) throw new Error(result.error.message);
    return result.data;
  };
  let fetchCalls = 0;
  const fetcher = async (input: RequestInfo | URL) => {
    fetchCalls += 1;
    const url = new URL(String(input));
    expect(url.searchParams.get('providers')).toBe('CBE');
    return new Response(
      JSON.stringify([
        { date: '2000-12-31', base: 'USD', quote: 'EGP', rate: 1.00125 },
        { date: '2001-01-01', base: 'USD', quote: 'EGP', rate: 1.00125 },
        { date: '2001-01-02', base: 'USD', quote: 'EGP', rate: 1.00125 },
        { date: '2001-01-03', base: 'USD', quote: 'EGP', rate: 1.00125 },
      ]),
      { status: 200 },
    );
  };

  const resolved = await resolveFxSnapshots({
    rpc: serviceRpc,
    fetchImpl: fetcher as typeof fetch,
    now: new Date('2001-01-10T12:00:00Z'),
    logError: () => {},
  });
  expect(resolved.ready).toBe(3);
  expect(resolved.batch).toBeGreaterThanOrEqual(3);
  expect(fetchCalls).toBe(1);

  const rerun = await resolveFxSnapshots({
    rpc: serviceRpc,
    fetchImpl: fetcher as typeof fetch,
    now: new Date('2001-01-10T12:00:00Z'),
    logError: () => {},
  });
  expect(rerun.ready).toBe(0);
  expect(eventIds.map((eventId) => saveCalls.get(eventId))).toEqual([1, 1, 1]);

  const [snapshots] = await db`
    select count(*)::int as ready_count,
      min(status) as min_status,max(status) as max_status
    from app_private.package_reporting_fx_snapshots
    where workspace_id=${f.wsA.id} and payment_event_id=any(${eventIds})`;
  expect(snapshots).toEqual({
    ready_count: 3,
    min_status: 'ready',
    max_status: 'ready',
  });

  const report = await f.actors.po.client.rpc('package_monthly_collections', {
    workspace_id: f.wsA.id,
    month_start: '2001-01-01',
  });
  expect(report.error).toBeNull();
  expect(report.data.converted_egp_minor).toBe('1202');
  const lines = report.data.collections.filter((line: { event_id: string }) =>
    eventIds.includes(line.event_id),
  );
  expect(
    lines.map(
      (line: { converted_egp_exact: string }) => line.converted_egp_exact,
    ),
  ).toEqual([
    expect.stringMatching(/^400\.5(?:0)*$/),
    expect.stringMatching(/^400\.5(?:0)*$/),
    expect.stringMatching(/^400\.5(?:0)*$/),
  ]);
});
