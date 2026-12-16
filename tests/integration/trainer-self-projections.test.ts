/* TP-PO-1 (TP-BG-01/02/07/09/10/11/17): Trainer read projections on isolated fixtures. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { admin, createStaff } from './harness';
import { portalFixture, type PortalFixture } from './client-portal-fixture';

type Staff = Awaited<ReturnType<typeof createStaff>>;
type Row = {
  clientId: string;
  responsibleTrainerName: string | null;
  isAssignedToMe: boolean;
  hasResponsibleTrainer: boolean;
  initialWorkoutDeliveredAt: string | null;
  initialNutritionDeliveredAt: string | null;
};

let p: PortalFixture;
let other: Staff;
let mine: string;
let theirs: string;
let assignmentId: string;
let month: string;

async function assign(clientId: string, trainerId: string) {
  const result = await p.fixture.po.client.rpc(
    'assign_client_responsible_trainer',
    {
      p_workspace_id: p.fixture.wsA.id,
      p_client_id: clientId,
      p_trainer_user_id: trainerId,
    },
  );
  expect(result.error).toBeNull();
}

async function submitCheckin(clientId: string) {
  const id = randomUUID();
  const formId = randomUUID();
  const policyId = randomUUID();
  const ws = p.fixture.wsA.id;
  const definition = {
    questions: [{ id: 'q1', sectionId: 'intake', type: 'shortText' }],
  };
  const [currentTerms] = await p.db`
    select version
    from app_private.terms_policy_versions
    where policy_kind = 'terms' and status = 'published'
    order by created_at desc, version desc
    limit 1
  `;
  if (!currentTerms)
    throw new Error('Current published terms policy is missing');
  const termsVersion = currentTerms.version as string;
  await p.db.begin(async (tx) => {
    const [workspace] =
      await tx`select created_by from public.workspaces where id=${ws}`;
    const [today] =
      await tx`select (clock_timestamp() at time zone 'Africa/Cairo')::date::text as day`;
    const occurrence = `weekly_checkin:${today!.day}`;
    await tx`insert into public.forms(id,workspace_id,name)
      values(${formId},${ws},'TP synthetic check-in')`;
    await tx`insert into public.form_versions(
      workspace_id,form_id,version_number,terms_policy_version,definition,status
    ) values (${ws},${formId},1,${termsVersion},${tx.json(definition)},'published')`;
    await tx`insert into app_private.form_assignment_policies(
      id,workspace_id,form_id,version_number,audience_kind,specific_client_ids,
      trigger_kind,timing,stop_conditions,configured_by
    ) values (${policyId},${ws},${formId},1,'specific_clients',
      array[${clientId}]::uuid[],'weekly_checkin','{}'::jsonb,
      '{"frozen":true,"inactive":true}'::jsonb,${workspace!.created_by})`;
    await tx`insert into app_private.form_assignment_occurrences(
      workspace_id,policy_id,occurrence_key,snapshot_at,audience_client_ids,
      version_number,trigger_kind,created_by
    ) values (${ws},${policyId},${occurrence},clock_timestamp(),
      array[${clientId}]::uuid[],1,'weekly_checkin',${workspace!.created_by})`;
    await tx`insert into public.form_assignments(
      id,workspace_id,client_id,form_id,version_number,terms_policy_version,
      version_snapshot,occurrence_key,audience_snapshot_at,client_deadline_at,
      policy_id,configured_by
    ) values (${id},${ws},${clientId},${formId},1,${termsVersion},
      ${tx.json(definition)},${occurrence},clock_timestamp(),
      clock_timestamp()+interval '3 days',${policyId},${workspace!.created_by})`;
    await tx`insert into public.form_answer_revisions(
      workspace_id,assignment_id,revision,answer_values
    ) values (${ws},${id},1,'{"q1":"submitted"}'::jsonb)`;
    await tx`insert into app_private.form_submissions(
      workspace_id,assignment_id,revision,submitted_at
    ) values (${ws},${id},1,clock_timestamp())`;
  });
  return id;
}

async function directory(actor: Staff, trainerIds?: string[]) {
  const { data, error } = await actor.client.rpc('staff_client_directory_v2', {
    p_workspace_id: p.fixture.wsA.id,
    p_query: {
      search_tokens: [p.run],
      filters: trainerIds ? { trainerIds } : {},
      sort: { field: 'status', direction: 'asc' },
      page: { limit: 50, cursor: null },
    },
  });
  expect(error).toBeNull();
  return (data as { clients: Row[] }).clients;
}

beforeAll(async () => {
  p = await portalFixture();
  other = await createStaff('trainer', 'tp-other-trainer');
  const membership = await admin().from('workspace_memberships').insert({
    workspace_id: p.fixture.wsA.id,
    user_id: other.userId,
    granted_by: p.fixture.po.userId,
  });
  expect(membership.error).toBeNull();
  mine = (await p.makeClient({ activate: true, label: 'tp mine' })).clientId;
  theirs = (await p.makeClient({ activate: true, label: 'tp theirs' }))
    .clientId;
  await assign(mine, p.fixture.trainerA.userId);
  await assign(theirs, other.userId);
  assignmentId = await submitCheckin(mine);
  const [period] =
    await p.db`select date_trunc('month', clock_timestamp() at time zone 'Africa/Cairo')::date::text as month`;
  month = period!.month as string;
}, 120_000);

afterAll(async () => p?.close());

describe('directory projection', () => {
  it('flags my clients and hides other trainers from a trainer', async () => {
    const rows = await directory(p.fixture.trainerA);
    const a = rows.find((row) => row.clientId === mine)!;
    const b = rows.find((row) => row.clientId === theirs)!;
    expect(a).toMatchObject({
      isAssignedToMe: true,
      hasResponsibleTrainer: true,
      initialWorkoutDeliveredAt: null,
      initialNutritionDeliveredAt: null,
    });
    expect(a.responsibleTrainerName).toBeTruthy();
    expect(b).toMatchObject({
      isAssignedToMe: false,
      hasResponsibleTrainer: true,
      responsibleTrainerName: null,
    });
    expect(await directory(p.fixture.trainerA, [other.userId])).toEqual([]);
    expect(
      (await directory(p.fixture.trainerA, [p.fixture.trainerA.userId])).map(
        (row) => row.clientId,
      ),
    ).toEqual([mine]);
    const facets = await p.fixture.trainerA.client.rpc(
      'staff_client_trainer_facets',
      { p_workspace_id: p.fixture.wsA.id },
    );
    expect(
      (facets.data as { trainers: Array<{ id: string }> }).trainers.map(
        (trainer) => trainer.id,
      ),
    ).toEqual([p.fixture.trainerA.userId]);
  });

  it('keeps the owner projection unchanged', async () => {
    const rows = await directory(p.fixture.woA);
    for (const id of [mine, theirs]) {
      const row = rows.find((item) => item.clientId === id)!;
      expect(row.responsibleTrainerName).toBeTruthy();
      expect(row.isAssignedToMe).toBe(false);
    }
    expect(
      (await directory(p.fixture.woA, [other.userId])).map(
        (row) => row.clientId,
      ),
    ).toEqual([theirs]);
  });
});

describe('self performance and payroll', () => {
  it('returns only the caller point totals', async () => {
    for (const [userId, points] of [
      [p.fixture.trainerA.userId, '2.50'],
      [other.userId, '7.00'],
    ]) {
      const posted = await p.fixture.po.client.rpc('p7_post_point_adjustment', {
        p_workspace_id: p.fixture.wsA.id,
        p_staff_user_id: userId,
        p_operation: 'add',
        p_points: points,
        p_effective_month: month,
        p_original_entry_kind: null,
        p_original_entry_id: null,
        p_reason: 'Synthetic TP adjustment',
        p_idempotency_key: randomUUID(),
      });
      expect(posted.error).toBeNull();
    }
    const own = await p.fixture.trainerA.client.rpc(
      'trainer_self_performance',
      { p_workspace_id: p.fixture.wsA.id, p_month: month },
    );
    expect(own.error).toBeNull();
    expect(own.data).toMatchObject({
      status: 'ok',
      closed: false,
      categories: { poAdjustment: '2.50', earned: '0.00' },
      total: '2.50',
    });
    expect(JSON.stringify(own.data)).not.toContain('Synthetic TP adjustment');

    const otherRead = await other.client.rpc('trainer_self_performance', {
      p_workspace_id: p.fixture.wsA.id,
      p_month: month,
    });
    expect(otherRead.error).toBeNull();
    expect(otherRead.data).toMatchObject({
      status: 'ok',
      categories: { poAdjustment: '7.00', earned: '0.00' },
      total: '7.00',
    });
    const ownerRead = await p.fixture.woA.client.rpc(
      'trainer_self_performance',
      { p_workspace_id: p.fixture.wsA.id, p_month: month },
    );
    expect(ownerRead.error?.code).toBe('42501');
  });

  it('matches the engine arithmetic for the caller own compensation', async () => {
    const trainerId = p.fixture.trainerA.userId;
    const salary = await p.fixture.po.client.rpc('p7_set_basic_salary', {
      p_employee_id: trainerId,
      p_effective_month: month,
      p_market: 'Egypt',
      p_amount_minor: '100000',
      p_currency: 'EGP',
      p_expected_revision: 0,
      p_idempotency_key: randomUUID(),
    });
    expect(salary.error).toBeNull();
    const post = async (
      category: string,
      amount: string,
      supersedes: string | null = null,
    ) => {
      const result = await p.fixture.po.client.rpc(
        'p7_post_monetary_payroll_input',
        {
          p_employee_id: trainerId,
          p_effective_month: month,
          p_category: category,
          p_amount_minor: amount,
          p_currency: 'EGP',
          p_reason_ref: randomUUID(),
          p_supersedes_input_id: supersedes,
          p_idempotency_key: randomUUID(),
        },
      );
      expect(result.error).toBeNull();
      return result.data as string;
    };
    await post('incentive', '5000');
    const deduction = await post('deduction', '2000');
    await post('correction', '500', deduction);

    const read = (actor: Staff) =>
      actor.client.rpc('trainer_self_payroll', {
        p_workspace_id: p.fixture.wsA.id,
        p_month: month,
      });
    expect((await read(p.fixture.trainerA)).data).toEqual({
      status: 'ok',
      month,
      currency: 'EGP',
      basic_salary_minor: '100000',
      incentive_total_minor: '5000',
      deduction_total_minor: '1500',
      approved: false,
      approved_total_minor: null,
    });
    expect((await read(other)).data).toMatchObject({
      currency: null,
      basic_salary_minor: null,
      incentive_total_minor: '0',
      deduction_total_minor: '0',
    });
  });

  it('denies other roles and other workspaces', async () => {
    for (const name of ['trainer_self_performance', 'trainer_self_payroll']) {
      for (const [actor, ws] of [
        [p.fixture.salesA, p.fixture.wsA.id],
        [p.fixture.woA, p.fixture.wsA.id],
        [p.fixture.trainerA, p.fixture.wsB.id],
      ] as const) {
        const result = await actor.client.rpc(name, {
          p_workspace_id: ws,
          p_month: month,
        });
        expect(result.error?.code, name).toBe('42501');
      }
    }
  });
});

describe('check-in history and notices', () => {
  const history = (actor: Staff, ws = p.fixture.wsA.id) =>
    actor.client.rpc('trainer_client_checkin_history', {
      p_workspace_id: ws,
      p_client_id: mine,
      p_limit: 12,
    });

  it('notifies the responsible trainer only, with the client name', async () => {
    const read = async (actor: Staff) => {
      const { data, error } = await actor.client.rpc('read_staff_notices', {});
      expect(error).toBeNull();
      return (
        data as {
          notices: Array<{
            notice_kind: string;
            source_key: string;
            client_name: string | null;
          }>;
        }
      ).notices;
    };
    const notices = await read(p.fixture.trainerA);
    expect(
      notices.filter((n) => n.notice_kind === 'client_assigned'),
    ).toHaveLength(1);
    expect(notices).toContainEqual(
      expect.objectContaining({
        notice_kind: 'checkin_submitted',
        source_key: assignmentId,
        client_name: `${p.run} tp mine`,
      }),
    );
    expect((await read(other)).map((n) => n.notice_kind)).not.toContain(
      'checkin_submitted',
    );
  });

  it('gives the current responsible trainer the history without identities', async () => {
    const own = await history(p.fixture.trainerA);
    expect(own.error).toBeNull();
    const [item] = (own.data as { checkins: Record<string, unknown>[] })
      .checkins;
    expect(item).toMatchObject({
      assignment_id: assignmentId,
      form_status: 'Submitted',
      followup_status: 'Pending',
      answers: { q1: 'submitted' },
    });
    expect(Object.keys(item!).sort()).toEqual(
      [
        'assignment_id',
        'scheduled_on',
        'submitted_at',
        'followed_up_at',
        'form_status',
        'followup_status',
        'version_snapshot',
        'answers',
      ].sort(),
    );
    for (const actor of [other, p.fixture.salesA, p.fixture.woA])
      expect((await history(actor)).error?.code).toBe('42501');
    expect(
      (await history(p.fixture.trainerA, p.fixture.wsB.id)).error?.code,
    ).toBe('42501');
  });

  it('follows reassignment', async () => {
    await assign(mine, other.userId);
    expect((await history(p.fixture.trainerA)).error?.code).toBe('42501');
    const next = await history(other);
    expect((next.data as { checkins: unknown[] }).checkins).toHaveLength(1);
  });
});
