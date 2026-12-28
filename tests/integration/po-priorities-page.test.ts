import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anonClient, createStaff, sql } from './harness';
import {
  bought,
  call,
  clientContext,
  pay,
  registered,
  request,
  state,
  type Context,
  type Purchase,
} from './registration-approval-payment-fixture';

type Row = Record<string, string | number | null>;
type Detail = {
  event_key: string;
  kind: string;
  quantity: number;
  rows?: Row[];
  seats?: { kind: string; used: number; limit: number }[];
};
type FeedItem = {
  event_key: string;
  kind: string;
  quantity: number;
  read: boolean;
};

const db = sql();
let f: Context;
let plan: Purchase;
beforeAll(async () => {
  f = await clientContext();
  plan = await bought(f);
  // The plan began 45 days ago: its second payment is 15 days late and its third is not due yet.
  await db`insert into public.subscription_activations(workspace_id,subscription_id,activated_at,delivery_event_id,activation_source)
    values(${f.wsA.id},${plan.sid},clock_timestamp()-interval '45 days',${randomUUID()},'po_override')`;
  await registered(f);
  await registered(f);
}, 60_000);
afterAll(() => db.end());

const details = async () => {
  const r = await f.po.client.rpc('po_priority_details');
  expect(r.error).toBeNull();
  return r.data as { status: string; as_of: string; items: Detail[] };
};
const inside = async (key: string) =>
  (await details()).items.find((i) => i.event_key === key);
const feed = async () => {
  const items: FeedItem[] = [];
  let cursor: string | null = null;
  let asOf = '';
  do {
    const r: {
      data: {
        items: FeedItem[];
        next_cursor: string | null;
        as_of: string;
      } | null;
    } = await f.po.client.rpc('po_read_priorities', {
      p_limit: 100,
      p_cursor: cursor,
    });
    items.push(...r.data!.items);
    cursor = r.data!.next_cursor;
    asOf ||= r.data!.as_of;
  } while (cursor);
  return { items, asOf };
};
const limit = (kind: string, from: number, to: number, who = f.po) =>
  who.client.rpc('po_change_workspace_limit', {
    p_workspace_id: f.wsA.id,
    p_kind: kind,
    p_expected: from,
    p_limit: to,
  });
const limits = async () =>
  (
    await db`select max_clients,max_trainers,max_sales from public.workspace_limits where workspace_id=${f.wsA.id}`
  )[0];
const setLimits = async (clients: number | null, trainers: number | null) => {
  const r = await f.po.client.rpc('po_set_workspace_limits', {
    p_workspace_id: f.wsA.id,
    p_max_clients: clients,
    p_max_trainers: trainers,
    p_max_sales: null,
  });
  expect(r.data).toMatchObject({ status: 'ok' });
};

describe('Platform Owner Priorities page', () => {
  it('answers the Platform Owner and nobody else', async () => {
    const nobody = await createStaff(null, 'po-details-client');
    for (const [role, who] of Object.entries({
      workspace_owner: f.woA,
      trainer: f.trainerA,
      client: nobody,
      anonymous: { client: anonClient() },
    })) {
      const read = await who.client.rpc('po_priority_details');
      expect(read.error?.code, role).toBe('42501');
      const write = await who.client.rpc('po_change_workspace_limit', {
        p_workspace_id: f.wsA.id,
        p_kind: 'clients',
        p_expected: 1,
        p_limit: 2,
      });
      expect(write.error?.code, `${role}/limit`).toBe('42501');
    }
  });

  it('lists exactly what the feed counts, item by item', async () => {
    const [{ items, asOf }, d] = [await feed(), await details()];
    expect(Date.parse(asOf)).toBeGreaterThan(Date.now() - 60_000);
    expect(Date.parse(d.as_of)).toBeGreaterThanOrEqual(Date.parse(asOf));
    const of = new Map(d.items.map((i) => [i.event_key, i]));
    expect([...of.keys()].sort()).toEqual(items.map((i) => i.event_key).sort());
    for (const i of items) {
      const x = of.get(i.event_key)!;
      expect([x.kind, x.quantity], i.event_key).toEqual([i.kind, i.quantity]);
      if (x.rows) expect(x.rows).toHaveLength(Math.min(200, i.quantity));
    }
  });

  it('keeps each workspace to its own people', async () => {
    const mine = (await inside(`registration:${f.wsA.id}`))!.rows!;
    const theirs = new Set(
      (
        await db`select id from public.clients where workspace_id<>${f.wsA.id}`
      ).map((r) => r.id as string),
    );
    expect(mine).toHaveLength(2);
    expect(mine.some((r) => theirs.has(r.client_id as string))).toBe(false);
    for (const item of (await details()).items) {
      if (item.kind !== 'registration' && item.kind !== 'overdue') continue;
      const ws = item.event_key.split(':')[1]!;
      const ids = item.rows!.map((r) => r.client_id as string);
      const [n] =
        await db`select count(*)::int as n from public.clients where id=any(${ids}::uuid[]) and workspace_id<>${ws}`;
      expect(n!.n, item.event_key).toBe(0);
    }
  });

  it('gives an approval everything it has to prove, and approves some while refusing others', async () => {
    const [a, b] = (await inside(`registration:${f.wsA.id}`))!.rows!;
    const approve = (r: Row, extra = {}) =>
      call(f.po.client, 'approve', {
        workspace_id: f.wsA.id,
        client_id: r.client_id,
        request_key: randomUUID(),
        expected_state: 'pending-approval',
        expected_installment_seq: 1,
        expected_amount_minor: r.amount_minor,
        currency: r.currency,
        collected_on: '2026-01-02',
        payment_confirmed: true,
        ...extra,
      });
    // The second one's amount is not what was on the screen.
    const key = randomUUID();
    expect((await approve(a!, { request_key: key })).status).toBe('ok');
    expect((await approve(b!, { expected_amount_minor: '1' })).status).toMatch(
      /stale_state|invalid_input/,
    );
    // The same request again answers the same and charges nobody twice.
    expect((await approve(a!, { request_key: key })).status).toBe('ok');
    const t = { id: a!.client_id as string, userId: '', link: '', rows: null };
    expect(await state(db, t)).toMatchObject({
      approval_state: 'approved',
      payments: 1,
    });
    // Another person, or another tab, with a key of its own.
    expect((await approve(a!)).status).toBe('stale_state');
    const left = (await inside(`registration:${f.wsA.id}`))!;
    expect(left.quantity).toBe(1);
    expect(left.rows![0]!.client_id).toBe(b!.client_id);
  });

  it('lets a full workspace approve: a seat is taken when the plan starts', async () => {
    const waiting = await registered(f);
    const [seats] =
      await db`select app_private.po_client_seat_count(${f.wsA.id}) as n`;
    await setLimits(Math.max(1, seats!.n as number), null);
    const item = (await details()).items.find(
      (i) => i.kind === 'capacity' && i.event_key.split(':')[1] === f.wsA.id,
    )!;
    expect(item.seats).toEqual([
      { kind: 'clients', used: seats!.n, limit: seats!.n },
    ]);
    expect(
      (await call(f.po.client, 'approve', request(f, waiting))).status,
    ).toBe('ok');
    await setLimits(null, null);
  });

  it('records a late payment once, and only after the ones before it', async () => {
    const key = `overdue:${f.wsA.id}`;
    const [row, ...more] = (await inside(key))!.rows!;
    expect(more).toEqual([]);
    expect(row).toMatchObject({
      obligation_id: plan.rows[1]!.id,
      seq: 2,
      days: 15,
      after: null,
      amount_minor: '400',
      revision: 0,
      previous_event_id: null,
    });
    const collect = (r: Row, request_key = randomUUID()) =>
      pay(f.po.client, 'collect', {
        workspace_id: f.wsA.id,
        client_id: r.client_id,
        subscription_id: r.subscription_id,
        obligation_id: r.obligation_id,
        request_key,
        expected_installment_seq: r.seq,
        expected_revision: r.revision,
        expected_previous_event_id: r.previous_event_id,
        expected_amount_minor: r.amount_minor,
        currency: r.currency,
        collected_on: '2026-12-01',
        payment_confirmed: true,
      });
    const third = {
      ...row!,
      obligation_id: plan.rows[2]!.id as string,
      seq: 3,
    };
    expect((await collect(third)).status).toBe('stale_state');
    const once = randomUUID();
    const [x, y] = await Promise.all([
      collect(row!, once),
      collect(row!, once),
    ]);
    expect([x!.status, y!.status]).toEqual(['ok', 'ok']);
    expect((await collect(row!)).status).toBe('stale_state');
    const [paid] =
      await db`select count(*)::int as n from public.payment_events where obligation_id=${row!.obligation_id as string}`;
    expect(paid!.n).toBe(1);
    expect(await inside(key)).toBeUndefined();
  });

  it('moves one seat limit from the number that was seen, once, and leaves the others alone', async () => {
    await setLimits(5, 7);
    expect((await limit('clients', 5, 15)).data).toMatchObject({
      status: 'ok',
    });
    expect((await limit('clients', 5, 15)).data).toEqual({ status: 'ok' });
    expect(await limits()).toEqual({
      max_clients: 15,
      max_trainers: 7,
      max_sales: null,
    });
    const [log] =
      await db`select count(*)::int as n from public.audit_events where workspace_id=${f.wsA.id} and details::text like '%15%' and action like '%limit%'`;
    expect(log!.n).toBe(1);
    // Somebody else changed it meanwhile.
    expect((await limit('clients', 5, 25)).data).toEqual({
      status: 'stale_state',
    });
    // Back to where it was, as Undo does.
    expect((await limit('clients', 15, 5)).data).toMatchObject({
      status: 'ok',
    });
    for (const [kind, to] of [
      ['clients', 0],
      ['clients', 100_000],
      ['guests', 9],
    ] as const)
      expect((await limit(kind, 5, to)).data).toEqual({
        status: 'invalid_input',
      });
    // Never below what is in use.
    const [used] =
      await db`select app_private.po_client_seat_count(${f.wsA.id}) as n`;
    if ((used!.n as number) > 1)
      expect((await limit('clients', 5, 1)).data).toMatchObject({
        status: 'review_required',
      });
    await setLimits(null, null);
  });

  it('approves a salary from what the page was given, once', async () => {
    const coach = await createStaff('trainer', 'po-details-salary');
    const month = '2026-10-01';
    const rpc = async (name: string, args: Record<string, unknown>) => {
      const r = await f.po.client.rpc(name, {
        p_employee_id: coach.userId,
        p_effective_month: month,
        p_idempotency_key: randomUUID(),
        ...args,
      });
      if (r.error) throw new Error(r.error.message);
      return r.data as unknown;
    };
    await rpc('p7_set_basic_salary', {
      p_market: 'Egypt',
      p_amount_minor: '900000',
      p_currency: 'EGP',
      p_expected_revision: 0,
    });
    await rpc('p7_post_monetary_payroll_input', {
      p_category: 'incentive',
      p_amount_minor: '85000',
      p_currency: 'EGP',
      p_reason_ref: randomUUID(),
      p_supersedes_input_id: null,
      p_reason: 'Synthetic reason',
    });
    const mine = async () =>
      (await inside(`payroll:${month}`))?.rows!.find(
        (r) => r.employee_id === coach.userId,
      );
    const row = (await mine())!;
    expect(row).toMatchObject({
      role: 'trainer',
      amount_minor: '985000',
      base_minor: '900000',
      currency: 'EGP',
    });
    /* Since 2026-12-26 the card pays through the salary page's own function, so nobody has to review a month first. */
    const approve = async (key: string) => {
      const r = await f.po.client.rpc('po_finance_pay', {
        p_month: month,
        p_people: [
          {
            id: coach.userId,
            minor: row.amount_minor,
            cur: row.currency,
            key,
          },
        ],
      });
      if (r.error) throw new Error(r.error.message);
      return r.data as unknown;
    };
    const key = randomUUID();
    expect(await approve(key)).toEqual(await approve(key));
    await expect(approve(randomUUID())).rejects.toThrow(
      'payroll_already_approved',
    );
    expect(await mine()).toBeUndefined();
  });

  it('is unread again when somebody new arrives under an item that was read', async () => {
    const key = `registration:${f.wsA.id}`;
    const read = async () =>
      (await feed()).items.find((i) => i.event_key === key)!.read;
    await registered(f);
    await f.po.client.rpc('po_mark_priority_read', {
      p_event_key: key,
      p_is_read: true,
    });
    expect(await read()).toBe(true);
    await registered(f);
    expect(await read()).toBe(false);
  });
});
