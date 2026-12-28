import { randomUUID } from 'node:crypto';
import { afterAll, expect, it } from 'vitest';
import type { JSONValue, TransactionSql } from 'postgres';
import {
  clientContext,
  graph,
  probe,
  sql,
  type Context,
} from './registration-approval-fixture';
import {
  checked as checkedLink,
  issue as issueRegistrationLink,
  publish,
} from './registration-links-fixture';
import { createSynthetic } from './packages-fixture';

const db = sql();
afterAll(() => db.end());

it('T050 returns workspace-wide queue totals on every page without combining currencies', async () => {
  const f = await clientContext();
  const currencyLink = async (
    currency: string,
    installments: readonly {
      seq: number;
      amount_minor: string;
      due_offset_days: number;
    }[],
  ) => {
    const packageFixture = await createSynthetic(f, f.wsA.id);
    const versionId = checkedLink(
      await publish(f, packageFixture.id, {
        tier_rank: 1,
        price_minor: '1200',
        currency,
      }),
    ) as string;
    const offer = checkedLink(
      await f.po.client
        .from('package_offers')
        .select('id')
        .eq('current_version_id', versionId)
        .single(),
    );
    checkedLink(
      await f.po.client.rpc('set_package_offer_available', {
        workspace_id: f.wsA.id,
        offer_id: offer.id,
        available: true,
      }),
    );
    const versionContext = { ...f, p: { ...f.p, versionId } };
    const linkId = checkedLink(
      await issueRegistrationLink(versionContext, f.po.client, {
        installments,
      }),
    ) as string;
    return { versionId, linkId, offerId: offer.id as string };
  };
  const egpSchedule = [
    { seq: 1, amount_minor: '300', due_offset_days: 0 },
    { seq: 2, amount_minor: '400', due_offset_days: 30 },
    { seq: 3, amount_minor: '500', due_offset_days: 60 },
  ] as const;
  const usdSchedule = [
    { seq: 1, amount_minor: '400', due_offset_days: 0 },
    { seq: 2, amount_minor: '600', due_offset_days: 30 },
    { seq: 3, amount_minor: '200', due_offset_days: 60 },
  ] as const;
  const egp = await currencyLink('EGP', egpSchedule);
  const usd = await currencyLink('USD', usdSchedule);
  await probe(async (tx) => {
    await graph(tx, f, {
      currency: 'EGP',
      versionId: egp.versionId,
      linkId: egp.linkId,
      commission: '1',
      issuedRows: [
        { seq: 1, amount_minor: '300', due_offset_days: 0 },
        { seq: 2, amount_minor: '400', due_offset_days: 30 },
        { seq: 3, amount_minor: '500', due_offset_days: 60 },
      ],
    });
    await graph(tx, f, {
      currency: 'USD',
      versionId: usd.versionId,
      linkId: usd.linkId,
      commission: '1',
      issuedRows: [
        { seq: 1, amount_minor: '400', due_offset_days: 0 },
        { seq: 2, amount_minor: '600', due_offset_days: 30 },
        { seq: 3, amount_minor: '200', due_offset_days: 60 },
      ],
    });

    await tx`insert into public.subscription_activations(
      workspace_id,subscription_id,activated_at,delivery_event_id, activation_source)
      select ${f.wsA.id},s.id,clock_timestamp(),${randomUUID()}
        , 'po_override'
      from public.subscriptions s where s.workspace_id=${f.wsA.id}
        and s.registration_link_id=${egp.linkId}
        and not exists(select 1 from public.subscription_activations a
          where a.workspace_id=s.workspace_id and a.subscription_id=s.id)`;
    const [egpSubscription] =
      await tx`select id,client_id from public.subscriptions
      where workspace_id=${f.wsA.id} and registration_link_id=${egp.linkId}`;
    // S93 BE-16 / FR-031 (20270108170400): Trainers cannot record payments.
    await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.woA.userId, role: 'authenticated' })},true)`;
    await tx`set local role authenticated`;
    let usdRenewal: Record<string, unknown>;
    try {
      const [row] = await tx`select public.record_renewal(${tx.json({
        workspace_id: f.wsA.id,
        client_id: egpSubscription!.client_id,
        predecessor_subscription_id: egpSubscription!.id,
        package_offer_id: usd.offerId,
        request_key: randomUUID(),
        expected_revision: 0,
        renewal_confirmed: true,
        installments: null,
      } as JSONValue)}) as result`;
      usdRenewal = row!.result as Record<string, unknown>;
    } finally {
      await tx`reset role`;
    }
    expect(usdRenewal!.status).toBe('ok');
    await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.po.userId, role: 'authenticated' })},true)`;
    await tx`set local role authenticated`;
    try {
      const [first] = await tx`
        select public.workspace_payment_queue(${f.wsA.id},null,1) as result`;
      const firstData = first!.result as {
        items: {
          client_id: string;
          subscription_id: string;
          currency: string;
          unpaid_by_currency?: { currency: string; unpaid_minor: string }[];
        }[];
        totals?: { currency: string; unpaid_minor: string }[];
        next_cursor: string | null;
      };
      expect(firstData.items).toHaveLength(1);
      expect(firstData.next_cursor).toMatch(/^[0-9a-f-]{36}$/i);
      expect(firstData.totals).toEqual([
        { currency: 'EGP', unpaid_minor: '900' },
        { currency: 'USD', unpaid_minor: '2000' },
      ]);

      const [second] = await tx`
        select public.workspace_payment_queue(${f.wsA.id},${firstData.next_cursor},1) as result`;
      const secondData = second!.result as typeof firstData;
      expect(secondData.items).toHaveLength(1);
      expect(secondData.totals).toEqual(firstData.totals);

      const [differentPageSize] = await tx`
        select public.workspace_payment_queue(${f.wsA.id},null,2) as result`;
      expect((differentPageSize!.result as typeof firstData).totals).toEqual(
        firstData.totals,
      );
      const allItems = [firstData.items[0]!, secondData.items[0]!];
      const egpItem = allItems.find(
        (item) => item.subscription_id === egpSubscription!.id,
      );
      expect(egpItem?.unpaid_by_currency).toEqual([
        { currency: 'EGP', unpaid_minor: '900' },
        { currency: 'USD', unpaid_minor: '1200' },
      ]);
    } finally {
      await tx`reset role`;
    }
  });
});

type RefundRequest = {
  workspace_id: string;
  client_id: string;
  purchase_id: string;
  request_key: string;
  amount_minor: string;
  external_confirmation: true;
};

async function refund(
  tx: TransactionSql,
  userId: string,
  request: RefundRequest,
) {
  await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: userId, role: 'authenticated' })},true)`;
  await tx`set local role authenticated`;
  try {
    const [row] = await tx`
      select public.record_refund(${tx.json(request)}) as result`;
    return row!.result as {
      status: string;
      receipt?: Record<string, unknown>;
    };
  } finally {
    await tx`reset role`;
  }
}

function request(
  f: Context,
  ids: Awaited<ReturnType<typeof graph>>,
): RefundRequest {
  return {
    workspace_id: f.wsA.id,
    client_id: ids.client,
    purchase_id: ids.subscription,
    request_key: randomUUID(),
    amount_minor: '600',
    external_confirmation: true,
  };
}

it('records an atomic capped refund and replays its exact authorized receipt', async () => {
  const f = await clientContext();
  await probe(async (tx) => {
    const ids = await graph(tx, f);
    const input = { ...request(f, ids), amount_minor: '1200' };
    const first = await refund(tx, f.po.userId, input);
    expect(first.status).toBe('ok');
    const [refundScope] = await tx`
      select app_private.f22_refund_scope(${f.wsA.id},${ids.subscription}) as scope,
        (select coalesce(sum(-a.amount_minor),0)::text from public.refund_allocation_events a
          where a.workspace_id=${f.wsA.id} and a.subscription_id=${ids.subscription}) as refunded_minor,
        (select coalesce(sum(e.amount_minor),0)::text from public.payment_events e
          where e.workspace_id=${f.wsA.id} and e.subscription_id=${ids.subscription}
            and e.kind='collection'
            and not exists(select 1 from public.payment_events x where x.reverses_event_id=e.id)) as collected_minor`;
    console.info('refund queue scope diagnostic', refundScope);
    expect(first.receipt).toMatchObject({
      workspace_id: f.wsA.id,
      client_id: ids.client,
      purchase_id: ids.subscription,
      amount_minor: '1200',
      currency: 'USD',
    });
    expect(Object.keys(first.receipt ?? {}).sort()).toEqual(
      [
        'amount_minor',
        'client_id',
        'currency',
        'operation_id',
        'purchase_id',
        'workspace_id',
      ].sort(),
    );

    const replay = await refund(tx, f.po.userId, input);
    expect(replay).toEqual(first);
    const changed = await refund(tx, f.po.userId, {
      ...input,
      amount_minor: '601',
    });
    expect(changed.status).toBe('key_conflict');

    const [counts] = await tx`
      select
        (select count(*)::int from public.refund_operations where client_id=${ids.client}) as refunds,
        (select count(*)::int from public.refund_allocation_events where subscription_id=${ids.subscription}) as allocations,
        (select count(*)::int from app_private.client_deactivation_state where client_id=${ids.client}) as deactivation,
        (select count(*)::int from app_private.refund_auth_lockouts where client_id=${ids.client}) as lockouts,
        (select count(*)::int from app_private.registration_operations where actor_user_id=${f.po.userId} and request_key=${input.request_key}) as receipts,
        (select count(*)::int from public.clients where id=${ids.client} and approval_state='approved' and deactivated_at is not null) as inactive_clients`;
    expect(counts).toEqual({
      refunds: 1,
      allocations: 1,
      deactivation: 1,
      lockouts: 1,
      receipts: 1,
      inactive_clients: 1,
    });

    await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.po.userId, role: 'authenticated' })},true)`;
    const [client] = await tx`
      select auth_user_id from public.clients where id=${ids.client}`;
    await tx`set local role authenticated`;
    try {
      const [queue] = await tx`
        select public.workspace_payment_queue(${f.wsA.id}) as result`;
      expect(
        (queue!.result as { items: { client_id: string }[] }).items,
      ).not.toContainEqual(expect.objectContaining({ client_id: ids.client }));
      const [allStatuses] = await tx`
        select public.workspace_payment_queue(${f.wsA.id},'all',null,20) as result`;
      const allStatusItems = (
        allStatuses!.result as {
          items: { client_id: string; payment_status: string }[];
        }
      ).items;
      expect(allStatusItems).toContainEqual(
        expect.objectContaining({
          client_id: ids.client,
          payment_status: 'refunded',
        }),
      );
      const [paidQueue] = await tx`
        select public.workspace_payment_queue(${f.wsA.id},'paid',null,20) as result`;
      expect(
        (paidQueue!.result as { items: { client_id: string }[] }).items,
      ).not.toContainEqual(expect.objectContaining({ client_id: ids.client }));
      const [refundedQueue] = await tx`
        select public.workspace_payment_queue(${f.wsA.id},'refunded',null,20) as result`;
      expect(
        (refundedQueue!.result as { items: { client_id: string }[] }).items,
      ).toContainEqual(expect.objectContaining({ client_id: ids.client }));

      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: client!.auth_user_id, role: 'authenticated' })},true)`;
      const [status] = await tx`select public.client_self_status() as result`;
      expect(status!.result).toEqual({ status: 'not_permitted' });
    } finally {
      await tx`reset role`;
    }
  });
});

it('keeps partial refunds out of refunded and leaves their unpaid obligations to be paid', async () => {
  const f = await clientContext();
  await probe(async (tx) => {
    const packageFixture = await createSynthetic(f, f.wsA.id);
    const versionId = checkedLink(
      await publish(f, packageFixture.id, {
        tier_rank: 1,
        price_minor: '1200',
        currency: 'USD',
      }),
    ) as string;
    const offer = checkedLink(
      await f.po.client
        .from('package_offers')
        .select('id')
        .eq('current_version_id', versionId)
        .single(),
    );
    checkedLink(
      await f.po.client.rpc('set_package_offer_available', {
        workspace_id: f.wsA.id,
        offer_id: offer.id,
        available: true,
      }),
    );
    const versionContext = { ...f, p: { ...f.p, versionId } };
    const linkId = checkedLink(
      await issueRegistrationLink(versionContext, f.po.client, {
        installments: [
          { seq: 1, amount_minor: '600', due_offset_days: 0 },
          { seq: 2, amount_minor: '600', due_offset_days: 30 },
        ],
      }),
    ) as string;
    const partiallyRefunded = await graph(tx, f, {
      versionId,
      linkId,
      amount: '600',
      commission: '1',
      issuedRows: [
        { seq: 1, amount_minor: '600', due_offset_days: 0 },
        { seq: 2, amount_minor: '600', due_offset_days: 30 },
      ],
    });
    const [partialFixture] = await tx`
      select s.id as subscription_id, i.amount_minor::text as installment_minor,
        (select e.amount_minor::text from public.payment_events e
          where e.subscription_id=s.id and e.kind='collection' limit 1) as collected_minor,
        app_private.f12_actor_allowed(${f.wsA.id},'record_refund',true) as refund_allowed
      from public.subscriptions s join public.subscription_installments i
        on i.workspace_id=s.workspace_id and i.subscription_id=s.id
      where s.id=${partiallyRefunded.subscription} order by i.seq limit 1`;
    console.info('partial refund fixture inputs', partialFixture);
    const partialResult = await refund(tx, f.po.userId, {
      ...request(f, partiallyRefunded),
      amount_minor: '300',
    });
    console.info('partial refund fixture diagnostic', partialResult);
    expect(partialResult.status).toBe('ok');

    await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.po.userId, role: 'authenticated' })},true)`;
    await tx`set local role authenticated`;
    try {
      const [legacy] = await tx`
        select public.workspace_payment_queue(${f.wsA.id},null,100) as result`;
      const legacyItems = (
        legacy!.result as {
          items: { client_id: string }[];
        }
      ).items;
      // Still to be paid, so still in the queue of people who owe something.
      expect(legacyItems).toContainEqual(
        expect.objectContaining({ client_id: partiallyRefunded.client }),
      );

      const [installments] = await tx`
        select public.workspace_payment_queue(${f.wsA.id},'installment',null,100) as result`;
      expect(
        (
          installments!.result as {
            items: { client_id: string; payment_status: string }[];
          }
        ).items,
      ).toContainEqual(
        expect.objectContaining({ client_id: partiallyRefunded.client }),
      );
      const [paidStatus] = await tx`
        select public.workspace_payment_queue(${f.wsA.id},'paid',null,100) as result`;
      expect(
        (
          paidStatus!.result as {
            items: { client_id: string; payment_status: string }[];
          }
        ).items,
      ).not.toContainEqual(
        expect.objectContaining({ client_id: partiallyRefunded.client }),
      );
    } finally {
      await tx`reset role`;
    }
  });
});

it('rejects a client deactivation transition without a same-transaction refund link', async () => {
  const f = await clientContext();
  await probe(async (tx) => {
    const ids = await graph(tx, f);
    const [client] = await tx`
      select auth_user_id from public.clients where id=${ids.client}`;
    const timestamp = new Date('2026-10-30T12:00:00.000Z');
    await tx`insert into app_private.client_deactivation_state(client_id,auth_user_id,deactivated_at)
      values(${ids.client},${client!.auth_user_id},${timestamp})`;
    await expect(
      tx`update public.clients set deactivated_at=${timestamp} where id=${ids.client}`,
    ).rejects.toMatchObject({ code: '23514' });
  });
});

it('rejects an over-balance refund without writing any financial or lockout facts', async () => {
  const f = await clientContext();
  await probe(async (tx) => {
    const ids = await graph(tx, f);
    const result = await refund(tx, f.po.userId, {
      ...request(f, ids),
      amount_minor: '1201',
    });
    expect(result.status).toBe('invalid_input');
    const [counts] = await tx`
      select
        (select count(*)::int from public.refund_operations where client_id=${ids.client}) as refunds,
        (select count(*)::int from public.refund_allocation_events where subscription_id=${ids.subscription}) as allocations,
        (select count(*)::int from app_private.client_deactivation_state where client_id=${ids.client}) as deactivation,
        (select count(*)::int from app_private.refund_auth_lockouts where client_id=${ids.client}) as lockouts`;
    expect(counts).toEqual({
      refunds: 0,
      allocations: 0,
      deactivation: 0,
      lockouts: 0,
    });
  });
});

it('grants Auth lockout worker access only through narrow SECURITY DEFINER RPCs', async () => {
  const functions = [
    'claim_refund_auth_lockout_jobs(integer)',
    'complete_refund_auth_lockout_job(uuid,timestamp with time zone)',
    'retry_refund_auth_lockout_job(uuid,integer,timestamp with time zone,text)',
  ];
  for (const signature of functions) {
    const [row] = await db`
      select p.prosecdef as security_definer,
        has_function_privilege('service_role',p.oid,'execute') as service_role,
        has_function_privilege('authenticated',p.oid,'execute') as authenticated,
        has_function_privilege('anon',p.oid,'execute') as anon,
        has_function_privilege('public',p.oid,'execute') as public
      from pg_proc p where p.oid=to_regprocedure(${`public.${signature}`})`;
    expect(row).toEqual({
      security_definer: true,
      service_role: true,
      authenticated: false,
      anon: false,
      public: false,
    });
  }
  for (const privilege of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
    const [row] = await db`
      select has_table_privilege('service_role','app_private.refund_auth_lockouts',${privilege}) as allowed`;
    expect(row!.allowed).toBe(false);
  }
});

it('keeps sensitive Auth outbox columns inaccessible to the service role directly', async () => {
  const [row] = await db`
    select has_table_privilege('service_role','app_private.refund_auth_lockouts','SELECT') as select_table,
      has_column_privilege('service_role','app_private.refund_auth_lockouts','auth_user_id','SELECT') as select_user,
      has_column_privilege('service_role','app_private.refund_auth_lockouts','safe_error_code','SELECT') as select_error`;
  expect(row).toEqual({
    select_table: false,
    select_user: false,
    select_error: false,
  });
});
