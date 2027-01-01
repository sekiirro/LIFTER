import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { clientContext } from './client-accounts-fixture';
import { graph, sql } from './registration-approval-fixture';
import type { Context } from './registration-approval-fixture';
import { checked, issue } from './registration-links-fixture';
import { admin, createStaff } from './harness';
import { seedSubmittedIntake } from './f17-plan-publish-fixture';
import { trainingDay } from './support/training-day';

let db: ReturnType<typeof sql>;
const intakeSeeded = new Set<string>();
let mutationOriginal: { definition: string; hash: string } | undefined;
async function applyOverrideMutation(mode: string) {
  const [row] = await db<{ definition: string; hash: string }[]>`
    select pg_get_functiondef('public.override_activate_subscription(uuid,uuid,uuid,uuid)'::regprocedure) as definition,
      md5(pg_get_functiondef('public.override_activate_subscription(uuid,uuid,uuid,uuid)'::regprocedure)) as hash`;
  if (!row?.definition || !row.hash)
    throw new Error('missing_override_mutation_target');
  mutationOriginal = row;
  const replacements: Record<string, [RegExp, string]> = {
    po_wall: [
      /if actor is null or not app_private\.is_platform_owner\(\) then/i,
      'if actor is null then',
    ],
    replay_before_refusal: [
      /-- A committed exact retry is returned before active-state or Q9 refusal checks\./,
      `if exists (select 1 from public.subscription_activations a
      where a.workspace_id = p_workspace_id and a.subscription_id = requested_target_id) then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  -- A committed exact retry is returned before active-state or Q9 refusal checks.`,
    ],
    no_duplicate_unit: [
      /if not app_private\.f19_client_unit_eligible\(p_workspace_id, client_id, root_id\) then\s*assigned_trainer := null;\s*end if;/,
      '-- mutation removed the client-level eligibility guard',
    ],
    assigned_recipient: [
      /assigned_trainer := app_private\.current_assigned_trainer\(p_workspace_id, client_id\);/,
      'assigned_trainer := null;',
    ],
  };
  const replacement = replacements[mode];
  if (!replacement) throw new Error('unknown_override_mutation');
  let mutated = row.definition.replace(replacement[0], replacement[1]);
  if (mode === 'po_wall') {
    mutated = mutated.replaceAll(
      /if not found or not app_private\.is_platform_owner\(\) then/gi,
      'if not found then',
    );
  }
  if (mutated === row.definition)
    throw new Error(`override_mutation_not_applied:${mode}`);
  await db.unsafe(mutated);
  console.log(`F19 T022 mutation applied: ${mode}`);
}

beforeAll(async () => {
  db = sql();
  const mutation = process.env.F19_OVERRIDE_MUTATION;
  if (mutation) await applyOverrideMutation(mutation);
});

afterAll(async () => {
  if (mutationOriginal) {
    try {
      await db.unsafe(mutationOriginal.definition);
      const [restored] = await db<{ hash: string }[]>`
        select md5(pg_get_functiondef('public.override_activate_subscription(uuid,uuid,uuid,uuid)'::regprocedure)) as hash`;
      if (restored?.hash !== mutationOriginal.hash)
        throw new Error('override_mutation_restore_hash_mismatch');
      console.log(`F19 T022 mutation restored and verified: ${restored.hash}`);
    } finally {
      mutationOriginal = undefined;
    }
  }
  await db.end();
});

async function newInitialSubscription() {
  const context = await clientContext();
  const seeded = await db.begin((tx) => graph(tx, context));
  return { context, seeded };
}

async function waitForLockWait(queryText: string) {
  const observer = sql();
  try {
    for (let attempt = 0; attempt < 40; attempt++) {
      const [row] = await observer`
        select count(*)::int as count from pg_stat_activity
        where wait_event_type='Lock' and query ilike ${`%${queryText}%`}`;
      if ((row?.count as number) > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`RPC did not reach the client-row lock: ${queryText}`);
  } finally {
    await observer.end();
  }
}

async function addTrainer(context: Context, suffix: string) {
  const trainer = await createStaff('trainer', suffix);
  const membership = await admin().from('workspace_memberships').insert({
    workspace_id: context.wsA.id,
    user_id: trainer.userId,
    granted_by: context.po.userId,
  });
  if (membership.error) throw new Error(membership.error.message);
  return trainer;
}

async function deliver(
  context: Awaited<ReturnType<typeof clientContext>>,
  kind: 'workout' | 'nutrition',
  clientId: string,
) {
  const content =
    kind === 'nutrition'
      ? {
          schemaVersion: 1,
          structure: 'single_day',
          implicitDayTypeId: 'dt-1',
          dayTypes: [
            {
              id: 'dt-1',
              trainingDay: false,
              name: { ar: 'يوم', en: 'Day' },
            },
          ],
          meals: [],
        }
      : { schema_version: 1, days: [trainingDay], notes: `T022 ${kind}` };
  const created = await context.trainerA.client.rpc('create_plan_draft', {
    p_workspace_id: context.wsA.id,
    p_client_id: clientId,
    p_plan_kind: kind,
    p_content: content,
    p_operation_key: randomUUID(),
  });
  expect(created.error).toBeNull();
  const rpcName =
    kind === 'nutrition'
      ? 'publish_nutrition_revision'
      : 'ready_and_publish_plan';
  if (kind === 'workout' && !intakeSeeded.has(clientId))
    await db.begin(async (tx) => {
      const [subscription] = await tx`select id from public.subscriptions
        where workspace_id=${context.wsA.id} and client_id=${clientId} order by created_at desc limit 1`;
      return seedSubmittedIntake(tx, context.wsA.id, clientId, {
        authoritative: true,
        subscriptionId: subscription!.id as string,
        deadlineAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      });
    });
  if (kind === 'workout') intakeSeeded.add(clientId);
  const published = await context.trainerA.client.rpc(rpcName, {
    p_plan_id: created.data,
    p_expected_draft_version: 1,
    p_expected_published_version: 0,
    p_operation_key: randomUUID(),
  });
  expect(published.error).toBeNull();
  expect(published.data).toMatchObject({ status: 'ok' });
}

async function addReturningUnit(
  context: Awaited<ReturnType<typeof clientContext>>,
  clientId: string,
  predecessorId: string,
) {
  const subscriptionId = randomUUID();
  const activationId = randomUUID();
  await db`alter table public.subscriptions disable trigger f12_subscription_insert`;
  await db`alter table public.subscriptions disable trigger f12_subscription_integrity`;
  try {
    await db`insert into public.subscriptions(id,workspace_id,client_id,kind,registration_link_id,package_version_id,
      price_minor,currency,commission_rate_bp,duration_days,duration_months,created_by,predecessor_subscription_id)
      values(${subscriptionId},${context.wsA.id},${clientId},'renewal',null,${context.p.versionId},
        1200,'XTS',17,30,null,${context.po.userId},${predecessorId})`;
  } finally {
    await db`alter table public.subscriptions enable trigger f12_subscription_insert`;
    await db`alter table public.subscriptions enable trigger f12_subscription_integrity`;
  }
  await db`alter table public.subscription_activations disable trigger subscription_activations_source_guard`;
  try {
    await db`insert into public.subscription_activations(id,workspace_id,subscription_id,activated_at,
      delivery_event_id,activation_source)
      values(${activationId},${context.wsA.id},${subscriptionId},'2000-01-01T00:00:00Z',${randomUUID()},'po_override')`;
  } finally {
    await db`alter table public.subscription_activations enable trigger subscription_activations_source_guard`;
  }
  await db`alter table public.productivity_units disable trigger productivity_units_immutable`;
  try {
    await db`insert into public.productivity_units(workspace_id,client_id,subscription_id,activation_id,
      recipient_trainer_user_id) values(${context.wsA.id},${clientId},${subscriptionId},${activationId},${context.trainerA.userId})`;
  } finally {
    await db`alter table public.productivity_units enable trigger productivity_units_immutable`;
  }
}

describe('F19 T022 Platform Owner Override Activate', () => {
  it('activates an initial subscription with no deliveries and replays its exact receipt', async () => {
    const { context, seeded } = await newInitialSubscription();
    const operationKey = randomUUID();
    const selectedTrainer = context.trainerA.userId;

    const first = await context.po.client.rpc(
      'override_activate_subscription',
      {
        p_workspace_id: context.wsA.id,
        p_subscription_id: seeded.subscription,
        p_recipient_trainer_user_id: selectedTrainer,
        p_operation_key: operationKey,
      },
    );
    expect(first.error).toBeNull();
    expect(first.data).toMatchObject({
      status: 'ok',
      activation_source: 'po_override',
    });

    const retry = await context.po.client.rpc(
      'override_activate_subscription',
      {
        p_workspace_id: context.wsA.id,
        p_subscription_id: seeded.subscription,
        p_recipient_trainer_user_id: selectedTrainer,
        p_operation_key: operationKey,
      },
    );
    expect(retry.error).toBeNull();
    expect(retry.data).toEqual(first.data);

    const [counts] = await db`
      select
        (select count(*)::int from public.subscription_activations
          where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription}) as activations,
        (select count(*)::int from public.productivity_units
          where workspace_id=${context.wsA.id} and client_id=${seeded.client}) as units,
        (select count(*)::int from public.plan_deliveries
          where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription}) as deliveries`;
    // R1 (owner reading): PO manual override activates with 0 legacy units and 0 points.
    expect(counts).toEqual({ activations: 1, units: 0, deliveries: 0 });
  });

  it('credits the assigned Trainer instead of the selected recipient', async () => {
    const { context, seeded } = await newInitialSubscription();
    const selectedTrainer = await addTrainer(context, 'override-selected');

    const assignment = await context.po.client.rpc(
      'assign_client_responsible_trainer',
      {
        p_workspace_id: context.wsA.id,
        p_client_id: seeded.client,
        p_trainer_user_id: context.trainerA.userId,
      },
    );
    expect(assignment.error).toBeNull();
    expect(assignment.data).toMatchObject({ status: 'ok' });

    const result = await context.po.client.rpc(
      'override_activate_subscription',
      {
        p_workspace_id: context.wsA.id,
        p_subscription_id: seeded.subscription,
        p_recipient_trainer_user_id: selectedTrainer.userId,
        p_operation_key: randomUUID(),
      },
    );
    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({ status: 'ok' });

    // R1: PO manual override writes 0 legacy units and 0 earned points, leaving assignment unchanged.
    const [unitCount] =
      await db`select count(*)::int as n from public.productivity_units
      where workspace_id=${context.wsA.id} and client_id=${seeded.client}`;
    expect(unitCount!.n).toBe(0);
    const assignments = await db`
      select id, trainer_user_id, assigned_by, ended_at, ended_by
      from public.client_trainer_assignments
      where workspace_id=${context.wsA.id} and client_id=${seeded.client}`;
    expect(assignments).toHaveLength(1);
    expect(assignments[0]).toMatchObject({
      trainer_user_id: context.trainerA.userId,
      ended_at: null,
      ended_by: null,
    });
  });

  it('leaves assignment history unchanged when a selected recipient is recorded', async () => {
    const { context, seeded } = await newInitialSubscription();
    const selectedTrainer = await addTrainer(context, 'override-no-assignment');
    const [before] = await db`
      select count(*)::int as count from public.client_trainer_assignments
      where workspace_id=${context.wsA.id} and client_id=${seeded.client}`;
    expect(before!.count).toBe(0);

    const result = await context.po.client.rpc(
      'override_activate_subscription',
      {
        p_workspace_id: context.wsA.id,
        p_subscription_id: seeded.subscription,
        p_recipient_trainer_user_id: selectedTrainer.userId,
        p_operation_key: randomUUID(),
      },
    );
    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({ status: 'ok' });
    // R1: PO manual override writes 0 legacy units and leaves assignment history unchanged.
    const [unitCount] =
      await db`select count(*)::int as n from public.productivity_units
      where workspace_id=${context.wsA.id} and client_id=${seeded.client}`;
    expect(unitCount!.n).toBe(0);
    const [after] = await db`
      select count(*)::int as count from public.client_trainer_assignments
      where workspace_id=${context.wsA.id} and client_id=${seeded.client}`;
    expect(after!.count).toBe(0);
  });

  it('does not replay a receipt when its operation key is rebound to another subscription', async () => {
    const { context, seeded } = await newInitialSubscription();
    const otherLink = checked(await issue(context)) as string;
    const other = await db.begin((tx) =>
      graph(tx, context, { linkId: otherLink }),
    );
    const operationKey = randomUUID();
    const first = await context.po.client.rpc(
      'override_activate_subscription',
      {
        p_workspace_id: context.wsA.id,
        p_subscription_id: seeded.subscription,
        p_recipient_trainer_user_id: context.trainerA.userId,
        p_operation_key: operationKey,
      },
    );
    expect(first.error).toBeNull();
    expect(first.data).toMatchObject({ status: 'ok' });
    const rebound = await context.po.client.rpc(
      'override_activate_subscription',
      {
        p_workspace_id: context.wsA.id,
        p_subscription_id: other.subscription,
        p_recipient_trainer_user_id: context.trainerA.userId,
        p_operation_key: operationKey,
      },
    );
    expect(rebound.error).toBeNull();
    expect(rebound.data).toEqual({ status: 'key_conflict' });
    const [counts] = await db`select
      (select count(*)::int from public.subscription_activations
        where workspace_id=${context.wsA.id} and subscription_id in (${seeded.subscription},${other.subscription})) as activations,
      (select count(*)::int from public.productivity_units
        where workspace_id=${context.wsA.id} and client_id=${seeded.client}) as units`;
    // R1: 0 legacy units.
    expect(counts).toEqual({ activations: 1, units: 0 });
  });

  it('authorizes the Platform Owner before validating caller parameters', async () => {
    const { context, seeded } = await newInitialSubscription();
    const result = await context.trainerA.client.rpc(
      'override_activate_subscription',
      {
        p_workspace_id: context.wsA.id,
        p_subscription_id: seeded.subscription,
        p_recipient_trainer_user_id: context.trainerA.userId,
        p_operation_key: randomUUID(),
      },
    );
    expect(result.error).toBeNull();
    expect(result.data).toEqual({ status: 'not_permitted' });
  });

  it('refuses an already-active target without a receipt and writes nothing', async () => {
    const { context, seeded } = await newInitialSubscription();
    await db`insert into public.subscription_activations(workspace_id,subscription_id,activated_at,
      delivery_event_id,activation_source)
      values(${context.wsA.id},${seeded.subscription},clock_timestamp(),${randomUUID()},'po_override')`;
    const [before] = await db`select
      (select count(*)::int from public.subscription_activations where subscription_id=${seeded.subscription}) as activations,
      (select count(*)::int from public.productivity_units where client_id=${seeded.client}) as units,
      (select count(*)::int from app_private.f19_override_operations where subscription_id=${seeded.subscription}) as receipts,
      (select count(*)::int from public.plan_deliveries where subscription_id=${seeded.subscription}) as deliveries`;

    const result = await context.po.client.rpc(
      'override_activate_subscription',
      {
        p_workspace_id: context.wsA.id,
        p_subscription_id: seeded.subscription,
        p_recipient_trainer_user_id: context.trainerA.userId,
        p_operation_key: randomUUID(),
      },
    );
    expect(result.error).toBeNull();
    expect(result.data).toEqual({ status: 'not_permitted' });
    const [after] = await db`select
      (select count(*)::int from public.subscription_activations where subscription_id=${seeded.subscription}) as activations,
      (select count(*)::int from public.productivity_units where client_id=${seeded.client}) as units,
      (select count(*)::int from app_private.f19_override_operations where subscription_id=${seeded.subscription}) as receipts,
      (select count(*)::int from public.plan_deliveries where subscription_id=${seeded.subscription}) as deliveries`;
    expect(after).toEqual(before);
  });

  it('refuses a refunded subscription without adding Override facts', async () => {
    const { context, seeded } = await newInitialSubscription();
    const refund = await context.po.client.rpc('record_refund', {
      request: {
        workspace_id: context.wsA.id,
        client_id: seeded.client,
        purchase_id: seeded.subscription,
        request_key: randomUUID(),
        amount_minor: '1200',
        external_confirmation: true,
      },
    });
    expect(refund.error).toBeNull();
    expect(refund.data).toMatchObject({ status: 'ok' });
    const [before] = await db`select
      (select count(*)::int from public.subscription_activations where subscription_id=${seeded.subscription}) as activations,
      (select count(*)::int from public.productivity_units where client_id=${seeded.client}) as units,
      (select count(*)::int from app_private.f19_override_operations where subscription_id=${seeded.subscription}) as receipts,
      (select count(*)::int from public.plan_deliveries where subscription_id=${seeded.subscription}) as deliveries`;
    const result = await context.po.client.rpc(
      'override_activate_subscription',
      {
        p_workspace_id: context.wsA.id,
        p_subscription_id: seeded.subscription,
        p_recipient_trainer_user_id: context.trainerA.userId,
        p_operation_key: randomUUID(),
      },
    );
    expect(result.error).toBeNull();
    expect(result.data).toEqual({ status: 'not_permitted' });
    const [after] = await db`select
      (select count(*)::int from public.subscription_activations where subscription_id=${seeded.subscription}) as activations,
      (select count(*)::int from public.productivity_units where client_id=${seeded.client}) as units,
      (select count(*)::int from app_private.f19_override_operations where subscription_id=${seeded.subscription}) as receipts,
      (select count(*)::int from public.plan_deliveries where subscription_id=${seeded.subscription}) as deliveries`;
    expect(after).toEqual(before);
  });

  it('refuses a separately deactivated client without adding Override facts', async () => {
    const { context, seeded } = await newInitialSubscription();
    await db.begin(async (tx) => {
      await tx`set local session_replication_role='replica'`;
      await tx`update public.clients
        set deactivated_at=clock_timestamp(), deactivation_reason='closure'
        where workspace_id=${context.wsA.id} and id=${seeded.client}`;
    });
    const [before] = await db`
      select
        (select count(*)::int from public.subscription_activations
          where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription}) as activations,
        (select count(*)::int from public.productivity_units
          where workspace_id=${context.wsA.id} and client_id=${seeded.client}) as units,
        (select count(*)::int from app_private.f19_override_operations
          where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription}) as receipts,
        (select count(*)::int from public.plan_deliveries
          where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription}) as deliveries`;
    const result = await context.po.client.rpc(
      'override_activate_subscription',
      {
        p_workspace_id: context.wsA.id,
        p_subscription_id: seeded.subscription,
        p_recipient_trainer_user_id: context.trainerA.userId,
        p_operation_key: randomUUID(),
      },
    );
    expect(result.error).toBeNull();
    expect(result.data).toEqual({ status: 'not_permitted' });
    const [after] = await db`
      select
        (select count(*)::int from public.subscription_activations
          where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription}) as activations,
        (select count(*)::int from public.productivity_units
          where workspace_id=${context.wsA.id} and client_id=${seeded.client}) as units,
        (select count(*)::int from app_private.f19_override_operations
          where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription}) as receipts,
        (select count(*)::int from public.plan_deliveries
          where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription}) as deliveries`;
    expect(after).toEqual(before);
  });

  it('does not add a cancellation-fact refusal beyond the refunded entitlement', async () => {
    const { context, seeded } = await newInitialSubscription();
    const cancellationFks =
      await db`select pg_get_constraintdef(oid) as definition
      from pg_constraint where contype='f'
        and conrelid='public.subscription_obligation_cancellations'::regclass`;
    expect(cancellationFks.map((row) => row.definition).join(' ')).toContain(
      'REFERENCES refund_operations',
    );
    const [definition] = await db`select pg_get_functiondef(
      'public.override_activate_subscription(uuid,uuid,uuid,uuid)'::regprocedure) as body`;
    expect(definition!.body).not.toContain(
      'subscription_obligation_cancellations',
    );
    const result = await context.po.client.rpc(
      'override_activate_subscription',
      {
        p_workspace_id: context.wsA.id,
        p_subscription_id: seeded.subscription,
        p_recipient_trainer_user_id: context.trainerA.userId,
        p_operation_key: randomUUID(),
      },
    );
    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({ status: 'ok' });
  });

  it('does not add another unit when later deliveries follow an Override', async () => {
    const { context, seeded } = await newInitialSubscription();
    await deliver(context, 'workout', seeded.client);
    const operationKey = randomUUID();
    const result = await context.po.client.rpc(
      'override_activate_subscription',
      {
        p_workspace_id: context.wsA.id,
        p_subscription_id: seeded.subscription,
        p_recipient_trainer_user_id: context.trainerA.userId,
        p_operation_key: operationKey,
      },
    );
    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({ status: 'ok' });
    await deliver(context, 'nutrition', seeded.client);
    await deliver(context, 'workout', seeded.client);
    const [counts] = await db`select
      (select count(*)::int from public.subscription_activations where subscription_id=${seeded.subscription}) as activations,
      (select count(*)::int from public.productivity_units where client_id=${seeded.client}) as units,
      (select count(*)::int from public.plan_deliveries where subscription_id=${seeded.subscription}) as deliveries`;
    // U1 + R1: deliveries after override write 0 legacy units (credit is +0.50/+0.50 in p7_earned_points).
    expect(counts).toEqual({ activations: 1, units: 0, deliveries: 3 });
  });

  it('overrides after one delivery without fabricating the second delivery', async () => {
    const { context, seeded } = await newInitialSubscription();
    await deliver(context, 'workout', seeded.client);
    const result = await context.po.client.rpc(
      'override_activate_subscription',
      {
        p_workspace_id: context.wsA.id,
        p_subscription_id: seeded.subscription,
        p_recipient_trainer_user_id: context.trainerA.userId,
        p_operation_key: randomUUID(),
      },
    );
    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({
      status: 'ok',
      activation_source: 'po_override',
    });
    const [counts] = await db`
      select
        (select count(*)::int from public.plan_deliveries
          where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription}) as deliveries,
        (select count(*)::int from public.subscription_activations
          where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription}) as activations,
        (select count(*)::int from public.productivity_units
          where workspace_id=${context.wsA.id} and client_id=${seeded.client}) as units`;
    // R1: 0 legacy units.
    expect(counts).toEqual({ deliveries: 1, activations: 1, units: 0 });
  });

  it('refuses Override after two deliveries already activated the subscription', async () => {
    const { context, seeded } = await newInitialSubscription();
    await deliver(context, 'workout', seeded.client);
    await deliver(context, 'nutrition', seeded.client);
    const [before] = await db`
      select
        (select count(*)::int from public.plan_deliveries
          where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription}) as deliveries,
        (select count(*)::int from public.subscription_activations
          where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription}) as activations,
        (select count(*)::int from public.productivity_units
          where workspace_id=${context.wsA.id} and client_id=${seeded.client}) as units,
        (select count(*)::int from app_private.f19_override_operations
          where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription}) as receipts`;
    // U1: 0 legacy units.
    expect(before).toEqual({
      deliveries: 2,
      activations: 1,
      units: 0,
      receipts: 0,
    });

    const result = await context.po.client.rpc(
      'override_activate_subscription',
      {
        p_workspace_id: context.wsA.id,
        p_subscription_id: seeded.subscription,
        p_recipient_trainer_user_id: context.trainerA.userId,
        p_operation_key: randomUUID(),
      },
    );
    expect(result.error).toBeNull();
    expect(result.data).toEqual({ status: 'not_permitted' });
    const [after] = await db`
      select
        (select count(*)::int from public.plan_deliveries
          where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription}) as deliveries,
        (select count(*)::int from public.subscription_activations
          where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription}) as activations,
        (select count(*)::int from public.productivity_units
          where workspace_id=${context.wsA.id} and client_id=${seeded.client}) as units,
        (select count(*)::int from app_private.f19_override_operations
          where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription}) as receipts`;
    expect(after).toEqual(before);
  });

  it.each([
    ['assignment', true],
    ['Override', false],
  ] as const)(
    'serializes concurrent %s first on the client row before the other operation',
    async (firstOperation, assignmentFirst) => {
      const { context, seeded } = await newInitialSubscription();
      const selectedTrainer = await addTrainer(
        context,
        `override-race-${firstOperation}`,
      );
      let assignment!: Promise<unknown>;
      let override!: Promise<unknown>;
      let assignmentResult: unknown;
      let overrideResult: unknown;
      await db.begin(async (tx) => {
        await tx`select id from public.clients
          where workspace_id=${context.wsA.id} and id=${seeded.client} for update`;
        const startAssignment = () => {
          assignment = Promise.resolve().then(async () => {
            assignmentResult = await context.po.client.rpc(
              'assign_client_responsible_trainer',
              {
                p_workspace_id: context.wsA.id,
                p_client_id: seeded.client,
                p_trainer_user_id: context.trainerA.userId,
              },
            );
          });
        };
        const startOverride = () => {
          override = Promise.resolve().then(async () => {
            overrideResult = await context.po.client.rpc(
              'override_activate_subscription',
              {
                p_workspace_id: context.wsA.id,
                p_subscription_id: seeded.subscription,
                p_recipient_trainer_user_id: selectedTrainer.userId,
                p_operation_key: randomUUID(),
              },
            );
          });
        };
        if (assignmentFirst) {
          startAssignment();
          await waitForLockWait('assign_client_responsible_trainer');
          startOverride();
          await waitForLockWait('override_activate_subscription');
        } else {
          startOverride();
          await waitForLockWait('override_activate_subscription');
          startAssignment();
          await waitForLockWait('assign_client_responsible_trainer');
        }
      });
      await Promise.all([assignment, override]);
      expect(assignmentResult).toMatchObject({ data: { status: 'ok' } });
      expect(overrideResult).toMatchObject({ data: { status: 'ok' } });
      // R1: concurrent assignment & override serialize cleanly; override writes 0 legacy units.
      const [unitCount] = await db`
        select count(*)::int as n from public.productivity_units
        where workspace_id=${context.wsA.id} and client_id=${seeded.client}`;
      expect(unitCount!.n).toBe(0);
      const assignments = await db`
        select trainer_user_id from public.client_trainer_assignments
        where workspace_id=${context.wsA.id} and client_id=${seeded.client}
          and ended_at is null`;
      expect(assignments).toEqual([
        { trainer_user_id: context.trainerA.userId },
      ]);
      const [counts] = await db`
        select
          (select count(*)::int from public.subscription_activations
            where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription}) as activations,
          (select count(*)::int from public.productivity_units
            where workspace_id=${context.wsA.id} and client_id=${seeded.client}) as units,
          (select count(*)::int from app_private.f19_override_operations
            where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription}) as receipts`;
      expect(counts).toEqual({ activations: 1, units: 0, receipts: 1 });
    },
  );

  it('does not award a second unit to a returning client who already has one', async () => {
    const { context, seeded } = await newInitialSubscription();
    await addReturningUnit(context, seeded.client, seeded.subscription);
    const result = await context.po.client.rpc(
      'override_activate_subscription',
      {
        p_workspace_id: context.wsA.id,
        p_subscription_id: seeded.subscription,
        p_recipient_trainer_user_id: context.trainerA.userId,
        p_operation_key: randomUUID(),
      },
    );
    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({ status: 'ok' });
    const [counts] = await db`select
      (select count(*)::int from public.subscription_activations where workspace_id=${context.wsA.id}
        and subscription_id=${seeded.subscription}) as target_activations,
      (select count(*)::int from public.productivity_units where workspace_id=${context.wsA.id}
        and client_id=${seeded.client}) as units`;
    expect(counts).toEqual({ target_activations: 1, units: 1 });
  });
});
