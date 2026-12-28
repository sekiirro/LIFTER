import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anonClient, createStaff, sql, twoWorkspaceFixture } from './harness';

const db = sql();
const undo = new Error('rollback command center fixture');
let f: Awaited<ReturnType<typeof twoWorkspaceFixture>>;

beforeAll(async () => {
  f = await twoWorkspaceFixture();
});
afterAll(async () => {
  await db.end();
});

type Tx = TransactionSql;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- answers are checked by value, not by type
type Json = Record<string, any>;

/** Rows written without triggers, read by the real functions as the Platform Owner, then rolled back. */
async function scene(work: (tx: Tx) => Promise<void>) {
  await db
    .begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`select set_config('request.jwt.claims',
        ${JSON.stringify({ sub: f.po.userId, role: 'authenticated' })},true)`;
      await work(tx);
      throw undo;
    })
    .catch((error: unknown) => {
      if (error !== undo) throw error;
    });
}

const id = async (tx: Tx) =>
  (await tx`select gen_random_uuid() as id`)[0]!.id as string;

/** A workspace with one package on sale, because every report reads a client through its package. */
async function workspace(tx: Tx, name: string) {
  const [ws, pack, offer, version] = [
    await id(tx),
    await id(tx),
    await id(tx),
    await id(tx),
  ];
  await tx`insert into public.workspaces(id,name,slug,created_by)
    values(${ws},${name},${`cc-${ws}`},${f.po.userId})`;
  await tx`insert into public.packages(id,workspace_id,code,created_by,market,type)
    values(${pack},${ws},${`cc-${pack}`},${f.po.userId},'International','Year-round')`;
  await tx`insert into public.package_offers(id,workspace_id,package_id,duration_days,tier_rank,current_version_id)
    values(${offer},${ws},${pack},61,1,${version})`;
  await tx`insert into public.package_versions(id,workspace_id,offer_id,version,name_ar,name_en,price_minor,
      currency,commission_rate_bp,duration_days,published_by,market,type)
    values(${version},${ws},${offer},1,'Fixture','Fixture',1000,'USD',0,61,${f.po.userId},
      'International','Year-round')`;
  return ws;
}

/** Client codes use an alphabet without 0, 1, I and O. */
let codes = 0;
const code = () =>
  String(++codes).padStart(8, '0').replaceAll('0', 'A').replaceAll('1', 'B');

/** An approved client with one subscription. `joined` is a Cairo date and time. */
async function client(tx: Tx, ws: string, joined: string) {
  const [c, s] = [await id(tx), await id(tx)];
  const [sold] =
    await tx`select id from public.package_versions where workspace_id=${ws}`;
  const version = sold!.id as string;
  await tx`insert into public.clients(id,workspace_id,auth_user_id,package_version_id,
      email_normalized,phone_e164,name,approval_state,client_code,created_at)
    values(${c},${ws},${c},${version},${`${c}@example.test`},
      ${`+20${String(parseInt(c.slice(0, 8), 16))
        .padStart(10, '1')
        .slice(0, 10)}`},
      'Command center client','approved',${code()},
      ${joined}::text::timestamp at time zone 'Africa/Cairo')`;
  await tx`insert into public.subscriptions(id,workspace_id,client_id,package_version_id,
      price_minor,currency,commission_rate_bp,duration_days,created_by)
    values(${s},${ws},${c},${version},1000,'USD',0,61,${f.po.userId})`;
  return { c, s };
}

/** One collected payment. `rate` null leaves the snapshot pending; undefined writes no snapshot at all. */
async function paid(
  tx: Tx,
  ws: string,
  s: string,
  at: string,
  minor: number,
  currency: string,
  rate?: string | null,
) {
  const [event, obligation, operation] = [
    await id(tx),
    await id(tx),
    await id(tx),
  ];
  await tx`insert into public.payment_events(id,workspace_id,subscription_id,obligation_id,
      installment_seq,revision,kind,amount_minor,currency,commission_minor,effective_on,
      collected_on,recorded_by,operation_id,recorded_at)
    values(${event},${ws},${s},${obligation},1,1,'collection',${minor},${currency},0,
      ${at}::text::date,${at}::text::date,${f.po.userId},${operation},
      ${at}::text::timestamp at time zone 'Africa/Cairo')`;
  if (rate !== undefined && currency !== 'EGP')
    await tx`insert into app_private.package_reporting_fx_snapshots(workspace_id,payment_event_id,
        status,source_currency,target_currency,provider_key,rate,publication_date,transaction_at,exact_egp_minor)
      values(${ws},${event},${rate === null ? 'pending' : 'ready'},${currency},'EGP',
        ${currency === 'SAR' ? 'SAMA' : 'CBE'},${rate},${rate === null ? null : at}::text::date,
        ${at}::text::timestamp at time zone 'Africa/Cairo',
        ${rate === null ? null : rate}::numeric * ${minor})`;
  return { event, obligation };
}

async function refund(
  tx: Tx,
  ws: string,
  s: string,
  of: { event: string; obligation: string },
  on: string,
  minor: number,
  currency: string,
) {
  await tx`insert into public.refund_allocation_events(workspace_id,subscription_id,
      refund_operation_id,obligation_id,source_collection_event_id,amount_minor,commission_minor,
      currency,effective_on,recorded_by,recorded_at)
    values(${ws},${s},gen_random_uuid(),${of.obligation},${of.event},${-minor},0,${currency},
      ${on}::text::date,${f.po.userId},${on}::text::timestamp at time zone 'Africa/Cairo')`;
}

const month = async (tx: Tx, back = 0) =>
  (
    await tx`select to_char(date_trunc('month', statement_timestamp() at time zone 'Africa/Cairo')
      - make_interval(months => ${back}),'YYYY-MM-DD') as m`
  )[0]!.m as string;

const read = async (tx: Tx, query: ReturnType<Tx>) =>
  ((await query)[0] as Json).value as Json;

const waiting = (tx: Tx, ws: string | null, m: string | null = null) =>
  read(
    tx,
    tx`select public.po_platform_fx_waiting(${ws}::uuid,${m}::date) as value`,
  );
const aggregate = (tx: Tx, ws: string | null, m: string) =>
  read(
    tx,
    tx`select public.po_reporting_aggregate(${ws}::uuid,${m}::date,null) as value`,
  );
const compare = (tx: Tx, m: string) =>
  read(tx, tx`select public.po_platform_month_compare(${m}::date) as value`);

const pendingOf = (report: Json) =>
  (report.workspaces as Json[]).reduce(
    (sum, row) => sum + (row.pending_fx_count as number),
    0,
  );

describe('waiting for an exchange rate', () => {
  it('counts payments, transactions and missing rates apart, and agrees with Reports and Priorities', async () => {
    await scene(async (tx) => {
      const m = await month(tx);
      const day = `${m.slice(0, 8)}01 10:00`;
      const ws = await workspace(tx, 'Rates');
      const { s } = await client(tx, ws, day);
      const first = await paid(tx, ws, s, day, 500, 'USD', null);
      await paid(tx, ws, s, day, 700, 'USD', null);
      // No snapshot row at all waits just the same.
      await paid(tx, ws, s, day, 900, 'SAR');
      await paid(tx, ws, s, day, 1100, 'USD', '50');
      await paid(tx, ws, s, day, 1300, 'EGP');
      await refund(tx, ws, s, first, day.slice(0, 10), 100, 'USD');

      const all = await waiting(tx, ws);
      expect(all).toMatchObject({
        status: 'ok',
        payments: 3,
        corrections: 0,
        refunds: 1,
        transactions: 4,
        missing_rates: 2,
      });
      expect(all.rates).toEqual([
        {
          currency: 'SAR',
          day: day.slice(0, 10),
          payments: 1,
          transactions: 1,
        },
        {
          currency: 'USD',
          day: day.slice(0, 10),
          payments: 2,
          transactions: 3,
        },
      ]);
      expect(all.workspaces).toHaveLength(1);

      const inMonth = await waiting(tx, ws, m);
      expect(inMonth.transactions).toBe(4);
      expect(pendingOf(await aggregate(tx, ws, m))).toBe(inMonth.transactions);

      const [feed] = await tx`select sum(quantity)::integer as n
        from app_private.po_priority_source()
        where kind = 'fx_pending' and workspace_id = ${ws}`;
      expect(feed!.n).toBe(all.payments);

      const [settled] = await tx`with done as (
          update app_private.package_reporting_fx_snapshots set status='ready',rate=50,
            publication_date=${day}::text::date,exact_egp_minor=50 * 500
          where payment_event_id=${first.event} returning 1)
        select count(*)::integer as n from done`;
      expect(settled!.n).toBe(1);
      // Its refund uses the same rate, so both leave together.
      expect(await waiting(tx, ws)).toMatchObject({
        payments: 2,
        refunds: 0,
        transactions: 2,
      });
    });
  });

  it('does not claim a number of rates when a refund has no known rate day', async () => {
    await scene(async (tx) => {
      const m = await month(tx);
      const ws = await workspace(tx, 'Upgrade refund');
      const { s } = await client(tx, ws, `${m} 10:00`);
      await tx`insert into public.refund_allocation_events(workspace_id,subscription_id,
          refund_operation_id,source_upgrade_id,amount_minor,commission_minor,currency,effective_on,recorded_by)
        values(${ws},${s},gen_random_uuid(),gen_random_uuid(),-100,0,'USD',${m}::date,${f.po.userId})`;
      expect(await waiting(tx, ws)).toMatchObject({
        payments: 0,
        refunds: 1,
        transactions: 1,
        missing_rates: null,
        rates: [],
      });
      expect(pendingOf(await aggregate(tx, ws, m))).toBe(1);
    });
  });
});

describe('due calendar', () => {
  it('totals every installment beyond one page and equals the queue it summarises', async () => {
    await scene(async (tx) => {
      const ws = await workspace(tx, 'Due');
      const { s } = await client(tx, ws, `${await month(tx)} 10:00`);
      await tx`insert into public.subscription_installments(workspace_id,subscription_id,seq,amount_minor,
          currency,issued_day_offset,source_kind,renewal_id,renewal_commission_rate_bp,due_on)
        select ${ws},${s},n,100 + n,case when n % 3 = 0 then 'USD' else 'EGP' end,0,'renewal_schedule',
          gen_random_uuid(),0,(statement_timestamp() at time zone 'Africa/Cairo')::date + (n % 17) - 4
        from generate_series(1,250) n`;
      const [paidOne] = await tx`select id,seq,amount_minor,currency
        from public.subscription_installments where workspace_id=${ws} and seq=7`;
      await tx`insert into public.payment_events(workspace_id,subscription_id,obligation_id,installment_seq,
          revision,kind,amount_minor,currency,commission_minor,effective_on,collected_on,recorded_by,operation_id)
        values(${ws},${s},${paidOne!.id},7,1,'collection',${paidOne!.amount_minor},${paidOne!.currency},0,
          current_date,current_date,${f.po.userId},gen_random_uuid())`;

      const calendar = await read(
        tx,
        tx`select public.po_platform_due_calendar(${ws}::uuid,14) as value`,
      );
      expect(calendar.status).toBe('ok');

      const rows: Json[] = [];
      for (const status of ['overdue', 'upcoming']) {
        let cursor: Json | null = null;
        do {
          const page: Json = await read(
            tx,
            tx`select public.po_platform_payment_queue(${status},${ws}::uuid,100,
              ${cursor?.due_on ?? null}::date,${cursor?.id ?? null}::uuid,14) as value`,
          );
          expect(page.status).toBe('ok');
          rows.push(...(page.items as Json[]).map((r) => ({ ...r, status })));
          cursor = page.next_cursor as Json | null;
        } while (cursor);
      }
      expect(rows.length).toBeGreaterThan(200);
      const total = (picked: Json[]) => {
        const by = new Map<string, { count: number; sum: bigint }>();
        for (const r of picked) {
          const was = by.get(r.currency) ?? { count: 0, sum: 0n };
          by.set(r.currency, {
            count: was.count + 1,
            sum: was.sum + BigInt(r.amount_minor),
          });
        }
        return [...by]
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([currency, v]) => ({
            currency,
            count: v.count,
            amount_minor: String(v.sum),
          }));
      };
      const late = rows.filter((r) => r.status === 'overdue');
      const coming = rows.filter((r) => r.status === 'upcoming');
      expect(calendar.overdue).toEqual(total(late));
      expect(calendar.upcoming).toEqual(total(coming));
      expect(calendar.oldest_due_on).toBe(late[0]!.due_on);
      const days = [...new Set(coming.map((r) => r.due_on as string))].sort();
      expect(calendar.days).toEqual(
        days.flatMap((due_on) =>
          total(coming.filter((r) => r.due_on === due_on)).map((t) => ({
            due_on,
            ...t,
          })),
        ),
      );
      expect(calendar.workspaces).toEqual([
        expect.objectContaining({
          workspace_id: ws,
          workspace_name: 'Due',
          overdue_count: late.length,
          upcoming_count: coming.length,
        }),
      ]);
      const [feed] =
        await tx`select quantity from app_private.po_priority_source()
        where kind='overdue' and workspace_id=${ws}`;
      expect(feed!.quantity).toBe(late.length);
    });
  });
});

describe('month beside month', () => {
  it('equals the report for both months, and the earlier month at the same day and time', async () => {
    await scene(async (tx) => {
      const [now, before] = [await month(tx), await month(tx, 1)];
      const ws = await workspace(tx, 'Months');
      const [edge] = await tx`with t as (
          select statement_timestamp() at time zone 'Africa/Cairo' as here)
        select to_char(least(${before}::text::timestamp + (here - ${now}::text::timestamp),${now}::text::timestamp)
            - interval '1 second','YYYY-MM-DD HH24:MI:SS') as inside,
          to_char(${now}::text::timestamp - interval '1 second','YYYY-MM-DD HH24:MI:SS') as last,
          here < ${now}::text::timestamp + interval '27 days' as open from t`;
      const early = await client(tx, ws, edge!.inside);
      await client(tx, ws, edge!.last);
      const mine = await client(tx, ws, `${now} 00:00`);
      await paid(tx, ws, early.s, edge!.inside, 1001, 'USD', '50.0005');
      await paid(tx, ws, early.s, edge!.last, 2000, 'EGP');
      const back = await paid(
        tx,
        ws,
        mine.s,
        `${now} 00:00`,
        3000,
        'USD',
        '49.5',
      );
      await paid(tx, ws, mine.s, `${now} 00:00`, 10, 'USD', null);
      await refund(tx, ws, mine.s, back, now, 500, 'USD');

      const both = await compare(tx, now);
      expect(both).toMatchObject({ status: 'ok', running: true });
      const row = (both.workspaces as Json[]).find(
        (r) => r.workspace_id === ws,
      )!;
      for (const [key, m] of [
        ['now', now],
        ['previous', before],
      ] as const) {
        const report = await aggregate(tx, ws, m);
        const money = (report.currency_totals as Json[]).reduce(
          (sum, r) => sum + BigInt(r.converted_egp_minor ?? '0'),
          0n,
        );
        expect(row[key].egp_minor, key).toBe(String(money));
        expect(row[key].fx_waiting, key).toBe(pendingOf(report));
      }
      expect(row.now).toMatchObject({ clients: 1, fx_waiting: 1 });
      expect(row.previous.clients).toBe(2);
      // On the last days of a month the whole earlier month has been reached.
      if (edge!.open)
        expect(row.same_point).toEqual({
          clients: 1,
          egp_minor: '50051',
          fx_waiting: 0,
        });

      const closed = await compare(tx, before);
      expect(closed.running).toBe(false);
      const old = (closed.workspaces as Json[]).find(
        (r) => r.workspace_id === ws,
      )!;
      expect(old.same_point).toBeNull();
      expect(old.now).toEqual(row.previous);
    });
  });
});

describe('every workspace', () => {
  it('returns more than a hundred in one read, and seats only where a limit is set', async () => {
    await scene(async (tx) => {
      await tx`insert into public.workspaces(name,slug,created_by)
        select 'Scale ' || n,'cc-scale-' || gen_random_uuid(),${f.po.userId} from generate_series(1,130) n`;
      const ws = await workspace(tx, 'Full');
      await tx`insert into public.workspace_memberships(workspace_id,user_id,granted_by)
        values(${ws},${f.trainerA.userId},${f.po.userId})`;
      await tx`insert into public.workspace_limits(workspace_id,max_trainers) values(${ws},1)`;
      await tx`insert into public.clients(workspace_id,auth_user_id,package_version_id,email_normalized,
          phone_e164,name,approval_state,client_code)
        select w.id,gen_random_uuid(),gen_random_uuid(),w.id || '@example.test',
          '+2012' || lpad((row_number() over ())::text,8,'0'),'Scale client','approved','ABCDEFGH'
        from public.workspaces w where w.name like 'Scale %'`;

      const counts = await read(
        tx,
        tx`select public.po_platform_client_counts(null,1000,null,336) as value`,
      );
      expect(counts.workspaces.length).toBeGreaterThanOrEqual(130);
      const seats = await read(
        tx,
        tx`select public.po_platform_capacity() as value`,
      );
      const full = (seats.workspaces as Json[]).find(
        (r) => r.workspace_id === ws,
      )!;
      const single = await read(
        tx,
        tx`select public.po_workspace_capacity(${ws}::uuid) as value`,
      );
      expect(full.seats).toEqual(single.seats);
      expect(
        (seats.workspaces as Json[]).every((r) =>
          (r.seats as Json[]).some((seat) => seat.limit !== null),
        ),
      ).toBe(true);
      const [feed] = await tx`select count(*)::integer as n
        from app_private.po_priority_source() where kind='capacity' and workspace_id=${ws}`;
      expect(feed!.n).toBe(1);
      const all = await compare(tx, await month(tx));
      expect(all.workspaces.length).toBeGreaterThanOrEqual(130);
    });
  });
});

describe('who may read, and what is refused', () => {
  const calls = [
    ['po_platform_fx_waiting', {}],
    ['po_platform_due_calendar', {}],
    ['po_platform_capacity', {}],
    ['po_platform_month_compare', { p_month_start: '2026-12-01' }],
    ['po_platform_client_counts', {}],
  ] as const;

  it('answers the Platform Owner only', async () => {
    const actors = {
      workspace_owner: f.woA.client,
      trainer: f.trainerA.client,
      sales: f.salesA.client,
      no_profile: (await createStaff(null, 'cc-client')).client,
      anonymous: anonClient(),
    };
    for (const [name, args] of calls) {
      const own = await f.po.client.rpc(name, args);
      expect(own.error, name).toBeNull();
      expect(own.data.status, name).toBe('ok');
      for (const [role, actor] of Object.entries(actors))
        expect(
          (await actor.rpc(name, args)).error?.code,
          `${role} ${name}`,
        ).toBe('42501');
    }
  });

  it('refuses a wrong month, horizon, limit or workspace', async () => {
    const nobody = '00000000-0000-4000-8000-000000000000';
    for (const [name, args, status] of [
      [
        'po_platform_fx_waiting',
        { p_month_start: '2026-12-02' },
        'invalid_input',
      ],
      ['po_platform_fx_waiting', { p_workspace_id: nobody }, 'not_found'],
      ['po_platform_due_calendar', { p_horizon_days: 0 }, 'invalid_input'],
      ['po_platform_due_calendar', { p_horizon_days: 366 }, 'invalid_input'],
      ['po_platform_due_calendar', { p_workspace_id: nobody }, 'not_found'],
      [
        'po_platform_month_compare',
        { p_month_start: '2026-12-15' },
        'invalid_input',
      ],
      [
        'po_platform_client_counts',
        { p_workspace_limit: 1001 },
        'invalid_input',
      ],
    ] as const) {
      const result = await f.po.client.rpc(name, args);
      expect(result.error, name).toBeNull();
      expect(result.data, name).toEqual({ status });
    }
  });
});

describe('clients without a coach', () => {
  const directory = async (tx: Tx, filters: Json) => {
    const ids: string[] = [];
    let cursor: string | null = null;
    do {
      const query = tx.json({
        search_tokens: [],
        filters,
        sort: { field: 'status', direction: 'asc' },
        page: { limit: 100, cursor },
      });
      const page = await read(
        tx,
        tx`select public.po_client_directory_v2(${query}) as value`,
      );
      expect(page.status).toBe('ok');
      ids.push(...page.clients.map((row: Json) => row.clientId as string));
      cursor = page.nextCursor as string | null;
    } while (cursor);
    return ids;
  };

  it('are the same people on the card, in every list and in every scope, and never someone waiting for approval', () =>
    scene(async (tx) => {
      const [a, b] = [
        await workspace(tx, 'Coach A'),
        await workspace(tx, 'Coach B'),
      ];
      const inA = [
        (await client(tx, a, '2026-01-05 10:00')).c,
        (await client(tx, a, '2026-01-06 10:00')).c,
      ];
      const inB = [(await client(tx, b, '2026-01-07 10:00')).c];
      const waitingOne = (await client(tx, a, '2026-01-08 10:00')).c;
      await tx`update public.clients set approval_state='pending-approval' where id=${waitingOne}`;
      const leaving = (await client(tx, a, '2026-01-09 10:00')).c;
      await tx`update public.clients set deletion_state='deletion_pending' where id=${leaving}`;
      const turned = (await client(tx, a, '2026-01-10 10:00')).c;
      await tx`update public.clients set approval_state='rejected' where id=${turned}`;

      const card = (ws: string | null) =>
        read(
          tx,
          tx`select public.po_platform_workforce_rollup(${ws}) as value`,
        );
      const platform = await directory(tx, { includeUnassigned: true });
      expect(platform).toHaveLength((await card(null)).unassigned_clients);
      expect(platform).toEqual(expect.arrayContaining([...inA, ...inB]));
      for (const out of [waitingOne, leaving, turned])
        expect(platform).not.toContain(out);

      const scoped = await directory(tx, {
        includeUnassigned: true,
        workspaceIds: [a],
      });
      expect(scoped.sort()).toEqual([...inA].sort());
      expect((await card(a)).unassigned_clients).toBe(2);
      const oneWorkspace = await read(
        tx,
        tx`select public.staff_client_directory_v2(${a},${tx.json({
          search_tokens: [],
          filters: { includeUnassigned: true },
          sort: { field: 'status', direction: 'asc' },
          page: { limit: 100, cursor: null },
        })}) as value`,
      );
      expect(
        oneWorkspace.clients.map((row: Json) => row.clientId).sort(),
      ).toEqual([...inA].sort());
      const facets = await read(
        tx,
        tx`select public.staff_client_trainer_facets(${a}) as value`,
      );
      expect(facets.unassigned_count).toBe(2);
      const first = await read(
        tx,
        tx`select public.unassigned_clients(${a}) as value`,
      );
      expect([...first.client_ids].sort()).toEqual([...inA].sort());

      // People waiting for approval keep a list of their own.
      expect(
        await directory(tx, {
          status: ['pending-approval'],
          workspaceIds: [a],
        }),
      ).toEqual([waitingOne]);
    }));

  it('and every client state opens the same number of clients the card counted', () =>
    scene(async (tx) => {
      const ws = await workspace(tx, 'States');
      const start = async (daysAgo: number) => {
        const { c, s } = await client(tx, ws, '2026-01-05 10:00');
        await tx`insert into public.subscription_activations(workspace_id,subscription_id,activated_at,delivery_event_id)
          values(${ws},${s},now() - make_interval(days => ${daysAgo}),gen_random_uuid())`;
        return c;
      };
      await start(1); // 61 days in all: far from its end
      const soon = await start(52); // ends in about nine days: soon here, not within 72 hours
      await start(80);
      await client(tx, ws, '2026-01-05 10:00');
      const counts = (
        await read(
          tx,
          tx`select public.po_platform_client_counts(null,1,${ws},336) as value`,
        )
      ).totals;
      expect(counts).toMatchObject({
        active: 1,
        expiring: 1,
        expired: 1,
        awaiting_activation: 1,
      });
      const list = (status: string[], expiringHours?: number) =>
        directory(tx, {
          status,
          workspaceIds: [ws],
          ...(expiringHours ? { expiringHours } : {}),
        });
      expect(await list(['expiring'], 336)).toEqual([soon]);
      expect(await list(['active', 'future'], 336)).toHaveLength(counts.active);
      expect(await list(['expired'], 336)).toHaveLength(counts.expired);
      // Without the window the list keeps its own 72 hours.
      expect(await list(['expiring'])).toEqual([]);
      expect(await list(['active', 'future'])).toHaveLength(2);
      const bad = await read(
        tx,
        tx`select public.po_client_directory_v2(${tx.json({
          search_tokens: [],
          filters: { expiringHours: 0 },
          sort: { field: 'status', direction: 'asc' },
          page: { limit: 1, cursor: null },
        })}) as value`,
      );
      expect(bad.status).toBe('invalid_input');
    }));
});
