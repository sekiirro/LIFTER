import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checked, createStaff, sql } from './harness';
import {
  call,
  registered,
  request,
} from './registration-approval-operations-fixture';
import {
  clientContext,
  pay,
  publish,
} from './registration-approval-payment-fixture';

/**
 * A client moves to a smaller package (owner's rules, 2026-12-27): at their next renewal, on a chosen day, or now. An agreement moves nothing. Inside a
 * paid term the change and its refund are written together, only when somebody says the money went back.
 */
const db = sql();
type Ctx = Awaited<ReturnType<typeof clientContext>>;
type Raw = Record<string, unknown>;
type Buy = { id: string; sid: string };
let f: Ctx, today: string;
const ask = async <T = Raw>(who: SupabaseClient, name: string, args: Raw) => {
  const r = await who.rpc(name, args);
  if (r.error) throw new Error(`${r.error.code} ${r.error.message}`);
  return r.data as T;
};
async function pack(
  minor: string,
  tier: number,
  days: number,
  currency = 'EGP',
) {
  const versionId = checked(
    await publish(f, f.p.id, {
      tier_rank: tier,
      price_minor: minor,
      currency,
      commission_rate_bp: 1000,
      duration_days: days,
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
  return { versionId, offer: offer!.id as string };
}
/** A client with a running plan, paid in these parts; only the first is paid. */
async function buy(...parts: number[]): Promise<Buy> {
  const { versionId } = await pack(
    String(parts.reduce((a, b) => a + b, 0)),
    2,
    90,
  );
  return bought(versionId, parts);
}
/** One person can issue 50 links a day, and this file needs more. */
let sellers: SupabaseClient[] = [],
  sold = 0;
async function bought(versionId: string, parts: number[]): Promise<Buy> {
  const own = { ...f, p: { ...f.p, versionId } } as Ctx,
    t = await registered(
      own,
      parts.map((minor, k) => ({
        seq: k + 1,
        amount_minor: String(minor),
        due_offset_days: k * 30,
      })),
      undefined,
      sellers[++sold % sellers.length],
    ),
    ok = await call(
      f.po.client,
      'approve',
      request(own, t, 'approve', { currency: 'EGP' }),
    );
  if (ok.status !== 'ok') throw new Error(`approve: ${ok.status}`);
  const b = { id: t.id, sid: ok.receipt!.subscription_id as string };
  await start(b);
  return b;
}
const start = (b: Buy) =>
  db`insert into public.subscription_activations(workspace_id,subscription_id,activated_at,delivery_event_id,activation_source)
    values(${f.wsA.id},${b.sid},clock_timestamp(),${randomUUID()},'po_override')`;

type State = {
  renewal_revision: number;
  renewal: { offer_id: string; amount_minor: string; planned?: boolean };
  planned: null | ({ id: string; offer_id: string; state: string } & Raw);
};
const state = async (b: Buy, who = f.po.client) =>
  (
    await ask<{ subscription: State }>(who, 'staff_subscription_state', {
      p_workspace_id: f.wsA.id,
      p_client_id: b.id,
    })
  ).subscription;
const plan = async (
  b: Buy,
  offer: string,
  price: number,
  more: Raw = {},
  who = f.po.client,
) =>
  ask(who, 'po_plan_downgrade', {
    p_plan: {
      ws: f.wsA.id,
      client: b.id,
      sub: b.sid,
      when: 'renewal',
      offer,
      price: String(price),
      cur: 'EGP',
      rev: String((await state(b)).renewal_revision),
      key: randomUUID(),
      ...more,
    },
  });
const renew = async (b: Buy, offer: string, who = f.po.client) =>
  ask<{ status: string; receipt: { price_minor: string } }>(
    who,
    'record_renewal',
    {
      request: {
        workspace_id: f.wsA.id,
        client_id: b.id,
        predecessor_subscription_id: b.sid,
        package_offer_id: offer,
        request_key: randomUUID(),
        expected_revision: (await state(b)).renewal_revision,
        renewal_confirmed: true,
        installments: null,
        payment_received: true,
      },
    },
  );
/** Everything about money, dates, access and points. An intention must leave all of it as it is. */
const all = async (b: Buy) =>
  JSON.stringify([
    await db`select * from public.subscriptions where id=${b.sid}`,
    await db`select * from public.subscription_installments where subscription_id=${b.sid} order by id`,
    await db`select * from public.payment_events where subscription_id=${b.sid} order by id`,
    await db`select * from public.subscription_renewals where subscription_id=${b.sid} order by id`,
    await db`select * from public.subscription_upgrades where subscription_id=${b.sid} order by id`,
    await db`select * from public.refund_operations where subscription_id=${b.sid} order by id`,
    await db`select count(*)::int as n from public.p7_adjustment_entries where workspace_id=${f.wsA.id}`,
    await db`select app_private.f13_project_entitlement(${f.wsA.id},${b.sid},${today}::date) as e`,
    await db`select deactivated_at from public.clients where id=${b.id}`,
  ]);
const kept = async (b: Buy) =>
  (
    await db`select closed_as, closed_by is not null as by from app_private.subscription_downgrades where subscription_id=${b.sid} order by created_at`
  ).map((r) => r.closed_as as string | null);

let big: Awaited<ReturnType<typeof pack>>,
  small: typeof big,
  tiny: typeof big,
  /** The same 90 days, one level lower. */ low: typeof big;
beforeAll(async () => {
  f = await clientContext();
  sellers = [
    f.po.client,
    (await createStaff('platform_owner', 'smaller-links')).client,
  ];
  const [d] =
    await db`select to_char(now() at time zone 'Africa/Cairo','YYYY-MM-DD') as d`;
  today = String(d!.d);
  // One level and one length are one package. Everybody buys level 2 for 90 days here.
  low = await pack('75000', 1, 90);
  small = await pack('75000', 1, 60);
  tiny = await pack('40000', 1, 30);
  big = await pack('140000', 2, 90);
}, 60_000);
afterAll(() => db.end());

describe('at the next renewal', () => {
  it('is kept without moving money, dates, access or points, and the renewal starts from it', async () => {
    const b = await buy(140000),
      before = await all(b),
      key = randomUUID(),
      rev = String((await state(b)).renewal_revision),
      twice = await Promise.all([
        plan(b, small.offer, 75000, { key, rev }),
        plan(b, small.offer, 75000, { key, rev }),
      ]);
    expect(twice.map((r) => r.status)).toEqual(['ok', 'ok']);
    expect(twice[0]!.id).toBe(twice[1]!.id);
    expect(await all(b)).toBe(before);
    expect(await kept(b)).toEqual([null]);
    expect(await plan(b, tiny.offer, 40000, { key, rev })).toEqual({
      status: 'key_conflict',
    });
    // Whoever records it starts from the smaller package, a trainer too.
    for (const who of [f.po.client, f.woA.client, f.trainerA.client])
      expect(await state(b, who)).toMatchObject({
        renewal: {
          offer_id: small.offer,
          amount_minor: '75000',
          planned: true,
        },
        planned: { state: 'ready' },
      });
    expect(
      (await renew(b, small.offer, f.trainerA.client)).receipt,
    ).toMatchObject({ price_minor: '75000' });
    expect(await kept(b)).toEqual(['renewed']);
    expect((await state(b)).planned).toBeNull();
    // The payment before it is untouched, and nothing went back.
    const paid =
      await db`select amount_minor::int as n from public.payment_events where subscription_id=${b.sid} order by recorded_at`;
    expect(paid.map((r) => r.n)).toEqual([140000, 75000]);
  });

  it('can be changed, cancelled twice, and gives way to another renewal or an upgrade', async () => {
    const b = await buy(140000);
    await plan(b, small.offer, 75000);
    const second = await plan(b, tiny.offer, 40000);
    expect(await kept(b)).toEqual(['replaced', null]);
    const cancel = () =>
      ask(f.po.client, 'po_cancel_downgrade', {
        p_workspace_id: f.wsA.id,
        p_id: second.id,
      });
    expect(await Promise.all([cancel(), cancel()])).toEqual([
      { status: 'ok' },
      { status: 'ok' },
    ]);
    expect((await state(b)).renewal.planned).toBeUndefined();
    const third = await plan(b, small.offer, 75000);
    // The renewal can be on anything on sale. The intention is over all the same.
    expect((await renew(b, big.offer)).status).toBe('ok');
    expect(await kept(b)).toEqual(['replaced', 'cancelled', 'renewed_other']);
    expect(
      await ask(f.po.client, 'po_cancel_downgrade', {
        p_workspace_id: f.wsA.id,
        p_id: third.id,
      }),
    ).toEqual({ status: 'changed' });
    const c = await buy(140000),
      top = await pack('200000', 3, 90);
    await plan(c, small.offer, 75000);
    expect(
      await ask(f.po.client, 'po_finance_upgrade', {
        p_upgrade: {
          ws: f.wsA.id,
          client: c.id,
          sub: c.sid,
          offer: top.offer,
          add: '60000',
          cur: 'EGP',
          rev: '0',
          key: randomUUID(),
        },
      }),
    ).toMatchObject({ status: 'ok' });
    expect(await kept(c)).toEqual(['upgraded']);
  });

  it('is looked at again every time: the price, and whether it is on sale', async () => {
    const b = await buy(140000),
      own = await pack('90000', 1, 45),
      again = (minor: string) => pack(minor, 1, 45);
    await plan(b, own.offer, 90000);
    await again('80000');
    expect((await state(b)).planned!.state).toBe('price');
    expect((await state(b)).renewal).toMatchObject({
      offer_id: own.offer,
      amount_minor: '80000',
      planned: true,
    });
    // The page still showed the old price.
    expect(await plan(b, own.offer, 90000)).toEqual({ status: 'changed' });
    await again('140000');
    // It is the lower level still, whatever it costs now.
    expect((await state(b)).planned!.state).toBe('price');
    await again('80000');
    checked(
      await f.po.client.rpc('set_package_offer_available', {
        workspace_id: f.wsA.id,
        offer_id: own.offer,
        available: false,
      }),
    );
    expect((await state(b)).planned!.state).toBe('gone');
    expect((await state(b)).renewal.planned).toBeUndefined();
    expect((await renew(b, own.offer)).status).toBe('stale_state');
  });

  it('is only for a smaller package in the same currency, on a plan that runs or is paused', async () => {
    const b = await buy(140000),
      dollar = await pack('5000', 1, 30 + 45, 'USD');
    expect(await plan(b, big.offer, 140000)).toEqual({ status: 'not_lower' });
    // Cheaper is not smaller: a higher level on offer for less. The same level for fewer days is a shorter package, and may wait for the renewal.
    const bargain = await pack('60000', 3, 90),
      shorter = await pack('60000', 2, 30);
    expect(await plan(b, bargain.offer, 60000)).toEqual({
      status: 'not_lower',
    });
    expect(await plan(b, shorter.offer, 60000)).toMatchObject({
      status: 'ok',
    });
    expect((await state(b)).planned).toMatchObject({ kind: 'shorter' });
    expect(await plan(b, dollar.offer, 5000, { cur: 'USD' })).toEqual({
      status: 'not_lower',
    });
    expect(await plan(b, small.offer, 75000, { rev: '5' })).toEqual({
      status: 'changed',
    });
    // Paused: nothing about the freeze changes, and the renewal itself waits for it as before.
    await ask(f.po.client, 'subscription_freeze_operation', {
      request: {
        action: 'apply',
        workspace_id: f.wsA.id,
        client_id: b.id,
        subscription_id: b.sid,
        request_key: randomUUID(),
        expected_revision: 0,
        duration_days: 10,
      },
    });
    const before = await all(b);
    expect(await plan(b, small.offer, 75000)).toMatchObject({ status: 'ok' });
    expect(await all(b)).toBe(before);
    expect((await renew(b, small.offer)).status).toBe('stale_state');

    const set = async (days: number) => {
        const c = await buy(140000);
        await db.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`update public.subscription_activations set activated_at = now() - ${days} * interval '1 day' where subscription_id = ${c.sid}`;
        });
        return c;
      },
      over = await set(100),
      asleep = await buy(140000);
    expect(await plan(over, small.offer, 75000)).toEqual({ status: 'expired' });
    await db.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from public.subscription_activations where subscription_id = ${asleep.sid}`;
    });
    expect(await plan(asleep, small.offer, 75000)).toEqual({ status: 'waits' });
    // A part of the money back changes nothing here; all of it ends the plan.
    const back = await buy(140000),
      give = (minor: number, whole: boolean, given: number) =>
        ask(f.po.client, 'po_finance_refund', {
          p_refund: {
            ws: f.wsA.id,
            client: back.id,
            sub: back.sid,
            minor,
            cur: 'EGP',
            whole,
            about: 'other',
            reason: 'Agreed with them',
            rev: 1,
            back: given,
            key: randomUUID(),
          },
        });
    await give(10000, false, 0);
    expect(await plan(back, small.offer, 75000)).toMatchObject({
      status: 'ok',
    });
    await give(130000, true, 10000);
    expect(await plan(back, small.offer, 75000)).toEqual({ status: 'closed' });
  });
});

/* ---- inside a paid term ---- */
type Quote = {
  offer: string;
  kind: string;
  why: string | null;
  used: number;
  left: number;
  suggested: number | null;
};
type Quotes = {
  why: string | null;
  paid: number;
  share: number;
  offers: Quote[];
};
const quotes = async (b: Buy, on: string | null = null, who = f.po.client) =>
  ask<Quotes>(who, 'po_smaller_packages', {
    p_workspace_id: f.wsA.id,
    p_client_id: b.id,
    p_subscription_id: b.sid,
    p_on: on,
  });
const quote = async (b: Buy, on: string | null = null, offer = low.offer) =>
  (await quotes(b, on)).offers.find((o) => o.offer === offer)!;
const plus = (days: number) =>
  new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
const move = (b: Buy, more: Raw = {}, who = f.po.client) =>
  ask(who, 'po_move_to_smaller', {
    p_move: {
      ws: f.wsA.id,
      client: b.id,
      sub: b.sid,
      offer: low.offer,
      plan: null,
      on: today,
      price: '75000',
      cur: 'EGP',
      suggested: '36111',
      minor: '36111',
      reason: null,
      returned: true,
      key: randomUUID(),
      ...more,
    },
  });
const quietly = (run: (tx: typeof db) => Promise<unknown>) =>
  db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await run(tx as unknown as typeof db);
  });
/** Their term began so many whole days ago. */
const begun = async (days: number, ...parts: number[]) => {
  const b = await buy(...parts);
  await quietly(
    (tx) =>
      tx`update public.subscription_activations set activated_at = ((${today}::date - ${days}::integer) + time '10:00') at time zone 'Africa/Cairo' where subscription_id = ${b.sid}`,
  );
  return b;
};
const until = async (b: Buy) =>
  (
    await db`select app_private.f13_project_entitlement(${f.wsA.id},${b.sid},${today}::date) as e`
  )[0]!.e as { status: string; effective_end_exclusive: string };
const refunds = async (b: Buy) =>
  (
    await db`select r.amount_minor::int as minor, sum(a.commission_minor)::int as share, q.kind, q.reason from public.refund_operations r
      join public.refund_allocation_events a on a.refund_operation_id = r.id join app_private.refund_reasons q on q.refund_operation_id = r.id
      where r.subscription_id = ${b.sid} group by r.id, q.kind, q.reason order by r.recorded_at`
  ).map((r) => ({ ...r }));
const points = async () =>
  (
    await db`select count(*)::int as n from public.p7_adjustment_entries where workspace_id = ${f.wsA.id}`
  )[0]!.n as number;
const freeze = (b: Buy, days: number, rev = 0) =>
  ask(f.po.client, 'subscription_freeze_operation', {
    request: {
      action: 'apply',
      workspace_id: f.wsA.id,
      client_id: b.id,
      subscription_id: b.sid,
      request_key: randomUUID(),
      expected_revision: rev,
      duration_days: days,
    },
  });

describe('now', () => {
  it("is the owner's example: 1,400 to 750 after 40 of 90 days gives 361.11 back, once, and the last day stays", async () => {
    const b = await begun(40, 140000),
      end = await until(b),
      before = await points();
    expect(await quote(b)).toMatchObject({
      kind: 'lower',
      why: null,
      used: 40,
      left: 50,
      suggested: 36111,
    });
    // Not from an assumption, an old number or another day.
    expect(await move(b, { returned: false })).toEqual({
      status: 'not_returned',
    });
    expect(await move(b, { returned: 'true' })).toEqual({
      status: 'not_returned',
    });
    expect(await move(b, { suggested: '36000', minor: '36000' })).toEqual({
      status: 'changed',
    });
    expect(await move(b, { on: plus(1) })).toEqual({ status: 'changed' });
    expect(await refunds(b)).toEqual([]);
    const key = randomUUID(),
      twice = await Promise.all([move(b, { key }), move(b, { key })]);
    expect(twice.map((r) => r.status)).toEqual(['ok', 'ok']);
    expect(twice[0]!.id).toBe(twice[1]!.id);
    expect(await move(b, { key, minor: '100', reason: 'Another one' })).toEqual(
      { status: 'key_conflict' },
    );
    // LIFTER had 10% of it: 36.11 of the 140 goes with the money.
    expect(await refunds(b)).toEqual([
      { minor: 36111, share: -3611, kind: 'smaller', reason: null },
    ]);
    expect(await until(b)).toEqual(end);
    expect(await points()).toBe(before);
    const [c] =
      await db`select deactivated_at from public.clients where id = ${b.id}`;
    expect(c!.deactivated_at).toBeNull();
    // Everybody who asks what they are on is told the smaller one, and the next renewal starts from it.
    expect((await state(b)).renewal).toMatchObject({
      offer_id: low.offer,
      amount_minor: '75000',
    });
    const [on] =
      await db`select v.offer_id, app_private.subscription_last_version(${f.wsA.id},${b.sid}) = v.id as last from public.package_versions v where v.id = app_private.subscription_current_version(${f.wsA.id},${b.sid},${today}::date)`;
    expect(on).toEqual({ offer_id: low.offer, last: true });
    const [people] =
      await db`select version_id from app_private.po_package_people(${f.wsA.id}) where id = ${b.id}`;
    expect(people!.version_id).toBe(low.versionId);
    // Money went back from this term, so there is no second time in it. The renewal is always open.
    expect((await quotes(b)).why).toBe('back');
    expect(await move(b)).toEqual({ status: 'blocked', why: 'back' });
    expect(await plan(b, tiny.offer, 40000)).toMatchObject({ status: 'ok' });
  });

  it('leaves the point of whoever sold the plan alone, which any other refund takes back', async () => {
    const { versionId } = await pack('140000', 2, 90),
      own = { ...f, p: { ...f.p, versionId } } as Ctx,
      t = await registered(own, null, undefined, f.salesA.client),
      ok = await call(
        f.po.client,
        'approve',
        request(own, t, 'approve', {
          currency: 'EGP',
          expected_amount_minor: '140000',
        }),
      );
    expect(ok.status).toBe('ok');
    const b = { id: t.id, sid: ok.receipt!.subscription_id as string };
    await start(b);
    await quietly(
      (tx) =>
        tx`update public.subscription_activations set activated_at = ((${today}::date - 40) + time '10:00') at time zone 'Africa/Cairo' where subscription_id = ${b.sid}`,
    );
    const [sold] =
      await db`select count(*)::int as n from public.sales_productivity_units where client_id = ${b.id}`;
    expect(sold!.n).toBe(1);
    const before = await points();
    expect(await move(b)).toMatchObject({ status: 'ok' });
    expect(await points()).toBe(before);
    const [asked] =
      await db`select count(*)::int as n from public.p7_refund_fault_reviews where client_id = ${b.id}`;
    expect(asked!.n).toBe(0);
  });

  it('takes another amount only with a reason, zero included, and never all of it', async () => {
    const b = await begun(40, 140000);
    expect(await move(b, { minor: '0' })).toEqual({ status: 'reason' });
    expect(await move(b, { minor: '0', reason: '  ' })).toEqual({
      status: 'reason',
    });
    expect(await move(b, { minor: '140000', reason: 'All of it' })).toEqual({
      status: 'too_much',
    });
    const before = JSON.parse(await all(b)) as unknown[][];
    // Nothing goes back, so there is nothing to have returned.
    expect(
      await move(b, {
        minor: '0',
        returned: false,
        reason: 'They asked for nothing',
      }),
    ).toMatchObject({ status: 'ok', minor: 0 });
    expect(JSON.parse(await all(b))).toEqual(before);
    const [row] =
      await db`select suggested_minor::int as s, refunded_minor::int as r, reason from public.subscription_package_changes where subscription_id = ${b.sid}`;
    expect(row).toEqual({ s: 36111, r: 0, reason: 'They asked for nothing' });
    // An upgrade later starts from the smaller one, and all they paid counts.
    const top = await pack('200000', 3, 90);
    expect(
      await ask(f.po.client, 'po_finance_upgrade', {
        p_upgrade: {
          ws: f.wsA.id,
          client: b.id,
          sub: b.sid,
          offer: top.offer,
          add: '60000',
          cur: 'EGP',
          rev: '0',
          key: randomUUID(),
        },
      }),
    ).toMatchObject({ status: 'ok' });
    const more = await begun(40, 140000);
    await move(more, { minor: '50000', reason: 'Agreed on more' });
    expect(await refunds(more)).toEqual([
      { minor: 50000, share: -5000, kind: 'smaller', reason: 'Agreed on more' },
    ]);
  });

  it('counts usable days only: frozen ones are in neither number', async () => {
    const b = await begun(40, 140000);
    await freeze(b, 10);
    expect(await quote(b)).toMatchObject({ used: 40, left: 50 });
    // Five days into the freeze nothing more was used. Two days after it, two were.
    expect(await quote(b, plus(5))).toMatchObject({ used: 40, left: 50 });
    expect(await quote(b, plus(12))).toMatchObject({
      used: 42,
      left: 48,
      suggested: 34667,
    });
    const end = await until(b);
    expect(await move(b)).toMatchObject({ status: 'ok' });
    expect(await until(b)).toEqual(end);
  });

  it('leaves out a freeze that is over, one before the day and one after it', async () => {
    // Ten days frozen and over: 50 calendar days are 40 usable ones.
    const b = await begun(50, 140000);
    await quietly(
      (tx) =>
        tx`insert into public.subscription_freezes(workspace_id, subscription_id, applied_on, duration_days, applied_by, recorded_at) values (${f.wsA.id}, ${b.sid}, ${today}::date - 30, 10, ${f.po.userId}, now())`,
    );
    expect(await quote(b)).toMatchObject({
      used: 40,
      left: 50,
      suggested: 36111,
    });
    // One that starts today is wholly after a change made today, and wholly before one in three weeks.
    const c = await begun(40, 140000);
    await freeze(c, 7);
    expect(await quote(c)).toMatchObject({ used: 40, left: 50 });
    expect(await quote(c, plus(21))).toMatchObject({ used: 54, left: 36 });
  });

  it('gives back from the term they are in, also a renewed one', async () => {
    const b = await begun(100, 140000);
    expect((await renew(b, big.offer)).status).toBe('ok');
    expect(await quote(b)).toMatchObject({
      used: 0,
      left: 90,
      suggested: 65000,
    });
    expect(await move(b, { suggested: '65000', minor: '65000' })).toMatchObject(
      { status: 'ok' },
    );
    const from =
      await db`select i.renewal_id is not null as renewed, a.amount_minor::int as minor from public.refund_allocation_events a join public.subscription_installments i on i.id = a.obligation_id where a.subscription_id = ${b.sid}`;
    expect(from.map((r) => ({ ...r }))).toEqual([
      { renewed: true, minor: -65000 },
    ]);
    expect((await until(b)).status).toBe('active');
  });

  it('is stopped by what has no rule, and the next renewal is still open', async () => {
    const stopped = async (b: Buy, why: string, offer = low.offer) => {
      expect((await quote(b, null, offer)).why).toBe(why);
      expect(await move(b, { offer })).toMatchObject({
        status: 'blocked',
        why,
      });
      expect(
        await plan(b, low.offer, 75000, {
          when: 'date',
          on: plus(5),
          suggested: '36111',
          minor: '36111',
        }),
      ).toMatchObject({ status: offer === low.offer ? 'blocked' : 'changed' });
      expect(await plan(b, low.offer, 75000)).toMatchObject({ status: 'ok' });
    };
    await stopped(await begun(40, 70000, 70000), 'unpaid');
    const ahead = await begun(40, 140000);
    await renew(ahead, big.offer);
    await stopped(ahead, 'ahead');
    const back = await begun(40, 140000);
    await ask(f.po.client, 'po_finance_refund', {
      p_refund: {
        ws: f.wsA.id,
        client: back.id,
        sub: back.sid,
        minor: 10000,
        cur: 'EGP',
        whole: false,
        about: 'other',
        reason: 'Agreed with them',
        rev: 1,
        back: 0,
        key: randomUUID(),
      },
    });
    await stopped(back, 'back');
    const hand = await begun(40, 140000);
    await quietly(
      (tx) =>
        tx`insert into public.subscription_manual_date_adjustments select (jsonb_populate_record(null::public.subscription_manual_date_adjustments, jsonb_build_object('id', gen_random_uuid(), 'workspace_id', ${f.wsA.id}::uuid, 'client_id', ${hand.id}::uuid, 'subscription_id', ${hand.sid}::uuid, 'new_service_start_date', ${today}::date - 40, 'new_service_end_exclusive', ${today}::date + 50, 'recorded_at', now(), 'request_key', gen_random_uuid(), 'actor_user_id', ${f.po.userId}::uuid))).*`,
    );
    await stopped(hand, 'dates');
    // Another length has another price for a day.
    const b = await begun(40, 140000);
    expect((await quote(b, null, small.offer)).why).toBe('length');
    expect(
      await move(b, { offer: small.offer, suggested: '0', minor: '0' }),
    ).toEqual({ status: 'blocked', why: 'length' });
  });

  it('loses cleanly against a renewal or a refund at the same moment', async () => {
    const b = await begun(40, 140000),
      [a, r] = await Promise.all([move(b), renew(b, big.offer)]);
    expect(r.status).toBe('ok');
    if (a.status !== 'ok')
      expect(a).toEqual({ status: 'blocked', why: 'ahead' });
    // Two operators with the same window open.
    const other = await createStaff('platform_owner', 'smaller-second'),
      c = await begun(40, 140000),
      got = await Promise.all([move(c), move(c, {}, other.client)]);
    expect(got.map((x) => x.status).sort()).toEqual(['blocked', 'ok']);
    expect(await refunds(c)).toHaveLength(1);
  });
});

describe('on a chosen day', () => {
  const agree = (b: Buy, on: string, more: Raw = {}) =>
    plan(b, low.offer, 75000, { when: 'date', on, ...more });
  it('changes nothing until the day has come and somebody says the money went back', async () => {
    const b = await begun(40, 140000),
      before = await all(b);
    // Day 50 of 90.
    expect(
      await agree(b, plus(10), { suggested: '28889', minor: '28889' }),
    ).toMatchObject({ status: 'ok' });
    expect(await all(b)).toBe(before);
    const open = (await state(b)).planned!;
    expect(open).toMatchObject({
      when: 'date',
      state: 'ready',
      on: plus(10),
      suggested: '28889',
    });
    // It is no renewal, and nobody else is told what goes back.
    expect((await state(b)).renewal.planned).toBeUndefined();
    expect((await state(b, f.trainerA.client)).planned).not.toHaveProperty(
      'suggested',
    );
    const go = (more: Raw = {}) =>
      move(b, {
        plan: open.id,
        on: plus(10),
        suggested: '28889',
        minor: '28889',
        ...more,
      });
    expect(await go()).toEqual({ status: 'early' });
    // The day comes; two days later somebody looks.
    await quietly(
      (tx) =>
        tx`update app_private.subscription_downgrades set on_date = ${plus(-2)}::date where id = ${open.id}`,
    );
    expect((await state(b)).planned).toMatchObject({
      state: 'due',
      used: 38,
      left: 52,
      suggested: '37556',
    });
    expect(await all(b)).toBe(before);
    const feed = await ask<{ items: Raw[] }>(
      f.po.client,
      'po_priority_details',
      {},
    );
    const mine = feed.items.find((x) => x.event_key === `smaller:${f.wsA.id}`)!;
    expect(mine.rows).toContainEqual(
      expect.objectContaining({ client_id: b.id, on: plus(-2) }),
    );
    // The number agreed on belonged to another day.
    expect(await go({ on: plus(-2) })).toEqual({ status: 'changed' });
    expect(
      await go({
        on: plus(-2),
        suggested: '37556',
        minor: '28889',
        reason: 'As agreed before',
      }),
    ).toMatchObject({ status: 'ok', on: plus(-2) });
    expect(await kept(b)).toEqual(['done']);
    expect(await refunds(b)).toMatchObject([{ minor: 28889 }]);
    const [day] =
      await db`select r.effective_on::text as back, g.effective_on::text as from from public.refund_operations r join public.subscription_package_changes g on g.refund_operation_id = r.id where r.subscription_id = ${b.sid}`;
    expect(day).toEqual({ back: today, from: plus(-2) });
  });

  it('is a day inside the term, keeps another amount with its reason, and can be changed or cancelled', async () => {
    const b = await begun(40, 140000);
    for (const on of [today, plus(50), plus(-1)])
      expect(await agree(b, on, { suggested: '0', minor: '0' })).toMatchObject({
        status: 'blocked',
        why: 'day',
      });
    expect(
      await agree(b, plus(10), { suggested: '28889', minor: '0' }),
    ).toEqual({ status: 'reason' });
    await agree(b, plus(10), {
      suggested: '28889',
      minor: '0',
      reason: 'Nothing, they said',
    });
    expect((await state(b)).planned).toMatchObject({
      minor: '0',
      reason: 'Nothing, they said',
    });
    // A freeze in between moves the numbers, and the page is told.
    await freeze(b, 20);
    expect((await state(b)).planned).toMatchObject({
      suggested: '36111',
      agreed_suggested: '28889',
      left: 50,
    });
    expect(await plan(b, small.offer, 75000)).toMatchObject({ status: 'ok' });
    expect(await kept(b)).toEqual(['replaced', null]);
    const open = (await state(b)).planned!;
    expect(
      await ask(f.po.client, 'po_cancel_downgrade', {
        p_workspace_id: f.wsA.id,
        p_id: open.id,
      }),
    ).toEqual({ status: 'ok' });
    expect((await state(b)).planned).toBeNull();
  });

  it('cannot be confirmed any more once something came in the way, and nothing is written', async () => {
    const b = await begun(40, 140000);
    await agree(b, plus(10), { suggested: '28889', minor: '28889' });
    const open = (await state(b)).planned!;
    await ask(f.po.client, 'po_finance_refund', {
      p_refund: {
        ws: f.wsA.id,
        client: b.id,
        sub: b.sid,
        minor: 5000,
        cur: 'EGP',
        whole: false,
        about: 'other',
        reason: 'Agreed with them',
        rev: 1,
        back: 0,
        key: randomUUID(),
      },
    });
    await quietly(
      (tx) =>
        tx`update app_private.subscription_downgrades set on_date = ${today}::date where id = ${open.id}`,
    );
    expect((await state(b)).planned).toMatchObject({
      state: 'blocked',
      why: 'back',
    });
    const before = await all(b);
    expect(
      await move(b, { plan: open.id, suggested: '36111', minor: '36111' }),
    ).toEqual({ status: 'blocked', why: 'back' });
    expect(await all(b)).toBe(before);
    expect(await kept(b)).toEqual([null]);
  });

  it('says what stands in the way since, and gives way to a renewal', async () => {
    const b = await begun(40, 140000);
    await agree(b, plus(10), { suggested: '28889', minor: '28889' });
    const open = (await state(b)).planned!;
    checked(
      await f.po.client.rpc('set_package_offer_available', {
        workspace_id: f.wsA.id,
        offer_id: low.offer,
        available: false,
      }),
    );
    expect((await state(b)).planned).toMatchObject({
      state: 'blocked',
      why: 'gone',
    });
    checked(
      await f.po.client.rpc('set_package_offer_available', {
        workspace_id: f.wsA.id,
        offer_id: low.offer,
        available: true,
      }),
    );
    expect((await renew(b, big.offer)).status).toBe('ok');
    expect(await kept(b)).toEqual(['renewed_other']);
    expect(await move(b, { plan: open.id, on: plus(10) })).toEqual({
      status: 'changed',
    });
  });
});

/** What Payments shows about a plan, and the way up at the price it shows. */
type Shown = {
  refund: { left: number; back: number; rev: number };
  upgrade: {
    why?: string;
    rev: number;
    back?: number;
    offers: {
      id: string;
      price: number;
      add: number;
      share: number;
      until: string;
    }[];
  };
};
const shown = (b: Buy) =>
  ask<Shown>(f.po.client, 'po_finance_purchase', { p_subscription: b.sid });
const upTo = async (b: Buy, offer: string) =>
  (await shown(b)).upgrade.offers.find((o) => o.id === offer);
const rise = async (b: Buy, offer: string, add: number) =>
  ask(f.po.client, 'po_finance_upgrade', {
    p_upgrade: {
      ws: f.wsA.id,
      client: b.id,
      sub: b.sid,
      offer,
      add: String(add),
      cur: 'EGP',
      rev: String((await shown(b)).upgrade.rev),
      key: randomUUID(),
    },
  });
const outcome = (r: Promise<Raw>) =>
  r.then(
    (v) => v.status,
    (e: Error) => e.message,
  );
const credited = async (b: Buy) =>
  (
    await db`select credit_minor::int as credit, additional_payment_minor::int as add, commission_minor::int as share
      from public.subscription_upgrades where subscription_id = ${b.sid} order by expected_revision desc limit 1`
  ).map((r) => ({ ...r }))[0];
/** Bought at one level, over since ten days, and renewed today at the higher one. */
const renewed = async (first: 'big' | 'low') => {
  const b =
    first === 'big' ? await buy(140000) : await bought(low.versionId, [75000]);
  await long(b, 100);
  expect((await renew(b, big.offer)).status).toBe('ok');
  return b;
};
const long = (b: Buy, days: number) =>
  quietly(
    (tx) =>
      tx`update public.subscription_activations set activated_at = ((${today}::date - ${days}::integer) + time '10:00') at time zone 'Africa/Cairo' where subscription_id = ${b.sid}`,
  );
/** Everything recorded so far happened so many days earlier. */
const earlier = (b: Buy, days: number) =>
  quietly(async (tx) => {
    const by = `${days} days`;
    await tx`update public.subscription_activations set activated_at = activated_at - ${by}::interval where subscription_id = ${b.sid}`;
    await tx`update public.subscription_renewals set recorded_at = recorded_at - ${by}::interval, recording_date = recording_date - ${days}::integer,
      service_start_date = service_start_date - ${days}::integer, service_end_exclusive = service_end_exclusive - ${days}::integer where subscription_id = ${b.sid}`;
    await tx`update public.subscription_package_changes set recorded_at = recorded_at - ${by}::interval, effective_on = effective_on - ${days}::integer where subscription_id = ${b.sid}`;
  });
const back650 = { suggested: '65000', minor: '65000' };

describe('the way back up', () => {
  it('opens in Payments when it costs nothing, because nothing went back (R44)', async () => {
    const b = await begun(40, 140000);
    await move(b, { minor: '0', returned: false, reason: 'They asked for it' });
    expect(await upTo(b, big.offer)).toMatchObject({
      price: 140000,
      add: 0,
      share: 0,
    });
    expect((await shown(b)).refund).toMatchObject({ left: 140000, back: 0 });
    expect(await rise(b, big.offer, 0)).toMatchObject({ status: 'ok' });
    expect(await credited(b)).toEqual({ credit: 140000, add: 0, share: 0 });
  });

  it.each(['big', 'low'] as const)(
    'costs what went back in a renewed term, first bought at the %s one (R45)',
    async (first) => {
      const b = await renewed(first),
        original = first === 'big' ? 140000 : 75000;
      expect(await move(b, back650)).toMatchObject({ status: 'ok' });
      // It came out of the renewal. The first purchase is whole, and all of it can still go back.
      const p = await shown(b);
      expect(p.refund).toMatchObject({ left: original, back: 0 });
      expect(p.upgrade.back).toBe(65000);
      expect(await upTo(b, big.offer)).toMatchObject({
        add: 65000,
        share: 6500,
      });
      await expect(rise(b, big.offer, 0)).rejects.toThrow(
        /upgrade_price_changed/,
      );
      expect(await rise(b, big.offer, 65000)).toMatchObject({ status: 'ok' });
      expect(await credited(b)).toEqual({
        credit: 75000,
        add: 65000,
        share: 6500,
      });
      // The refund that ends it all gives back the first purchase and the way up, not the renewal (FR-042).
      expect((await shown(b)).refund.left).toBe(original + 65000);
    },
  );

  it('counts the first payment alone when nothing went back in the renewed term (FR-038)', async () => {
    for (const [first, add] of [
      ['big', 0],
      ['low', 65000],
    ] as const) {
      const b = await renewed(first);
      await move(b, {
        suggested: '65000',
        minor: '0',
        returned: false,
        reason: 'They asked for it',
      });
      const p = await shown(b);
      expect(p.upgrade.back).toBe(0);
      expect(await upTo(b, big.offer)).toMatchObject({ add, share: add / 10 });
    }
  });

  it('looks at the term they are in, not at a refund in one that is over', async () => {
    const b = await renewed('big');
    await move(b, back650);
    await earlier(b, 95);
    expect((await renew(b, low.offer)).status).toBe('ok');
    // Nothing went back from this second renewal: the first payment, as FR-038 says.
    let p = await shown(b);
    expect(p.upgrade.back).toBe(0);
    expect(p.refund).toMatchObject({ left: 140000, back: 0 });
    expect(await upTo(b, big.offer)).toMatchObject({ add: 0 });
    // One in the first term lowers the first payment itself, as it always did.
    const c = await begun(40, 140000);
    await move(c);
    await long(c, 100);
    expect((await renew(c, low.offer)).status).toBe('ok');
    p = await shown(c);
    expect(p.refund).toMatchObject({ left: 103889, back: 36111 });
    expect(p.upgrade.back).toBe(36111);
    expect(await upTo(c, big.offer)).toMatchObject({ add: 36111 });
    // And one in each of two renewals: only the second one counts.
    const d = await renewed('big');
    await move(d, back650);
    await earlier(d, 95);
    await renew(d, big.offer);
    await move(d, { suggested: '65000', minor: '30000', reason: 'Agreed on' });
    expect((await shown(d)).upgrade.back).toBe(30000);
    expect(await upTo(d, big.offer)).toMatchObject({ add: 30000 });
  });

  it('counts a renewal paid in parts, and an upgrade inside the renewed term', async () => {
    const b = await buy(140000);
    await long(b, 100);
    const r = await ask<{ status: string }>(f.po.client, 'record_renewal', {
      request: {
        workspace_id: f.wsA.id,
        client_id: b.id,
        predecessor_subscription_id: b.sid,
        package_offer_id: big.offer,
        request_key: randomUUID(),
        expected_revision: (await state(b)).renewal_revision,
        renewal_confirmed: true,
        installments: [
          { amount_minor: '50000', due_offset_days: 0 },
          { amount_minor: '90000', due_offset_days: 30 },
        ],
      },
    });
    expect(r.status).toBe('ok');
    const parts =
      await db`select id, seq, amount_minor::text as minor from public.subscription_installments where subscription_id = ${b.sid} and renewal_id is not null order by seq`;
    expect(parts).toHaveLength(2);
    for (const part of parts) {
      expect((await shown(b)).upgrade.why).toBe('owes');
      expect(
        await pay(f.po.client, 'collect', {
          workspace_id: f.wsA.id,
          client_id: b.id,
          request_key: randomUUID(),
          subscription_id: b.sid,
          obligation_id: part.id,
          expected_installment_seq: part.seq,
          expected_revision: 0,
          expected_previous_event_id: null,
          expected_amount_minor: part.minor,
          currency: 'EGP',
          collected_on: today,
          payment_confirmed: true,
        }),
      ).toMatchObject({ status: 'ok' });
    }
    expect(await move(b, back650)).toMatchObject({ status: 'ok' });
    // 650 came out of both parts, 500 and 150.
    expect((await shown(b)).upgrade.back).toBe(65000);
    expect(await upTo(b, big.offer)).toMatchObject({ add: 65000 });
    // Up again, and further: what they paid for the first upgrade is a part of this term.
    const top = await pack('200000', 3, 90);
    expect(await rise(b, big.offer, 65000)).toMatchObject({ status: 'ok' });
    expect(await upTo(b, top.offer)).toMatchObject({ add: 60000 });
  });

  it('starts from the package they are on, whatever brought them there (R46)', async () => {
    // Without any smaller package: 750, renewed at 1,400. They have it, so it is not offered again.
    const plain = await renewed('low');
    expect(await upTo(plain, big.offer)).toBeUndefined();
    expect(await outcome(rise(plain, big.offer, 65000))).not.toBe('ok');
    // The credit is still the first payment alone.
    const top = await pack('200000', 3, 90);
    expect(await upTo(plain, top.offer)).toMatchObject({ add: 125000 });
    // After a smaller package, renewed at the higher one.
    const b = await begun(40, 140000);
    await move(b);
    await long(b, 100);
    expect((await renew(b, big.offer)).status).toBe('ok');
    expect(await upTo(b, big.offer)).toBeUndefined();
    expect(await upTo(b, top.offer)).toMatchObject({ add: 96111 });
    // Renewed at the lower one after an upgrade: the higher one is a way up again.
    const c = await buy(140000);
    await long(c, 100);
    await renew(c, low.offer);
    expect(await upTo(c, big.offer)).toMatchObject({ add: 0 });
  });

  it('starts from the package of today when the renewal has not begun', async () => {
    const b = await bought(low.versionId, [75000]);
    await long(b, 40);
    expect((await renew(b, big.offer)).status).toBe('ok');
    // Paid ahead for 1,400, and still on 750 for fifty days.
    expect(await upTo(b, big.offer)).toMatchObject({ add: 65000 });
  });
});

describe('the last day after down and up again (R48)', () => {
  /** Up at the price and to the day Payments shows. Returns the end that is recorded, which has to be the day shown. */
  const up = async (b: Buy, offer: string) => {
    const o = (await upTo(b, offer))!;
    expect(await rise(b, offer, o.add)).toMatchObject({ status: 'ok' });
    const [row] =
      await db`select (service_end_exclusive - 1)::text as last, service_start_date::text as start from public.subscription_upgrades where subscription_id = ${b.sid} order by expected_revision desc limit 1`;
    expect(row!.last).toBe(o.until);
    const end = (await until(b)).effective_end_exclusive;
    expect(new Date(Date.parse(end) - 86_400_000).toISOString()).toContain(
      o.until,
    );
    return end;
  };
  const nothing = {
    suggested: '65000',
    minor: '0',
    returned: false,
    reason: 'They asked for it',
  };

  it.each([
    ['with 650 back', back650],
    ['with nothing back', nothing],
  ])('stays in a renewed term, %s, however often', async (_, how) => {
    const b = await renewed('big');
    await move(b, how);
    expect((await until(b)).effective_end_exclusive).toBe(plus(90));
    expect(await up(b, big.offer)).toBe(plus(90));
    if (how !== nothing) return;
    await move(b, nothing);
    expect(await up(b, big.offer)).toBe(plus(90));
  });

  it('stays for a third package above the first one, and for the next upgrade', async () => {
    const b = await renewed('big'),
      top = await pack('200000', 3, 90);
    await move(b, back650);
    expect(await up(b, top.offer)).toBe(plus(90));
    const c = await renewed('big');
    await move(c, back650);
    await up(c, big.offer);
    expect(await up(c, top.offer)).toBe(plus(90));
  });

  it('keeps the days a freeze added, before and after the way up', async () => {
    const b = await renewed('big');
    await earlier(b, 20);
    await quietly(
      (tx) =>
        tx`insert into public.subscription_freezes(workspace_id, subscription_id, applied_on, duration_days, applied_by, recorded_at) values (${f.wsA.id}, ${b.sid}, ${today}::date - 15, 5, ${f.po.userId}, now())`,
    );
    expect((await until(b)).effective_end_exclusive).toBe(plus(75));
    expect(await move(b, { suggested: '54167', minor: '54167' })).toMatchObject(
      { status: 'ok' },
    );
    expect(await up(b, big.offer)).toBe(plus(75));
    expect(await freeze(b, 7, 1)).toMatchObject({ status: 'applied' });
    expect((await until(b)).effective_end_exclusive).toBe(plus(82));
  });

  it('keeps a renewal paid ahead after the smaller package', async () => {
    const b = await renewed('big');
    await move(b, back650);
    expect((await renew(b, low.offer)).status).toBe('ok');
    expect((await until(b)).effective_end_exclusive).toBe(plus(180));
    expect(await up(b, big.offer)).toBe(plus(180));
  });

  it('is what it was in a first term', async () => {
    const b = await begun(40, 140000);
    await move(b);
    expect(await up(b, big.offer)).toBe(plus(50));
  });

  it('changes nothing for any other upgrade after a renewal (FR-038, FR-039)', async () => {
    const top = await pack('200000', 3, 90),
      long3 = await pack('300000', 3, 180);
    // Without a smaller package: a new term, and the ninety days that are left.
    expect(await up(await renewed('low'), top.offer)).toBe(plus(180));
    // Another length.
    const b = await renewed('big');
    await move(b, back650);
    expect(await up(b, long3.offer)).toBe(plus(270));
    // The smaller package was in the term before.
    const c = await begun(40, 140000);
    await move(c);
    await long(c, 100);
    await renew(c, low.offer);
    expect(await up(c, big.offer)).toBe(plus(180));
  });
});

describe('who and how', () => {
  it('belongs to the platform owner, and cannot be rewritten', async () => {
    const b = await buy(140000);
    for (const who of [f.woA, f.trainerA, f.salesA])
      await expect(plan(b, small.offer, 75000, {}, who.client)).rejects.toThrow(
        /42501/,
      );
    for (const who of [f.woA, f.trainerA, f.salesA]) {
      await expect(move(b, {}, who.client)).rejects.toThrow(/42501/);
      await expect(quotes(b, null, who.client)).rejects.toThrow(/42501/);
    }
    expect(await move(b, { ws: f.wsB.id })).toEqual({
      status: 'invalid_input',
    });
    const made = await plan(b, small.offer, 75000);
    for (const who of [f.woA, f.trainerA, f.salesA])
      await expect(
        ask(who.client, 'po_cancel_downgrade', {
          p_workspace_id: f.wsA.id,
          p_id: made.id,
        }),
      ).rejects.toThrow(/42501/);
    // Named with another workspace it is not found.
    expect(
      await ask(f.po.client, 'po_cancel_downgrade', {
        p_workspace_id: f.wsB.id,
        p_id: made.id,
      }),
    ).toEqual({ status: 'invalid_input' });
    await expect(
      db`update app_private.subscription_downgrades set seen_price_minor = 1 where id = ${made.id as string}`,
    ).rejects.toThrow(/immutable/);
    await expect(
      db`delete from app_private.subscription_downgrades where id = ${made.id as string}`,
    ).rejects.toThrow(/immutable/);
    // Two owners at the same moment: one open intention is left.
    const second = await createStaff('platform_owner', 'second-owner');
    await Promise.all([
      plan(b, small.offer, 75000),
      plan(b, tiny.offer, 40000, {}, second.client),
    ]);
    expect((await kept(b)).filter((x) => x === null)).toHaveLength(1);
  });
});
