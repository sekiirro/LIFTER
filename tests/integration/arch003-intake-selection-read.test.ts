import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  clientContext,
  registered,
  sql,
  type Context,
} from './registration-approval-operations-fixture';

const db = sql();
let context: Context;

beforeAll(async () => {
  context = await clientContext();
});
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

async function createPolicy(version: string) {
  await db`insert into app_private.terms_policy_versions(
    version,policy_kind,status,created_at
  ) values(
    ${version},'terms','published',(
      select coalesce(max(created_at),clock_timestamp()) + interval '1 second'
      from app_private.terms_policy_versions where policy_kind='terms'
    )
  )`;
}

describe('ARCH-003 read_intake_selection', () => {
  it('returns not_found for denied roles and workspace access failures', async () => {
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
    const client = await createClient();
    const stalePolicy = `arch003-stale-${randomUUID()}`;
    const currentPolicy = `arch003-current-${randomUUID()}`;
    await createPolicy(stalePolicy);
    await createPublishedForm(context.wsA.id, stalePolicy);
    await createPolicy(currentPolicy);
    const currentForm = await createPublishedForm(
      context.wsA.id,
      currentPolicy,
    );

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
      assignable: [{ formId: currentForm, versionNumber: 1 }],
    });
  });

  it('reads a selected form with its current state and leaves row counts unchanged', async () => {
    const client = await createClient();
    const policy = `arch003-selected-${randomUUID()}`;
    await createPolicy(policy);
    const formId = await createPublishedForm(context.wsA.id, policy);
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
