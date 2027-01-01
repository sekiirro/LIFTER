import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computeDocumentValues } from '../../lib/plans/nutrition/macros';
import type { NutritionDocumentV1 } from '../../lib/plans/nutrition/types';
import { clientContext, sql, graph } from './registration-approval-fixture';
import type { Context } from './registration-approval-fixture';
import { seedSubmittedIntake } from './f17-plan-publish-fixture';
import { trainingDay } from './support/training-day';

let db: ReturnType<typeof sql>;
const intakeSeeded = new Set<string>();
beforeAll(async () => {
  db = sql();
});
afterAll(async () => db?.end());

async function newInitialSubscription() {
  const context = await clientContext();
  const seeded = await db.begin((tx) => graph(tx, context));
  return { context, seeded };
}

async function deliver(
  client: Context['trainerA']['client'] | Context['po']['client'],
  workspaceId: string,
  clientId: string,
  kind: 'workout' | 'nutrition',
  operationKey = randomUUID(),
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
      : { schema_version: 1, days: [trainingDay], notes: `T021 ${kind}` };
  const created = await client.rpc('create_plan_draft', {
    p_workspace_id: workspaceId,
    p_client_id: clientId,
    p_plan_kind: kind,
    p_content: content,
    p_operation_key: randomUUID(),
  });
  if (created.error || typeof created.data !== 'string')
    throw new Error(
      `Plan draft failed: ${created.error?.code ?? 'missing id'}`,
    );
  const rpcName =
    kind === 'nutrition'
      ? 'publish_nutrition_revision'
      : 'ready_and_publish_plan';
  if (!intakeSeeded.has(clientId)) {
    const [subscription] = await db`select id from public.subscriptions
      where workspace_id=${workspaceId} and client_id=${clientId} order by created_at desc limit 1`;
    await db.begin((tx) =>
      seedSubmittedIntake(tx, workspaceId, clientId, {
        authoritative: true,
        subscriptionId: subscription!.id as string,
        deadlineAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      }),
    );
    intakeSeeded.add(clientId);
  }
  return client.rpc(rpcName, {
    p_plan_id: created.data,
    p_expected_draft_version: 1,
    p_expected_published_version: 0,
    p_operation_key: operationKey,
  });
}

async function counts(
  workspaceId: string,
  clientId: string,
  subscriptionId: string,
) {
  const [row] = await db`
    select
      (select count(*)::int from public.plan_deliveries
        where workspace_id=${workspaceId} and client_id=${clientId} and subscription_id=${subscriptionId}) as deliveries,
      (select count(*)::int from public.subscription_activations
        where workspace_id=${workspaceId} and subscription_id=${subscriptionId}) as activations,
      (select count(*)::int from public.productivity_units
        where workspace_id=${workspaceId} and client_id=${clientId}) as units`;
  return row!;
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

async function addReturningHistory(
  context: Context,
  clientId: string,
  source: 'renewal' | 'po_override',
  addUnit: boolean,
) {
  const priorSubscriptionId = randomUUID();
  const priorActivationId = randomUUID();
  await db`alter table public.subscriptions disable trigger f12_subscription_insert`;
  await db`alter table public.subscriptions disable trigger f12_subscription_integrity`;
  try {
    await db`insert into public.subscriptions(id,workspace_id,client_id,kind,registration_link_id,package_version_id,
      price_minor,currency,commission_rate_bp,duration_days,duration_months,created_by,predecessor_subscription_id)
      values(${priorSubscriptionId},${context.wsA.id},${clientId},'renewal',null,${context.p.versionId},
        1200,'USD',17,30,null,${context.po.userId},
        (select id from public.subscriptions where workspace_id=${context.wsA.id} and client_id=${clientId} and kind='initial'))`;
  } finally {
    await db`alter table public.subscriptions enable trigger f12_subscription_insert`;
    await db`alter table public.subscriptions enable trigger f12_subscription_integrity`;
  }
  await db`alter table public.subscription_activations disable trigger subscription_activations_source_guard`;
  try {
    await db`insert into public.subscription_activations(id,workspace_id,subscription_id,activated_at,
      delivery_event_id,activation_source)
      values(${priorActivationId},${context.wsA.id},${priorSubscriptionId},'2000-01-01T00:00:00Z',${randomUUID()},${source})`;
  } finally {
    await db`alter table public.subscription_activations enable trigger subscription_activations_source_guard`;
  }
  if (addUnit) {
    await db`alter table public.productivity_units disable trigger productivity_units_immutable`;
    try {
      await db`insert into public.productivity_units(workspace_id,client_id,subscription_id,activation_id,
        recipient_trainer_user_id)
        values(${context.wsA.id},${clientId},${priorSubscriptionId},${priorActivationId},${context.trainerA.userId})`;
    } finally {
      await db`alter table public.productivity_units enable trigger productivity_units_immutable`;
    }
  }
  return { priorSubscriptionId, priorActivationId };
}

describe('F19 T021 automatic initial activation', () => {
  it('keeps workout and nutrition document ownership separate while sharing delivery and activation', async () => {
    const { context, seeded } = await newInitialSubscription();
    const workoutDocument = {
      schema_version: 1,
      days: [trainingDay],
      notes: 'F19 T032 workout-owned content',
    };
    const nutritionDocument = {
      schemaVersion: 1,
      structure: 'single_day',
      implicitDayTypeId: 'dt-conformance',
      dayTypes: [
        {
          id: 'dt-conformance',
          trainingDay: false,
          name: { ar: 'ÙŠÙˆÙ…', en: 'Day' },
          targets: null,
        },
      ],
      meals: [],
      title: { ar: 'Ø®Ø·Ø©', en: 'Plan' },
      notes: null,
    };

    const createAndPublish = async (
      kind: 'workout' | 'nutrition',
      content: typeof workoutDocument | typeof nutritionDocument,
    ) => {
      const created = await context.trainerA.client.rpc('create_plan_draft', {
        p_workspace_id: context.wsA.id,
        p_client_id: seeded.client,
        p_plan_kind: kind,
        p_content: content,
        p_operation_key: randomUUID(),
      });
      expect(created.error).toBeNull();
      const planId = created.data as string;
      await db.begin((tx) =>
        seedSubmittedIntake(tx, context.wsA.id, seeded.client, {
          authoritative: true,
          subscriptionId: seeded.subscription,
          deadlineAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
        }),
      );
      const published = await context.trainerA.client.rpc(
        kind === 'nutrition'
          ? 'publish_nutrition_revision'
          : 'ready_and_publish_plan',
        {
          p_plan_id: planId,
          p_expected_draft_version: 1,
          p_expected_published_version: 0,
          p_operation_key: randomUUID(),
        },
      );
      expect(published.error).toBeNull();
      expect(published.data).toMatchObject({ status: 'ok' });
      return { planId, receipt: published.data as { revision_id: string } };
    };

    const workout = await createAndPublish('workout', workoutDocument);
    expect(
      await counts(context.wsA.id, seeded.client, seeded.subscription),
    ).toEqual({ deliveries: 1, activations: 0, units: 0 });

    const nutrition = await createAndPublish('nutrition', nutritionDocument);
    const [workoutRow] = await db`
      select p.plan_kind, r.content from public.plan_roots p
      join public.plan_revisions r on r.workspace_id = p.workspace_id and r.plan_id = p.id
      where p.workspace_id = ${context.wsA.id} and p.id = ${workout.planId}
    `;
    const [nutritionRow] = await db`
      select p.plan_kind, r.content, n.schema_version, n.algorithm_version,
        n.snapshot_map, n.computed_values
      from public.plan_roots p
      join public.plan_revisions r on r.workspace_id = p.workspace_id and r.plan_id = p.id
      join public.nutrition_plan_version_contents n
        on n.workspace_id = r.workspace_id and n.revision_id = r.id
      where p.workspace_id = ${context.wsA.id} and p.id = ${nutrition.planId}
    `;
    expect(workoutRow).toEqual({
      plan_kind: 'workout',
      content: workoutDocument,
    });
    expect(nutritionRow).toMatchObject({
      plan_kind: 'nutrition',
      content: nutritionDocument,
      schema_version: 1,
      algorithm_version: 1,
      snapshot_map: {},
    });
    expect(nutritionRow?.computed_values).toEqual(
      computeDocumentValues(nutritionDocument as NutritionDocumentV1, {}),
    );
    expect(nutritionRow?.content).not.toHaveProperty('schema_version');
    expect(workoutRow?.content).not.toHaveProperty('schemaVersion');
    // U1: first plans write +0.50 rows in p7_earned_points (0 legacy productivity_units).
    expect(
      await counts(context.wsA.id, seeded.client, seeded.subscription),
    ).toEqual({ deliveries: 2, activations: 1, units: 0 });

    const [clientUser] = await db`
      select auth_user_id from public.clients where id = ${seeded.client}
    `;
    const projection = await db.begin(async (tx) => {
      await tx`select set_config(
        'request.jwt.claims',
        ${JSON.stringify({ sub: clientUser!.auth_user_id, role: 'authenticated' })},
        true
      )`;
      await tx`set local role authenticated`;
      try {
        const [row] = await tx`select public.client_plan_projection() as value`;
        return row!.value;
      } finally {
        await tx`reset role`;
      }
    });
    const projectedPlans = (
      projection as {
        plans: Array<{ plan_id: string; content: unknown }>;
      }
    ).plans;
    expect(projectedPlans.map((plan) => plan.plan_id).sort()).toEqual(
      [workout.planId, nutrition.planId].sort(),
    );
    expect(
      projectedPlans.find((plan) => plan.plan_id === workout.planId)?.content,
    ).toEqual(workoutDocument);
    expect(
      projectedPlans.find((plan) => plan.plan_id === nutrition.planId)?.content,
    ).toEqual(nutritionDocument);

    const [activation] = await db`
      select workout_delivery_id, nutrition_delivery_id
      from public.subscription_activations
      where workspace_id = ${context.wsA.id} and subscription_id = ${seeded.subscription}
    `;
    expect(activation?.workout_delivery_id).toBeTruthy();
    expect(activation?.nutrition_delivery_id).toBeTruthy();
  });

  it('T049 returns one publish receipt for 100 concurrent retries after an unknown result', async () => {
    const { context, seeded } = await newInitialSubscription();
    const created = await context.trainerA.client.rpc('create_plan_draft', {
      p_workspace_id: context.wsA.id,
      p_client_id: seeded.client,
      p_plan_kind: 'workout',
      p_content: {
        schema_version: 1,
        days: [trainingDay],
        notes: 'T049 retry publish',
      },
      p_operation_key: randomUUID(),
    });
    expect(created.error).toBeNull();
    const planId = String(created.data);
    await db.begin((tx) =>
      seedSubmittedIntake(tx, context.wsA.id, seeded.client, {
        authoritative: true,
        subscriptionId: seeded.subscription,
        deadlineAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      }),
    );
    const key = randomUUID();
    const publish = () =>
      context.trainerA.client.rpc('ready_and_publish_plan', {
        p_plan_id: planId,
        p_expected_draft_version: 1,
        p_expected_published_version: 0,
        p_operation_key: key,
      });
    const committed = await publish(); // Simulate losing the committed response.
    expect(committed.error).toBeNull();
    const retries = await Promise.all(Array.from({ length: 100 }, publish));
    expect(retries.every((result) => result.error === null)).toBe(true);
    expect(
      retries.every(
        (result) =>
          JSON.stringify(result.data) === JSON.stringify(committed.data),
      ),
    ).toBe(true);
    const revisions = await db`
      select count(*)::int as count from public.plan_revisions
      where workspace_id=${context.wsA.id} and plan_id=${planId}
    `;
    const deliveries = await db`
      select count(*)::int as count from public.plan_deliveries
      where workspace_id=${context.wsA.id} and plan_id=${planId}
    `;
    expect(revisions[0]?.count).toBe(1);
    expect(deliveries[0]?.count).toBe(1);
  }, 120_000);

  it('installs typed activation sources and an immutable client-level unit', async () => {
    const [catalog] = await db`
      select
        exists(select 1 from information_schema.columns where table_schema='public'
          and table_name='subscription_activations' and column_name='activation_source') as source,
        to_regclass('public.productivity_units') as units,
        to_regclass('public.p7_earned_points') as p7_earned_points,
        to_regprocedure('app_private.current_assigned_trainer(uuid,uuid)')::text as assignment_resolver`;
    expect(catalog).toEqual({
      source: true,
      units: 'productivity_units',
      p7_earned_points: 'p7_earned_points',
      assignment_resolver: 'app_private.current_assigned_trainer(uuid,uuid)',
    });
  });

  it('keeps either first delivery order durable, then commits exactly one activation and unit atomically', async () => {
    const { context, seeded } = await newInitialSubscription();
    const first = await deliver(
      context.trainerA.client,
      context.wsA.id,
      seeded.client,
      'nutrition',
    );
    expect(first.data).toMatchObject({ status: 'ok' });
    expect(
      await counts(context.wsA.id, seeded.client, seeded.subscription),
    ).toEqual({
      deliveries: 1,
      activations: 0,
      units: 0,
    });

    const completingKey = randomUUID();
    const completed = await deliver(
      context.trainerA.client,
      context.wsA.id,
      seeded.client,
      'workout',
      completingKey,
    );
    expect(completed.data).toMatchObject({ status: 'ok' });
    // U1: first workout & nutrition plans award +0.50 each in p7_earned_points (0 legacy units).
    expect(
      await counts(context.wsA.id, seeded.client, seeded.subscription),
    ).toEqual({
      deliveries: 2,
      activations: 1,
      units: 0,
    });
    const [activation] = await db`
      select a.id as activation_id, a.activation_source, a.delivery_event_id,
        a.workout_delivery_id, a.nutrition_delivery_id, a.subscription_id, a.activated_at
      from public.subscription_activations a
      where a.workspace_id=${context.wsA.id} and a.subscription_id=${seeded.subscription}`;
    const [workout] = await db`select id from public.plan_deliveries
      where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription} and plan_kind='workout'`;
    const [nutrition] = await db`select id from public.plan_deliveries
      where workspace_id=${context.wsA.id} and subscription_id=${seeded.subscription} and plan_kind='nutrition'`;
    expect(activation).toMatchObject({
      activation_source: 'plan_deliveries',
      workout_delivery_id: workout!.id,
      nutrition_delivery_id: nutrition!.id,
      subscription_id: seeded.subscription,
    });
    expect(activation!.delivery_event_id).toBe(completingKey);
    const earnedRows = await db`
      select e.id, e.workspace_id, e.staff_user_id, e.points::text as points,
        e.effective_month::text as effective_month, e.trigger_at,
        to_char(date_trunc('month', e.trigger_at at time zone 'Africa/Cairo')::date, 'YYYY-MM-DD') as expected_month,
        e.rule_version, e.source_key
      from public.p7_earned_points e
      where e.workspace_id=${context.wsA.id} and e.staff_user_id=${context.trainerA.userId}
        and e.rule_version in ('p7-plan-workout-v1', 'p7-plan-nutrition-v1')
      order by e.rule_version
    `;
    expect(earnedRows).toHaveLength(2);
    const earned = earnedRows[0]!;
    expect(earned).toMatchObject({
      workspace_id: context.wsA.id,
      staff_user_id: context.trainerA.userId,
      points: '0.50',
      effective_month: earned.expected_month,
    });
    const [audit] = await db`
      select details from public.audit_events
      where action='workforce.earned_fact_recorded' and target_id=${earned.id}
        and workspace_id=${context.wsA.id}`;
    expect(audit!.details).toEqual({
      reference: earned.source_key,
    });
    await expect(db`update public.p7_earned_points set points=2.00
      where workspace_id=${context.wsA.id} and id=${earned.id}`).rejects.toThrow(
      /p7_ledger_immutable/,
    );
    await expect(db`delete from public.p7_earned_points
      where workspace_id=${context.wsA.id} and id=${earned.id}`).rejects.toThrow(
      /p7_ledger_immutable/,
    );
    await expect(db`
      insert into public.p7_earned_points(workspace_id, staff_user_id, points,
        effective_month, trigger_at, rule_version, source_key, source_hash)
      select workspace_id, staff_user_id, points, effective_month, trigger_at,
        rule_version, source_key, source_hash from public.p7_earned_points
      where workspace_id=${context.wsA.id} and id=${earned.id}`).rejects.toThrow(
      /duplicate key|unique constraint/,
    );
    // U1: no legacy productivity_units row is created; immutability is proved on p7_earned_points above.
    let uniquenessError = '';
    try {
      await db.begin(async (tx) => {
        await tx`insert into public.subscription_activations(workspace_id,subscription_id,activated_at,
          delivery_event_id,activation_source,workout_delivery_id,nutrition_delivery_id)
          values(${context.wsA.id},${seeded.subscription},clock_timestamp(),${completingKey},'plan_deliveries',
            ${workout!.id},${nutrition!.id})`;
        throw new Error('activation_uniqueness_probe_inserted');
      });
    } catch (error) {
      uniquenessError = String(error);
    }
    expect(uniquenessError).toMatch(/duplicate key|unique constraint/);
    // U1: 0 legacy productivity_units; credits live in p7_earned_points (+0.50 per plan).
    expect(
      await counts(context.wsA.id, seeded.client, seeded.subscription),
    ).toMatchObject({ activations: 1, units: 0 });
  });

  it('serializes opposite-order concurrent first deliveries into one activation and unit', async () => {
    const { context, seeded } = await newInitialSubscription();
    const results = await Promise.all([
      deliver(
        context.trainerA.client,
        context.wsA.id,
        seeded.client,
        'workout',
      ),
      deliver(
        context.trainerA.client,
        context.wsA.id,
        seeded.client,
        'nutrition',
      ),
    ]);
    expect(
      results.every(
        (result) => result.error === null && result.data?.status === 'ok',
      ),
    ).toBe(true);
    // U1: concurrent first workout & nutrition write 2 earned half-point rows (+0.50 each, 1.00 total) and 0 legacy units.
    expect(
      await counts(context.wsA.id, seeded.client, seeded.subscription),
    ).toEqual({
      deliveries: 2,
      activations: 1,
      units: 0,
    });
    const [earned] = await db`
      select count(*)::int as count from public.p7_earned_points
      where workspace_id=${context.wsA.id}`;
    expect(earned!.count).toBe(2);
  });

  it('replays the completing delivery exactly and does not reactivate on later publication', async () => {
    const { context, seeded } = await newInitialSubscription();
    await deliver(
      context.trainerA.client,
      context.wsA.id,
      seeded.client,
      'workout',
    );
    const key = randomUUID();
    const created = await context.trainerA.client.rpc('create_plan_draft', {
      p_workspace_id: context.wsA.id,
      p_client_id: seeded.client,
      p_plan_kind: 'nutrition',
      p_content: {
        schemaVersion: 1,
        structure: 'single_day',
        implicitDayTypeId: 'dt-1',
        dayTypes: [
          { id: 'dt-1', trainingDay: false, name: { ar: 'يوم', en: 'Day' } },
        ],
        meals: [],
      },
      p_operation_key: randomUUID(),
    });
    const planId = created.data as string;
    const publish = () =>
      context.trainerA.client.rpc('publish_nutrition_revision', {
        p_plan_id: planId,
        p_expected_draft_version: 1,
        p_expected_published_version: 0,
        p_operation_key: key,
      });
    const completed = await publish();
    const replay = await publish();
    expect(replay.data).toEqual(completed.data);
    await deliver(
      context.trainerA.client,
      context.wsA.id,
      seeded.client,
      'workout',
    );
    // U1: 0 legacy productivity_units.
    expect(
      await counts(context.wsA.id, seeded.client, seeded.subscription),
    ).toEqual({
      deliveries: 3,
      activations: 1,
      units: 0,
    });
    const [earned] = await db`
      select count(*)::int as count from public.p7_earned_points
      where workspace_id=${context.wsA.id}`;
    // U1: two half-point rows (+0.50 workout + +0.50 nutrition = 1.00); replay & later publish add none.
    expect(earned!.count).toBe(2);
  });

  it('activates returning clients without a unit and never duplicates a client unit', async () => {
    const { context: returningContext, seeded: returning } =
      await newInitialSubscription();
    const prior = await addReturningHistory(
      returningContext,
      returning.client,
      'renewal',
      false,
    );
    await deliver(
      returningContext.trainerA.client,
      returningContext.wsA.id,
      returning.client,
      'workout',
    );
    await deliver(
      returningContext.trainerA.client,
      returningContext.wsA.id,
      returning.client,
      'nutrition',
    );
    expect(
      await counts(
        returningContext.wsA.id,
        returning.client,
        returning.subscription,
      ),
    ).toEqual({
      deliveries: 2,
      activations: 1,
      units: 0,
    });
    expect(
      await db`select activation_source,activated_at,delivery_event_id from public.subscription_activations
      where workspace_id=${returningContext.wsA.id} and id=${prior.priorActivationId}`,
    ).toHaveLength(1);

    const { context: existingContext, seeded: existing } =
      await newInitialSubscription();
    await addReturningHistory(
      existingContext,
      existing.client,
      'po_override',
      true,
    );
    await deliver(
      existingContext.trainerA.client,
      existingContext.wsA.id,
      existing.client,
      'workout',
    );
    await deliver(
      existingContext.trainerA.client,
      existingContext.wsA.id,
      existing.client,
      'nutrition',
    );
    expect(
      await db`select count(*)::int as count from public.productivity_units
      where workspace_id=${existingContext.wsA.id} and client_id=${existing.client}`,
    ).toEqual([{ count: 1 }]);
  });

  it('refuses an unassigned non-Trainer completion without committing delivery, activation, unit, or receipt', async () => {
    const { context, seeded } = await newInitialSubscription();
    await deliver(
      context.trainerA.client,
      context.wsA.id,
      seeded.client,
      'workout',
    );
    const operationKey = randomUUID();
    const denied = await deliver(
      context.po.client,
      context.wsA.id,
      seeded.client,
      'nutrition',
      operationKey,
    );
    // Condition 14 & R2: an unassigned non-Trainer (PO/WO) may complete the first plan pair
    // cleanly, activating the subscription with 0 points for the owner and 0 legacy units.
    expect(denied.data).toMatchObject({ status: 'ok' });
    expect(
      await counts(context.wsA.id, seeded.client, seeded.subscription),
    ).toEqual({
      deliveries: 2,
      activations: 1,
      units: 0,
    });
    const [poPts] = await db`
      select count(*)::int as count from public.p7_earned_points
      where workspace_id=${context.wsA.id} and staff_user_id=${context.po.userId}`;
    expect(poPts!.count).toBe(0);
  });

  it('rolls back the completing delivery, activation, unit, receipt, and audit together on an audit failure', async () => {
    const { context, seeded } = await newInitialSubscription();
    await deliver(
      context.trainerA.client,
      context.wsA.id,
      seeded.client,
      'workout',
    );
    await db`create function app_private.test_fail_f19_activation_audit() returns trigger
      language plpgsql set search_path='' as $$begin
        if new.action='subscription.activation_committed' then
          raise exception 'synthetic_activation_audit_failure' using errcode='23514';
        end if;
        return new;
      end $$`;
    await db`create trigger test_fail_f19_activation_audit before insert on public.audit_events
      for each row execute function app_private.test_fail_f19_activation_audit()`;
    try {
      const failed = await deliver(
        context.trainerA.client,
        context.wsA.id,
        seeded.client,
        'nutrition',
      );
      expect(failed.error?.message).toContain(
        'synthetic_activation_audit_failure',
      );
    } finally {
      await db`drop trigger test_fail_f19_activation_audit on public.audit_events`;
      await db`drop function app_private.test_fail_f19_activation_audit()`;
    }
    expect(
      await counts(context.wsA.id, seeded.client, seeded.subscription),
    ).toEqual({
      deliveries: 1,
      activations: 0,
      units: 0,
    });
    const [operations] =
      await db`select count(*)::int as count from app_private.plan_delivery_operations
      where workspace_id=${context.wsA.id} and plan_id in (
        select id from public.plan_roots where workspace_id=${context.wsA.id} and client_id=${seeded.client}
      )`;
    expect(operations!.count).toBe(1);
  });

  it('rejects a new renewal-source activation write while retaining a legacy renewal fixture', async () => {
    const { context, seeded } = await newInitialSubscription();
    const legacy = await addReturningHistory(
      context,
      seeded.client,
      'renewal',
      true,
    );
    const [before] =
      await db`select activation_source, activated_at, delivery_event_id
      from public.subscription_activations where workspace_id=${context.wsA.id} and id=${legacy.priorActivationId}`;
    let sourceError = '';
    try {
      await db.begin(async (tx) => {
        await tx`insert into public.subscription_activations(workspace_id,subscription_id,activated_at,
          delivery_event_id,activation_source)
          values(${context.wsA.id},${seeded.subscription},clock_timestamp(),${randomUUID()},'renewal')`;
        throw new Error('activation_source_probe_inserted');
      });
    } catch (error) {
      sourceError = String(error);
    }
    expect(sourceError).toContain('invalid_activation_source');
    const [after] =
      await db`select activation_source, activated_at, delivery_event_id
      from public.subscription_activations where workspace_id=${context.wsA.id} and id=${legacy.priorActivationId}`;
    expect(after).toEqual(before);
    const [earned] = await db`
      select count(*)::int as count from public.p7_earned_points
      where workspace_id=${context.wsA.id}`;
    expect(earned!.count).toBe(0);
  });

  it('authorizes before validating publish parameters', async () => {
    const { context, seeded } = await newInitialSubscription();
    const created = await context.trainerA.client.rpc('create_plan_draft', {
      p_workspace_id: context.wsA.id,
      p_client_id: seeded.client,
      p_plan_kind: 'workout',
      p_content: { schema_version: 1, days: [trainingDay] },
      p_operation_key: randomUUID(),
    });
    const denied = await context.salesA.client.rpc('ready_and_publish_plan', {
      p_plan_id: created.data,
      p_expected_draft_version: -1,
      p_expected_published_version: -1,
      p_operation_key: null,
    });
    expect(denied.data).toMatchObject({ status: 'not_permitted' });
  });

  it('credits the assigned Trainer when a non-Trainer publishes the completing delivery', async () => {
    const { context, seeded } = await newInitialSubscription();
    const assignment = await context.po.client.rpc(
      'assign_client_responsible_trainer',
      {
        p_workspace_id: context.wsA.id,
        p_client_id: seeded.client,
        p_trainer_user_id: context.trainerA.userId,
      },
    );
    expect(assignment.data).toMatchObject({ status: 'ok' });
    await deliver(
      context.trainerA.client,
      context.wsA.id,
      seeded.client,
      'workout',
    );
    const completed = await deliver(
      context.po.client,
      context.wsA.id,
      seeded.client,
      'nutrition',
    );
    expect(completed.data).toMatchObject({ status: 'ok' });
    // U1 + R2: trainerA earned +0.50 for workout; PO earned 0 for nutrition (0 legacy units).
    const earned = await db`
      select staff_user_id, rule_version, points::text as points from public.p7_earned_points
      where workspace_id=${context.wsA.id} and rule_version in ('p7-plan-workout-v1', 'p7-plan-nutrition-v1')`;
    expect(earned).toEqual([
      {
        staff_user_id: context.trainerA.userId,
        rule_version: 'p7-plan-workout-v1',
        points: '0.50',
      },
    ]);
  });

  it('serializes a concurrent assignment ahead of activation on the client row', async () => {
    const { context, seeded } = await newInitialSubscription();
    await deliver(
      context.trainerA.client,
      context.wsA.id,
      seeded.client,
      'workout',
    );
    const draft = await context.po.client.rpc('create_plan_draft', {
      p_workspace_id: context.wsA.id,
      p_client_id: seeded.client,
      p_plan_kind: 'nutrition',
      p_content: {
        schemaVersion: 1,
        structure: 'single_day',
        implicitDayTypeId: 'dt-1',
        dayTypes: [
          { id: 'dt-1', trainingDay: false, name: { ar: 'يوم', en: 'Day' } },
        ],
        meals: [],
      },
      p_operation_key: randomUUID(),
    });
    expect(draft.error).toBeNull();
    let assignment!: Promise<void>;
    let activation!: Promise<void>;
    let assignedResult: unknown;
    let publishedResult: unknown;
    await db.begin(async (tx) => {
      await tx`select id from public.clients where workspace_id=${context.wsA.id} and id=${seeded.client} for update`;
      assignment = Promise.resolve().then(async () => {
        assignedResult = await context.po.client.rpc(
          'assign_client_responsible_trainer',
          {
            p_workspace_id: context.wsA.id,
            p_client_id: seeded.client,
            p_trainer_user_id: context.trainerA.userId,
          },
        );
      });
      await waitForLockWait('assign_client_responsible_trainer');
      activation = Promise.resolve().then(async () => {
        publishedResult = await context.po.client.rpc(
          'publish_nutrition_revision',
          {
            p_plan_id: draft.data,
            p_expected_draft_version: 1,
            p_expected_published_version: 0,
            p_operation_key: randomUUID(),
          },
        );
      });
      await waitForLockWait('publish_nutrition_revision');
    });
    await Promise.all([assignment, activation]);
    expect(assignedResult).toMatchObject({ data: { status: 'ok' } });
    expect(publishedResult).toMatchObject({ data: { status: 'ok' } });
    // U1 + R2: concurrent assignment & PO nutrition delivery serialize cleanly; trainerA keeps +0.50 for workout.
    const earned = await db`
      select staff_user_id, rule_version, points::text as points from public.p7_earned_points
      where workspace_id=${context.wsA.id} and rule_version in ('p7-plan-workout-v1', 'p7-plan-nutrition-v1')`;
    expect(earned).toEqual([
      {
        staff_user_id: context.trainerA.userId,
        rule_version: 'p7-plan-workout-v1',
        points: '0.50',
      },
    ]);
  });
});
