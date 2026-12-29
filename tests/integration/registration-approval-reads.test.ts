import { afterAll, beforeAll, expect, it } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  bought,
  clientContext,
  paymentRequest,
  pay,
  sqlPay,
  sql,
  state,
  type Context,
  type Purchase,
} from './registration-approval-payment-fixture';
import { probe } from './registration-approval-fixture';
import { createRecoveryClientTarget, pending } from './client-accounts-fixture';
import {
  call as callApproval,
  request as approvalRequest,
} from './registration-approval-operations-fixture';

const db = sql();
let f: Context;
let p: Purchase;
beforeAll(async () => {
  f = await clientContext();
  p = await bought(f);
});
afterAll(() => db.end());

it('T023 exposes only narrow, owned, search-path-pinned RPC readers', async () => {
  const expected = [
    'registration_approval_queue(uuid,text,uuid,integer)',
    'registration_approval_review(uuid,uuid)',
    'registration_approval_correction(uuid,uuid)',
    'workspace_payment_queue(uuid,uuid,integer)',
    'workspace_payment_queue(uuid,text,uuid,integer)',
    'subscription_payment_status(uuid,uuid,uuid)',
    'subscription_commission(uuid,uuid)',
    'registration_approval_payment_context(uuid,uuid)',
  ];
  /* This one also has a speed setting: its query is planned without just-in-time compiling. */
  const noJit = 'workspace_payment_queue(uuid,text,uuid,integer)';
  for (const signature of expected) {
    const [row] =
      await db`select prosecdef,proconfig,pg_get_userbyid(proowner) as owner,
      has_function_privilege('public',oid,'EXECUTE') as public_exec,
      has_function_privilege('anon',oid,'EXECUTE') as anon_exec,
      has_function_privilege('authenticated',oid,'EXECUTE') as auth_exec,
      has_function_privilege('service_role',oid,'EXECUTE') as service_exec
      from pg_proc where oid=to_regprocedure(${`public.${signature}`})`;
    expect(row, signature).toEqual({
      prosecdef: true,
      proconfig:
        signature === noJit
          ? ['search_path=""', 'jit=off']
          : ['search_path=""'],
      owner: 'postgres',
      public_exec: false,
      anon_exec: false,
      auth_exec: true,
      service_exec: false,
    });
  }
});

it('T035 exposes a PO-only column-limited correction projection for the initial subscription', async () => {
  const result = await f.actors.po.client.rpc(
    'registration_approval_correction',
    { workspace_id: f.wsA.id, client_id: p.t.id },
  );
  expect(result.error).toBeNull();
  expect(result.data).toEqual({
    status: 'ok',
    subscription_id: p.sid,
    corrections: {
      '1': {
        obligation_id: expect.any(String),
        revision: expect.any(Number),
        tail_event_id: expect.any(String),
      },
    },
  });
  expect(JSON.stringify(result.data)).not.toMatch(
    /email|name|amount|currency|commission|recorded_by|kind/i,
  );
  for (const [name, actor] of Object.entries(f.actors)) {
    if (name === 'po' || name === 'anon' || !actor.client) continue;
    const denied = await actor.client.rpc('registration_approval_correction', {
      workspace_id: f.wsA.id,
      client_id: p.t.id,
    });
    expect(denied.error, name).toBeNull();
    expect(denied.data, name).toEqual({ status: 'not_permitted' });
  }
  for (const target of [
    { workspace_id: f.wsB.id, client_id: p.t.id },
    {
      workspace_id: f.wsA.id,
      client_id: '00000000-0000-0000-0000-000000000000',
    },
  ]) {
    const denied = await f.actors.po.client.rpc(
      'registration_approval_correction',
      target,
    );
    expect(denied.error).toBeNull();
    expect(denied.data).toEqual({ status: 'not_permitted' });
  }
});

it('T023 authorizes PO only for a real workspace, owners by active membership, Sales without commission', async () => {
  for (const [name, identity] of Object.entries(f.actors)) {
    if (!identity.client || !identity.userId) continue;
    const status = await identity.client.rpc('subscription_payment_status', {
      workspace_id: f.wsA.id,
      client_id: p.t.id,
      subscription_id: p.sid,
    });
    const allowed = ['po', 'woA', 'salesA'].includes(name);
    if (!allowed) expect(status.data).toEqual({ status: 'not_permitted' });
    else {
      expect(status.error).toBeNull();
      expect(JSON.stringify(status.data)).not.toContain('commission');
    }
    const commission = await identity.client.rpc('subscription_commission', {
      workspace_id: f.wsA.id,
      subscription_id: p.sid,
    });
    if (name === 'po' || name === 'woA') expect(commission.error).toBeNull();
    else expect(commission.data).toEqual({ status: 'not_permitted' });
  }
  for (const workspace_id of [
    f.wsB.id,
    '00000000-0000-0000-0000-000000000000',
  ]) {
    const result = await f.po.client.rpc('subscription_payment_status', {
      workspace_id,
      client_id: p.t.id,
      subscription_id: p.sid,
    });
    expect(result.data).toEqual({ status: 'not_permitted' });
  }
});

it('S93 BE-11 grants later-payment context to PO/WO/Sales only in workspace and omits commission for Sales', async () => {
  for (const name of ['po', 'woA', 'salesA'] as const) {
    const result = await f.actors[name].client.rpc(
      'registration_approval_payment_context',
      {
        workspace_id: f.wsA.id,
        client_id: p.t.id,
      },
    );
    expect(result.error, name).toBeNull();
    expect(result.data.status, name).toBe('ok');
    expect(result.data.subscription_id, name).toBe(p.sid);
    expect(JSON.stringify(result.data)).not.toMatch(/commission|rate_bp/i);
    expect(result.data.obligations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          seq: 2,
          amount_minor: '400',
          paid: false,
          revision: 0,
          tail_event_id: null,
        }),
      ]),
    );
  }
  for (const name of ['trainerA', 'anon'] as const) {
    const result = await f.actors[name].client.rpc(
      'registration_approval_payment_context',
      {
        workspace_id: f.wsA.id,
        client_id: p.t.id,
      },
    );
    if (name === 'anon') {
      expect(result.error).not.toBeNull();
      expect(result.data).toBeNull();
    } else {
      expect(result.error).toBeNull();
      expect(result.data).toEqual({ status: 'not_permitted' });
    }
  }
  const client = await createRecoveryClientTarget(f);
  const approved = await callApproval(
    f.po.client,
    'approve',
    approvalRequest(f, {
      id: client.clientId,
      userId: client.userId,
      link: f.link,
      rows: null,
    }),
  );
  expect(approved.status).toBe('ok');
  const clientDenied = await client.client.rpc(
    'registration_approval_payment_context',
    { workspace_id: f.wsA.id, client_id: client.clientId },
  );
  expect(clientDenied.error).toBeNull();
  expect(clientDenied.data).toEqual({ status: 'not_permitted' });
  for (const [name, actor] of [
    ['woA', f.actors.woA],
    ['salesA', f.actors.salesA],
  ] as const) {
    const foreign = await actor.client.rpc(
      'registration_approval_payment_context',
      {
        workspace_id: f.wsB.id,
        client_id: p.t.id,
      },
    );
    expect(foreign.data, name).toEqual({ status: 'not_permitted' });
  }
});

it('S93 BE-11 mutation probe: removing payment-context authorization exposes a successful response; rollback restores the guard', async () => {
  const rollback = new Error('rollback BE-11 read mutant');
  await expect(
    db.begin(async (tx) => {
      await tx.unsafe(`create or replace function public.registration_approval_payment_context(workspace_id uuid,client_id uuid)
        returns jsonb language sql stable security definer set search_path='' as $$ select '{"status":"ok"}'::jsonb $$`);
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.actors.trainerA.userId, role: 'authenticated' })},true)`;
      await tx`set local role authenticated`;
      const [mutant] =
        await tx`select public.registration_approval_payment_context(${f.wsA.id},${p.t.id}) as result`;
      expect(mutant!.result).toEqual({ status: 'ok' });
      await tx`reset role`;
      throw rollback;
    }),
  ).rejects.toBe(rollback);
});

it('S93 BE-11 collection authz rejects Trainer and correction remains PO-only without writes', async () => {
  const before = await state(db, p.t);
  const input = paymentRequest(f, p);
  const trainer = await pay(f.actors.trainerA.client, 'collect', input);
  expect(trainer.status).toBe('not_permitted');
  expect(await state(db, p.t)).toEqual(before);
  for (const name of ['woA', 'salesA'] as const) {
    const result = await pay(
      f.actors[name].client,
      'correct',
      paymentRequest(f, p, 'correct'),
    );
    expect(result.status, name).toBe('not_permitted');
    expect(await state(db, p.t), name).toEqual(before);
  }
});

it('T023 represents obligations without a collection event as unpaid', async () => {
  const result = await f.actors.po.client.rpc('subscription_payment_status', {
    workspace_id: f.wsA.id,
    client_id: p.t.id,
    subscription_id: p.sid,
  });

  expect(result.error).toBeNull();
  expect(result.data).toMatchObject({ status: 'ok' });
  expect(
    (
      result.data as { obligations: Array<{ paid: boolean | null }> }
    ).obligations.map((obligation) => obligation.paid),
  ).toEqual([true, false, false]);
});

it('Q1 keeps the installed subscription payment status body equal to the latest forward migration', async () => {
  const migration = readFileSync(
    join(
      process.cwd(),
      'supabase',
      'migrations',
      '20270108170600_s93_be16_payment_status_package_context.sql',
    ),
    'utf8',
  );
  const expectedBody = migration.match(
    /create\s+or\s+replace\s+function\s+public\.subscription_payment_status\b[\s\S]*?as\s+\$\$([\s\S]*?)\$\$\s*;/i,
  )?.[1];
  const [installed] = await db`
    select pg_catalog.pg_get_functiondef(
      'public.subscription_payment_status(uuid,uuid,uuid)'::regprocedure
    ) as definition`;
  const installedBody = installed!.definition.match(
    /as\s+\$function\$([\s\S]*?)\$function\$/i,
  )?.[1];
  const hash = (body: string | undefined) =>
    createHash('sha256')
      .update((body ?? '').replace(/\s+/g, ' ').trim())
      .digest('hex');
  expect(expectedBody).toBeDefined();
  expect(installedBody).toBeDefined();
  expect(hash(installedBody)).toBe(hash(expectedBody));
});

it('T023 all queue and review projections enforce their role gates and omit commission', async () => {
  for (const name of ['po', 'woA'] as const) {
    const queue = await f.actors[name].client.rpc(
      'registration_approval_queue',
      {
        workspace_id: f.wsA.id,
        status_filter: 'pending-approval',
        cursor_id: null,
        page_size: 20,
      },
    );
    expect(queue.error).toBeNull();
    expect(queue.data.status).toBe('ok');
    expect(JSON.stringify(queue.data)).not.toContain('commission');
    const review = await f.actors[name].client.rpc(
      'registration_approval_review',
      {
        workspace_id: f.wsA.id,
        client_id: p.t.id,
      },
    );
    expect(review.error).toBeNull();
    expect(review.data.status).toBe('ok');
    expect(JSON.stringify(review.data)).not.toContain('commission');
  }
  const salesApproval = await f.actors.salesA.client.rpc(
    'registration_approval_queue',
    {
      workspace_id: f.wsA.id,
      status_filter: 'pending-approval',
      cursor_id: null,
      page_size: 20,
    },
  );
  expect(salesApproval.data).toEqual({ status: 'not_permitted' });
  for (const name of ['po', 'woA', 'salesA'] as const) {
    const queue = await f.actors[name].client.rpc('workspace_payment_queue', {
      workspace_id: f.wsA.id,
      cursor_id: null,
      page_size: 20,
    });
    expect(queue.error).toBeNull();
    expect(queue.data.status).toBe('ok');
    expect(JSON.stringify(queue.data)).not.toContain('commission');
  }
  const trainerQueue = await f.actors.trainerA.client.rpc(
    'workspace_payment_queue',
    {
      workspace_id: f.wsA.id,
      status_filter: 'all',
      cursor_id: null,
      page_size: 20,
    },
  );
  expect(trainerQueue.data).toEqual({ status: 'not_permitted' });
  const foreignQueue = await f.actors.salesA.client.rpc(
    'workspace_payment_queue',
    {
      workspace_id: f.wsB.id,
      status_filter: 'all',
      cursor_id: null,
      page_size: 20,
    },
  );
  expect(foreignQueue.data).toEqual({ status: 'not_permitted' });
});

it('T067 applies payment status before paging and returns exact status totals plus package context', async () => {
  const debugRows = await db`
    select c.id client_id,c.approval_state,s.id subscription_id,
      coalesce(sum(i.amount_minor) filter(where tail.kind is distinct from 'collection'
        and not exists(select 1 from public.subscription_obligation_cancellations x
          where x.workspace_id=i.workspace_id and x.obligation_id=i.id)),0)::bigint unpaid_minor,
      app_private.f22_refund_scope(c.workspace_id,s.id) refund_scope,
      coalesce(app_private.f22_refund_scope(c.workspace_id,s.id)='full',false) has_full_refund
    from public.clients c left join public.subscriptions s
      on s.workspace_id=c.workspace_id and s.client_id=c.id
    left join public.subscription_installments i
      on i.workspace_id=s.workspace_id and i.subscription_id=s.id
    left join lateral (select e.kind from public.payment_events e
      where e.workspace_id=i.workspace_id and e.obligation_id=i.id
      order by e.revision desc limit 1) tail on true
    where c.workspace_id=${f.wsA.id} group by c.id,s.id`;
  console.info('T067 payment queue per-row totals inputs', debugRows);
  const [expectedRow] = await db`
    with queue_rows as (
      select c.approval_state,s.id subscription_id,
        coalesce(app_private.f22_refund_scope(c.workspace_id,s.id)='full',false) as fully_refunded,
        coalesce(sum(i.amount_minor) filter(where tail.kind is distinct from 'collection'
          and not exists(select 1 from public.subscription_obligation_cancellations x
            where x.workspace_id=i.workspace_id and x.obligation_id=i.id)),0)::bigint unpaid_minor
      from public.clients c
      left join public.subscriptions s on s.workspace_id=c.workspace_id and s.client_id=c.id
      left join public.subscription_installments i on i.workspace_id=s.workspace_id and i.subscription_id=s.id
      left join lateral (select e.kind from public.payment_events e where e.workspace_id=i.workspace_id
        and e.obligation_id=i.id order by e.revision desc limit 1) tail on true
      where c.workspace_id=${f.wsA.id} group by c.id,s.id
    )
    select count(*)::int as all,
      count(*) filter(where approval_state='approved' and unpaid_minor>0)::int as installment,
      count(*) filter(where approval_state='approved' and unpaid_minor=0 and not fully_refunded)::int as paid,
      count(*) filter(where approval_state='approved' and fully_refunded)::int as refunded,
      count(*) filter(where approval_state is distinct from 'approved')::int as "notApproved"
    from queue_rows
  `;
  const expected = {
    all: Number(expectedRow!.all),
    installment: Number(expectedRow!.installment),
    paid: Number(expectedRow!.paid),
    refunded: Number(expectedRow!.refunded),
    notApproved: Number(expectedRow!.notApproved),
  };
  const statuses = [
    'all',
    'installment',
    'paid',
    'refunded',
    'notApproved',
  ] as const;
  for (const status of statuses) {
    const { data, error } = await f.actors.po.client.rpc(
      'workspace_payment_queue',
      {
        workspace_id: f.wsA.id,
        status_filter: status,
        cursor_id: null,
        page_size: 100,
      },
    );
    expect(error).toBeNull();
    expect(data.status).toBe('ok');
    expect(data.totals).toMatchObject({
      all: expect.any(Number),
      installment: expect.any(Number),
      paid: expect.any(Number),
      refunded: expect.any(Number),
      notApproved: expect.any(Number),
    });
    expect(data.totals.all).toBe(
      data.totals.installment +
        data.totals.paid +
        data.totals.refunded +
        data.totals.notApproved,
    );
    expect(
      data.items.every(
        (row: { payment_status: string }) =>
          status === 'all' || row.payment_status === status,
      ),
    ).toBe(true);
    expect(data.totals).toEqual(expected);
  }
  const detail = await f.actors.salesA.client.rpc(
    'subscription_payment_status',
    {
      workspace_id: f.wsA.id,
      client_id: p.t.id,
      subscription_id: p.approved.receipt!.subscription_id as string,
    },
  );
  const [context] = await db`
    select c.name,v.name_en as package_name
    from public.clients c join public.package_versions v
      on v.workspace_id=c.workspace_id and v.id=c.package_version_id
    where c.workspace_id=${f.wsA.id} and c.id=${p.t.id}
  `;
  expect(detail.error).toBeNull();
  expect(detail.data.status).toBe('ok');
  expect(detail.data.client_name).toEqual(context!.name);
  expect(detail.data.package_name).toEqual(context!.package_name);
  expect(detail.data.package_name.length).toBeGreaterThan(0);
  expect(detail.data.obligations[0]).toMatchObject({
    refund_state: 'none',
    refunded_minor: '0',
    cancelled: false,
  });
});

it('T063 filters every queue page by status and returns exact workspace totals', async () => {
  const [counts] = await db`
    select count(*) filter(where approval_state='pending-approval')::int as pending,
      count(*) filter(where approval_state='approved')::int as approved,
      count(*) filter(where approval_state='rejected')::int as rejected
    from public.clients where workspace_id=${f.wsA.id}
      and approval_state in ('pending-approval','approved','rejected')`;
  expect(counts).toBeDefined();
  const exactCounts = counts!;
  for (const [status, key] of [
    ['pending-approval', 'pending'],
    ['approved', 'approved'],
    ['rejected', 'rejected'],
  ] as const) {
    let cursor: string | null = null;
    const ids = new Set<string>();
    let pageCount = 0;
    do {
      const { data: raw, error } = await f.actors.po.client.rpc(
        'registration_approval_queue',
        {
          workspace_id: f.wsA.id,
          status_filter: status,
          cursor_id: cursor,
          page_size: 1,
        },
      );
      const response = raw as {
        status: string;
        totals: unknown;
        items: { approval_state: string; client_id: string }[];
        next_cursor: string | null;
      };
      expect(error).toBeNull();
      expect(response.status).toBe('ok');
      expect(response.totals).toEqual(exactCounts);
      expect(response.items.every((row) => row.approval_state === status)).toBe(
        true,
      );
      for (const row of response.items) {
        expect(ids.has(row.client_id)).toBe(false);
        ids.add(row.client_id);
      }
      cursor = response.next_cursor;
      pageCount += 1;
      expect(pageCount).toBeLessThanOrEqual(Number(exactCounts[key]) + 1);
    } while (cursor);
    expect(ids.size).toBe(exactCounts[key]);
  }
  const invalid = await f.actors.po.client.rpc('registration_approval_queue', {
    workspace_id: f.wsA.id,
    status_filter: 'all',
    cursor_id: null,
    page_size: 20,
  });
  expect(invalid.data).toEqual({ status: 'invalid_input' });
  const foreign = await f.actors.woA.client.rpc('registration_approval_queue', {
    workspace_id: f.wsB.id,
    status_filter: 'pending-approval',
    cursor_id: null,
    page_size: 20,
  });
  expect(foreign.data).toEqual({ status: 'not_permitted' });
});

it('T063 returns explicit activation eligibility from activation and current prior-paid state', async () => {
  await probe(async (tx) => {
    await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.actors.po.userId, role: 'authenticated' })},true)`;
    await tx`set local role authenticated`;
    const [before] =
      await tx`select public.registration_approval_payment_context(${f.wsA.id},${p.t.id}) as result`;
    const beforeRows = (
      before!.result as {
        obligations: { seq: number; activation_eligible: boolean }[];
      }
    ).obligations;
    expect(
      beforeRows
        .filter((row) => row.seq > 1)
        .every((row) => row.activation_eligible === false),
    ).toBe(true);
    await tx`reset role`;
    await tx`insert into public.subscription_activations(workspace_id,subscription_id,activated_at,delivery_event_id,activation_source) values(${f.wsA.id},${p.sid},now(),${randomUUID()},'po_override')`;
    await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.actors.po.userId, role: 'authenticated' })},true)`;
    await tx`set local role authenticated`;
    const [after] =
      await tx`select public.registration_approval_payment_context(${f.wsA.id},${p.t.id}) as result`;
    const afterRows = (
      after!.result as {
        obligations: { seq: number; activation_eligible: boolean }[];
      }
    ).obligations;
    expect(afterRows.find((row) => row.seq === 2)?.activation_eligible).toBe(
      true,
    );
    expect(afterRows.find((row) => row.seq === 3)?.activation_eligible).toBe(
      false,
    );
    await tx`reset role`;
    const correction = await sqlPay(
      tx,
      f.actors.po.userId,
      'correct',
      paymentRequest(f, p, 'correct'),
    );
    expect(correction.status).toBe('ok');
    await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.actors.po.userId, role: 'authenticated' })},true)`;
    await tx`set local role authenticated`;
    const [afterReversal] =
      await tx`select public.registration_approval_payment_context(${f.wsA.id},${p.t.id}) as result`;
    const reversedRows = (
      afterReversal!.result as {
        obligations: { seq: number; activation_eligible: boolean }[];
      }
    ).obligations;
    expect(reversedRows.find((row) => row.seq === 2)?.activation_eligible).toBe(
      false,
    );
  });
});

it('T063 mutation probe: removing the status filter makes the Pending assertion fail', async () => {
  await probe(async (tx) => {
    const [row] =
      await tx`select pg_catalog.pg_get_functiondef('public.registration_approval_queue(uuid,text,uuid,integer)'::regprocedure) as definition`;
    const original = row!.definition as string;
    const mutated = original.replace(
      'and c.approval_state=registration_approval_queue.status_filter',
      "and c.approval_state in ('pending-approval','approved','rejected')",
    );
    expect(mutated).not.toBe(original);
    await tx.unsafe(mutated);
    await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.actors.po.userId, role: 'authenticated' })},true)`;
    await tx`set local role authenticated`;
    const [result] =
      await tx`select public.registration_approval_queue(${f.wsA.id},'pending-approval',null,100) as value`;
    const payload = result!.value as { items: { approval_state: string }[] };
    expect(
      payload.items.some((item) => item.approval_state !== 'pending-approval'),
    ).toBe(true);
  });
});

it('T063 mutation probe: removing workspace scope leaks totals across tenants', async () => {
  // Somebody waiting in another workspace, whatever ran before this file.
  const elsewhere = await clientContext();
  await probe(async (tx) => {
    await pending(tx, elsewhere);
    const [row] =
      await tx`select pg_catalog.pg_get_functiondef('public.registration_approval_queue(uuid,text,uuid,integer)'::regprocedure) as definition`;
    const original = row!.definition as string;
    const mutated = original.replaceAll(
      'c.workspace_id=registration_approval_queue.workspace_id',
      'true',
    );
    expect(mutated).not.toBe(original);
    await tx.unsafe(mutated);
    const [exact] = await tx`
      select count(*) filter(where approval_state='pending-approval')::int as pending
      from public.clients where workspace_id=${f.wsA.id}
    `;
    await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.actors.po.userId, role: 'authenticated' })},true)`;
    await tx`set local role authenticated`;
    const [result] =
      await tx`select public.registration_approval_queue(${f.wsA.id},'pending-approval',null,100) as value`;
    const payload = result!.value as { totals: { pending: number } };
    expect(payload.totals.pending).not.toBe(Number(exact!.pending));
  });
});

it('T063 mutation probe: corrupting a status total fails the exact-count assertion', async () => {
  await probe(async (tx) => {
    const [row] =
      await tx`select pg_catalog.pg_get_functiondef('public.registration_approval_queue(uuid,text,uuid,integer)'::regprocedure) as definition`;
    const original = row!.definition as string;
    const mutated = original.replace(
      "'approved',count(*) filter(where c.approval_state='approved')",
      "'approved',0",
    );
    expect(mutated).not.toBe(original);
    await tx.unsafe(mutated);
    await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.actors.po.userId, role: 'authenticated' })},true)`;
    await tx`set local role authenticated`;
    const [result] =
      await tx`select public.registration_approval_queue(${f.wsA.id},'pending-approval',null,100) as value`;
    const payload = result!.value as { totals: { approved: number } };
    expect(payload.totals.approved).toBe(0);
    await tx`reset role`;
    const [exact] = await tx`
      select count(*) filter(where approval_state='approved')::int as approved
      from public.clients where workspace_id=${f.wsA.id}
    `;
    expect(payload.totals.approved).not.toBe(Number(exact!.approved));
  });
});

it('T063 mutation probe: removing the prior-payment predicate enables later installments', async () => {
  await probe(async (tx) => {
    const [row] =
      await tx`select pg_catalog.pg_get_functiondef('public.registration_approval_payment_context(uuid,uuid)'::regprocedure) as definition`;
    const original = row!.definition as string;
    const mutated = original.replace(
      "and coalesce(prior_tail.kind,'')<>'collection'",
      'and false',
    );
    expect(mutated).not.toBe(original);
    await tx.unsafe(mutated);
    await tx`insert into public.subscription_activations(workspace_id,subscription_id,activated_at,delivery_event_id,activation_source) values(${f.wsA.id},${p.sid},now(),${randomUUID()},'po_override')`;
    await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.actors.po.userId, role: 'authenticated' })},true)`;
    await tx`set local role authenticated`;
    const [result] =
      await tx`select public.registration_approval_payment_context(${f.wsA.id},${p.t.id}) as value`;
    const payload = result!.value as {
      obligations: { seq: number; activation_eligible: boolean }[];
    };
    expect(
      payload.obligations.find((item) => item.seq === 3)?.activation_eligible,
    ).toBe(true);
  });
});

it('T063 mutation probe: removing activation eligibility makes the unactivated assertion fail', async () => {
  await probe(async (tx) => {
    const [row] =
      await tx`select pg_catalog.pg_get_functiondef('public.registration_approval_payment_context(uuid,uuid)'::regprocedure) as definition`;
    const original = row!.definition as string;
    const mutated = original.replace(
      'i.seq>1 and a.activated_at is not null and not exists',
      'i.seq>1 and true and not exists',
    );
    expect(mutated).not.toBe(original);
    await tx.unsafe(mutated);
    await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.actors.po.userId, role: 'authenticated' })},true)`;
    await tx`set local role authenticated`;
    const [result] =
      await tx`select public.registration_approval_payment_context(${f.wsA.id},${p.t.id}) as value`;
    const payload = result!.value as {
      obligations: { seq: number; activation_eligible: boolean }[];
    };
    expect(
      payload.obligations.some(
        (item) => item.seq > 1 && item.activation_eligible,
      ),
    ).toBe(true);
  });
});

it('T023 direct base reads, wildcard and embedding disclose no financial rows', async () => {
  for (const actor of [f.actors.po, f.actors.woA, f.actors.salesA]) {
    for (const table of [
      'subscriptions',
      'subscription_installments',
      'payment_events',
      'subscription_activations',
    ]) {
      const result = await actor.client.from(table).select('*');
      expect(result.error).not.toBeNull();
      expect(result.data).toBeNull();
    }
    const embedded = await actor.client
      .from('subscriptions')
      .select('*,payment_events(*)');
    expect(embedded.error).not.toBeNull();
  }
});

it('T023 forced RLS still denies populated rows under controlled direct SELECT grants', async () => {
  await probe(async (tx) => {
    await tx`insert into public.subscription_activations(workspace_id,subscription_id,activated_at,delivery_event_id, activation_source) values(${f.wsA.id},${p.sid},now(),${randomUUID()}, 'po_override')`;
    const tables = [
      'public.subscriptions',
      'public.subscription_installments',
      'public.payment_events',
      'public.subscription_activations',
    ];
    for (const table of tables) {
      const [catalog] =
        await tx`select relrowsecurity,relforcerowsecurity,pg_get_userbyid(relowner) as owner from pg_class where oid=${table}::regclass`;
      expect(catalog).toEqual({
        relrowsecurity: true,
        relforcerowsecurity: true,
        owner: 'postgres',
      });
      await tx.unsafe(`grant select on ${table} to authenticated`);
    }
    await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.actors.salesA.userId, role: 'authenticated' })},true)`;
    await tx`set local role authenticated`;
    for (const table of tables)
      expect(await tx.unsafe(`select * from ${table}`)).toEqual([]);
    await tx`reset role`;
  });
});

it('T023 unknown and foreign targets are identical and never return receipts', async () => {
  for (const target of [
    {
      workspace_id: f.wsA.id,
      client_id: '00000000-0000-0000-0000-000000000000',
      subscription_id: p.sid,
    },
    { workspace_id: f.wsB.id, client_id: p.t.id, subscription_id: p.sid },
    {
      workspace_id: f.wsA.id,
      client_id: p.t.id,
      subscription_id: '00000000-0000-0000-0000-000000000000',
    },
  ]) {
    const result = await f.actors.po.client.rpc(
      'subscription_payment_status',
      target,
    );
    expect(result.data).toEqual({ status: 'not_permitted' });
    expect(JSON.stringify(result.data)).not.toMatch(
      /receipt|email|phone|commission/i,
    );
  }
});

it('T023 authorization requires an existing target workspace and current own-workspace membership', async () => {
  const checks = [
    ['po', f.wsA.id, true],
    ['po', f.wsB.id, true],
    ['woA', f.wsA.id, true],
    ['woA', f.wsB.id, false],
    ['salesA', f.wsA.id, true],
    ['salesA', f.wsB.id, false],
    ['woB', f.wsA.id, false],
    ['woB', f.wsB.id, true],
    ['salesB', f.wsA.id, false],
    ['salesB', f.wsB.id, true],
  ] as const;
  for (const [name, workspace, expected] of checks) {
    const result = await db.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.actors[name].userId, role: 'authenticated' })},true)`;
      return tx`select app_private.f12_u5_authorized(${workspace},'record_payment',false) as allowed`;
    });
    expect(
      result[0]!.allowed,
      `${name} on ${workspace}: expected ${expected}`,
    ).toBe(expected);
  }
  const [missing] =
    await db`select app_private.f12_u5_authorized('00000000-0000-0000-0000-000000000000','record_payment',false) as allowed`;
  expect(missing!.allowed).toBe(false);
});
