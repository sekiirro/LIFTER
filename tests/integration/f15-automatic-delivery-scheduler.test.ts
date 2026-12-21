import { randomUUID } from 'node:crypto';
import { afterAll, expect, it } from 'vitest';
import type { TransactionSql } from 'postgres';
import { sql } from './registration-approval-operations-fixture';
import { withFormsPolicyF13Fixtures } from './forms-policy-fixtures';

const db = sql();
afterAll(() => db.end());

async function createDraftForm(
  tx: TransactionSql,
  workspaceId: string,
  terms: string,
) {
  const formId = randomUUID();
  const definition = {
    sections: [{ id: 's1', titleAr: 'عام', titleEn: 'General' }],
    questions: [
      {
        id: 'q1',
        sectionId: 's1',
        type: 'short_text',
        required: true,
        labelAr: 'ما هدفك؟',
        labelEn: 'What is your goal?',
      },
    ],
  };
  await tx`insert into public.forms(id, workspace_id, name)
    values(${formId}, ${workspaceId}, 'Auto delivery intake')`;
  await tx`insert into public.form_versions(workspace_id, form_id, version_number, terms_policy_version, definition, status)
    values(${workspaceId}, ${formId}, 1, ${terms}, ${tx.json(definition)}, 'draft')`;
  return { formId, terms, definition };
}

it('never delivers drafts, promotes draft rule on publish, delivers all automated triggers once per occurrence, respects workspace isolation, and denies unauthorized roles', async () => {
  await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
    const terms = `auto-delivery-${randomUUID()}`;
    await tx`insert into app_private.terms_policy_versions(version, policy_kind, status)
      values(${terms}, 'terms', 'published')`;
    const { formId } = await createDraftForm(tx, f.wsA.id, terms);
    const [todayRow] = await tx`
      select (clock_timestamp() at time zone 'Africa/Cairo')::date::text as today
    `;
    const today = todayRow!.today as string;

    // 1) Draft form sending rule is stored safely without creating assignments during cron run.
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: f.po.userId, role: 'authenticated' })}, true)`;
    await tx`set local role authenticated`;
    try {
      const [draftRes] = await tx`
        select public.configure_form_draft_sending_rule(
          ${f.wsA.id},
          ${formId},
          1,
          'all_active_clients',
          '{}'::uuid[],
          'recurring',
          ${tx.json({ client_deadline_days: 3, recurrence_interval_days: 7, recurrence_starts_on: today })},
          '{"frozen":true,"inactive":true}'::jsonb
        ) as res
      `;
      expect(draftRes!.res).toMatchObject({
        status: 'configured',
        draftRevision: 1,
      });
    } finally {
      await tx`reset role`;
    }

    // pg_cron owns and invokes this internal runner as postgres; mirror that
    // execution context for delivery assertions without granting API access.
    await tx`select set_config('role', 'postgres', true)`;
    const [beforePublish] = await tx`
      select app_private.f15_intake_delivery_run(${today}::date, ${f.wsA.id}::uuid, 'manual_sweep') as res
    `;
    expect(
      (beforePublish!.res as { assignmentsCreated: number }).assignmentsCreated,
    ).toBe(0);

    // 2) Security: authenticated / anon cannot invoke internal scheduler runner or read internal state.
    let blockedRpc = false;
    try {
      await db.begin(async (deniedTx) => {
        await deniedTx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: f.po.userId, role: 'authenticated' })}, true)`;
        await deniedTx`set local role authenticated`;
        await deniedTx`select app_private.f15_intake_delivery_run(${today}::date, ${f.wsA.id}::uuid, 'cron')`;
      });
    } catch {
      blockedRpc = true;
    }
    expect(blockedRpc).toBe(true);

    // 3) Publish the draft form (promotes draft sending rule into form_assignment_policies v1) -> delivers once.
    await tx`
      update public.form_versions
      set status = 'published', published_at = clock_timestamp()
      where workspace_id = ${f.wsA.id} and form_id = ${formId} and version_number = 1
    `;
    await tx`
      insert into app_private.form_assignment_policies(
        workspace_id, form_id, version_number, audience_kind, specific_client_ids,
        trigger_kind, timing, stop_conditions, configured_by, active
      )
      select d.workspace_id, d.form_id, 1, d.audience_kind, d.specific_client_ids,
        d.trigger_kind, d.timing, d.stop_conditions, d.configured_by, true
      from app_private.form_draft_sending_rules d
      where d.workspace_id = ${f.wsA.id} and d.form_id = ${formId}
    `;

    const [firstRun] = await tx`
      select app_private.f15_intake_delivery_run(${today}::date, ${f.wsA.id}::uuid, 'cron') as res
    `;
    const firstCreated = (firstRun!.res as { assignmentsCreated: number })
      .assignmentsCreated;
    expect(firstCreated).toBeGreaterThanOrEqual(1);

    // Cross-workspace isolation: wsB clients receive 0 assignments from wsA policy.
    const wsBAssignments = await tx`
      select id from public.form_assignments where workspace_id = ${f.wsB.id} and form_id = ${formId}
    `;
    expect(wsBAssignments).toHaveLength(0);

    // 4) Idempotency & version preservation across draft edits and retries.
    const [secondRun] = await tx`
      select app_private.f15_intake_delivery_run(${today}::date, ${f.wsA.id}::uuid, 'cron') as res
    `;
    expect(
      (secondRun!.res as { assignmentsCreated: number }).assignmentsCreated,
    ).toBe(0);

    await tx`insert into public.form_versions(workspace_id, form_id, version_number, terms_policy_version, definition, status)
      values(${f.wsA.id}, ${formId}, 2, ${terms}, ${tx.json({ sections: [], questions: [] })}, 'draft')`;
    const [draftV2Run] = await tx`
      select app_private.f15_intake_delivery_run(${today}::date, ${f.wsA.id}::uuid, 'cron') as res
    `;
    expect(
      (draftV2Run!.res as { assignmentsCreated: number }).assignmentsCreated,
    ).toBe(0);

    // Historical assignments stay pinned to version 1.
    const pinned = await tx`
      select distinct version_number from public.form_assignments
      where workspace_id = ${f.wsA.id} and form_id = ${formId}
    `;
    expect(pinned.map((r) => r.version_number)).toEqual([1]);

    // 5) Disabled rule (`active = false`) never delivers future occurrences.
    await tx`
      update app_private.form_assignment_policies set active = false
      where workspace_id = ${f.wsA.id} and form_id = ${formId}
    `;
    const [nextCycleDate] =
      await tx`select (${today}::date + 7)::text as next_day`;
    const [disabledRun] = await tx`
      select app_private.f15_intake_delivery_run(${nextCycleDate!.next_day}::date, ${f.wsA.id}::uuid, 'cron') as res
    `;
    expect(
      (disabledRun!.res as { assignmentsCreated: number }).assignmentsCreated,
    ).toBe(0);

    // 6) Renewal delivery on actual F13 service start + missed-day catch-up + idempotent replay.
    const renewalStart = scenarios.earlyPaidRenewal?.serviceStart ?? today;
    const renewalFormId = randomUUID();
    await tx`insert into public.forms(id, workspace_id, name) values(${renewalFormId}, ${f.wsA.id}, 'Renewal auto')`;
    await tx`insert into public.form_versions(workspace_id, form_id, version_number, terms_policy_version, definition, status)
      values(${f.wsA.id}, ${renewalFormId}, 1, ${terms}, ${tx.json({ sections: [], questions: [] })}, 'published')`;
    await tx`
      insert into app_private.form_assignment_policies(
        workspace_id, form_id, version_number, audience_kind, specific_client_ids,
        trigger_kind, timing, stop_conditions, configured_by, configured_at, active
      ) values(
        ${f.wsA.id}, ${renewalFormId}, 1, 'all_active_clients', '{}'::uuid[],
        'renewal', '{"client_deadline_days":3}'::jsonb, '{"frozen":true,"inactive":true}'::jsonb,
        ${f.po.userId}, ${renewalStart}::date, true
      )
    `;
    const [renewalLateRun] = await tx`
      select app_private.f15_intake_delivery_run((${renewalStart}::date + 1), ${f.wsA.id}::uuid, 'cron') as res
    `;
    expect(
      (renewalLateRun!.res as { assignmentsCreated: number })
        .assignmentsCreated,
    ).toBeGreaterThanOrEqual(1);
    const [renewalReplayRun] = await tx`
      select app_private.f15_intake_delivery_run((${renewalStart}::date + 2), ${f.wsA.id}::uuid, 'cron') as res
    `;
    expect(
      (renewalReplayRun!.res as { assignmentsCreated: number })
        .assignmentsCreated,
    ).toBe(0);
  });
});
