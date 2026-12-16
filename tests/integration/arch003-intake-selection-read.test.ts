import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  clientContext,
  registered,
  sql,
  type Context,
} from './registration-approval-operations-fixture';

const db = sql();
let context: Context;

afterAll(async () => db.end());

async function createClient() {
  return registered(context);
}

async function createPublishedForm(workspaceId: string, policyVersion: string) {
  const formId = randomUUID();
  await db`insert into public.forms(id,workspace_id,name)
    values(${formId},${workspaceId},${`ARCH-003 read ${formId}`})`;
  await db`insert into public.form_versions(
    workspace_id,form_id,version_number,terms_policy_version,definition,status,published_at
  ) values(
    ${workspaceId},${formId},1,${policyVersion},${db.json({ questions: [] })},'published',clock_timestamp()
  )`;
  return formId;
}

async function currentPublishedTermsVersion() {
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

describe('ARCH-003 read_intake_selection', () => {
  it('returns not_found for denied roles and workspace access failures', async () => {
    context = await clientContext();
    const client = await createClient();
    const deniedRole = await context.actors.salesA.client.rpc(
      'read_intake_selection',
      { p_workspace_id: context.wsA.id, p_client_id: client.id },
    );
    expect(deniedRole.error).toBeNull();
    expect(deniedRole.data).toEqual({ status: 'not_found' });

    const foreignWorkspace = await context.actors.trainerB.client.rpc(
      'read_intake_selection',
      { p_workspace_id: context.wsA.id, p_client_id: client.id },
    );
    expect(foreignWorkspace.error).toBeNull();
    expect(foreignWorkspace.data).toEqual({ status: 'not_found' });
  });

  it('returns no selection and only latest published forms with current terms', async () => {
    context = await clientContext();
    const client = await createClient();
    const current = await currentPublishedTermsVersion();
    const currentForm = await createPublishedForm(context.wsA.id, current);
    await db`insert into public.form_versions(
      workspace_id,form_id,version_number,terms_policy_version,definition,status,published_at
    ) values(
      ${context.wsA.id},${currentForm},2,${current},${db.json({ questions: [] })},'published',clock_timestamp()
    )`;

    const result = await context.actors.woA.client.rpc(
      'read_intake_selection',
      {
        p_workspace_id: context.wsA.id,
        p_client_id: client.id,
      },
    );
    expect(result.error).toBeNull();
    expect(result.data).toEqual({
      status: 'ok',
      selection: null,
      assignable: [{ formId: currentForm, versionNumber: 2 }],
    });
  });

  it('reads a selected form with its current state and leaves row counts unchanged', async () => {
    context = await clientContext();
    const client = await createClient();
    const current = await currentPublishedTermsVersion();
    const formId = await createPublishedForm(context.wsA.id, current);
    const selected = await context.actors.woA.client.rpc('select_intake_form', {
      p_workspace_id: context.wsA.id,
      p_client_id: client.id,
      p_form_id: formId,
      p_version_number: 1,
    });
    expect(selected.error).toBeNull();
    expect(selected.data).toEqual({ status: 'waiting_for_approval' });

    const countRows = async () => {
      const [counts] = await db`
        select
          (select count(*)::integer from app_private.form_assignment_selections
            where workspace_id=${context.wsA.id} and client_id=${client.id}) as selections,
          (select count(*)::integer from public.form_assignments
            where workspace_id=${context.wsA.id} and client_id=${client.id}) as assignments
      `;
      return counts;
    };
    const before = await countRows();
    const result = await context.actors.woA.client.rpc(
      'read_intake_selection',
      {
        p_workspace_id: context.wsA.id,
        p_client_id: client.id,
      },
    );
    const after = await countRows();
    expect(result.error).toBeNull();
    expect(result.data).toEqual({
      status: 'ok',
      selection: {
        formId,
        versionNumber: 1,
        state: 'waiting_for_approval',
      },
      assignable: [{ formId, versionNumber: 1 }],
    });
    expect(after).toEqual(before);
  });
});
