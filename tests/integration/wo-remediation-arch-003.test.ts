import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anonClient } from './harness';
import {
  call,
  clientContext,
  registered,
  request,
  sql,
  type Context,
} from './registration-approval-operations-fixture';

const db = sql();
let context: Context;

beforeAll(async () => {
  context = await clientContext();
});
afterAll(async () => db.end());

async function currentTermsPolicyVersion() {
  const [policy] = await db`
    select version
    from app_private.terms_policy_versions
    where policy_kind = 'terms' and status = 'published'
    order by created_at desc, version desc
    limit 1
  `;
  if (!policy) throw new Error('Current published terms policy is missing');
  return policy.version as string;
}

describe('ARCH-003 approved intake before subscription activation', () => {
  it('assigns selected intake, accepts submission, then activates after both plans deliver', async () => {
    const clientRecord = await registered(context);
    const approval = await call(
      context.actors.woA.client,
      'approve',
      request(context, clientRecord),
    );
    expect(approval.status).toBe('ok');
    const [subscription] = await db`
      select s.id, app_private.f13_project_entitlement(s.workspace_id,s.id,current_date)->>'status' as status
      from public.subscriptions s where s.workspace_id=${context.wsA.id} and s.client_id=${clientRecord.id}
    `;
    expect(subscription?.status).toBe('awaiting_activation');

    const policyVersion = await currentTermsPolicyVersion();
    const formId = randomUUID();
    const definition = {
      questions: [{ id: 'q1', type: 'shortText', required: true }],
    };
    await db`insert into public.forms(id,workspace_id,name)
      values(${formId},${context.wsA.id},'ARCH-003 selected intake')`;
    await db`insert into public.form_versions(
      workspace_id,form_id,version_number,terms_policy_version,definition,status
    ) values(${context.wsA.id},${formId},1,${policyVersion},${db.json(definition)},'published')`;

    const selected = await context.actors.woA.client.rpc('select_intake_form', {
      p_workspace_id: context.wsA.id,
      p_client_id: clientRecord.id,
      p_form_id: formId,
      p_version_number: 1,
    });
    expect(selected.error).toBeNull();
    expect(selected.data).toMatchObject({ status: 'assigned' });
    const selectedAgain = await context.actors.woA.client.rpc(
      'select_intake_form',
      {
        p_workspace_id: context.wsA.id,
        p_client_id: clientRecord.id,
        p_form_id: formId,
        p_version_number: 1,
      },
    );
    expect(selectedAgain.error).toBeNull();
    expect(selectedAgain.data).toMatchObject({ status: 'assigned' });
    const assignments = await db`select id from public.form_assignments
      where workspace_id=${context.wsA.id} and client_id=${clientRecord.id} and form_id=${formId}`;
    expect(assignments).toHaveLength(1);
    const assignmentId = assignments[0]!.id as string;

    const client = anonClient();
    const signedIn = await client.auth.signInWithPassword({
      email: clientRecord.email,
      password: clientRecord.password,
    });
    expect(signedIn.error).toBeNull();
    const readable = await client.rpc('read_form_assignment_context', {
      p_assignment_id: assignmentId,
    });
    expect(readable.error).toBeNull();
    expect(readable.data).toMatchObject({
      workspace_id: context.wsA.id,
      version_snapshot: definition,
    });
    const saved = await client.rpc('save_form_draft', {
      p_workspace_id: context.wsA.id,
      p_assignment_id: assignmentId,
      p_expected_revision: 0,
      p_intent_key: randomUUID(),
      p_answer_values: { q1: 'Ready to begin' },
    });
    expect(saved.error).toBeNull();
    expect(saved.data).toMatchObject({ status: 'saved', revision: 1 });
    const submitted = await client.rpc('submit_form_assignment', {
      p_workspace_id: context.wsA.id,
      p_assignment_id: assignmentId,
      p_expected_revision: 1,
      p_intent_key: randomUUID(),
    });
    expect(submitted.error).toBeNull();
    expect(submitted.data).toMatchObject({ status: 'submitted' });

    const workout = await context.actors.trainerA.client.rpc(
      'create_plan_draft',
      {
        p_workspace_id: context.wsA.id,
        p_client_id: clientRecord.id,
        p_plan_kind: 'workout',
        p_content: { schema_version: 1, days: [], notes: 'ARCH-003 workout' },
        p_operation_key: randomUUID(),
      },
    );
    expect(workout.error).toBeNull();
    const workoutPublished = await context.actors.trainerA.client.rpc(
      'ready_and_publish_plan',
      {
        p_plan_id: workout.data,
        p_expected_draft_version: 1,
        p_expected_published_version: 0,
        p_operation_key: randomUUID(),
      },
    );
    expect(workoutPublished.error).toBeNull();
    expect(workoutPublished.data).toMatchObject({ status: 'ok' });
    const planProjection = await client.rpc('client_plan_projection');
    expect(planProjection.error).toBeNull();
    expect(planProjection.data).toMatchObject({ status: 'invalid' });
    const [workoutPlan] = await db`select id from public.plan_roots
      where workspace_id=${context.wsA.id} and client_id=${clientRecord.id} and plan_kind='workout'`;
    const planRead = await client.rpc('client_portal_plan', {
      p_plan_id: workoutPlan!.id,
    });
    expect(planRead.error).toBeNull();
    expect(planRead.data).toMatchObject({ status: 'restricted' });
    const checkinRead = await client.rpc('get_client_checkins', {
      p_workspace_id: context.wsA.id,
      p_client_id: clientRecord.id,
      p_from: '2027-01-01',
      p_to: '2027-01-02',
    });
    expect(checkinRead.error?.code).toBe('42501');
    const nutrition = await context.actors.trainerA.client.rpc(
      'create_plan_draft',
      {
        p_workspace_id: context.wsA.id,
        p_client_id: clientRecord.id,
        p_plan_kind: 'nutrition',
        p_content: {
          schemaVersion: 1,
          structure: 'single_day',
          implicitDayTypeId: 'arch003-day',
          dayTypes: [
            {
              id: 'arch003-day',
              trainingDay: false,
              name: { ar: 'يوم', en: 'Day' },
              targets: null,
            },
          ],
          meals: [],
          title: { ar: 'خطة', en: 'Plan' },
          notes: null,
        },
        p_operation_key: randomUUID(),
      },
    );
    expect(nutrition.error).toBeNull();
    const nutritionPublished = await context.actors.trainerA.client.rpc(
      'publish_nutrition_revision',
      {
        p_plan_id: nutrition.data,
        p_expected_draft_version: 1,
        p_expected_published_version: 0,
        p_operation_key: randomUUID(),
      },
    );
    expect(nutritionPublished.error).toBeNull();
    expect(nutritionPublished.data).toMatchObject({ status: 'ok' });
    const [activation] = await db`select id from public.subscription_activations
      where workspace_id=${context.wsA.id} and subscription_id=${subscription!.id}`;
    expect(activation?.id).toBeTruthy();
  });

  it('leaves pending and rejected clients unassigned and rejects foreign workspace selection', async () => {
    const pendingClient = await registered(context);
    const rejectedClient = await registered(context);
    const policyVersion = await currentTermsPolicyVersion();
    const formId = randomUUID();
    await db`insert into public.forms(id,workspace_id,name)
      values(${formId},${context.wsA.id},'ARCH-003 negative intake')`;
    await db`insert into public.form_versions(
      workspace_id,form_id,version_number,terms_policy_version,definition,status
    ) values(${context.wsA.id},${formId},1,${policyVersion},${db.json({ questions: [{ id: 'q1', type: 'shortText', required: true }] })},'published')`;

    const waiting = await context.actors.woA.client.rpc('select_intake_form', {
      p_workspace_id: context.wsA.id,
      p_client_id: pendingClient.id,
      p_form_id: formId,
      p_version_number: 1,
    });
    expect(waiting.error).toBeNull();
    expect(waiting.data).toMatchObject({ status: 'waiting_for_approval' });
    const rejected = await call(
      context.actors.woA.client,
      'reject',
      request(context, rejectedClient, 'reject'),
    );
    expect(rejected.status).toBe('ok');
    const rejectedSelection = await context.actors.woA.client.rpc(
      'select_intake_form',
      {
        p_workspace_id: context.wsA.id,
        p_client_id: rejectedClient.id,
        p_form_id: formId,
        p_version_number: 1,
      },
    );
    expect(rejectedSelection.error).toBeNull();
    expect(rejectedSelection.data).toMatchObject({
      status: 'waiting_for_approval',
    });

    const foreign = await context.actors.po.client.rpc('select_intake_form', {
      p_workspace_id: context.wsB.id,
      p_client_id: pendingClient.id,
      p_form_id: formId,
      p_version_number: 1,
    });
    expect(foreign.error).toBeNull();
    expect(foreign.data).toMatchObject({ status: 'not_found' });
    expect(
      await db`select id from public.form_assignments
      where client_id in (${pendingClient.id},${rejectedClient.id})`,
    ).toEqual([]);
  });

  it('materializes awaiting-activation clients only for joining/onboarding policies', async () => {
    const clientRecord = await registered(context);
    const approval = await call(
      context.actors.woA.client,
      'approve',
      request(context, clientRecord),
    );
    expect(approval.status).toBe('ok');
    const actor = context.actors.woA.userId;
    const results = await db.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: actor, role: 'authenticated' })},true)`;
      const [installedFunction] = await tx`
        select position('awaiting_activation' in pg_get_functiondef(
          'app_private.materialize_intake_assignment_occurrence_core(uuid,uuid,text,date)'::regprocedure
        )) as branch_position
      `;
      const [eligibility] = await tx`
        select c.approval_state,c.deactivated_at,
          app_private.f13_project_entitlement(s.workspace_id,s.id,current_date)->>'status' as entitlement
        from public.clients c join public.subscriptions s
          on s.workspace_id=c.workspace_id and s.client_id=c.id
        where c.workspace_id=${context.wsA.id} and c.id=${clientRecord.id}
      `;
      const materialize = async (triggerKind: 'onboarding' | 'manual') => {
        const [currentPolicy] = await tx`
          select version
          from app_private.terms_policy_versions
          where policy_kind = 'terms' and status = 'published'
          order by created_at desc, version desc
          limit 1
        `;
        if (!currentPolicy)
          throw new Error('Current published terms policy is missing');
        const policyVersion = currentPolicy.version as string;
        const formId = randomUUID();
        const policyId = randomUUID();
        await tx`insert into public.forms(id,workspace_id,name)
          values(${formId},${context.wsA.id},${`ARCH-003 ${triggerKind}`})`;
        await tx`insert into public.form_versions(
          workspace_id,form_id,version_number,terms_policy_version,definition,status
        ) values(${context.wsA.id},${formId},1,${policyVersion},${tx.json({ questions: [{ id: 'q1', type: 'shortText', required: true }] })},'published')`;
        await tx`insert into app_private.form_assignment_policies(
          id,workspace_id,form_id,version_number,audience_kind,specific_client_ids,
          trigger_kind,timing,stop_conditions,configured_by
        ) values (
          ${policyId},${context.wsA.id},${formId},1,'specific_clients',array[${clientRecord.id}]::uuid[],
          ${triggerKind},'{}'::jsonb,'{}'::jsonb,${actor}
        )`;
        return tx`select app_private.materialize_intake_assignment_occurrence_core(
          ${context.wsA.id},${formId},${`${triggerKind}:${randomUUID()}`},current_date
        ) as result`;
      };
      const [onboarding] = await materialize('onboarding');
      const [manual] = await materialize('manual');
      return {
        onboarding: onboarding!.result,
        manual: manual!.result,
        eligibility,
        branchPosition: installedFunction!.branch_position,
      };
    });
    expect(results.eligibility).toMatchObject({
      approval_state: 'approved',
      entitlement: 'awaiting_activation',
    });
    expect(results.branchPosition).toBeGreaterThan(0);
    expect(results.onboarding).toMatchObject({
      status: 'materialized',
      count: 1,
    });
    expect(results.manual).toMatchObject({ status: 'materialized', count: 0 });
    expect(
      await db`select count(*)::int as count from public.form_assignments
        where workspace_id=${context.wsA.id} and client_id=${clientRecord.id}`,
    ).toEqual([{ count: 1 }]);
  });
});
