import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  clientContext,
  registered,
  request,
  sql,
  sqlCall,
  type Context,
} from './registration-approval-operations-fixture';

const db = sql();
let context: Context;
let weeklyPolicy: {
  formId: string;
  policyVersion: string;
  policyId: string;
} | null = null;
let termsPolicyVersion: string;

beforeAll(async () => {
  context = await clientContext();
  const [currentTerms] = await db`
    select version
    from app_private.terms_policy_versions
    where policy_kind = 'terms' and status = 'published'
    order by created_at desc, version desc
    limit 1
  `;
  if (!currentTerms)
    throw new Error('Current published terms policy is missing');
  termsPolicyVersion = currentTerms.version as string;
});
afterAll(async () => db.end());

async function createClient() {
  const client = await registered(context);
  const approved = await db.begin((tx) =>
    sqlCall(tx, context.po.userId, 'approve', request(context, client)),
  );
  expect(approved.status).toBe('ok');
  return client;
}

async function createAssignment(clientId: string, kind: 'intake' | 'checkin') {
  if (kind === 'checkin') {
    if (!weeklyPolicy) {
      const formId = randomUUID();
      const policyId = randomUUID();
      await db`insert into public.forms(id, workspace_id, name)
        values(${formId}, ${context.wsA.id}, ${`FR-005 weekly checkin ${formId}`})`;
      await db`
        insert into public.form_versions(
          workspace_id, form_id, version_number, terms_policy_version, definition, status, published_at
        ) values (
          ${context.wsA.id}, ${formId}, 1, ${termsPolicyVersion}, ${db.json({ questions: [] })},
          'published', clock_timestamp()
        )
      `;
      await db`
        insert into app_private.form_assignment_policies(
          id, workspace_id, form_id, version_number, audience_kind, trigger_kind,
          timing, configured_by
        ) values (
          ${policyId}, ${context.wsA.id}, ${formId}, 1, 'all_active_clients', 'weekly_checkin',
          ${db.json({ client_deadline_days: 3 })}, ${context.trainerA.userId}
        )
      `;
      weeklyPolicy = { formId, policyVersion: termsPolicyVersion, policyId };
    }
    const { formId, policyVersion, policyId } = weeklyPolicy;
    const assignmentId = randomUUID();
    const occurrenceKey = `weekly_checkin:${new Date().toISOString().slice(0, 10)}:${clientId}`;
    await db`
      insert into app_private.form_assignment_occurrences(
        workspace_id, policy_id, occurrence_key, snapshot_at, audience_client_ids,
        version_number, trigger_kind, created_by
      ) values (
        ${context.wsA.id}, ${policyId}, ${occurrenceKey}, clock_timestamp(),
        array[${clientId}::uuid], 1, 'weekly_checkin', ${context.trainerA.userId}
      )
    `;
    await db`
      insert into public.form_assignments(
        id, workspace_id, client_id, form_id, version_number, terms_policy_version,
        version_snapshot, occurrence_key, audience_snapshot_at, client_deadline_at,
        policy_id, configured_by
      ) values (
        ${assignmentId}, ${context.wsA.id}, ${clientId}, ${formId}, 1, ${policyVersion},
        ${db.json({ questions: [] })}, ${occurrenceKey}, clock_timestamp(),
        clock_timestamp() + interval '3 days', ${policyId}, ${context.trainerA.userId}
      )
    `;
    return assignmentId;
  }

  const formId = randomUUID();
  const assignmentId = randomUUID();
  await db`insert into public.forms(id, workspace_id, name)
    values(${formId}, ${context.wsA.id}, ${`FR-005 ${kind} ${formId}`})`;
  await db`
    insert into public.form_versions(
      workspace_id, form_id, version_number, terms_policy_version, definition, status, published_at
    ) values (
      ${context.wsA.id}, ${formId}, 1, ${termsPolicyVersion}, ${db.json({ questions: [] })},
      'published', clock_timestamp()
    )
  `;

  await db`
    insert into public.form_assignments(
      id, workspace_id, client_id, form_id, version_number, terms_policy_version, version_snapshot
    ) values (
      ${assignmentId}, ${context.wsA.id}, ${clientId}, ${formId}, 1, ${termsPolicyVersion},
      ${db.json({ questions: [] })}
    )
  `;
  return assignmentId;
}

async function destination(userId: string) {
  return db.begin(async (tx) => {
    await tx`select set_config(
      'request.jwt.claims', ${JSON.stringify({ sub: userId, role: 'authenticated' })}, true
    )`;
    await tx`set local role authenticated`;
    const [row] =
      await tx`select public.read_client_intake_destination() as value`;
    return row?.value;
  });
}

it('excludes weekly check-ins while preserving the unique pending intake destination', async () => {
  const checkinOnly = await createClient();
  await createAssignment(checkinOnly.id, 'checkin');
  expect(await destination(checkinOnly.userId)).toEqual({
    status: 'ok',
    assignment_id: null,
  });

  const intakeOnly = await createClient();
  const intakeId = await createAssignment(intakeOnly.id, 'intake');
  expect(await destination(intakeOnly.userId)).toEqual({
    status: 'ok',
    assignment_id: intakeId,
  });

  const both = await createClient();
  const mixedIntakeId = await createAssignment(both.id, 'intake');
  await createAssignment(both.id, 'checkin');
  expect(await destination(both.userId)).toEqual({
    status: 'ok',
    assignment_id: mixedIntakeId,
  });
});
