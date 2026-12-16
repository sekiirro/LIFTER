import { randomUUID } from 'node:crypto';
import { afterAll, expect, it } from 'vitest';
import { sql } from './harness';
import {
  clientContext,
  registered,
  request,
  sqlCall,
  worker,
} from './registration-approval-operations-fixture';

const db = sql();
afterAll(() => db.end());

it('lists only the caller’s F15 assignments with submitted and open history', async () => {
  const context = await clientContext();
  const ownClient = await registered(context);
  const otherClient = await registered(context);
  const [currentTerms] = await db`
    select version
    from app_private.terms_policy_versions
    where policy_kind = 'terms' and status = 'published'
    order by created_at desc, version desc
    limit 1
  `;
  if (!currentTerms)
    throw new Error('Current published terms policy is missing');
  const termPolicy = currentTerms.version as string;
  const intakeFormId = randomUUID();
  const checkinFormId = randomUUID();
  const ownOpenId = randomUUID();
  const ownSubmittedId = randomUUID();
  const otherId = randomUUID();
  const clientConnection = worker(`cp-bg-06-client-${randomUUID()}`);
  const otherConnection = worker(`cp-bg-06-other-${randomUUID()}`);
  const snapshot = {
    title: { en: 'Intake title', ar: 'عنوان الاستمارة' },
    questions: [],
  };
  try {
    const approvedOwn = await db.begin((tx) =>
      sqlCall(tx, context.po.userId, 'approve', request(context, ownClient)),
    );
    const approvedOther = await db.begin((tx) =>
      sqlCall(tx, context.po.userId, 'approve', request(context, otherClient)),
    );
    expect(approvedOwn.status).toBe('ok');
    expect(approvedOther.status).toBe('ok');

    const forms: Array<[string, string]> = [
      [intakeFormId, 'CP-BG-06 intake'],
      [checkinFormId, 'CP-BG-06 check-in'],
    ];
    for (const [formId, name] of forms) {
      await db`insert into public.forms(id,workspace_id,name)
        values(${formId},${context.wsA.id},${name})`;
      await db`insert into public.form_versions(workspace_id,form_id,version_number,terms_policy_version,definition,status)
        values(${context.wsA.id},${formId},1,${termPolicy},${db.json(snapshot)},'published')`;
    }
    const [policyRow] =
      await db`insert into app_private.form_assignment_policies(
        workspace_id,form_id,version_number,audience_kind,trigger_kind,timing,configured_by
      ) values(${context.wsA.id},${checkinFormId},1,'all_active_clients','weekly_checkin',
        ${db.json({ client_deadline_days: 3 })},${context.trainerA.userId}) returning id`;
    const checkinPolicyId = policyRow!.id as string;
    const occurrenceKey = `weekly_checkin:${new Date().toISOString().slice(0, 10)}`;
    await db`insert into app_private.form_assignment_occurrences(
        workspace_id,policy_id,occurrence_key,snapshot_at,audience_client_ids,version_number,trigger_kind,created_by
      ) values(${context.wsA.id},${checkinPolicyId},${occurrenceKey},clock_timestamp(),
        ${[ownClient.id]},1,'weekly_checkin',${context.trainerA.userId})`;

    await db`insert into public.form_assignments(id,workspace_id,client_id,form_id,version_number,
        terms_policy_version,version_snapshot,created_at)
      values(${ownSubmittedId},${context.wsA.id},${ownClient.id},${intakeFormId},1,${termPolicy},
        ${db.json(snapshot)},clock_timestamp()-interval '2 minutes')`;
    await db`insert into public.form_assignments(id,workspace_id,client_id,form_id,version_number,
        terms_policy_version,version_snapshot,occurrence_key,policy_id,configured_by,client_deadline_at)
      values(${ownOpenId},${context.wsA.id},${ownClient.id},${checkinFormId},1,${termPolicy},
        ${db.json(snapshot)},${occurrenceKey},${checkinPolicyId},
        ${context.trainerA.userId},clock_timestamp()+interval '3 days')`;
    await db`insert into public.form_assignments(id,workspace_id,client_id,form_id,version_number,
        terms_policy_version,version_snapshot)
      values(${otherId},${context.wsA.id},${otherClient.id},${intakeFormId},1,${termPolicy},${db.json(snapshot)})`;
    await db`insert into public.form_answer_revisions(workspace_id,assignment_id,revision,answer_values)
      values(${context.wsA.id},${ownSubmittedId},1,'{}'::jsonb)`;
    await db`insert into app_private.form_submissions(workspace_id,assignment_id,revision,submitted_at)
      values(${context.wsA.id},${ownSubmittedId},1,clock_timestamp()-interval '1 minute')`;

    const read = (connection: typeof clientConnection, userId: string) =>
      connection.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: userId, role: 'authenticated' })},true)`;
        await tx`set local role authenticated`;
        const [row] =
          await tx`select public.client_form_assignments() as value`;
        return row!.value as Record<string, unknown>[];
      });
    const ownRows = await read(clientConnection, ownClient.userId);
    expect(ownRows).toHaveLength(2);
    expect(ownRows[0]).toMatchObject({
      assignmentId: ownOpenId,
      title: snapshot.title,
      kind: 'checkin',
      state: 'open',
      dueAt: expect.any(String),
      submittedAt: null,
    });
    expect(ownRows[1]).toMatchObject({
      assignmentId: ownSubmittedId,
      title: snapshot.title,
      kind: 'intake',
      state: 'submitted',
      dueAt: null,
      submittedAt: expect.any(String),
    });
    expect(JSON.stringify(ownRows)).not.toContain('answer_values');
    expect(await read(otherConnection, otherClient.userId)).toEqual([
      expect.objectContaining({ assignmentId: otherId }),
    ]);
    expect(ownRows.some((row) => row.assignmentId === otherId)).toBe(false);

    await db.begin(async (tx) => {
      await tx`set local session_replication_role=replica`;
      await tx`update public.clients set deletion_state='deletion_pending'
        where id=${ownClient.id}::uuid`;
    });
    await expect(read(clientConnection, ownClient.userId)).rejects.toThrow();
    await db.begin(async (tx) => {
      await tx`set local session_replication_role=replica`;
      await tx`update public.clients set deletion_state='active'
        where id=${ownClient.id}::uuid`;
    });
    await db`update public.workspaces set suspended_at=clock_timestamp()
      where id=${context.wsA.id}::uuid`;
    await expect(read(clientConnection, ownClient.userId)).rejects.toThrow();
    await db`update public.workspaces set suspended_at=null
      where id=${context.wsA.id}::uuid`;

    await expect(
      clientConnection.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: context.po.userId, role: 'authenticated' })},true)`;
        await tx`set local role authenticated`;
        await tx`select public.client_form_assignments()`;
      }),
    ).rejects.toThrow();
    expect(
      await db`select has_function_privilege('anon','public.client_form_assignments()','execute') as allowed`,
    ).toEqual([{ allowed: false }]);
  } finally {
    await Promise.all([clientConnection.end(), otherConnection.end()]);
  }
});
