import { afterAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { TransactionSql } from 'postgres';
import { clientContext, sql } from './registration-approval-operations-fixture';
import { createStaff } from './harness';
import { withCrashSafeFunctionMutant } from './function-drift-guard';

const db = sql();
afterAll(() => db.end());

async function createPublishedForm(tx: TransactionSql, workspaceId: string) {
  const formId = randomUUID();
  const [currentTerms] = await tx`
    select version from app_private.terms_policy_versions
    where policy_kind='terms' and status='published'
      and app_private.f15_current_terms_policy(version)
    order by created_at desc limit 1`;
  if (!currentTerms) throw new Error('Published Terms policy fixture missing');
  await tx`insert into public.forms(id,workspace_id,name) values(${formId},${workspaceId},'Sending rules')`;
  await tx`insert into public.form_versions(workspace_id,form_id,version_number,terms_policy_version,definition,status)
    values(${workspaceId},${formId},1,${currentTerms.version},${tx.json({ questions: [] })},'published')`;
  return formId;
}

describe('FR-042 Forms sending-rules read seam', () => {
  it('returns exact persisted policy and workspace approved options without writes', async () => {
    const context = await clientContext();
    const formId = await db.begin((tx) =>
      createPublishedForm(tx, context.wsA.id),
    );
    const policy = {
      p_workspace_id: context.wsA.id,
      p_form_id: formId,
      p_version_number: 1,
      p_audience_kind: 'all_active_clients',
      p_specific_client_ids: [],
      p_trigger_kind: 'recurring',
      p_timing: {
        client_deadline_days: 5,
        recurrence_interval_days: 7,
        recurrence_starts_on: '2027-01-08',
      },
      p_stop_conditions: { frozen: true, inactive: true },
    };
    const configured = await context.po.client.rpc(
      'configure_intake_assignment_policy',
      policy,
    );
    expect(configured.data).toEqual({ status: 'configured' });
    const before = await db`
      select (select count(*)::int from app_private.form_assignment_policies where workspace_id=${context.wsA.id}) as policies,
        (select count(*)::int from app_private.form_assignment_occurrences where workspace_id=${context.wsA.id}) as occurrences,
        (select count(*)::int from cron.job where jobname='lifter-f15-alerts') as jobs`;

    const [acl] = await db`
      select has_function_privilege('anon','public.read_forms_sending_rules(uuid)','execute') as anon_execute,
        has_function_privilege('authenticated','public.read_forms_sending_rules(uuid)','execute') as authenticated_execute,
        has_function_privilege('public','public.read_forms_sending_rules(uuid)','execute') as public_execute`;
    expect(acl).toEqual({
      anon_execute: false,
      authenticated_execute: true,
      public_execute: false,
    });

    const response = await context.po.client.rpc('read_forms_sending_rules', {
      p_workspace_id: context.wsA.id,
    });
    expect(response.error).toBeNull();
    expect(response.data).toMatchObject({
      status: 'ok',
      schedulerActive: expect.any(Boolean),
      policies: [
        {
          formId,
          versionNumber: 1,
          audienceKind: 'all_active_clients',
          specificClientIds: [],
          triggerKind: 'recurring',
          timing: {
            client_deadline_days: 5,
            recurrence_interval_days: 7,
            recurrence_starts_on: '2027-01-08',
          },
          stopConditions: { frozen: true, inactive: true },
        },
      ],
      approvedClients: [],
    });
    for (const actor of [context.woA, context.trainerA]) {
      const authorizedRead = await actor.client.rpc(
        'read_forms_sending_rules',
        {
          p_workspace_id: context.wsA.id,
        },
      );
      expect(authorizedRead.error).toBeNull();
      expect(authorizedRead.data).toMatchObject({
        status: 'ok',
        policies: [{ formId, audienceKind: 'all_active_clients' }],
      });
    }
    const after = await db`
      select (select count(*)::int from app_private.form_assignment_policies where workspace_id=${context.wsA.id}) as policies,
        (select count(*)::int from app_private.form_assignment_occurrences where workspace_id=${context.wsA.id}) as occurrences,
        (select count(*)::int from cron.job where jobname='lifter-f15-alerts') as jobs`;
    expect(after).toEqual(before);
  });

  it('denies anonymous and unauthorized workspace reads without returning data', async () => {
    const context = await clientContext();
    const anonymous = await context.actors.anon.client.rpc(
      'read_forms_sending_rules',
      {
        p_workspace_id: context.wsA.id,
      },
    );
    expect(anonymous.data).toBeNull();
    expect(anonymous.error?.code).toBe('42501');

    const sales = await createStaff('sales', 'be13-sending-rules-sales');
    const foreign = await sales.client.rpc('read_forms_sending_rules', {
      p_workspace_id: context.wsA.id,
    });
    expect(foreign.error).toBeNull();
    expect(foreign.data).toEqual({ status: 'not_found' });

    const workspaceOwner = await createStaff(
      'workspace_owner',
      'be13-foreign-wo',
    );
    const membership = await context.po.client
      .from('workspace_memberships')
      .insert({
        workspace_id: context.wsB.id,
        user_id: workspaceOwner.userId,
        granted_by: context.po.userId,
      });
    expect(membership.error).toBeNull();
    const foreignWorkspaceResult = await workspaceOwner.client.rpc(
      'read_forms_sending_rules',
      {
        p_workspace_id: context.wsA.id,
      },
    );
    expect(foreignWorkspaceResult.error).toBeNull();
    expect(foreignWorkspaceResult.data).toEqual({ status: 'not_found' });

    const clientResult = await db.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: randomUUID(), role: 'authenticated' })},true)`;
      await tx`set local role authenticated`;
      try {
        const [row] =
          await tx`select public.read_forms_sending_rules(${context.wsA.id}) as result`;
        return row!.result;
      } finally {
        await tx`reset role`;
      }
    });
    expect(clientResult).toEqual({ status: 'not_found' });

    const invented = await context.po.client.rpc('read_forms_sending_rules', {
      p_workspace_id: randomUUID(),
    });
    expect(invented.error).toBeNull();
    expect(invented.data).toEqual({ status: 'not_found' });

    await expect(
      withCrashSafeFunctionMutant(
        'public.read_forms_sending_rules(uuid)',
        (definition) =>
          definition.replace(
            'not exists (select 1 from public.workspaces w where w.id = p_workspace_id)',
            'false',
          ),
        async () => {
          const result = await context.po.client.rpc(
            'read_forms_sending_rules',
            {
              p_workspace_id: randomUUID(),
            },
          );
          expect(result.data).toEqual({ status: 'not_found' });
        },
      ),
    ).rejects.toThrow();

    await expect(
      withCrashSafeFunctionMutant(
        'public.read_forms_sending_rules(uuid)',
        (definition) =>
          definition.replace(
            "not app_private.has_workspace_access(p_workspace_id, 'assign_intake_form')",
            'false',
          ),
        async () => {
          const result = await workspaceOwner.client.rpc(
            'read_forms_sending_rules',
            {
              p_workspace_id: context.wsA.id,
            },
          );
          expect(result.data).toEqual({ status: 'not_found' });
        },
      ),
    ).rejects.toThrow();
  });
});
