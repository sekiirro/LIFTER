import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pending } from './client-accounts-fixture';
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
import { issue } from './registration-links-fixture';

/**
 * A part of the money can go back while the plan goes on; all of it ends the plan (owner's decision, 2026-12-27).
 * A refund can also cost a coach points: once, in the running month, and never without the refund itself.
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
async function pack(minor: string, tier: number, days: number) {
  const versionId = checked(
    await publish(f, f.p.id, {
      tier_rank: tier,
      price_minor: minor,
      currency: 'EGP',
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
      1,
      90,
    ),
    own = { ...f, p: { ...f.p, versionId } } as Ctx,
    t = await registered(
      own,
      parts.map((minor, k) => ({
        seq: k + 1,
        amount_minor: String(minor),
        due_offset_days: k * 30,
      })),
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
type Look = {
  refund: {
    left: number;
    back: number;
    rev: number;
    ended: boolean;
    unpaid: number;
    coaches: { id: string; own: boolean }[];
  };
  upgrade: { why?: string; rev: number; offers: { id: string; add: number }[] };
};
const look = (b: Buy) =>
  ask<Look>(f.po.client, 'po_finance_purchase', { p_subscription: b.sid });
/** Presses the button with what the page shows at this moment. */
async function refund(b: Buy, minor: number, more: Raw = {}, shown?: Look) {
  const { refund: r } = shown ?? (await look(b));
  return ask(f.po.client, 'po_finance_refund', {
    p_refund: {
      ws: f.wsA.id,
      client: b.id,
      sub: b.sid,
      minor,
      cur: 'EGP',
      whole: minor === r.left,
      about: 'other',
      reason: 'Two sessions were missed',
      rev: r.rev,
      back: r.back,
      key: randomUUID(),
      ...more,
    },
  });
}
const coached = (points: string, who = f.trainerA.userId) => ({
  about: 'coach',
  coach: who,
  points,
  reason: '',
});
const state = async (b: Buy) =>
  ({
    ...(
      await db`select app_private.f13_project_entitlement(${f.wsA.id},${b.sid},${today}::date)->>'status' as plan,
        (select status from app_private.client_entitlements(array[${f.wsA.id}]::uuid[],${today}::date) where client_id=${b.id}) as fast,
        (select deactivated_at is not null from public.clients where id=${b.id}) as closed,
        (select count(*)::int from app_private.refund_auth_lockouts where client_id=${b.id}) as lockouts,
        (select count(*)::int from public.subscription_obligation_cancellations where subscription_id=${b.sid}) as cancelled,
        (select holds from app_private.workspace_seat_states(${f.wsA.id}) where client_id=${b.id}) as seat,
        (select count(*)::int from public.refund_operations where subscription_id=${b.sid}) as refunds,
        (select coalesce(sum(-amount_minor),0)::int from public.refund_allocation_events where subscription_id=${b.sid}) as given,
        (select coalesce(sum(-commission_minor),0)::int from public.refund_allocation_events where subscription_id=${b.sid}) as share`
    )[0]!,
  }) as Raw;
const RUNNING = {
    plan: 'active',
    fast: 'active',
    closed: false,
    lockouts: 0,
    cancelled: 0,
    seat: true,
  },
  points = async (b: Buy) =>
    (
      await db`select e.staff_user_id as who, e.points::text as points, e.reason_code, to_char(e.effective_month,'YYYY-MM') as month
        from public.p7_adjustment_entries e join app_private.refund_reasons r on r.entry_id=e.id
        join public.refund_operations o on o.id=r.refund_operation_id where o.subscription_id=${b.sid} order by e.recorded_at`
    ).map((r) => ({ ...r }));
const second = async (b: Buy) =>
  (
    await db`select id from public.subscription_installments where subscription_id=${b.sid} and seq=2`
  )[0]!.id as string;
const collect = async (b: Buy, ob: string, minor: number) =>
  pay(f.po.client, 'collect', {
    workspace_id: f.wsA.id,
    client_id: b.id,
    request_key: randomUUID(),
    subscription_id: b.sid,
    obligation_id: ob,
    expected_installment_seq: 2,
    expected_revision: 0,
    expected_previous_event_id: null,
    expected_amount_minor: String(minor),
    currency: 'EGP',
    collected_on: today,
    payment_confirmed: true,
  });
const renew = (b: Buy, offer: string, rev: number) =>
  ask<{ status: string }>(f.po.client, 'record_renewal', {
    request: {
      workspace_id: f.wsA.id,
      client_id: b.id,
      predecessor_subscription_id: b.sid,
      package_offer_id: offer,
      request_key: randomUUID(),
      expected_revision: rev,
      renewal_confirmed: true,
      installments: null,
      payment_received: true,
    },
  });
const upgrade = async (b: Buy, offer: string) => {
  const u = (await look(b)).upgrade,
    o = u.offers.find((q) => q.id === offer);
  if (!o) return { status: u.why ?? 'none', add: null };
  const r = await ask(f.po.client, 'po_finance_upgrade', {
    p_upgrade: {
      ws: f.wsA.id,
      client: b.id,
      sub: b.sid,
      offer,
      add: String(o.add),
      cur: 'EGP',
      rev: String(u.rev),
      key: randomUUID(),
    },
  });
  return { status: r.status, add: o.add };
};

beforeAll(async () => {
  f = await clientContext();
  const [d] =
    await db`select to_char(now() at time zone 'Africa/Cairo','YYYY-MM-DD') as d`;
  today = String(d!.d);
}, 60_000);
afterAll(() => db.end());

describe('a part of the money', () => {
  it('goes back while the plan, the app, the seat and the next payment stay', async () => {
    const b = await buy(60000, 40000),
      next = await second(b);
    expect(await state(b)).toMatchObject({ ...RUNNING, refunds: 0 });
    expect(await refund(b, 10000)).toMatchObject({ status: 'ok', on: today });
    // The owner's part of it comes back in the same proportion: 10%.
    expect(await state(b)).toMatchObject({
      ...RUNNING,
      refunds: 1,
      given: 10000,
      share: 1000,
    });
    expect((await look(b)).refund).toMatchObject({
      left: 50000,
      back: 10000,
      unpaid: 1,
      ended: false,
    });
    // Money and Payments still ask for the second payment, and it can be recorded.
    const open = await ask<{ dues: Raw[] }>(f.po.client, 'po_finance_open', {});
    expect(open.dues.find((d) => d.id === next)).toMatchObject({ can: true });
    expect(open.dues.find((d) => d.id === next)).not.toHaveProperty('back');
    expect((await collect(b, next, 40000)).status).toBe('ok');
    expect((await look(b)).refund).toMatchObject({ left: 90000, unpaid: 0 });
  });

  it('leaves the client signed in and their status open', async () => {
    const b = await buy(50000);
    await refund(b, 500);
    const [c] =
      await db`select auth_user_id from public.clients where id=${b.id}`;
    const seen = await db.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: c!.auth_user_id, role: 'authenticated' })},true)`;
      await tx`set local role authenticated`;
      const [r] = await tx`select public.client_self_status() as r`;
      return r!.r as Raw;
    });
    expect(seen.status).not.toBe('not_permitted');
    const [core] =
      await db`select app_private.f22_subscription_core(${f.wsA.id},${b.id}) as c, app_private.f22_refund_scope(${f.wsA.id},${b.sid}) as scope`;
    expect(core!.c).toMatchObject({ status: 'active' });
    expect(core!.scope).toBe('partial');
  });

  it('adds up, and ends the plan when the parts are everything that was paid', async () => {
    const b = await buy(60001, 40000);
    expect(await refund(b, 20000)).toMatchObject({ status: 'ok' });
    expect(await refund(b, 20000)).toMatchObject({ status: 'ok' });
    expect(await state(b)).toMatchObject({ ...RUNNING, refunds: 2 });
    expect(await refund(b, 20002, { whole: true })).toEqual({
      status: 'too_much',
      left: 20001,
    });
    expect(await refund(b, 20001)).toMatchObject({ status: 'ok' });
    // Three roundings, and together exactly the owner's part of the payment.
    expect(await state(b)).toMatchObject({
      plan: 'refunded',
      closed: true,
      lockouts: 1,
      cancelled: 1,
      refunds: 3,
      given: 60001,
      share: 6000,
    });
    expect((await look(b)).refund).toMatchObject({
      left: 0,
      back: 60001,
      ended: true,
    });
    expect((await collect(b, await second(b), 40000)).status).not.toBe('ok');
  });

  it('is refused when the page said the other thing would happen', async () => {
    const b = await buy(30000);
    expect(await refund(b, 30000, { whole: false })).toEqual({
      status: 'changed',
    });
    expect(await refund(b, 29999, { whole: true })).toEqual({
      status: 'changed',
    });
    expect(await refund(b, 100, { whole: null })).toEqual({
      status: 'invalid_input',
    });
    expect(await state(b)).toMatchObject({ ...RUNNING, refunds: 0 });
  });

  it('cannot be given back a second time by taking the payment itself back', async () => {
    const b = await buy(60000, 40000),
      [e] =
        await db`select e.id, e.obligation_id from public.payment_events e where e.subscription_id=${b.sid}`;
    await refund(b, 1);
    const undo = await pay(f.po.client, 'correct', {
      workspace_id: f.wsA.id,
      client_id: b.id,
      request_key: randomUUID(),
      subscription_id: b.sid,
      obligation_id: e!.obligation_id,
      expected_installment_seq: 1,
      expected_revision: 1,
      expected_previous_event_id: e!.id,
      original_event_id: e!.id,
      correction_confirmed: true,
    });
    expect(undo.status).not.toBe('ok');
    const month = await ask<{ lines: Raw[] }>(f.po.client, 'po_finance_month', {
      p_month: `${today.slice(0, 7)}-01`,
    });
    expect(month.lines.find((l) => l.id === e!.id)).not.toHaveProperty('can');
  });

  it('lets the client renew', async () => {
    const b = await buy(50000),
      bigger = await pack('90000', 3, 90);
    await refund(b, 5000);
    const revision = (await look(b)).upgrade.rev;
    expect(await renew(b, bigger.offer, revision)).toMatchObject({
      status: 'ok',
    });
    expect(await state(b)).toMatchObject(RUNNING);
  });

  it('is one refund for a repeated press, and one of two for two owners at once', async () => {
    const b = await buy(50000),
      key = randomUUID(),
      shown = await look(b),
      twice = await Promise.all([
        refund(b, 30000, { key }, shown),
        refund(b, 30000, { key }, shown),
      ]);
    expect(twice.map((r) => r.status)).toEqual(['ok', 'ok']);
    expect(await state(b)).toMatchObject({ refunds: 1, given: 30000 });
    const other = await createStaff('platform_owner', 'second-owner'),
      { refund: r } = await look(b),
      ask2 = (who: SupabaseClient) =>
        ask(who, 'po_finance_refund', {
          p_refund: {
            ws: f.wsA.id,
            client: b.id,
            sub: b.sid,
            minor: 15000,
            cur: 'EGP',
            whole: false,
            about: 'other',
            reason: 'Both pressed',
            rev: r.rev,
            back: r.back,
            key: randomUUID(),
          },
        }),
      both = await Promise.all([ask2(f.po.client), ask2(other.client)]);
    expect(both.map((q) => q.status).sort()).toEqual(['changed', 'ok']);
    expect(await state(b)).toMatchObject({ refunds: 2, given: 45000 });
  });

  it('leaves clients closed by an earlier refund closed', async () => {
    const b = await buy(50000);
    await refund(b, 5000);
    // As every refund was before: nothing says that the plan went on.
    await db.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from app_private.refunds_plan_kept k using public.refund_operations o where o.id=k.refund_operation_id and o.subscription_id=${b.sid}`;
    });
    expect((await state(b)).plan).toBe('refunded');
    // More of it can go back, and that does not open the plan again.
    expect(await refund(b, 5000)).toMatchObject({ status: 'ok' });
    expect((await state(b)).plan).toBe('refunded');
  });
});

describe('a coach’s points', () => {
  it('go off once, in the running month, with the refund as the reason', async () => {
    const b = await buy(50000),
      key = randomUUID(),
      shown = await look(b),
      twice = await Promise.all([
        refund(b, 5000, { ...coached('1.50'), key }, shown),
        refund(b, 5000, { ...coached('1.50'), key }, shown),
      ]);
    expect(twice.map((r) => r.status)).toEqual(['ok', 'ok']);
    expect(await points(b)).toEqual([
      {
        who: f.trainerA.userId,
        points: '-1.50',
        reason_code: 'refund_staff_fault',
        month: today.slice(0, 7),
      },
    ]);
    // Another amount of points with the same key is another request.
    expect(
      await ask(f.po.client, 'po_finance_refund', {
        p_refund: {
          ws: f.wsA.id,
          client: b.id,
          sub: b.sid,
          minor: 5000,
          cur: 'EGP',
          whole: false,
          ...coached('2.00'),
          rev: 1,
          back: 0,
          key,
        },
      }),
    ).toEqual({ status: 'key_conflict' });
    expect(await points(b)).toHaveLength(1);
    const [log] =
      await db`select a.actor_user_id from public.audit_events a join app_private.refund_reasons r on r.entry_id=a.target_id
        join public.refund_operations o on o.id=r.refund_operation_id where o.subscription_id=${b.sid} and a.action='workforce.point_adjustment_recorded'`;
    expect(log?.actor_user_id).toBe(f.po.userId);
  });

  it('need a coach of this workspace, and a number', async () => {
    const b = await buy(50000);
    for (const more of [
      coached('0.00'),
      coached('-1.00'),
      coached('1'),
      coached('1.555'),
      { ...coached('1.00'), coach: null },
      { about: 'coach' },
      { about: 'somebody' },
      { about: 'other', reason: '' },
      { ...coached('1.00'), reason: 'ab' },
    ])
      expect([more, await refund(b, 5000, more)]).toEqual([
        more,
        { status: 'invalid_input' },
      ]);
    for (const who of [f.trainerB.userId, f.salesA.userId, f.woA.userId])
      expect(await refund(b, 5000, coached('1.00', who))).toEqual({
        status: 'changed',
      });
    expect(await state(b)).toMatchObject({ ...RUNNING, refunds: 0 });
    expect(
      (await look(b)).refund.coaches.some((c) => c.id === f.trainerB.userId),
    ).toBe(false);
  });

  it('and the refund are both saved or neither is', async () => {
    const b = await buy(50000),
      { refund: r } = await look(b);
    await expect(
      db.begin(async (tx) => {
        await tx`create function pg_temp.no() returns trigger language plpgsql as 'begin raise exception ''no room''; end'`;
        await tx`create trigger a03_no before insert on public.p7_adjustment_entries for each row when (new.reason_code = 'refund_staff_fault') execute function pg_temp.no()`;
        await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.po.userId, role: 'authenticated' })},true)`;
        await tx`select public.po_finance_refund(${tx.json({ ws: f.wsA.id, client: b.id, sub: b.sid, minor: 5000, cur: 'EGP', whole: false, ...coached('1.00'), rev: r.rev, back: r.back, key: randomUUID() })})`;
      }),
    ).rejects.toThrow(/no room/);
    expect(await state(b)).toMatchObject({ ...RUNNING, refunds: 0, given: 0 });
  });

  it('answer the question a full refund of a first sale asks, instead of being taken twice', async () => {
    const link = checked(await issue(f, f.salesA.client)) as string,
      c = await db.begin((tx) =>
        pending(tx, { ...f, link }, { registration_link_id: link }),
      ),
      ok = await call(
        f.po.client,
        'approve',
        request({ ...f, link }, {
          id: c.id as string,
          userId: c.auth_user_id as string,
          link,
          rows: null,
          email: c.email_normalized as string,
          password: 'Synthetic-only',
        } as never),
      ),
      b = { id: c.id as string, sid: ok.receipt!.subscription_id as string },
      { refund: r } = await look(b);
    expect(
      await refund(b, r.left, {
        ...coached('2.25'),
        cur: (
          await db`select currency from public.subscriptions where id=${b.sid}`
        )[0]!.currency,
      }),
    ).toMatchObject({ status: 'ok' });
    expect(await points(b)).toMatchObject([
      { who: f.trainerA.userId, points: '-2.25' },
    ]);
    const all =
      await db`select e.reason_code, e.points::text as points from public.p7_adjustment_entries e where e.workspace_id=${f.wsA.id} and e.recorded_at > now() - interval '20 seconds' and (e.staff_user_id=${f.salesA.userId} or e.points=-2.25)`;
    // The seller's point for the sale goes back as before, and the coach's points go once.
    expect(all.map((q) => ({ ...q }))).toEqual(
      expect.arrayContaining([
        { reason_code: 'sales_acquisition_refund', points: '-1.00' },
        { reason_code: 'refund_staff_fault', points: '-2.25' },
      ]),
    );
    expect(all).toHaveLength(2);
    const reviews =
      await db`select state from public.p7_refund_fault_reviews where purchase_id=${b.sid}`;
    expect(reviews.map((q) => q.state)).toEqual(['resolved']);
  });

  it('are asked for by nobody later when all of a first sale went back and it was no one’s fault (R47)', async () => {
    const sale = async () => {
        const link = checked(await issue(f, f.salesA.client)) as string,
          c = await db.begin((tx) =>
            pending(tx, { ...f, link }, { registration_link_id: link }),
          ),
          ok = await call(
            f.po.client,
            'approve',
            request({ ...f, link }, {
              id: c.id as string,
              userId: c.auth_user_id as string,
              link,
              rows: null,
              email: c.email_normalized as string,
              password: 'Synthetic-only',
            } as never),
          ),
          b = {
            id: c.id as string,
            sid: ok.receipt!.subscription_id as string,
          },
          [s] =
            await db`select currency from public.subscriptions where id=${b.sid}`;
        return { b, cur: s!.currency as string };
      },
      asked = async (b: Buy) =>
        (
          await db`select r.state, d.staff_fault, coalesce(jsonb_array_length(d.staff_deductions),0) as n from public.p7_refund_fault_reviews r
            left join public.p7_refund_fault_review_resolutions d on d.review_id=r.id where r.purchase_id=${b.sid}`
        ).map((q) => ({ ...q })),
      taken = async () =>
        (
          await db`select count(*)::int as n from public.p7_adjustment_entries where workspace_id=${f.wsA.id} and reason_code='refund_staff_fault'`
        )[0]!.n as number;
    const before = await taken(),
      a = await sale(),
      left = (await look(a.b)).refund.left,
      key = randomUUID();
    // Twice, as after a lost answer.
    const view = await look(a.b);
    for (let k = 0; k < 2; k++)
      expect(await refund(a.b, left, { cur: a.cur, key }, view)).toMatchObject({
        status: 'ok',
      });
    expect(await asked(a.b)).toMatchObject([
      { state: 'resolved', staff_fault: false, n: 0 },
    ]);
    expect(await taken()).toBe(before);
    // A part that cost a coach points, and the rest that was nobody's fault: the first answer stands, once.
    const b = await sale(),
      all = (await look(b.b)).refund.left;
    await refund(b.b, 100, { ...coached('1.00'), cur: b.cur });
    expect(await asked(b.b)).toEqual([]);
    expect(await refund(b.b, all - 100, { cur: b.cur })).toMatchObject({
      status: 'ok',
    });
    expect(await asked(b.b)).toMatchObject([
      { state: 'resolved', staff_fault: false, n: 0 },
    ]);
    expect(await taken()).toBe(before + 1);
  });
});

describe('upgrade, renewal, upgrade', () => {
  it('counts every payment once, and the last upgrade is priced against the first package only (FR-038, SC-034)', async () => {
    const b = await buy(75000),
      middle = await pack('140000', 2, 90),
      top = await pack('200000', 3, 90);
    expect(await upgrade(b, middle.offer)).toEqual({
      status: 'ok',
      add: 65000,
    });
    expect(
      await renew(b, middle.offer, (await look(b)).upgrade.rev),
    ).toMatchObject({ status: 'ok' });
    // 2,000 less the 750 of the first package. The 650 of the first upgrade and the 1,400 renewal are not credited.
    expect(await upgrade(b, top.offer)).toEqual({ status: 'ok', add: 125000 });
    const [sum] =
      await db`select coalesce(sum(l.amount_minor),0)::int as n, count(*)::int as lines from app_private.po_money_lines(date_trunc('month',${today}::date)::date,(date_trunc('month',${today}::date)+interval '1 month')::date) l where l.subscription_id=${b.sid}`;
    // 750 + 650 + 1,400 + 1,250
    expect({ ...sum }).toEqual({ n: 405000, lines: 4 });
  });
});

/** The owner's rule of 2026-12-27: what went back on a payment is no credit. 1,000 less 100 counts as 900. */
describe('an upgrade after a part went back', () => {
  const history = async (b: Buy) =>
    JSON.stringify([
      await db`select * from public.payment_events where subscription_id=${b.sid} order by id`,
      await db`select * from public.refund_operations where subscription_id=${b.sid} order by id`,
      await db`select * from public.refund_allocation_events where subscription_id=${b.sid} order by id`,
      await db`select * from public.subscription_upgrades where subscription_id=${b.sid} order by expected_revision`,
    ]);
  const paidNow = async (b: Buy) =>
    (
      await db`select coalesce(sum(l.amount_minor),0)::int as n from app_private.po_money_lines(date_trunc('month',${today}::date)::date,(date_trunc('month',${today}::date)+interval '1 month')::date) l where l.subscription_id=${b.sid}`
    )[0]!.n as number;

  it('credits 900 of 1,000, once: 600 to reach 1,500, and then only 500 to reach 2,000', async () => {
    const b = await buy(100000),
      mid = await pack('150000', 2, 90),
      top = await pack('200000', 3, 90);
    await refund(b, 10000);
    const before = JSON.parse(await history(b)) as unknown[][];
    expect(await upgrade(b, mid.offer)).toEqual({ status: 'ok', add: 60000 });
    const after = JSON.parse(await history(b)) as unknown[][];
    // Payments, refunds and where they came from are as they were.
    expect(after.slice(0, 3)).toEqual(before.slice(0, 3));
    // 1,000 and 600 came in, 100 went out.
    expect(await paidNow(b)).toBe(150000);
    // The refund was in the price of the first upgrade. It is not taken off a second time.
    expect(await upgrade(b, top.offer)).toEqual({ status: 'ok', add: 50000 });
    expect(await state(b)).toMatchObject(RUNNING);
    // 1,000 - 100 + 600 + 500 is the price of what they have now.
    expect((await look(b)).refund).toMatchObject({ left: 200000, back: 10000 });
  });

  it('adds several parts up to the last piaster, with the owner’s share on what was added', async () => {
    const b = await buy(100000),
      mid = await pack('150000', 2, 90);
    for (const part of [3333, 3333, 3335]) await refund(b, part);
    expect(await upgrade(b, mid.offer)).toEqual({ status: 'ok', add: 60001 });
    const [u] =
      await db`select credit_minor::int as credit, commission_minor::int as share from public.subscription_upgrades where subscription_id=${b.sid}`;
    expect({ ...u }).toEqual({ credit: 89999, share: 6000 });
  });

  it('takes each part off the payment it came from', async () => {
    const mid = await pack('150000', 2, 90),
      top = await pack('200000', 3, 90),
      both = async () => {
        const b = await buy(100000);
        await upgrade(b, mid.offer);
        // All of the first payment, and 200 of the 500 they added.
        await refund(b, 120000);
        return b;
      },
      plain = await both(),
      renewed = await both();
    expect(await upgrade(plain, top.offer)).toEqual({
      status: 'ok',
      add: 170000,
    });
    // After a renewal only the first package counts (FR-038), and all of that went back: what is left of the 500 is no credit.
    await renew(renewed, mid.offer, (await look(renewed)).upgrade.rev);
    expect(await upgrade(renewed, top.offer)).toEqual({
      status: 'ok',
      add: 200000,
    });
    const some = await buy(100000);
    await upgrade(some, mid.offer);
    await refund(some, 10000);
    await renew(some, mid.offer, (await look(some)).upgrade.rev);
    expect(await upgrade(some, top.offer)).toEqual({
      status: 'ok',
      add: 110000,
    });
  });

  it('is still refused while something is unpaid, and after everything went back', async () => {
    const owes = await buy(60000, 40000),
      gone = await buy(100000),
      mid = await pack('150000', 2, 90);
    await refund(owes, 10000);
    expect(await upgrade(owes, mid.offer)).toEqual({
      status: 'owes',
      add: null,
    });
    await collect(owes, await second(owes), 40000);
    expect(await upgrade(owes, mid.offer)).toEqual({
      status: 'ok',
      add: 60000,
    });
    await refund(gone, 100000);
    expect(await upgrade(gone, mid.offer)).toEqual({
      status: 'closed',
      add: null,
    });
  });

  it('saves nothing under a price that a refund changed meanwhile, whoever is first', async () => {
    const b = await buy(100000),
      mid = await pack('150000', 2, 90),
      shown = await look(b),
      ask1 = (add: number, rev = shown.upgrade.rev, key = randomUUID()) =>
        ask(f.po.client, 'po_finance_upgrade', {
          p_upgrade: {
            ws: f.wsA.id,
            client: b.id,
            sub: b.sid,
            offer: mid.offer,
            add: String(add),
            cur: 'EGP',
            rev: String(rev),
            key,
          },
        });
    expect(shown.upgrade.offers.find((o) => o.id === mid.offer)?.add).toBe(
      50000,
    );
    await refund(b, 10000);
    const before = await history(b);
    await expect(ask1(50000)).rejects.toThrow(/upgrade_price_changed/);
    expect(await history(b)).toBe(before);
    // A refund and an upgrade pressed at the same moment: one of them sees the other.
    const now = await look(b),
      both = await Promise.allSettled([
        ask1(60000, now.upgrade.rev),
        refund(b, 5000, {}, now),
      ]);
    const saved = (
      await db`select credit_minor::int as credit, additional_payment_minor::int as add from public.subscription_upgrades where subscription_id=${b.sid}`
    ).map((r) => ({ ...r }));
    expect([[], [{ credit: 90000, add: 60000 }]]).toContainEqual(saved);
    expect(
      both.filter(
        (r) =>
          r.status === 'fulfilled' &&
          (r.value as { status: string }).status === 'ok',
      ),
    ).toHaveLength(1);
    // The same press again is the same upgrade.
    const c = await buy(100000),
      key = randomUUID();
    await refund(c, 10000);
    const again = () =>
      ask(f.po.client, 'po_finance_upgrade', {
        p_upgrade: {
          ws: f.wsA.id,
          client: c.id,
          sub: c.sid,
          offer: mid.offer,
          add: '60000',
          cur: 'EGP',
          rev: '0',
          key,
        },
      });
    expect(
      (await Promise.all([again(), again()])).map((r) => r.status),
    ).toEqual(['ok', 'ok']);
    expect(
      await db`select 1 from public.subscription_upgrades where subscription_id=${c.sid}`,
    ).toHaveLength(1);
  });
});
