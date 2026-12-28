/*
 * TP-PO-1 (TP-BG-03/04/14/15): the trainer's client-specific subscription work and its
 * walls, on fixtures this file creates itself (synthetic workspaces, client, purchase).
 */
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Actor } from '../../lib/auth/authorize';
import { parseStaffSubscriptionState } from '../../lib/subscriptions/staff-model';
import {
  confirmRenewal,
  freezeOperation,
} from '../../lib/subscriptions/staff-operations';
import {
  bought,
  clientContext,
  sql,
  type Context,
  type Purchase,
} from './registration-approval-payment-fixture';
import { issue } from './registration-links-fixture';

const db = sql();
let f: Context;
let p: Purchase;

beforeAll(async () => {
  f = await clientContext();
  p = await bought(f);
  await db`insert into public.subscription_activations(workspace_id,subscription_id,activated_at,delivery_event_id,activation_source)
    values(${f.wsA.id},${p.sid},clock_timestamp(),${randomUUID()},'po_override')`;
}, 120000);
afterAll(() => db.end());

const trainerActor = (): Actor => ({
  userId: f.trainerA.userId,
  role: 'trainer',
  activeWorkspaceIds: [f.wsA.id],
});
const deps = (client: SupabaseClient) => ({
  actor: trainerActor(),
  client: {
    rpc: async (name: string, args: Record<string, unknown>) =>
      client.rpc(name, args),
  },
});
const target = () => ({
  workspaceId: f.wsA.id,
  clientId: p.t.id,
  subscriptionId: p.sid,
});

async function rawState(client: SupabaseClient) {
  const { data, error } = await client.rpc('staff_subscription_state', {
    p_workspace_id: f.wsA.id,
    p_client_id: p.t.id,
  });
  expect(error).toBeNull();
  return data as { status: string; subscription?: Record<string, unknown> };
}
async function facts() {
  const parsed = parseStaffSubscriptionState(await rawState(f.trainerA.client));
  if (parsed.status !== 'ok' || !parsed.subscription)
    throw new Error(`state ${parsed.status}`);
  return parsed.subscription;
}
async function ledger() {
  const [row] = await db`
    select
      (select count(*)::int from public.subscription_renewals where subscription_id=${p.sid}) as renewals,
      (select count(*)::int from public.subscription_installments where subscription_id=${p.sid}) as installments,
      (select count(*)::int from public.payment_events where subscription_id=${p.sid}) as payments`;
  return row as { renewals: number; installments: number; payments: number };
}

describe('TP-PO-1 trainer subscription tab', () => {
  it('projects only the facts the freeze and renewal writers need', async () => {
    const state = await rawState(f.trainerA.client);
    expect(state.status).toBe('ok');
    expect(Object.keys(state.subscription!).sort()).toEqual(
      [
        'subscription_id',
        'revision',
        'renewal_revision',
        'activated',
        'status',
        'today',
        'base_end_exclusive',
        'effective_end_exclusive',
        'freezes',
        'planned', // the smaller package agreed for the next renewal, or nothing
        'renewal',
        'renewal_options',
      ].sort(),
    );
    expect(state.subscription).toMatchObject({
      subscription_id: p.sid,
      revision: 0,
      renewal_revision: 0,
      activated: true,
      status: 'active',
      freezes: [],
      planned: null,
      renewal: { amount_minor: '1200', installments_allowed: false },
    });
  });

  it('confirms one renewal payment, atomically and exactly once', async () => {
    const before = await ledger();
    const current = await facts();
    const input = {
      ...target(),
      offerId: current.renewal!.offerId,
      expectedRevision: current.renewalRevision,
      requestKey: randomUUID(),
      paymentReceived: true,
    };
    for (let attempt = 0; attempt < 2; attempt += 1)
      expect(await confirmRenewal(input, deps(f.trainerA.client))).toEqual({
        status: 'ok',
      });
    expect(await ledger()).toEqual({
      renewals: before.renewals + 1,
      installments: before.installments + 1,
      payments: before.payments + 1,
    });
    // A second intent against the old revision is stale, not a second charge.
    expect(
      await confirmRenewal(
        { ...input, requestKey: randomUUID() },
        deps(f.trainerA.client),
      ),
    ).toEqual({ status: 'conflict' });
  });

  it('applies, removes and stops a freeze', async () => {
    const apply = async () => {
      const current = await facts();
      return freezeOperation(
        'apply',
        {
          ...target(),
          expectedRevision: current.revision,
          requestKey: randomUUID(),
          days: 5,
        },
        deps(f.trainerA.client),
      );
    };
    const end = async (action: 'stop' | 'remove') => {
      const current = await facts();
      const open = current.freezes.find((x) => !x.removed && !x.stopDate)!;
      return freezeOperation(
        action,
        {
          ...target(),
          expectedRevision: current.revision,
          requestKey: randomUUID(),
          freezeId: open.id,
        },
        deps(f.trainerA.client),
      );
    };
    expect(await apply()).toEqual({ status: 'ok' });
    expect((await facts()).status).toBe('frozen');
    expect(await end('remove')).toEqual({ status: 'ok' });
    expect((await facts()).status).toBe('active');
    expect(await apply()).toEqual({ status: 'ok' });
    expect(await end('stop')).toEqual({ status: 'ok' });
    const after = await facts();
    expect(after.freezes.map((x) => [x.removed, Boolean(x.stopDate)])).toEqual([
      [true, false],
      [undefined, true],
    ]);
  });

  it('issues recovery only for this workspace’s client record', async () => {
    const args = { p_workspace_id: f.wsA.id, p_client_id: p.t.id };
    const allowed = await f.trainerA.client.rpc(
      'recovery_link_authorize_client',
      args,
    );
    expect(allowed.error).toBeNull();
    expect(allowed.data).toBe(p.t.userId);
    for (const actor of [f.trainerB, f.salesA])
      expect(
        (await actor.client.rpc('recovery_link_authorize_client', args)).error
          ?.code,
      ).toBe('42501');
  });

  it('denies another workspace and Sales every subscription read and write', async () => {
    const before = await ledger();
    const current = await facts();
    for (const actor of [f.trainerB, f.salesA])
      expect(await rawState(actor.client)).toEqual({ status: 'not_permitted' });
    const renewal = await f.trainerB.client.rpc('record_renewal', {
      request: {
        workspace_id: f.wsA.id,
        client_id: p.t.id,
        predecessor_subscription_id: p.sid,
        package_offer_id: current.renewal!.offerId,
        request_key: randomUUID(),
        expected_revision: current.renewalRevision,
        renewal_confirmed: true,
        installments: null,
      },
    });
    expect(renewal.data).toEqual({ status: 'not_permitted' });
    const foreignFreeze = await f.trainerB.client.rpc(
      'subscription_freeze_operation',
      {
        request: {
          action: 'apply',
          workspace_id: f.wsA.id,
          client_id: p.t.id,
          subscription_id: p.sid,
          request_key: randomUUID(),
          expected_revision: current.revision,
          duration_days: 3,
        },
      },
    );
    expect((foreignFreeze.data as { status: string } | null)?.status).not.toBe(
      'applied',
    );
    expect(await ledger()).toEqual(before);
    expect((await facts()).revision).toBe(current.revision);
  });

  it('grants the trainer no payments, refund or registration-link surface', async () => {
    const trainer = f.trainerA.client;
    const paymentStatus = {
      workspace_id: f.wsA.id,
      client_id: p.t.id,
      subscription_id: p.sid,
    };
    // Positive controls (owner) keep the denials below from passing vacuously.
    expect(
      (await f.po.client.rpc('subscription_payment_status', paymentStatus))
        .data,
    ).toMatchObject({ status: 'ok' });
    expect(
      (await trainer.rpc('subscription_payment_status', paymentStatus)).data,
    ).toEqual({ status: 'not_permitted' });
    const queue = { workspace_id: f.wsA.id };
    expect(
      (await f.po.client.rpc('workspace_payment_queue', queue)).error,
    ).toBeNull();
    const refused = await trainer.rpc('workspace_payment_queue', queue);
    expect(refused.error ?? refused.data).toMatchObject(
      refused.error ? { code: '42501' } : { status: 'not_permitted' },
    );
    const refund = await trainer.rpc('record_refund', {
      request: { workspace_id: f.wsA.id, subscription_id: p.sid },
    });
    expect(refund.data).toEqual({ status: 'not_permitted' });
    const installments = await trainer.rpc('record_renewal', {
      request: {
        workspace_id: f.wsA.id,
        client_id: p.t.id,
        predecessor_subscription_id: p.sid,
        package_offer_id: (await facts()).renewal!.offerId,
        request_key: randomUUID(),
        expected_revision: (await facts()).renewalRevision,
        renewal_confirmed: true,
        installments: [{ amount_minor: '1200', due_offset_days: 30 }],
      },
    });
    expect(installments.data).toEqual({ status: 'not_permitted' });
    expect((await issue(f, trainer)).error?.code).toBe('42501');
    expect(
      (await trainer.rpc('list_registration_links', { workspace_id: f.wsA.id }))
        .error?.code,
    ).toBe('42501');
    const links = await trainer.from('registration_links_safe').select('id');
    expect(links.data ?? []).toEqual([]);
  });
});
