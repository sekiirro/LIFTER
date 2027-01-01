import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { read, shiftMonth, stageOf } from '../../components/po/finance/model';
import { emptyBook, lay, type Slice } from '../../components/po/finance/port';
import { admin, anonClient, checked, sql } from './harness';
import {
  call,
  registered,
  request,
} from './registration-approval-operations-fixture';
import {
  clientContext,
  publish,
} from './registration-approval-payment-fixture';

/** The owner's finance decisions of 2026-12-26: upgrades count once, refunds and upgrades are recorded, and the salary month. */
vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({ getActor: async () => null }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: async () => null,
}));

const db = sql();
type Ctx = Awaited<ReturnType<typeof clientContext>>;
type Raw = Record<string, unknown>;
type Buy = { id: string; sid: string; f: Ctx };
let f: Ctx, today: string, now: string, last: string, older: string;
let readFinance: (typeof import('../../lib/platform-owner/finance.server'))['readFinance'];
const first = (m: string) => `${m}-01`;

const ask = async <T = Raw>(
  who: SupabaseClient,
  name: string,
  args: Raw,
): Promise<T> => {
  const r = await who.rpc(name, args);
  if (r.error) throw new Error(`${r.error.code} ${r.error.message}`);
  return r.data as T;
};
const po = <T = Raw>(name: string, args: Raw = {}) =>
  ask<T>(f.po.client, name, args);
const book = async (...months: string[]) => {
  const s = (await readFinance(f.po.client, months, true)) as Slice | null;
  if (!s) throw new Error('The pages could not read');
  return lay(emptyBook(s.today), s);
};

/** A client who bought one package and paid all of it, through the same doors as in life. */
async function buy(minor: string, currency = 'EGP'): Promise<Buy> {
  const versionId = checked(
    await publish(f, f.p.id, {
      tier_rank: 1,
      price_minor: minor,
      currency,
      commission_rate_bp: 1000,
      duration_days: 30,
    }),
  ) as string;
  const offer = checked(
    await f.po.client
      .from('package_offers')
      .select('id')
      .eq('current_version_id', versionId)
      .single(),
  );
  checked(
    await f.po.client.rpc('set_package_offer_available', {
      workspace_id: f.wsA.id,
      offer_id: offer!.id,
      available: true,
    }),
  );
  const own = { ...f, p: { ...f.p, versionId } } as Ctx;
  const t = await registered(own, [
    { seq: 1, amount_minor: minor, due_offset_days: 0 },
  ]);
  const ok = await call(
    f.po.client,
    'approve',
    request(own, t, 'approve', { currency }),
  );
  if (ok.status !== 'ok') throw new Error(`approve: ${ok.status}`);
  return { id: t.id, sid: ok.receipt!.subscription_id as string, f: own };
}
async function sell(minor: string, currency = 'EGP', tier = 2) {
  const versionId = checked(
    await publish(f, f.p.id, {
      tier_rank: tier,
      price_minor: minor,
      currency,
      commission_rate_bp: 2500,
      duration_days: 60,
    }),
  ) as string;
  const offer = checked(
    await f.po.client
      .from('package_offers')
      .select('id')
      .eq('current_version_id', versionId)
      .single(),
  );
  checked(
    await f.po.client.rpc('set_package_offer_available', {
      workspace_id: f.wsA.id,
      offer_id: offer!.id,
      available: true,
    }),
  );
  return offer!.id as string;
}
type Purchase = {
  status: string;
  refund: Record<
    'left' | 'back' | 'rev' | 'owes' | 'unpaid' | 'renewed',
    number
  >;
  upgrade: {
    rev: number;
    why?: string;
    offers: { id: string; add: number; share: number; price: number }[];
  };
};
const purchase = (b: Buy) =>
  po<Purchase>('po_finance_purchase', { p_subscription: b.sid });
const upgrade = (b: Buy, offer: string, add: number, more: Raw = {}) =>
  po('po_finance_upgrade', {
    p_upgrade: {
      ws: f.wsA.id,
      client: b.id,
      sub: b.sid,
      offer,
      add: String(add),
      cur: 'EGP',
      rev: '0',
      key: randomUUID(),
      ...more,
    },
  });
const refund = (b: Buy, minor: number, more: Raw = {}) =>
  po('po_finance_refund', {
    p_refund: {
      ws: f.wsA.id,
      client: b.id,
      sub: b.sid,
      minor,
      cur: 'EGP',
      whole: false,
      about: 'other',
      reason: 'They moved abroad',
      rev: 1,
      back: 0,
      key: randomUUID(),
      ...more,
    },
  });
const rows = async (b: Buy) =>
  ({
    ...(
      await db`select (select count(*)::int from public.subscription_upgrades where subscription_id=${b.sid}) as upgrades,
        (select count(*)::int from app_private.upgrade_rates r join public.subscription_upgrades u on u.id=r.upgrade_id where u.subscription_id=${b.sid}) as rates,
        (select count(*)::int from public.refund_operations where subscription_id=${b.sid}) as refunds,
        (select count(*)::int from app_private.refund_reasons w join public.refund_operations o on o.id=w.refund_operation_id where o.subscription_id=${b.sid}) as reasons,
        (select deactivated_at is not null from public.clients where id=${b.id}) as closed`
    )[0]!,
  }) as Raw;

beforeAll(async () => {
  f = await clientContext();
  ({ readFinance } = await import('../../lib/platform-owner/finance.server'));
  const [m] =
    await db`select to_char(now() at time zone 'Africa/Cairo','YYYY-MM-DD') as d`;
  today = String(m!.d);
  now = today.slice(0, 7);
  last = shiftMonth(now, -1);
  older = shiftMonth(now, -2);
}, 60_000);
afterAll(() => db.end());

/** What every report says one workspace took in this month, and what was the owner's part of it. */
async function everywhere() {
  const ws = f.wsA.id,
    month = first(now),
    sum = (l: Raw[], k: string) => l.reduce((n, q) => n + Number(q[k] ?? 0), 0);
  const [page, report, source, own, shares, each, compare, year] =
    await Promise.all([
      book(now).then((b) => read(b, now, ws)),
      po<{ months: Raw[]; packages: Raw[] }>('po_reporting_aggregate', {
        p_workspace_id: ws,
        p_month_start: month,
        p_package_id: null,
      }),
      po<{ rows: Raw[] }>('po_reporting_source_rows', {
        p_workspace_id: ws,
        p_month_start: month,
        p_page_size: 100,
      }),
      ask<{ collections: Raw[]; refunds: Raw[] }>(
        f.woA.client,
        'package_monthly_collections',
        { workspace_id: ws, month_start: month },
      ),
      ask<{ commissions: Raw[] }>(f.woA.client, 'package_commission_report', {
        workspace_id: ws,
        month_start: month,
      }),
      ask<{ commissions: Raw[] }>(
        f.woA.client,
        'package_collection_commissions',
        { workspace_id: ws, month_start: month },
      ),
      po<{ workspaces: Raw[] }>('po_platform_month_compare', {
        p_month_start: month,
      }),
      po<{ months: Raw[] }>('po_workspace_year', {
        p_workspace_id: ws,
        p_last_month: month,
      }),
    ]);
  const gross = sum(own.collections, 'converted_egp_exact'),
    back = sum(own.refunds, 'converted_egp_exact');
  return {
    page: page.net,
    gross: page.gross,
    share: page.share,
    report: sum(report.months, 'converted_egp_minor'),
    reportShare: sum(report.months, 'converted_commission_egp_minor'),
    packages: sum(report.packages, 'converted_egp_minor'),
    source: sum(source.rows, 'converted_egp_exact'),
    owner: gross - back,
    ownerShare:
      sum(shares.commissions, 'converted_egp_exact') -
      sum(own.refunds, 'converted_commission_egp_exact'),
    each: sum(each.commissions, 'converted_egp_exact'),
    compare: Number(
      (compare.workspaces.find((w) => w.workspace_id === ws)!.now as Raw)
        .egp_minor,
    ),
    year: Number(year.months.find((m) => m.month === now)!.egp_minor),
  };
}
const same = (
  e: Awaited<ReturnType<typeof everywhere>>,
  net: number,
  share: number,
) => {
  expect(e).toMatchObject({
    page: net,
    report: net,
    packages: net,
    source: net,
    owner: net,
    compare: net,
    year: net,
    share,
    reportShare: share,
    ownerShare: share,
  });
};

describe('upgrades and refunds', () => {
  let one: Buy, plus: string;

  it('counts 1,000 and an upgrade of 500 as 1,500, once, in every report', async () => {
    one = await buy('100000');
    plus = await sell('150000');
    same(await everywhere(), 100000, 10000);
    // Looking at what is possible tries each upgrade and leaves nothing behind.
    const look = await purchase(one);
    expect(look).toMatchObject({ days: 30 });
    expect(look.upgrade).toMatchObject({ rev: 0, owes: 0 });
    expect(look.upgrade.offers.find((o) => o.id === plus)).toMatchObject({
      price: 150000,
      add: 50000,
      // The client's own percentage, not the new package's.
      share: 5000,
    });
    expect(look.refund).toMatchObject({ left: 100000, back: 0, rev: 1 });
    expect(await rows(one)).toMatchObject({ upgrades: 0, rates: 0 });

    // Another price than the one on screen saves nothing.
    await expect(upgrade(one, plus, 49900)).rejects.toThrow(
      /upgrade_price_changed/,
    );
    await expect(upgrade(one, plus, 150000)).rejects.toThrow(
      /upgrade_price_changed/,
    );
    expect(await rows(one)).toMatchObject({ upgrades: 0 });

    // The same press twice, and another window at the same moment.
    const key = randomUUID();
    const got = await Promise.all([
      upgrade(one, plus, 50000, { key }),
      upgrade(one, plus, 50000, { key }),
      upgrade(one, plus, 50000),
    ]);
    const statuses = got.map((r) => r.status);
    expect(statuses.filter((s) => s === 'changed').length).toBeGreaterThan(0);
    expect(await rows(one)).toMatchObject({ upgrades: 1, rates: 1 });
    expect(await upgrade(one, plus, 50000)).toEqual({ status: 'changed' });

    const e = await everywhere();
    same(e, 150000, 15000);
    expect(e.gross).toBe(150000);
    expect(e.each).toBe(15000);
    const line = read(await book(now), now, f.wsA.id).pays.find(
      (p) => p.why === 'upgrade',
    )!;
    expect(line).toMatchObject({
      client: one.id,
      minor: 50000,
      share: 5000,
      on: today,
      kept: true,
      ref: { sub: one.sid },
    });
    const ledger = await ask<{ rows: Raw[] }>(
      f.woA.client,
      'workspace_payments_ledger',
      { workspace_id: f.wsA.id },
    );
    expect(ledger.rows.find((r) => r.client_id === one.id)).toMatchObject({
      price_minor: '150000',
      upgrades: [{ amount_minor: '50000', refunded_minor: '0' }],
    });
  });

  it('refuses a refund without a reason, over what was paid, in another currency, or on numbers that are not true any more', async () => {
    const r = { rev: 2 };
    for (const more of [
      { reason: '' },
      { reason: ' a ' },
      { reason: 'x'.repeat(501) },
      { cur: 'USD' },
      { client: randomUUID() },
      { key: 'no' },
    ])
      expect(await refund(one, 40000, { ...r, ...more })).toEqual({
        status: 'invalid_input',
      });
    for (const minor of [0, -5])
      expect(await refund(one, minor, r)).toEqual({ status: 'invalid_input' });
    expect(await refund(one, 150001, r)).toEqual({
      status: 'too_much',
      left: 150000,
    });
    expect(await refund(one, 40000, { rev: 1 })).toEqual({ status: 'changed' });
    expect(await refund(one, 40000, { ...r, back: 1 })).toEqual({
      status: 'changed',
    });
    expect(await rows(one)).toMatchObject({ refunds: 0, closed: false });
  });

  it('takes a refund off once, from the right payment, with its reason', async () => {
    const key = randomUUID();
    // The same press twice and another window: 1,200 goes back once.
    const got = await Promise.all([
      refund(one, 120000, { rev: 2, key }),
      refund(one, 120000, { rev: 2, key }),
      refund(one, 120000, { rev: 2 }),
    ]);
    expect(got.map((r) => r.status).sort()).not.toEqual(['ok', 'ok', 'ok']);
    expect(await rows(one)).toMatchObject({
      refunds: 1,
      reasons: 1,
      // A part of the money: the plan goes on (owner's decision, 2026-12-27).
      closed: false,
    });
    // The same request again is the same refund; with another reason it is another request, and saves nothing.
    if (got[0]!.status === 'ok') {
      expect(await refund(one, 120000, { rev: 2, key })).toMatchObject({
        status: 'ok',
      });
      expect(
        await refund(one, 120000, { rev: 2, key, reason: 'Another story' }),
      ).toEqual({ status: 'key_conflict' });
      expect(await rows(one)).toMatchObject({ refunds: 1, reasons: 1 });
    }
    // The whole first payment, and 200 of the upgrade.
    const b = await book(now),
      v = read(b, now, f.wsA.id),
      back = v.refunds.filter((r) => r.client === one.id);
    expect(back.map((r) => r.minor).sort((p, q) => p - q)).toEqual([
      20000, 100000,
    ]);
    expect(new Set(back.map((r) => r.op)).size).toBe(1);
    expect(new Set(back.map((r) => r.said))).toEqual(
      new Set(['They moved abroad']),
    );
    same(await everywhere(), 30000, 3000);

    const look = await purchase(one);
    expect(look.refund).toMatchObject({ left: 30000, back: 120000 });
    // 300 of the 1,500 is left, and that is what an upgrade credits.
    expect(look.upgrade.why).not.toBe('closed');
    for (const o of look.upgrade.offers) expect(o.add).toBe(o.price - 30000);
    expect(await refund(one, 30001, { rev: 2, back: 120000 })).toMatchObject({
      status: 'too_much',
      left: 30000,
    });
    expect(
      await refund(one, 30000, {
        rev: 2,
        back: 120000,
        whole: true,
        reason: 'The rest',
      }),
    ).toMatchObject({ status: 'ok', on: today });
    same(await everywhere(), 0, 0);
    expect((await purchase(one)).refund).toMatchObject({
      left: 0,
      back: 150000,
    });
    await expect(
      db`update app_private.refund_reasons set reason='Another story'`,
    ).rejects.toThrow(/immutable_refund_reason/);
    await expect(db`delete from app_private.refund_reasons`).rejects.toThrow(
      /immutable_refund_reason/,
    );
  });

  it('says why a purchase cannot be upgraded', async () => {
    const top = await buy('900000');
    expect((await purchase(top)).upgrade).toMatchObject({
      why: 'none',
      offers: [],
    });
    expect(await upgrade(top, plus, 0)).toEqual({ status: 'changed' });
    expect(await rows(top)).toMatchObject({ upgrades: 0 });
  });

  it('gives an upgrade in dollars a rate of its own: the bank’s, or a typed one', async () => {
    const usd = await buy('10000', 'USD'),
      big = await sell('16000', 'USD'),
      before = await everywhere();
    expect(await upgrade(usd, big, 6000, { cur: 'USD' })).toMatchObject({
      status: 'ok',
    });
    // No rate yet, so no pounds yet, and it waits by name.
    expect((await everywhere()).page).toBe(before.page);
    const id = String(
      (
        await db`select id from public.subscription_upgrades where subscription_id=${usd.sid}`
      )[0]!.id,
    );
    const waits = await admin().rpc(
      'list_pending_package_reporting_fx_snapshots',
      { p_limit: 100 },
    );
    expect(
      (waits.data as { payment_event_id: string }[]).map(
        (q) => q.payment_event_id,
      ),
    ).toContain(id);
    const [d] =
      await db`select to_char(x, 'YYYY-MM-DD') as d from generate_series(${today}::date - 7, ${today}::date - 1, interval '1 day') x where extract(dow from x) not in (5,6) order by x desc limit 1`;
    const bank = {
      p_workspace_id: f.wsA.id,
      p_payment_event_id: id,
      p_status: 'ready',
      p_provider_key: 'CBE',
      p_rate: '50',
      p_publication_date: d!.d,
    };
    expect(
      (await admin().rpc('save_package_reporting_fx_snapshot', bank)).data,
    ).toMatchObject({ status: 'ready', exact_egp_minor: '300000' });
    const e = await everywhere();
    expect(e.page - before.page).toBe(300000);
    expect(
      new Set([e.page, e.report, e.source, e.owner, e.compare, e.year]),
    ).toEqual(new Set([e.page]));
    // A second answer from the bank changes nothing, and neither does anybody else.
    expect(
      (
        await admin().rpc('save_package_reporting_fx_snapshot', {
          ...bank,
          p_rate: '60',
        })
      ).data,
    ).toMatchObject({ rate: '50' });
    await expect(
      db`update app_private.upgrade_rates set rate=1 where upgrade_id=${id}`,
    ).rejects.toThrow(/immutable_reporting_snapshot/);
    // Its refund uses the same rate.
    expect(
      await refund(usd, 16000, { cur: 'USD', rev: 2, whole: true }),
    ).toMatchObject({
      status: 'ok',
    });
    const after = read(await book(now), now, f.wsA.id).refunds.filter(
      (r) => r.client === usd.id && r.minor === 6000,
    );
    expect(after[0]).toMatchObject({ egp: 300000 });
  });

  it('lets the owner type a missing rate for an upgrade, after the bank had its days', async () => {
    const sar = await buy('10000', 'SAR'),
      big = await sell('15000', 'SAR');
    await upgrade(sar, big, 5000, { cur: 'SAR' });
    const day = `${older}-10`;
    await db.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update public.subscription_upgrades set recorded_at=${`${day}T10:00:00Z`} where subscription_id=${sar.sid}`;
      await tx`update app_private.upgrade_rates r set transaction_at=${`${day}T10:00:00Z`} from public.subscription_upgrades u where u.id=r.upgrade_id and u.subscription_id=${sar.sid}`;
    });
    const seen = read(await book(older), older, f.wsA.id).waiting.find(
      (w) => w.cur === 'SAR' && w.day === day,
    )!;
    expect(seen).toMatchObject({ minor: 5000, bankMay: false });
    expect(
      await po('po_finance_rate', {
        p_currency: 'SAR',
        p_day: day,
        p_rate: '13.5',
      }),
    ).toEqual({ status: 'ok', payments: 1 });
    expect(
      read(await book(older), older, f.wsA.id).pays.find(
        (p) => p.client === sar.id,
      ),
    ).toMatchObject({ egp: 67500, typed: today });
  });

  it('finds a client whatever month they paid in', async () => {
    const [c] = await db`select name from public.clients where id=${one.id}`;
    const r = await po<{ found: Raw[] }>('po_finance_find', {
      p_term: String(c!.name).toUpperCase(),
    });
    expect(r.found.some((q) => q.name === c!.name && q.on === today)).toBe(
      true,
    );
    expect(await po('po_finance_find', { p_term: 'a' })).toEqual({
      status: 'invalid_input',
    });
  });

  it('answers nobody but the platform owner', async () => {
    const calls: [string, Raw][] = [
      ['po_finance_purchase', { p_subscription: one.sid }],
      ['po_finance_refund', { p_refund: { ws: f.wsA.id } }],
      ['po_finance_find', { p_term: 'client' }],
    ];
    for (const who of [
      anonClient(),
      f.trainerA.client,
      f.salesA.client,
      f.woA.client,
    ])
      for (const [name, args] of calls) {
        const r = await who.rpc(name, args);
        expect([name, r.error?.code, r.data]).toEqual([name, '42501', null]);
      }
    // A gym's owner and Sales may upgrade in their own gym (owner decisions 6 and 7; tests/integration/owner-money.test.ts), never in another.
    for (const [who, ws] of [
      [anonClient(), f.wsA.id],
      [f.trainerA.client, f.wsA.id],
      [f.salesA.client, f.wsB.id],
      [f.woA.client, f.wsB.id],
    ] as const) {
      const r = await who.rpc('po_finance_upgrade', {
        p_upgrade: { ws, add: '1' },
      });
      expect([r.error?.code, r.data]).toEqual(['42501', null]);
    }
    const open =
      await db`select p.proname, r from pg_proc p cross join unnest(array['anon','authenticated','service_role']) r
        where p.pronamespace='app_private'::regnamespace and has_function_privilege(r,p.oid,'execute')
          and p.proname in ('po_refund_state','p7_close_month','p7_close_due_months','p7_salaries_due','p7_salary_stage','guard_upgrade_rate','guard_refund_reason','seed_upgrade_rate')`;
    expect(open).toEqual([]);
    const seen =
      await db`select c.relname, r from pg_class c cross join unnest(array['anon','authenticated','service_role']) r
        where c.relnamespace='app_private'::regnamespace and c.relname in ('upgrade_rates','refund_reasons','income_events','income_rates') and has_table_privilege(r,c.oid,'select')`;
    expect(seen).toEqual([]);
  });
});

describe('the salary month', () => {
  it('is ready on its last day, final on the first and due on the second, whatever its length', async () => {
    for (const [month, days] of [
      ['2027-02', 28],
      ['2028-02', 29],
      ['2027-04', 30],
      ['2026-12', 31],
    ] as const) {
      const next = shiftMonth(month, 1),
        at = [
          [`${month}-01`, 'running'],
          [`${month}-${days - 1}`, 'running'],
          [`${month}-${days}`, 'review'],
          [`${next}-01`, 'final'],
          [`${next}-02`, 'due'],
          [`${shiftMonth(month, 5)}-15`, 'due'],
        ] as const;
      for (const [day, stage] of at) {
        const [r] =
          await db`select app_private.p7_salary_stage(${first(month)}, ${day}) as s`;
        expect([day, r!.s]).toEqual([day, stage]);
        // The page says the same. Priorities is the server's business, so there "due" is still "final".
        expect([day, stageOf(month, day)]).toEqual([
          day,
          stage === 'due' ? 'final' : stage,
        ]);
      }
    }
  });

  it('closes a points month with the salary it is paid with, by the calendar, and only once', async () => {
    const ws = randomUUID(),
      closed = async () =>
        (
          await db`select to_char(effective_month,'YYYY-MM') as m, finalized_by from public.p7_month_snapshots where workspace_id=${ws} order by 1`
        ).map((r) => ({ ...r }));
    try {
      await db`insert into public.workspaces(id,name,slug,created_by,created_at) values(${ws},'Calendar fixture',${`cal-${ws.slice(0, 8)}`},${f.po.userId},'2025-10-05T10:00:00Z')`;
      const run = (day: string) =>
        db`select app_private.p7_close_due_months(${day})`;
      // November's points go with December's salary: open through all of December.
      await run('2025-12-31');
      expect((await closed()).map((r) => r.m)).toEqual(['2025-10']);
      await run('2026-01-01');
      await run('2026-01-01');
      expect(await closed()).toEqual([
        { m: '2025-10', finalized_by: null },
        { m: '2025-11', finalized_by: null },
      ]);
    } finally {
      await db.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`delete from public.audit_events where workspace_id=${ws}`;
        await tx`delete from public.p7_month_snapshots where workspace_id=${ws}`;
        await tx`delete from public.workspaces where id=${ws}`;
      });
    }
    const [job] =
      await db`select schedule, command from cron.job where jobname='lifter-p7-salary-month'`;
    expect(job).toMatchObject({ schedule: '1 * * * *' });
  });

  const salary = (id: string, month: string, minor: number, rev = 0) =>
    po('po_finance_salaries', {
      p_month: first(month),
      p_people: [
        { id, minor, cur: 'EGP', market: 'Egypt', rev, key: randomUUID() },
      ],
    });
  const pay = (id: string, month: string, minor: number) =>
    po('po_finance_pay', {
      p_month: first(month),
      p_people: [{ id, minor, cur: 'EGP', key: randomUUID() }],
    });
  type Item = { event_key: string; href: string; quantity: number };
  const feed = async () =>
    (
      await db<
        Item[]
      >`select event_key, href, quantity from app_private.po_priority_source() where kind='payroll' order by 1`
    ).map((r) => ({ ...r }));
  const inside = async (month: string) =>
    (
      await po<{ items: { event_key: string; rows?: Raw[] }[] }>(
        'po_priority_details',
      )
    ).items.find((i) => i.event_key === `payroll:${first(month)}`)?.rows ?? [];

  it('brings every unpaid month to Priorities with a link to that month, and takes it away when it is paid', async () => {
    // A salary month becomes due on the 2nd of the following month; on day 1, `last` is still 'final'.
    const dueFirst = today.endsWith('-01') ? shiftMonth(older, -1) : older,
      dueSecond = today.endsWith('-01') ? older : last;
    const a = f.trainerA.userId,
      z = f.trainerB.userId,
      mine = async (month: string) =>
        (await inside(month))
          .filter((r) => [a, z].includes(String(r.employee_id)))
          .map((r) => [r.employee_id, r.amount_minor, r.blocked]);
    await salary(a, dueFirst, 500000);
    await salary(z, dueFirst, 400000);
    await salary(a, dueSecond, 500000);
    // This month is not over, so it is not there, however long it is unpaid.
    await salary(a, now, 500000);
    const list = await feed();
    for (const m of [dueFirst, dueSecond])
      expect(list).toContainEqual(
        expect.objectContaining({
          event_key: `payroll:${first(m)}`,
          href: `/payroll?month=${m}`,
        }),
      );
    expect(list.some((i) => i.event_key === `payroll:${first(now)}`)).toBe(
      false,
    );
    expect((await mine(dueFirst)).sort()).toEqual(
      [
        [a, '500000', null],
        [z, '400000', null],
      ].sort(),
    );
    // Somebody paid the month before and forgotten in this one is named, with the reason.
    expect(await mine(dueSecond)).toContainEqual([z, null, 'no_salary']);
    const n = list.find(
      (i) => i.event_key === `payroll:${first(dueFirst)}`,
    )!.quantity;
    await pay(a, dueFirst, 500000);
    expect(
      (await feed()).find((i) => i.event_key === `payroll:${first(dueFirst)}`)!
        .quantity,
    ).toBe(n - 1);
    await pay(z, dueFirst, 400000);
    expect(await mine(dueFirst)).toEqual([]);
  });

  it('shows people the reasons of their own extras and deductions, and nobody else’s', async () => {
    const a = f.trainerA.userId,
      s = f.salesA.userId,
      add = (id: string, cat: string, minor: number, why: string) =>
        po('p7_post_monetary_payroll_input', {
          p_employee_id: id,
          p_effective_month: first(last),
          p_category: cat,
          p_amount_minor: minor,
          p_currency: 'EGP',
          p_reason_ref: randomUUID(),
          p_supersedes_input_id: null,
          p_idempotency_key: randomUUID(),
          p_reason: why,
        });
    if (today.endsWith('-01')) await salary(a, last, 500000);
    await salary(s, last, 300000);
    await add(a, 'incentive', 20000, 'Covered for Hana');
    await add(a, 'deduction', 5000, 'Two late calls');
    await add(s, 'deduction', 7000, 'Phone bill');
    const own = (who: SupabaseClient, month = last) =>
      ask<{ adjustments: Raw[] }>(who, 'my_salary_adjustments', {
        p_month: first(month),
      });
    const said = [
      ['20000', 'Covered for Hana'],
      ['-5000', 'Two late calls'],
    ];
    const seen = (await own(f.trainerA.client)).adjustments;
    expect(seen.map((r) => [r.amount_minor, r.reason])).toEqual(said);
    // Only these five facts: nothing about points, and nothing that names anybody.
    expect(Object.keys(seen[0]!).sort()).toEqual([
      'amount_minor',
      'currency',
      'on',
      'reason',
    ]);
    expect((await own(f.salesA.client)).adjustments).toMatchObject([
      { amount_minor: '-7000', reason: 'Phone bill' },
    ]);
    expect((await own(f.trainerB.client)).adjustments).toEqual([]);
    expect((await own(f.trainerA.client, now)).adjustments).toEqual([]);
    // Paid or not, they stay.
    await pay(a, last, 515000);
    expect(
      (await own(f.trainerA.client)).adjustments.map((r) => [
        r.amount_minor,
        r.reason,
      ]),
    ).toEqual(said);
    for (const who of [anonClient(), f.woA.client, f.po.client]) {
      const r = await who.rpc('my_salary_adjustments', {
        p_month: first(last),
      });
      expect([r.error?.code, r.data]).toEqual(['42501', null]);
    }
  });

  it('offers the last salary and writes nothing by itself', async () => {
    const z = f.trainerB.userId,
      count = async () =>
        Number(
          (
            await db`select count(*)::int as n from public.p7_salary_revisions where employee_id=${z} and effective_month=${first(last)}`
          )[0]!.n,
        );
    const p = read(await book(last), last).salaries.rows.find(
      (r) => r.staff.id === z,
    )!;
    expect([p.pay.base, p.net, p.pay.paid]).toEqual([null, null, null]);
    expect(p.pay.last).toMatchObject({
      month: today.endsWith('-01') ? shiftMonth(older, -1) : older,
      minor: 400000,
    });
    expect(await count()).toBe(0);
    await salary(z, last, 420000);
    const q = read(await book(last), last).salaries.rows.find(
      (r) => r.staff.id === z,
    )!;
    expect([q.pay.base, q.pay.last]).toEqual([420000, null]);
  });
});
