import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { emptyBook, lay, type Slice } from '../../components/po/finance/port';
import { history, read, shiftMonth } from '../../components/po/finance/model';
import { admin, anonClient, sql } from './harness';
import { clientContext } from './registration-approval-fixture';

/** The three money pages of the platform owner, read and changed the way the pages do it. */
vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({ getActor: async () => null }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: async () => null,
}));

const db = sql();
type Ctx = Awaited<ReturnType<typeof clientContext>>;
type Raw = Record<string, unknown>;
let f: Ctx;
let readFinance: (typeof import('../../lib/platform-owner/finance.server'))['readFinance'];
/** This month, the one before and the one before that, as 2026-12. */
let now: string, last: string, older: string;
const first = (m: string) => `${m}-01`;
const sub = randomUUID(),
  client = randomUUID();
const events: Record<string, string> = {};
/** The pages name a payment after the instalment it paid. */
const parts: Record<string, string> = {};

const po = async <T = Raw>(name: string, args: Raw = {}): Promise<T> => {
  const r = await f.po.client.rpc(name, args);
  if (r.error)
    throw new Error(
      `${r.error.code} ${r.error.message} ${r.error.details ?? ''}`,
    );
  return r.data as T;
};
const book = async (...months: string[]) => {
  const s = (await readFinance(f.po.client, months, true)) as Slice | null;
  if (!s) throw new Error('The pages could not read');
  return lay(emptyBook(s.today), s);
};

beforeAll(async () => {
  f = await clientContext();
  ({ readFinance } = await import('../../lib/platform-owner/finance.server'));
  const [m] =
    await db`select to_char(t,'YYYY-MM') as now, to_char(t - interval '1 month','YYYY-MM') as last,
      to_char(t - interval '2 month','YYYY-MM') as older from (select date_trunc('month', now() at time zone 'Africa/Cairo') as t) x`;
  ({ now, last, older } = m as unknown as Record<
    'now' | 'last' | 'older',
    string
  >);

  // One client whose payments went every way a payment can go.
  await db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    const phone = BigInt(`0x${client.replaceAll('-', '')}`)
      .toString()
      .slice(-10);
    await tx`insert into public.clients(id,workspace_id,auth_user_id,registration_link_id,package_version_id,email_normalized,phone_e164,name,approval_state,client_code)
      values(${client},${f.wsA.id},${randomUUID()},${f.link},${f.p.versionId},${`fin-${client}@example.test`},${`+20${phone}`},'Money fixture','approved',${phone.slice(0, 8).replace(/[01]/g, '7')})`;
    await tx`insert into public.subscriptions(id,workspace_id,client_id,registration_link_id,package_version_id,price_minor,currency,commission_rate_bp,duration_days,created_by)
      values(${sub},${f.wsA.id},${client},${f.link},${f.p.versionId},100000,'EGP',1000,61,${f.po.userId})`;
    let seq = 0;
    const paid = async (
      name: string,
      minor: number,
      cur: string,
      at: string,
      o: { rate?: string | null; undoneAt?: string; on?: string } = {},
    ) => {
      const ob = randomUUID(),
        id = (events[name] = randomUUID());
      parts[name] = `p-${ob}`;
      seq += 1;
      await tx`insert into public.subscription_installments(id,workspace_id,subscription_id,seq,amount_minor,currency,issued_day_offset,source_kind)
        values(${ob},${f.wsA.id},${sub},${seq},${minor},${cur},${seq * 7},'issued_schedule')`;
      const write = async (
        event: string,
        when: string,
        revision: number,
        reverses: string | null,
      ) => {
        const sign = reverses ? -1 : 1;
        await tx`insert into public.payment_events(id,workspace_id,subscription_id,obligation_id,installment_seq,revision,previous_event_id,kind,reverses_event_id,
            amount_minor,currency,commission_minor,collected_on,effective_on,recorded_by,recorded_at,operation_id)
          values(${event},${f.wsA.id},${sub},${ob},${seq},${revision},${reverses},${reverses ? 'correction_reversal' : 'collection'},${reverses},
            ${sign * minor},${cur},${sign * Math.round(minor / 10)},${reverses ? null : (o.on ?? when.slice(0, 10))},${reverses ? when.slice(0, 10) : (o.on ?? when.slice(0, 10))},${f.po.userId},${when},${randomUUID()})`;
        const rate = cur === 'EGP' ? '1' : (o.rate ?? null);
        await tx`insert into app_private.package_reporting_fx_snapshots(workspace_id,payment_event_id,status,source_currency,target_currency,provider_key,rate,publication_date,transaction_at,exact_egp_minor)
          values(${f.wsA.id},${event},${rate ? 'ready' : 'pending'},${cur},'EGP',${cur === 'EGP' ? null : 'CBE'},${rate},${rate && cur !== 'EGP' ? when.slice(0, 10) : null},${when},
            ${rate}::numeric * ${sign * minor}::numeric)`;
      };
      await write(id, at, 1, null);
      if (o.undoneAt)
        await write((events[`${name}-undo`] = randomUUID()), o.undoneAt, 2, id);
      return { ob, id };
    };
    const noon = (month: string, day: string) => `${month}-${day}T10:00:00Z`;
    await paid('plain', 100001, 'EGP', noon(older, '03'));
    await paid('same month', 40000, 'EGP', noon(older, '04'), {
      undoneAt: noon(older, '09'),
    });
    await paid('later month', 50000, 'EGP', noon(older, '05'), {
      undoneAt: noon(last, '02'),
    });
    await paid('two rates', 333, 'USD', noon(older, '06'), {
      rate: '48.735100',
    });
    await paid('another rate', 777, 'USD', noon(older, '07'), {
      rate: '50.123400',
    });
    await paid('no rate', 900, 'USD', noon(older, '08'));
    // The client paid in one month and it was recorded in the next: it belongs to the month it was recorded in.
    await paid('paid earlier', 60000, 'EGP', noon(last, '01'), {
      on: `${older}-28`,
    });
    const back = await paid('refunded', 70000, 'EGP', noon(older, '10'));
    const op = randomUUID();
    await tx`insert into public.refund_operations(id,workspace_id,client_id,subscription_id,operation_id,actor_user_id,amount_minor,currency,effective_on,expected_revision,recorded_at)
      values(${op},${f.wsA.id},${client},${sub},${randomUUID()},${f.po.userId},30000,'EGP',${`${last}-05`},0,${noon(last, '05')})`;
    await tx`insert into public.refund_allocation_events(workspace_id,subscription_id,obligation_id,refund_operation_id,source_collection_event_id,amount_minor,commission_minor,currency,effective_on,recorded_by)
      values(${f.wsA.id},${sub},${back.ob},${op},${back.id},-30000,-3000,'EGP',${`${last}-05`},${f.po.userId})`;
    // The end of a month in Cairo is already the next one, although it is still the old one in Greenwich.
    const [edge] =
      await tx`select to_char((((${first(last)}::date)::timestamp at time zone 'Africa/Cairo') + interval '30 minutes') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as at`;
    await paid('midnight', 20000, 'EGP', edge!.at as string, {
      on: first(last),
    });
  });
});
afterAll(async () => {
  await db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`delete from public.refund_allocation_events where subscription_id=${sub}`;
    await tx`delete from public.refund_operations where subscription_id=${sub}`;
    await tx`delete from app_private.package_reporting_fx_snapshots where payment_event_id = any(${Object.values(events)}::uuid[])`;
    await tx`delete from public.payment_events where subscription_id=${sub}`;
    await tx`delete from public.subscription_installments where subscription_id=${sub}`;
    await tx`delete from public.subscriptions where id=${sub}`;
    await tx`delete from app_private.client_avatars where client_id=${client}`;
    await tx`delete from public.clients where id=${client}`;
  });
  await db.end();
});

const reads: [string, () => Raw][] = [
  ['po_finance_month', () => ({ p_month: first(now) })],
  ['po_finance_open', () => ({})],
  ['po_finance_year', () => ({ p_month: first(now) })],
  ['po_finance_people', () => ({ p_month: first(now) })],
];
const writes: [string, (who: string) => Raw][] = [
  [
    'po_finance_pay',
    (id) => ({
      p_month: first(now),
      p_people: [{ id, minor: 1, cur: 'EGP', key: randomUUID() }],
    }),
  ],
  [
    'po_finance_salaries',
    (id) => ({
      p_month: first(now),
      p_people: [
        {
          id,
          minor: 100,
          cur: 'EGP',
          market: 'Egypt',
          rev: 0,
          key: randomUUID(),
        },
      ],
    }),
  ],
  [
    'po_finance_values',
    (id) => ({
      p_people: [
        {
          id,
          from: first(now),
          minor: 100,
          cur: 'EGP',
          rev: 0,
          key: randomUUID(),
        },
      ],
    }),
  ],
  [
    'po_finance_rate',
    () => ({ p_currency: 'USD', p_day: `${older}-08`, p_rate: '50.2' }),
  ],
];

const today = async () =>
  String(
    (
      await db`select to_char(now() at time zone 'Africa/Cairo','YYYY-MM-DD') as d`
    )[0]!.d,
  );
describe('who may see and change it', () => {
  it('answers nobody but the platform owner', async () => {
    const people = {
      visitor: anonClient(),
      coach: f.trainerA.client,
      sales: f.salesA.client,
      'workspace owner': f.woA.client,
    };
    const target = f.trainerA.userId;
    const before =
      await db`select (select count(*)::int from public.p7_salary_revisions) as a, (select count(*)::int from public.p7_point_values) as b, (select count(*)::int from public.p7_payroll_snapshots) as c`;
    for (const [who, session] of Object.entries(people))
      for (const [name, args] of [...reads, ...writes]) {
        const r = await session.rpc(name, args(target));
        expect({ who, name, code: r.error?.code, data: r.data }).toEqual({
          who,
          name,
          code: '42501',
          data: null,
        });
      }
    expect(
      await db`select (select count(*)::int from public.p7_salary_revisions) as a, (select count(*)::int from public.p7_point_values) as b, (select count(*)::int from public.p7_payroll_snapshots) as c`,
    ).toEqual(before);
  });
  it('keeps its helpers out of everybody’s reach', async () => {
    const rows =
      await db`select p.oid::regprocedure::text as f, p.prosecdef as definer, p.proconfig::text as path, r as role
      from pg_proc p cross join unnest(array['anon','authenticated','service_role']) r
      where p.pronamespace = 'app_private'::regnamespace and p.proname in ('po_money_lines','po_plan_steps','po_money_names','po_step_key') and has_function_privilege(r, p.oid, 'execute')`;
    expect(rows).toEqual([]);
    const open =
      await db`select p.proname as f, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as signed_in, p.prosecdef as definer, p.proconfig::text as path
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'po\\_finance\\_%' order by 1`;
    expect(open.length).toBeGreaterThanOrEqual(12);
    for (const r of open)
      expect(r).toMatchObject({
        anon: false,
        signed_in: true,
        definer: true,
        path: expect.stringContaining('search_path=\\"\\"'),
      });
  });
});

describe('the money', () => {
  it('is the platform report, for every workspace and every month', async () => {
    const months = [now];
    for (let i = 0; i < 7; i++) months.unshift(shiftMonth(months[0]!, -1));
    const b = await book(...months);
    let seen = 0;
    for (const month of months) {
      const report = async (ws: string | null) => {
        const r = await po<{ months: Raw[] }>('po_reporting_aggregate', {
          p_workspace_id: ws,
          p_month_start: first(month),
          p_package_id: null,
        });
        const sum = (k: string) =>
          r.months.reduce((n, q) => n + Number(q[k] ?? 0), 0);
        return {
          net: sum('converted_egp_minor'),
          share: sum('converted_commission_egp_minor'),
          waiting: sum('pending_fx_count'),
        };
      };
      const [all, ...each] = await Promise.all(
        [null, ...b.workspaces.map((w) => w.id)].map(report),
      );
      const page = read(b, month);
      // What waits for a rate is counted by the report as records; a payment and its undoing in one month are two there and none here.
      expect({ month, net: page.net, share: page.share }).toEqual({
        month,
        net: all!.net,
        share: all!.share,
      });
      b.workspaces.forEach((w, i) => {
        const one = read(b, month, w.id);
        expect({ month, ws: w.id, net: one.net, share: one.share }).toEqual({
          month,
          ws: w.id,
          net: each[i]!.net,
          share: each[i]!.share,
        });
        const inList = page.byWs.find((q) => q.ws.id === w.id)!;
        expect([inList.net, inList.share]).toEqual([one.net, one.share]);
        if (one.pays.length) seen += 1;
      });
    }
    expect(seen).toBeGreaterThan(1);
  });

  it('counts a payment on the day it was recorded in Cairo, and shows when the client paid', async () => {
    const b = await book(older, last),
      mine = (m: string) =>
        read(b, m, f.wsA.id).pays.filter((p) => p.client === client);
    const earlier = mine(last).find((p) => p.id === parts['paid earlier'])!;
    expect(earlier).toMatchObject({
      on: `${last}-01`,
      paidOn: `${older}-28`,
      minor: 60000,
    });
    expect(mine(older).some((p) => p.id === parts['paid earlier'])).toBe(false);
    expect(mine(last).find((p) => p.id === parts['midnight'])).toMatchObject({
      on: `${last}-01`,
    });
  });

  it('takes back in its own month what is undone there, and in the later month what is undone later', async () => {
    const b = await book(older, last),
      a = read(b, older, f.wsA.id),
      z = read(b, last, f.wsA.id),
      ids = (l: { client: string; id: string }[]) =>
        l.filter((p) => p.client === client).map((p) => p.id);
    expect(ids(a.pays)).not.toContain(parts['same month']);
    expect(ids(a.refunds)).toEqual([]);
    expect(ids(a.pays)).toContain(`${parts['later month']}-1`);
    const back = z.refunds
      .filter((r) => r.client === client)
      .map((r) => ({ minor: r.minor, share: r.share, undo: !!r.undo }))
      .sort((p, q) => p.minor - q.minor);
    expect(back).toEqual([
      { minor: 30000, share: 3000, undo: false },
      { minor: 50000, share: 5000, undo: true },
    ]);
  });

  it('never guesses a rate and never adds currencies together', async () => {
    const a = read(await book(older), older, f.wsA.id),
      waits = a.waiting
        .flatMap((w) => w.pays)
        .filter((p) => p.client === client);
    expect(waits.map((p) => [p.id, p.cur, p.minor, p.share])).toEqual([
      [parts['no rate'], 'USD', 900, 90],
    ]);
    expect(waits[0]!.rate).toBeNull();
  });

  it('gives the year the same numbers as its months', async () => {
    const b = await book(older, last, now),
      whole = history(b, null),
      one = history(b, f.wsA.id);
    // The same months, once from their own lines and once from the short yearly answer.
    const short = { ...b, months: [] };
    for (const ws of [null, f.wsA.id]) {
      const far = history(short, ws),
        near = ws ? one : whole;
      for (const m of [older, last, now]) {
        const p = near.find((q) => q.month === m)!,
          q = far.find((r) => r.month === m)!;
        expect({
          m,
          net: q.net,
          share: q.share,
          count: q.count,
          salaries: q.salaries,
        }).toEqual({
          m,
          net: p.net,
          share: p.share,
          count: p.count,
          salaries: p.salaries,
        });
      }
    }
  });

  it('expects the same payments as the platform calendar', async () => {
    const b = await book(now),
      today = b.today;
    const cal = await po<{ overdue: Raw[]; days: Raw[] }>(
      'po_platform_due_calendar',
      { p_workspace_id: null, p_horizon_days: 14 },
    );
    const late = b.dues.filter((d) => d.on && d.on < today);
    const sum = (l: Raw[], k: string) =>
      l.reduce((n, q) => n + Number(q[k] ?? 0), 0);
    expect(late.reduce((n, d) => n + d.minor, 0)).toBe(
      sum(cal.overdue, 'amount_minor'),
    );
    expect(late).toHaveLength(sum(cal.overdue, 'count'));
    for (const day of cal.days.filter((q) => String(q.due_on) > today)) {
      const mine = b.dues.filter(
        (d) => d.on === day.due_on && d.cur === day.currency,
      );
      expect({
        day: day.due_on,
        n: mine.length,
        minor: mine.reduce((n, d) => n + d.minor, 0),
      }).toEqual({
        day: day.due_on,
        n: Number(day.count),
        minor: Number(day.amount_minor),
      });
    }
  });

  it('says why nothing more can be recorded after a refund', async () => {
    const b = await book(now),
      open = b.dues.filter((d) => d.client === client);
    expect(open.length).toBeGreaterThan(0);
    expect(new Set(open.map((d) => d.waits))).toEqual(new Set(['back']));
  });
});

describe('the salaries', () => {
  const base = (id: string, minor: number, rev = 0) => ({
    id,
    minor,
    cur: 'EGP',
    market: 'Egypt',
    rev,
    key: randomUUID(),
  });
  const pay = (rows: Raw[], month = now) =>
    po<{ status: string; paid: Raw[] }>('po_finance_pay', {
      p_month: first(month),
      p_people: rows,
    });
  const approvals = async (who: string[]) =>
    Number(
      (
        await db`select count(*)::int as n from public.p7_payroll_approvals where employee_id = any(${who}::uuid[])`
      )[0]!.n,
    );
  const salaries = async (who: string[], month = last) =>
    (
      await db`select employee_id as id, amount_minor::int as minor, revision as rev from public.p7_salary_revisions where employee_id = any(${who}::uuid[]) and effective_month=${first(month)} order by revision`
    ).map((r) => ({ ...r }));

  it('sets several at once or none', async () => {
    const a = f.trainerA.userId,
      z = f.trainerB.userId;
    await expect(
      po('po_finance_salaries', {
        p_month: first(last),
        p_people: [base(a, 1400000), base(z, 900000, 3)],
      }),
    ).rejects.toThrow();
    expect(await salaries([a, z])).toEqual([]);
    const rows = [base(a, 1400000), base(z, 900000)];
    expect(
      await po('po_finance_salaries', { p_month: first(last), p_people: rows }),
    ).toMatchObject({ status: 'ok' });
    // The same press again changes nothing.
    await po('po_finance_salaries', { p_month: first(last), p_people: rows });
    expect(await salaries([a, z])).toHaveLength(2);
  });

  it('marks everybody as paid or nobody, for exactly what was on screen', async () => {
    const a = f.trainerA.userId,
      z = f.trainerB.userId,
      row = (id: string, minor: number, key = randomUUID()) => ({
        id,
        minor,
        cur: 'EGP',
        key,
      });
    await expect(pay([row(a, 1400000), row(z, 900001)], last)).rejects.toThrow(
      /salary_changed/,
    );
    await expect(
      pay([row(a, 1400000), { ...row(z, 900000), cur: 'USD' }], last),
    ).rejects.toThrow(/salary_changed/);
    expect(await approvals([a, z])).toBe(0);
    const page = read(await book(last), last).salaries.rows.filter((r) =>
      [a, z].includes(r.staff.id),
    );
    expect(page.map((r) => r.net).sort()).toEqual([1400000, 900000]);
    const rows = page.map((r) => row(r.staff.id, r.net!));
    const first_ = await pay(rows, last);
    expect(first_.paid).toHaveLength(2);
    // The answer got lost and the page asks again with the same keys.
    expect(await pay(rows, last)).toEqual(first_);
    expect(await approvals([a, z])).toBe(2);
    // Another window, with keys of its own.
    await expect(pay([row(a, 1400000)], last)).rejects.toThrow(
      /payroll_already_approved/,
    );
    const after = read(await book(last), last).salaries.rows.filter((r) =>
      [a, z].includes(r.staff.id),
    );
    expect(
      after.every(
        (r) =>
          r.pay.paid && r.net === rows.find((q) => q.id === r.staff.id)!.minor,
      ),
    ).toBe(true);
    await expect(
      po('po_finance_salaries', {
        p_month: first(last),
        p_people: [base(a, 1500000, 1)],
      }),
    ).rejects.toThrow(/payroll_already_approved/);
  });

  it('two windows paying the same people at the same moment pay them once', async () => {
    const who = f.salesA.userId;
    await po('po_finance_salaries', {
      p_month: first(now),
      p_people: [base(who, 700000)],
    });
    const both = await Promise.allSettled(
      [0, 1].map(() =>
        pay([{ id: who, minor: 700000, cur: 'EGP', key: randomUUID() }]),
      ),
    );
    expect(both.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await approvals([who])).toBe(1);
  });

  it('writes point values for all or for none, and leaves a paid salary as it is', async () => {
    const a = f.trainerA.userId,
      z = f.trainerB.userId,
      value = (id: string, from: string, minor: number, rev = 0) => ({
        id,
        from: first(from),
        minor,
        cur: 'EGP',
        rev,
        key: randomUUID(),
      });
    const count = async () =>
      Number(
        (
          await db`select count(*)::int as n from public.p7_point_values where employee_id in (${a},${z})`
        )[0]!.n,
      );
    await expect(
      po('po_finance_values', {
        p_people: [value(a, now, 10000), value(z, now, 10000, 5)],
      }),
    ).rejects.toThrow(/point_value_refused.*stale/);
    // Last month's points were paid with this month's salary.
    await expect(
      po('po_finance_values', {
        p_people: [value(z, now, 10000), value(a, last, 10000)],
      }),
    ).rejects.toThrow(/point_value_refused.*already_paid/);
    expect(await count()).toBe(0);
    expect(
      await po('po_finance_values', {
        p_people: [value(a, now, 10000), value(z, now, 10000)],
      }),
    ).toEqual({ status: 'ok' });
    expect(await count()).toBe(2);
    expect(
      read(await book(last), last).salaries.rows.find((r) => r.staff.id === a)!
        .net,
    ).toBe(1400000);
  });

  it('refuses what makes no sense', async () => {
    for (const rows of [[], {}, null])
      expect(
        await po('po_finance_pay', { p_month: first(now), p_people: rows }),
      ).toEqual({ status: 'invalid_input' });
    for (const name of ['po_finance_month', 'po_finance_people'])
      expect(await po(name, { p_month: `${now}-02` })).toEqual({
        status: 'invalid_input',
      });
    await expect(
      po('po_finance_salaries', {
        p_month: first(now),
        p_people: [base(f.salesA.userId, -5, 1)],
      }),
    ).rejects.toThrow();
  });
});

describe('a rate the owner types', () => {
  const type = (cur: string, day: string, rate: string) =>
    po('po_finance_rate', { p_currency: cur, p_day: day, p_rate: rate });
  const snapshot = async (name: string) =>
    (
      await db`select status, provider_key as from, rate::text as rate, publication_date as published, typed_by as by, typed_at is not null as dated, exact_egp_minor::text as egp
        from app_private.package_reporting_fx_snapshots where payment_event_id = ${events[name]!}`
    )[0]!;
  const total = async (month: string) => {
    const r = await po<{ months: Raw[] }>('po_reporting_aggregate', {
      p_workspace_id: f.wsA.id,
      p_month_start: first(month),
      p_package_id: null,
    });
    return r.months.reduce((n, q) => n + Number(q.converted_egp_minor ?? 0), 0);
  };

  it('waits while the bank can still send one, and never replaces a bank’s', async () => {
    const day = await today();
    const [soon] =
      await db`select to_char(${day}::date - 2,'YYYY-MM-DD') as d, to_char(${day}::date - 3,'YYYY-MM-DD') as open,
      app_private.po_rate_may_be_typed('USD', ${day}::date - 2) as before, app_private.po_rate_may_be_typed('SAR', ${day}::date - 3) as after`;
    expect([soon!.before, soon!.after]).toEqual([false, true]);
    expect(await type('USD', day, '50.2')).toEqual({ status: 'changed' });
    expect(await type('USD', `${older}-07`, '50.2')).toEqual({
      status: 'changed',
    });
    expect(await snapshot('another rate')).toMatchObject({
      from: 'CBE',
      rate: '50.123400',
      by: null,
    });
  });

  it('refuses what is not a rate', async () => {
    for (const [cur, day, rate] of [
      ['EGP', `${older}-08`, '1'],
      ['USD', `${older}-08`, '0'],
      ['USD', `${older}-08`, '1000.01'],
      ['SAR', `${older}-08`, '0.49'],
      ['USD', `${older}-08`, '-50'],
      ['USD', `${older}-08`, 'NaN'],
      ['USD', `${older}-08`, '1e2'],
      ['USD', `${older}-08`, ''],
    ] as const)
      expect({ rate, ...(await type(cur, day, rate)) }).toEqual({
        rate,
        status: 'invalid_input',
      });
    expect(await snapshot('no rate')).toMatchObject({
      status: 'pending',
      rate: null,
    });
  });

  it('is saved once, marked as typed, and the page and the report agree', async () => {
    const day = `${older}-08`,
      before = await total(older),
      was = read(await book(older), older, f.wsA.id);
    expect(was.waiting.find((w) => w.day === day)).toMatchObject({
      bankMay: false,
      cur: 'USD',
    });
    const twice = await Promise.all([
      type('USD', day, '51.25'),
      type('USD', day, '52'),
    ]);
    expect(twice.map((r) => r.status).sort()).toEqual(['changed', 'ok']);
    const row = await snapshot('no rate'),
      rate = Number(row.rate);
    expect(row).toMatchObject({
      status: 'ready',
      from: 'TYPED',
      published: null,
      by: f.po.userId,
      dated: true,
    });
    expect(Number(row.egp)).toBeCloseTo(900 * rate, 6);
    // The answer got lost and the page asks again.
    expect(await type('USD', day, row.rate as string)).toEqual({
      status: 'ok',
      payments: 0,
    });
    expect(await type('USD', day, '49')).toEqual({ status: 'changed' });
    expect(await total(older)).toBeGreaterThan(before);
    const b = await book(older),
      page = read(b, older, f.wsA.id);
    expect(page.net).toBe(await total(older));
    expect(page.pays.find((p) => p.id === parts['no rate'])).toMatchObject({
      typed: await today(),
      rate: Math.round(rate * 10_000),
    });
    expect(
      page.pays.find((p) => p.id === parts['another rate'])!.typed,
    ).toBeUndefined();
    expect(page.waiting.some((w) => w.day === day)).toBe(false);
  });

  it('can no longer be changed, by anybody, not even by the bank', async () => {
    const id = events['no rate']!,
      kept = await snapshot('no rate');
    await expect(
      db`update app_private.package_reporting_fx_snapshots set rate = 1 where payment_event_id = ${id}`,
    ).rejects.toThrow(/immutable_reporting_snapshot/);
    const bank = await admin().rpc('save_package_reporting_fx_snapshot', {
      p_workspace_id: f.wsA.id,
      p_payment_event_id: id,
      p_status: 'ready',
      p_provider_key: 'CBE',
      p_rate: '40',
      p_publication_date: `${older}-07`,
    });
    expect(bank.data).toMatchObject({ status: 'ready', provider: 'TYPED' });
    const waits = await admin().rpc(
      'list_pending_package_reporting_fx_snapshots',
      { p_limit: 100 },
    );
    expect(
      (waits.data as { payment_event_id: string }[]).some(
        (q) => q.payment_event_id === id,
      ),
    ).toBe(false);
    expect(await snapshot('no rate')).toEqual(kept);
  });

  it('cannot be written down as a bank’s, or without a name', async () => {
    const [row] =
      await db`select workspace_id from app_private.package_reporting_fx_snapshots limit 1`;
    for (const [from, by, published] of [
      ['CBE', f.po.userId, `${older}-01`],
      ['TYPED', null, null],
      ['TYPED', f.po.userId, `${older}-01`],
    ] as const)
      await expect(
        db.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`insert into app_private.package_reporting_fx_snapshots(workspace_id,payment_event_id,status,source_currency,provider_key,rate,publication_date,transaction_at,exact_egp_minor,typed_by,typed_at)
            values(${row!.workspace_id},${randomUUID()},'ready','USD',${from},50,${published},now(),50,${by},${by ? new Date() : null})`;
        }),
      ).rejects.toThrow(/package_reporting_fx_snapshots_check/);
  });
});
