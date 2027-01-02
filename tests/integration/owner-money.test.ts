import { randomUUID } from 'node:crypto';
import type { JSONValue, TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  linesFrom,
  monthFrom,
  monthsFrom,
  openFrom,
  openPageFrom,
  planFrom,
  unbroken,
  upgradeFrom,
} from '../../lib/owner-money/shape';
import { sumsOf } from '../../components/money/model';
import {
  activate,
  bought,
  paymentRequest,
  probe,
  publish,
  sql,
  sqlPay,
} from './registration-approval-payment-fixture';
import { checked } from './registration-links-fixture';
import { clientContext } from './registration-approval-fixture';

/** A gym owner's Money and Payments: 1,400 payments of 140 clients who each owe one more, read the way the pages read them. */
type Raw = Record<string, unknown>;
type Ctx = Awaited<ReturnType<typeof clientContext>>;
const db = sql();
let f: Ctx;
let ws: string;
let today: string, first: string;
const PEOPLE = 140;
const EACH = 10;
const made: string[] = [];

/** Asked by somebody, in one transaction that is thrown away. null: signed out. */
async function ask(
  tx: TransactionSql,
  user: string | null,
  name: string,
  args: Raw,
): Promise<Raw> {
  await tx`select set_config('request.jwt.claims',${user ? JSON.stringify({ sub: user, role: 'authenticated' }) : '{}'},true)`;
  await tx.unsafe(`set local role ${user ? 'authenticated' : 'anon'}`);
  const keys = Object.keys(args);
  const [row] = await tx.unsafe(
    `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as v`,
    Object.values(args).map((x) =>
      x !== null && typeof x === 'object' ? tx.json(x as JSONValue) : x,
    ) as never[],
  );
  // After a refusal nothing more can be said here: the savepoint takes the role back.
  await tx`reset role`;
  return row!.v as Raw;
}
/** Inside the transaction, so that what follows a refusal still runs. */
const refused = async (tx: TransactionSql, body: () => Promise<unknown>) => {
  let code = '',
    message = '';
  try {
    await tx.savepoint(async () => {
      await body();
    });
  } catch (e) {
    ({ code, message } = e as { code: string; message: string });
  }
  return `${code} ${message}`;
};
const as = (user: string | null, name: string, args: Raw) =>
  db.begin((tx) => ask(tx, user, name, args));
const wo = (name: string, args: Raw = {}) =>
  as(f.woA.userId, name, { p_workspace: ws, ...args });

const home = async (name: 'wo_home_month' | 'wo_home_turns') =>
  db.begin(async (tx) => {
    await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.woA.userId, role: 'authenticated' })},true)`;
    await tx`set local role authenticated`;
    return (await tx.unsafe(`select public.${name}($1::uuid) as v`, [ws]))[0]!
      .v as Raw;
  });

beforeAll(async () => {
  f = await clientContext();
  ws = f.wsA.id;
  const [d] =
    await db`select to_char(now() at time zone 'Africa/Cairo','YYYY-MM-DD') as today`;
  today = d!.today as string;
  first = `${today.slice(0, 7)}-01`;
  await db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    // Amounts and shares that are no round pounds, on every day of the month so far; every seventh client pays in dollars without a rate.
    const rows = await tx`
      with who as (
        select n, gen_random_uuid() as client, gen_random_uuid() as sub, case when n % 7 = 0 then 'USD' else 'EGP' end as cur
        from generate_series(1, ${PEOPLE}) n
      ), c as (
        insert into public.clients(id,workspace_id,auth_user_id,registration_link_id,package_version_id,email_normalized,phone_e164,name,approval_state,client_code)
        select client, ${ws}, gen_random_uuid(), client, ${f.p.versionId}, 'om-' || client || '@example.test',
          '+20' || (3000000000 + (random() * 1e9)::bigint)::text, case when n = 137 then 'أحمد الشاذلي' else 'Person ' || n end, 'approved',
          translate(substr(replace(client::text, '-', ''), 1, 8), '01abcdef', '23456789')
        from who returning id
      ), s as (
        insert into public.subscriptions(id,workspace_id,client_id,registration_link_id,package_version_id,price_minor,currency,commission_rate_bp,duration_days,created_by)
        select sub, ${ws}, client, client, ${f.p.versionId}, 1000000, cur, 1000, 61, ${f.po.userId} from who returning id
      ), a as (
        insert into public.subscription_activations(workspace_id,subscription_id,activated_at,delivery_event_id)
        select ${ws}, sub, now() - interval '100 days', gen_random_uuid() from who returning subscription_id
      ), i as (
        insert into public.subscription_installments(id,workspace_id,subscription_id,seq,amount_minor,currency,issued_day_offset,source_kind)
        select gen_random_uuid(), ${ws}, sub, q, 10001 + n * 13 + q * 7, cur, case when q <= ${EACH} then q else 95 end, 'issued_schedule'
        from who, generate_series(1, ${EACH + 1}) q returning id, subscription_id, seq, amount_minor, currency
      ), e as (
        insert into public.payment_events(id,workspace_id,subscription_id,obligation_id,installment_seq,revision,kind,amount_minor,currency,commission_minor,collected_on,effective_on,recorded_by,recorded_at,operation_id)
        select gen_random_uuid(), ${ws}, subscription_id, id, seq, 1, 'collection', amount_minor, currency, round(amount_minor / 10.0), ${today}::date, ${today}::date, ${f.po.userId},
          least(now(), ((${first}::date + ((seq * 7 + amount_minor) % extract(day from ${today}::date)::int)::int)::timestamp + interval '12 hours') at time zone 'Africa/Cairo'), gen_random_uuid()
        from i where seq <= ${EACH} returning id
      )
      select sub, client from who where (select count(*) from c) + (select count(*) from s) + (select count(*) from a) + (select count(*) from e) > 0`;
    made.push(...rows.map((r) => r.sub as string));
  });
}, 120_000);
afterAll(async () => {
  await db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    const clients =
      await tx`select client_id from public.subscriptions where id = any(${made}::uuid[])`;
    for (const t of [
      'payment_events',
      'subscription_installments',
      'subscription_activations',
    ])
      await tx.unsafe(
        `delete from public.${t} where subscription_id = any($1::uuid[])`,
        [made] as never[],
      );
    await tx`delete from public.subscriptions where id = any(${made}::uuid[])`;
    await tx`delete from app_private.client_avatars where client_id = any(${clients.map((c) => c.client_id as string)}::uuid[])`;
    await tx`delete from public.clients where id = any(${clients.map((c) => c.client_id as string)}::uuid[])`;
  });
  await db.end();
}, 120_000);

const reads = (): [string, Raw][] => [
  ['wo_money_month', { p_month: first }],
  ['wo_money_months', {}],
  ['wo_money_lines', { p_month: first }],
  ['wo_money_open', {}],
  ['wo_money_open_page', { p_kind: 'late' }],
  ['wo_money_plan', { p_id: made[0]! }],
];

describe('who may read a gym’s money', () => {
  it('answers its owner, and nobody else at the gym or outside it', async () => {
    await expect(
      as(f.woA.userId, 'wo_money_month', {
        p_workspace: f.wsB.id,
        p_month: first,
      }),
    ).rejects.toMatchObject({ code: '42501' });
    for (const [name, args] of reads()) {
      expect(await wo(name, args), name).toMatchObject({ status: 'ok' });
      for (const user of [
        f.salesA.userId,
        f.trainerA.userId,
        f.trainerB.userId,
        null,
      ])
        await expect(
          as(user, name, { p_workspace: ws, ...args }),
          name,
        ).rejects.toMatchObject({ code: '42501' });
    }
  });
  it('stops answering an owner who no longer has the gym', async () => {
    await probe(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update public.workspace_memberships set revoked_at = now(), revoked_by = ${f.po.userId} where workspace_id = ${ws} and user_id = ${f.woA.userId}`;
      await tx`set local session_replication_role = origin`;
      for (const [name, args] of [
        ...reads(),
        ['staff_upgrade_options', { p_subscription: made[0]! }] as const,
      ])
        expect(
          await refused(tx, () =>
            ask(tx, f.woA.userId, name, { p_workspace: ws, ...args }),
          ),
          name,
        ).toMatch(/^42501/);
    });
  });
  it('doesn’t find a client of another gym', async () => {
    for (const id of [randomUUID(), made[0]!])
      expect(
        await as(f.po.userId, 'wo_money_plan', {
          p_workspace: f.wsB.id,
          p_id: id,
        }),
      ).toEqual({ status: 'not_found' });
  });
  it('refuses a question it doesn’t understand', async () => {
    for (const [name, args] of [
      ['wo_money_month', { p_month: today.slice(0, 8) + '02' }],
      ['wo_money_lines', { p_month: first, p_size: 51 }],
      ['wo_money_lines', { p_month: first, p_page: 0 }],
      ['wo_money_open_page', { p_kind: 'all' }],
    ] as [string, Raw][])
      expect(await wo(name, args), name).toEqual({ status: 'invalid_input' });
  });
});

describe('the month', () => {
  it('is Home’s month and the Platform Owner’s lines, to the piastre', async () => {
    const got = monthFrom(await wo('wo_money_month', { p_month: first }))!;
    const s = sumsOf(got.month);
    const said = ((await home('wo_home_month')) as { month: Raw }).month;
    expect(String(s.paid)).toBe(said.paid_minor);
    const [po] =
      await db`select round(sum(egp))::text as net, round(sum(share_egp))::text as share from app_private.po_money_lines(${first}::date, (${first}::date + interval '1 month')::date) where workspace_id = ${ws}`;
    expect(String(s.net)).toBe(po!.net);
    expect(String(s.fee)).toBe(po!.share);
    expect(got.month.unrated).toEqual([
      expect.objectContaining({ currency: 'USD', count: (PEOPLE / 7) * EACH }),
    ]);
    const months = monthsFrom(await wo('wo_money_months'))!;
    expect(months.at(0)).toMatchObject({
      month: today.slice(0, 7),
      net: s.net,
      paid: s.paid,
    });
  });
  it('has every payment behind it once, over all the pages', async () => {
    const seen = new Map<string, number>();
    let page = 1,
      many = 0;
    for (;;) {
      const x = linesFrom(
        await wo('wo_money_lines', {
          p_month: first,
          p_page: page,
          p_size: 50,
        }),
      )!;
      many = x.count;
      for (const r of x.rows) seen.set(r.id, r.unrated ? 0 : r.minor);
      if (x.rows.length < 50) break;
      page++;
    }
    expect(many).toBe(PEOPLE * EACH);
    expect(seen.size).toBe(PEOPLE * EACH);
    const s = sumsOf(
      monthFrom(await wo('wo_money_month', { p_month: first }))!.month,
    );
    expect([...seen.values()].reduce((a, b) => a + b, 0)).toBe(s.paid);
  });
  it('has the payments of one day behind that day', async () => {
    const m = monthFrom(await wo('wo_money_month', { p_month: first }))!.month;
    for (const day of new Set(m.cells.map((c) => c.day))) {
      const x = linesFrom(
        await wo('wo_money_lines', { p_month: first, p_day: day, p_size: 1 }),
      )!;
      expect(x.minor, `day ${day}`).toBe(sumsOf(m, { day }).paid);
    }
  });
  it('finds somebody far beyond the first page, whichever way the name is written', async () => {
    for (const q of ['أحمد الشاذلي', 'احمد الشاذلى']) {
      const x = linesFrom(
        await wo('wo_money_lines', { p_month: first, p_search: q }),
      )!;
      expect(x.count, q).toBe(EACH);
      expect(new Set(x.rows.map((r) => r.client))).toEqual(
        new Set(['أحمد الشاذلي']),
      );
    }
    for (const q of ['%', '_', "'"])
      expect(
        linesFrom(await wo('wo_money_lines', { p_month: first, p_search: q }))!
          .count,
        q,
      ).toBe(0);
  });
});

describe('what is open', () => {
  it('is one number on Home, Priorities and here', async () => {
    const o = openFrom(await wo('wo_money_open'))!;
    const you = ((await home('wo_home_turns')) as { you: Raw }).you;
    expect(o.late.count).toBe(PEOPLE);
    expect(o.late.count).toBe(you.payments);
    expect(o.late.others).toEqual([expect.objectContaining({ cur: 'USD' })]);
    const [want] =
      await db`select sum(amount_minor) filter (where currency = 'EGP')::text as egp, sum(amount_minor) filter (where currency = 'USD')::text as usd
        from public.subscription_installments where subscription_id = any(${made}::uuid[]) and seq = ${EACH + 1}`;
    expect(String(o.late.minor)).toBe(want!.egp);
    expect(String(o.late.others[0]!.minor)).toBe(want!.usd);
  });
  it('lists everybody once over its pages, and finds the last of them', async () => {
    const seen = new Set<string>();
    for (let p = 1; p <= 7; p++)
      for (const r of openPageFrom(
        await wo('wo_money_open_page', { p_kind: 'late', p_page: p }),
        today,
      )!.rows)
        seen.add(r.id);
    expect(seen.size).toBe(PEOPLE);
    const x = openPageFrom(
      await wo('wo_money_open_page', {
        p_kind: 'late',
        p_search: 'احمد الشاذلى',
      }),
      today,
    )!;
    expect(x).toMatchObject({ count: 1 });
    expect(x.rows[0]!.part).toEqual([EACH + 1, EACH + 1]);
  });
});

/** A real purchase of three payments in dollars, its first one paid. */
async function real() {
  const g = await clientContext();
  const p = await bought(g);
  return { g, p };
}
const collect = (
  tx: TransactionSql,
  g: Ctx,
  p: Awaited<ReturnType<typeof bought>>,
  seq: number,
) =>
  sqlPay(tx, g.woA.userId, 'collect', {
    ...paymentRequest(g, p),
    request_key: randomUUID(),
    obligation_id: p.rows[seq - 1]!.id,
    expected_installment_seq: seq,
  });

describe('one client', () => {
  it('opens from the instalment, the payment and the subscription; a payment taken back is open again', async () => {
    const { g, p } = await real();
    const event = p.approved.receipt!.event_id as string;
    await probe(async (tx) => {
      await activate(tx, g, p);
      const plan = async (id: string) =>
        planFrom(
          await ask(tx, g.woA.userId, 'wo_money_plan', {
            p_workspace: g.wsA.id,
            p_id: id,
          }),
          id,
        )!;
      for (const id of [p.rows[1]!.id as string, event, p.sid]) {
        const x = await plan(id);
        expect(x.sub).toBe(p.sid);
        expect(x.steps.map((s) => [s.n, !!s.paid, s.payable])).toEqual([
          [1, true, false],
          [2, false, true],
          [3, false, false],
        ]);
      }
      const undone = await sqlPay(
        tx,
        g.po.userId,
        'correct',
        paymentRequest(g, p, 'correct'),
      );
      expect(undone.status).toBe('ok');
      const x = await plan(p.sid);
      expect(x.steps[0]).toMatchObject({ payable: true, revision: 2 });
      expect(x.steps[0]).not.toHaveProperty('paid');
      const lines = linesFrom(
        await ask(tx, g.woA.userId, 'wo_money_lines', {
          p_workspace: g.wsA.id,
          p_month: first,
        }),
      )!;
      expect(lines.lines).toBe(0);
    });
  });
  it('opens an upgrade with the term it was added to, under the name that term was sold as', async () => {
    const { g, p } = await real();
    await probe(async (tx) => {
      await activate(tx, g, p);
      const [sold] =
        await tx`select offer_id, app_private.wo_pack_label(name_en, duration_days) as name from public.package_versions where id = ${g.p.versionId}`;
      const bigger = randomUUID();
      const add = async (
        kind: 'renewal' | 'upgrade',
        n: number,
        at: string,
      ) => {
        const id = randomUUID();
        if (kind === 'renewal') {
          await tx`insert into public.subscription_renewals(id,workspace_id,client_id,predecessor_subscription_id,subscription_id,package_offer_id,package_version_id,expected_revision,recording_date,service_start_date,service_end_exclusive,recorded_by,recorded_at)
            values(${id},${g.wsA.id},${p.t.id},${p.sid},${p.sid},${sold!.offer_id as string},${g.p.versionId},${n},${today}::date,${today}::date,${today}::date + 61,${g.po.userId},${today}::date + ${at}::time)`;
          await tx`insert into public.subscription_installments(workspace_id,subscription_id,renewal_id,renewal_commission_rate_bp,seq,amount_minor,currency,issued_day_offset,due_on,source_kind)
            values(${g.wsA.id},${p.sid},${id},1000,4,500,'USD',0,${today}::date,'renewal_schedule')`;
        } else
          await tx`insert into public.subscription_upgrades(id,workspace_id,client_id,subscription_id,operation_id,package_offer_id,package_version_id,tier_rank,package_price_minor,currency,commission_rate_bp,duration_days,credit_minor,additional_payment_minor,commission_minor,expected_revision,recorded_by,recorded_at)
            values(${id},${g.wsA.id},${p.t.id},${p.sid},${randomUUID()},${sold!.offer_id as string},${bigger},2,2000,'USD',1000,90,1200,800,80,${n},${g.po.userId},${today}::date + ${at}::time)`;
        return id;
      };
      const open = async (id: string) =>
        planFrom(
          await ask(tx, g.woA.userId, 'wo_money_plan', {
            p_workspace: g.wsA.id,
            p_id: id,
          }),
          id,
        )!;
      await tx`set local session_replication_role = replica`;
      await tx`insert into public.package_versions select (jsonb_populate_record(v, jsonb_build_object('id', ${bigger}::uuid, 'version', 990, 'name_en', 'Bigger', 'duration_days', 90))).* from public.package_versions v where v.id = ${g.p.versionId}`;
      const early = await add('upgrade', 0, '01:00');
      const renewal = await add('renewal', 1, '02:00');
      const late = await add('upgrade', 2, '03:00');
      const refund = randomUUID();
      await tx`insert into public.refund_allocation_events(id,workspace_id,subscription_id,refund_operation_id,source_upgrade_id,amount_minor,commission_minor,currency,effective_on,recorded_by)
        values(${refund},${g.wsA.id},${p.sid},${randomUUID()},${early},-100,-10,'USD',${today}::date,${g.po.userId})`;
      await tx`set local session_replication_role = origin`;
      const [part] =
        await tx`select id from public.subscription_installments where renewal_id = ${renewal}`;
      // Added before the renewal: the first purchase, with its three parts and only its own upgrade.
      for (const id of [early, refund, p.rows[0]!.id as string]) {
        const x = await open(id);
        expect(x.steps.map((q) => q.of)).toEqual([3, 3, 3]);
        expect(x.ups.map((q) => q.id)).toEqual([early]);
        expect(x.termName).toBe(unbroken(sold!.name as string));
        expect(x.packName).toContain('Bigger');
      }
      // Added while the renewed term runs: that term.
      for (const id of [late, part!.id as string]) {
        const x = await open(id);
        expect(x.steps.map((q) => q.of)).toEqual([1]);
        expect(x.ups.map((q) => q.id)).toEqual([late]);
        expect(x.termName).toBe(unbroken(sold!.name as string));
      }
    });
  });
  it('counts a renewal from one, and still names its instalments by their own number', async () => {
    const { g, p } = await real();
    await probe(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const id = randomUUID();
      const [offer] =
        await tx`select offer_id from public.package_versions where id = ${g.p.versionId}`;
      await tx`insert into public.subscription_renewals(id,workspace_id,client_id,predecessor_subscription_id,subscription_id,package_offer_id,package_version_id,expected_revision,recording_date,service_start_date,service_end_exclusive,recorded_by)
        values(${id},${g.wsA.id},${p.t.id},${p.sid},${p.sid},${offer!.offer_id as string},${g.p.versionId},0,${today}::date,${today}::date + 1,${today}::date + 62,${g.po.userId})`;
      for (const seq of [4, 5])
        await tx`insert into public.subscription_installments(workspace_id,subscription_id,renewal_id,renewal_commission_rate_bp,seq,amount_minor,currency,issued_day_offset,due_on,source_kind)
          values(${g.wsA.id},${p.sid},${id},1000,${seq},500,'USD',${(seq - 4) * 30},${today}::date + ${(seq - 4) * 30}::int,'renewal_schedule')`;
      await tx`set local session_replication_role = origin`;
      const [row] =
        await tx`select id from public.subscription_installments where renewal_id = ${id} and seq = 4`;
      const x = planFrom(
        await ask(tx, g.woA.userId, 'wo_money_plan', {
          p_workspace: g.wsA.id,
          p_id: row!.id as string,
        }),
        'x',
      )!;
      expect(x.steps.map((s) => [s.seq, s.n, s.of])).toEqual([
        [4, 1, 2],
        [5, 2, 2],
      ]);
    });
  });
});

describe('moving to a bigger package', () => {
  let g: Ctx, p: Awaited<ReturnType<typeof bought>>, target: string;
  beforeAll(async () => {
    ({ g, p } = await real());
    const versionId = checked(
      await publish(g, g.p.id, {
        tier_rank: 2,
        price_minor: '1600',
        currency: 'USD',
        commission_rate_bp: 2500,
      }),
    ) as string;
    target = checked(
      await g.po.client
        .from('package_offers')
        .select('id')
        .eq('current_version_id', versionId)
        .single(),
    ).id as string;
    checked(
      await g.po.client.rpc('set_package_offer_available', {
        workspace_id: g.wsA.id,
        offer_id: target,
        available: true,
      }),
    );
  });
  const options = (tx: TransactionSql, user: string | null) =>
    ask(tx, user, 'staff_upgrade_options', {
      p_workspace: g.wsA.id,
      p_subscription: p.sid,
    });
  const move = (tx: TransactionSql, user: string, more: Raw = {}) =>
    ask(tx, user, 'po_finance_upgrade', {
      p_upgrade: {
        ws: g.wsA.id,
        client: p.t.id,
        sub: p.sid,
        offer: target,
        add: '400',
        cur: 'USD',
        rev: '0',
        key: randomUUID(),
        ...more,
      },
    });
  const count = async (tx: TransactionSql) =>
    (
      await tx`select count(*)::int as n from public.subscription_upgrades where subscription_id = ${p.sid}`
    )[0]!.n as number;
  const paid = async (tx: TransactionSql) => {
    await activate(tx, g, p);
    for (const seq of [2, 3])
      expect((await collect(tx, g, p, seq)).status).toBe('ok');
  };

  it('waits until the agreed payments are in, and says how much', async () => {
    await probe(async (tx) => {
      await activate(tx, g, p);
      const x = upgradeFrom(await options(tx, g.woA.userId))!;
      expect(x).toEqual({ rev: 0, why: 'owes', owes: 800, offers: [] });
      expect((await move(tx, g.woA.userId)).status).not.toBe('ok');
      expect(await count(tx)).toBe(0);
    });
  });
  it('is open to the owner, Sales and the Platform Owner at one price, to nobody else', async () => {
    await probe(async (tx) => {
      await paid(tx);
      for (const user of [g.woA.userId, g.salesA.userId, g.po.userId]) {
        const x = upgradeFrom(await options(tx, user))!;
        expect(x.offers).toEqual([
          expect.objectContaining({ id: target, price: 1600, add: 400 }),
        ]);
      }
      for (const user of [g.trainerA.userId, g.trainerB.userId]) {
        expect(await refused(tx, () => options(tx, user))).toMatch(/^42501/);
        expect(await refused(tx, () => move(tx, user))).toMatch(/^42501/);
      }
      expect(await refused(tx, () => options(tx, null))).toMatch(/^42501/);
      expect(await count(tx)).toBe(0);
    });
  });
  it('tells a gym nothing that belongs to LIFTER', async () => {
    await probe(async (tx) => {
      await paid(tx);
      const x = await options(tx, g.woA.userId);
      expect(Object.keys(x).sort()).toEqual(
        ['client_id', 'currency', 'offers', 'owes', 'rev', 'status'].filter(
          (k) => k in x,
        ),
      );
      expect(Object.keys((x.offers as Raw[])[0]!).sort()).toEqual([
        'add',
        'credit',
        'days',
        'id',
        'name',
        'price',
        'until',
      ]);
      expect(JSON.stringify(x)).not.toMatch(
        /coach|point|refund|share|commission|"back"|salary/i,
      );
    });
  });
  it.each([['the owner'], ['Sales']])(
    'writes nothing at another price, then upgrades once however often %s presses',
    async (who) => {
      await probe(async (tx) => {
        await paid(tx);
        const user = who === 'Sales' ? g.salesA.userId : g.woA.userId;
        for (const more of [{ add: '399' }, { cur: 'EGP' }])
          expect(await refused(tx, () => move(tx, user, more))).toMatch(
            /upgrade_price_changed/,
          );
        expect(await count(tx)).toBe(0);
        const key = randomUUID();
        const one = await move(tx, user, { key });
        expect(one).toMatchObject({ status: 'ok' });
        expect(await move(tx, user, { key })).toEqual(one);
        expect((await move(tx, user)).status).not.toBe('ok');
        expect(await count(tx)).toBe(1);
        const x = planFrom(
          await ask(tx, g.woA.userId, 'wo_money_plan', {
            p_workspace: g.wsA.id,
            p_id: one.id as string,
          }),
          'x',
        )!;
        expect(x.ups).toEqual([
          expect.objectContaining({ id: one.id, minor: 400 }),
        ]);
      });
    },
  );
  /**
   * `had` is what they paid for the package they are on; `credit` is what an upgrade takes off. Until a renewal begins they are one number.
   * Then they part on purpose: a renewal, and every upgrade before it, is no credit (013 FR-038 and its addendum of 2026-12-27).
   */
  const both = async (tx: TransactionSql) => {
    const x = planFrom(
      await ask(tx, g.woA.userId, 'wo_money_plan', {
        p_workspace: g.wsA.id,
        p_id: p.sid,
      }),
      'x',
    )!;
    const [c] =
      await tx`select app_private.subscription_upgrade_credit(${g.wsA.id}, ${p.sid})::int as credit`;
    const offer = (
      (await options(tx, g.woA.userId)).offers as { credit: string }[]
    )[0];
    // What the offers say is that same rule.
    if (offer) expect(Number(offer.credit)).toBe(c!.credit);
    return { had: x.had, credit: c!.credit as number, offered: !!offer };
  };
  const back = (
    tx: TransactionSql,
    event: string,
    obligation: string,
    n: number,
  ) =>
    tx`insert into public.refund_allocation_events(workspace_id,subscription_id,refund_operation_id,source_collection_event_id,obligation_id,amount_minor,commission_minor,currency,effective_on,recorded_by)
      values(${g.wsA.id},${p.sid},${randomUUID()},${event},${obligation},${-n},0,'USD',${today}::date,${g.po.userId})`;
  /** A renewal of 500, paid, that begins so many days from today. */
  const renew = async (tx: TransactionSql, days: number, revision: number) => {
    const [id, part, event] = [randomUUID(), randomUUID(), randomUUID()];
    const [v] =
      await tx`select offer_id from public.package_versions where id = ${g.p.versionId}`;
    await tx`insert into public.subscription_renewals(id,workspace_id,client_id,predecessor_subscription_id,subscription_id,package_offer_id,package_version_id,expected_revision,recording_date,service_start_date,service_end_exclusive,recorded_by)
      values(${id},${g.wsA.id},${p.t.id},${p.sid},${p.sid},${v!.offer_id as string},${g.p.versionId},${revision},${today}::date,${today}::date + ${days}::int,${today}::date + ${days + 61}::int,${g.po.userId})`;
    await tx`insert into public.subscription_installments(id,workspace_id,subscription_id,renewal_id,renewal_commission_rate_bp,seq,amount_minor,currency,issued_day_offset,due_on,source_kind)
      values(${part},${g.wsA.id},${p.sid},${id},1000,4,500,'USD',0,${today}::date,'renewal_schedule')`;
    await tx`insert into public.payment_events(id,workspace_id,subscription_id,obligation_id,installment_seq,revision,kind,amount_minor,currency,commission_minor,collected_on,effective_on,recorded_by,operation_id)
      values(${event},${g.wsA.id},${p.sid},${part},4,1,'collection',500,'USD',50,${today}::date,${today}::date,${g.po.userId},${randomUUID()})`;
    return { id, part, event };
  };
  const quietly = async <T>(tx: TransactionSql, job: () => Promise<T>) => {
    await tx`set local session_replication_role = replica`;
    const x = await job();
    await tx`set local session_replication_role = origin`;
    return x;
  };
  it('says what they paid for the package they are on, less what went back', async () => {
    await probe(async (tx) => {
      await paid(tx);
      expect(await both(tx)).toEqual({
        had: 1200,
        credit: 1200,
        offered: true,
      });
      await quietly(tx, () =>
        back(
          tx,
          p.approved.receipt!.event_id as string,
          p.rows[0]!.id as string,
          100,
        ),
      );
      expect(await both(tx)).toEqual({
        had: 1100,
        credit: 1100,
        offered: true,
      });
      // Paid ahead: it has not begun, so nothing changes.
      const r = await quietly(tx, () => renew(tx, 1, 0));
      expect(await both(tx)).toEqual({
        had: 1100,
        credit: 1100,
        offered: true,
      });
      // It begins: they paid 500 for it, and an upgrade still credits the first purchase alone.
      await quietly(
        tx,
        () =>
          tx`update public.subscription_renewals set service_start_date = ${today}::date where id = ${r.id}`,
      );
      expect(await both(tx)).toEqual({ had: 500, credit: 1100, offered: true });
      // Something of it went back: no more than what is left of it.
      await quietly(tx, () => back(tx, r.event, r.part, 50));
      expect(await both(tx)).toEqual({ had: 450, credit: 450, offered: true });
    });
  });
  it('counts an earlier upgrade as paid beside a renewal paid ahead, though it is no credit any more', async () => {
    await probe(async (tx) => {
      await paid(tx);
      expect(await move(tx, g.woA.userId)).toMatchObject({ status: 'ok' });
      expect(await both(tx)).toMatchObject({ had: 1600, credit: 1600 });
      await quietly(tx, () => renew(tx, 1, 1));
      expect(await both(tx)).toMatchObject({ had: 1600, credit: 1200 });
    });
  });
  it('leaves refunds, corrections and smaller packages with LIFTER', async () => {
    await probe(async (tx) => {
      await paid(tx);
      for (const user of [g.woA.userId, g.salesA.userId]) {
        expect(
          await refused(tx, () =>
            ask(tx, user, 'po_finance_purchase', { p_subscription: p.sid }),
          ),
        ).toMatch(/^42501/);
        const undo = await sqlPay(
          tx,
          user,
          'correct',
          paymentRequest(g, p, 'correct'),
        );
        expect(undo.status).not.toBe('ok');
      }
    });
  });
});
