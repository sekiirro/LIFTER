import { currentTermsPolicyVersion } from './terms-policy-fixture';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import type { JSONValue, TransactionSql } from 'postgres';
import { sql } from './harness';
import { clientContext, graph } from './registration-approval-fixture';

const db = sql();
afterAll(() => db.end());

type Tx = TransactionSql;

async function asUser<T>(tx: Tx, userId: string, run: (sp: Tx) => Promise<T>) {
  return (await tx.savepoint(async (sp) => {
    await sp`select set_config('request.jwt.claims',${JSON.stringify({ sub: userId, role: 'authenticated' })},true)`;
    await sp`set local role authenticated`;
    const result = await run(sp as Tx);
    await sp`reset role`;
    return result;
  })) as T;
}

async function evaluator(
  workspaceId: string,
  jwtRole = 'service_role',
  userId?: string,
) {
  const connection = sql();
  try {
    return await connection.begin(async (tx) => {
      await tx`select set_config(
        'request.jwt.claims',
        ${JSON.stringify({ role: jwtRole, ...(userId ? { sub: userId } : {}) })},true)`;
      await tx`set local role service_role`;
      const [row] =
        await tx`select public.run_p7_checkin_delay_evaluator(${workspaceId}) as result`;
      await tx`reset role`;
      return row!.result;
    });
  } finally {
    await connection.end();
  }
}

async function checkinFixture(
  options: {
    ageHours?: number;
    ageDays?: number;
    exactFollowup?: boolean;
    submitted?: boolean;
    reassignAfterBreach?: boolean;
  } = {},
) {
  const f = await clientContext();
  return db.begin(async (tx) => {
    const ids = await graph(tx, f);
    const [clock] = await tx`
      select (clock_timestamp() at time zone 'Africa/Cairo')::date::text as today`;
    const today = clock!.today as string;
    await tx`insert into public.subscription_activations(
      workspace_id,subscription_id,activated_at,delivery_event_id,activation_source
    ) values(
      ${f.wsA.id},${ids.subscription},
      ((${today}::date - 7)::timestamp + interval '9 hours') at time zone 'Africa/Cairo',
      ${randomUUID()},'po_override'
    )`;
    const terms = await currentTermsPolicyVersion(tx);
    const formId = randomUUID();
    const definition = {
      questions: [
        {
          id: 'workoutAdherence',
          sectionId: 'checkin',
          type: 'number',
          required: false,
          validation: { min: 0, max: 10, step: 1 },
        },
        {
          id: 'dietAdherence',
          sectionId: 'checkin',
          type: 'number',
          required: false,
          validation: { min: 0, max: 10, step: 1 },
        },
      ],
    };
    await tx`insert into public.forms(id,workspace_id,name)
      values(${formId},${f.wsA.id},'Synthetic check-in delay')`;
    await tx`insert into public.form_versions(
      workspace_id,form_id,version_number,terms_policy_version,definition,status
    ) values(${f.wsA.id},${formId},1,${terms},${tx.json(definition as JSONValue)},'published')`;
    const config = await asUser(
      tx,
      f.trainerA.userId,
      (sp) =>
        sp`select public.configure_weekly_checkin_form(${f.wsA.id},${formId},1)`,
    );
    expect(config[0]?.configure_weekly_checkin_form).toMatchObject({
      status: 'configured',
    });
    await tx`select app_private.f23_weekly_checkin_run(${today}::date)`;
    const [assignment] = await tx`
      select id from public.form_assignments
      where workspace_id=${f.wsA.id} and client_id=${ids.client} and form_id=${formId}
        and occurrence_key=${'weekly_checkin:' + today}`;
    expect(assignment).toBeDefined();
    const assignmentId = assignment!.id as string;

    await tx`insert into public.workspace_memberships(workspace_id,user_id,granted_by)
      values(${f.wsA.id},${f.trainerB.userId},${f.po.userId})`;
    const [memberships] = await tx`
      select
        (select id from public.workspace_memberships where workspace_id=${f.wsA.id}
          and user_id=${f.trainerA.userId}) as trainer_a_membership,
        (select id from public.workspace_memberships where workspace_id=${f.wsA.id}
          and user_id=${f.trainerB.userId}) as trainer_b_membership`;
    const ageHours =
      options.ageDays === undefined
        ? (options.ageHours ?? 26)
        : options.ageDays * 24;
    await tx`insert into public.client_trainer_assignments(
      workspace_id,client_id,trainer_user_id,assigned_by,assigned_at,workspace_membership_id
    ) values(${f.wsA.id},${ids.client},${f.trainerA.userId},${f.po.userId},
      clock_timestamp() - (${ageHours} * interval '1 hour') - interval '24 hours',
      ${memberships!.trainer_a_membership})`;
    if (options.reassignAfterBreach) {
      await tx`update public.client_trainer_assignments
        set ended_at=clock_timestamp() - (${ageHours} * interval '1 hour') + interval '24 hours 30 minutes',
          ended_by=${f.po.userId}
        where workspace_id=${f.wsA.id} and client_id=${ids.client} and ended_at is null`;
      await tx`insert into public.client_trainer_assignments(
        workspace_id,client_id,trainer_user_id,assigned_by,assigned_at,workspace_membership_id
      ) values(${f.wsA.id},${ids.client},${f.trainerB.userId},${f.po.userId},
        clock_timestamp() - (${ageHours} * interval '1 hour') + interval '24 hours 30 minutes',
        ${memberships!.trainer_b_membership})`;
    }

    if (options.submitted !== false) {
      await tx`insert into public.form_answer_revisions(workspace_id,assignment_id,revision,answer_values)
        values(${f.wsA.id},${assignmentId},1,${tx.json({ workoutAdherence: 8, dietAdherence: 5 })})`;
      await tx`insert into app_private.form_submissions(workspace_id,assignment_id,revision,submitted_at)
        values(${f.wsA.id},${assignmentId},1,
          clock_timestamp() - (${ageHours} * interval '1 hour'))`;
      if (options.exactFollowup) {
        await tx`insert into app_private.workforce_checkin_transitions(
          workspace_id,assignment_id,status,actor_user_id,occurred_at
        ) select ${f.wsA.id},${assignmentId},'Followed Up',${f.trainerA.userId},
          s.submitted_at + interval '24 hours'
        from app_private.form_submissions s
        where s.workspace_id=${f.wsA.id} and s.assignment_id=${assignmentId}`;
      }
    }
    return { f, clientId: ids.client, assignmentId, workspaceId: f.wsA.id };
  });
}

async function penalty(workspaceId: string, assignmentId: string) {
  return db`
    select id,staff_user_id,points::text as points,effective_month::text as effective_month,
      original_month::text as original_month,source_key::text as source_key,reason_code
    from public.p7_adjustment_entries
    where workspace_id=${workspaceId} and source_key=${assignmentId}::uuid`;
}

describe('P7 T010/T011 check-in delay occurrence', () => {
  it('records one catch-up penalty at the deadline and retries idempotently', async () => {
    const f = await checkinFixture({ reassignAfterBreach: true });
    const [source] = await db`
      select s.submitted_at + interval '24 hours' as due_at
      from app_private.form_submissions s
      where s.workspace_id=${f.workspaceId} and s.assignment_id=${f.assignmentId}`;
    await evaluator(f.workspaceId);
    await evaluator(f.workspaceId);
    const rows = await penalty(f.workspaceId, f.assignmentId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      staff_user_id: f.f.trainerA.userId,
      points: '-0.50',
      source_key: f.assignmentId,
      reason_code: 'checkin_delay',
    });
    const [month] = await db`
      select app_private.p7_month_for_trigger(${source!.due_at}::timestamptz)::text as month`;
    expect(rows[0]!.original_month).toBe(month!.month);
    expect(rows[0]!.effective_month).toBe(month!.month);
    const [audit] = await db`
      select action,target_table,details from public.audit_events where target_id=${rows[0]!.id}::uuid`;
    expect(audit).toEqual({
      action: 'workforce.checkin_delay_penalty_recorded',
      target_table: 'p7_adjustment_entries',
      details: { reference: f.assignmentId },
    });
    await expect(
      db`update public.p7_adjustment_entries set points=-1.00 where id=${rows[0]!.id}::uuid`,
    ).rejects.toThrow('p7_ledger_immutable');
    await expect(
      db`delete from public.p7_adjustment_entries where id=${rows[0]!.id}::uuid`,
    ).rejects.toThrow('p7_ledger_immutable');
  });

  it('does not penalize an exact 24-hour follow-up or client lateness without submission', async () => {
    const exact = await checkinFixture({ ageHours: 24, exactFollowup: true });
    const noSubmission = await checkinFixture({ submitted: false });
    await evaluator(exact.f.wsB.id);
    await evaluator(exact.workspaceId);
    await evaluator(noSubmission.workspaceId);
    expect(await penalty(exact.workspaceId, exact.assignmentId)).toHaveLength(
      0,
    );
    expect(
      await penalty(noSubmission.workspaceId, noSubmission.assignmentId),
    ).toHaveLength(0);
  });

  it('converges a late confirmation and the evaluator on one occurrence', async () => {
    const f = await checkinFixture();
    const confirmed = await f.f.trainerA.client.rpc(
      'confirm_trainer_checkin_followup',
      {
        p_workspace_id: f.workspaceId,
        p_assignment_id: f.assignmentId,
      },
    );
    expect(confirmed.error).toBeNull();
    await evaluator(f.workspaceId);
    const rows = await penalty(f.workspaceId, f.assignmentId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      staff_user_id: f.f.trainerA.userId,
      points: '-0.50',
      source_key: f.assignmentId,
      reason_code: 'checkin_delay',
    });
    const [history] = await db`
      select array_agg(status order by occurred_at,status) as statuses
      from app_private.workforce_checkin_transitions
      where workspace_id=${f.workspaceId} and assignment_id=${f.assignmentId}`;
    expect(history!.statuses).toEqual(['Pending', 'Late', 'Followed Up']);
  });

  it('serializes concurrent catch-up calls and rejects an authenticated Trainer operator call', async () => {
    const f = await checkinFixture();
    const [confirmed] = await Promise.all([
      f.f.trainerA.client.rpc('confirm_trainer_checkin_followup', {
        p_workspace_id: f.workspaceId,
        p_assignment_id: f.assignmentId,
      }),
      evaluator(f.workspaceId),
    ]);
    expect(confirmed.error).toBeNull();
    expect(await penalty(f.workspaceId, f.assignmentId)).toHaveLength(1);
    await expect(
      evaluator(f.workspaceId, 'authenticated', f.f.trainerA.userId),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('routes a catch-up penalty from a finalized month into the current open month', async () => {
    const f = await checkinFixture({ ageDays: 40 });
    const [periods] = await db`
      select app_private.p7_month_for_trigger(s.submitted_at + interval '24 hours')::text as original_month,
        app_private.p7_month_for_trigger(clock_timestamp())::text as open_month
      from app_private.form_submissions s
      where s.workspace_id=${f.workspaceId} and s.assignment_id=${f.assignmentId}`;
    const finalized = await f.f.po.client.rpc('p7_finalize_month', {
      p_workspace_id: f.workspaceId,
      p_month: periods!.original_month,
    });
    expect(finalized.error).toBeNull();
    expect(finalized.data).toMatchObject({ status: 'finalized' });
    await evaluator(f.workspaceId);
    expect(await penalty(f.workspaceId, f.assignmentId)).toMatchObject([
      {
        points: '-0.50',
        effective_month: periods!.open_month,
        original_month: periods!.original_month,
      },
    ]);
  });

  describe('the schedule', () => {
    /** What pg_cron runs, on its own connection: the procedure commits after each workspace. */
    const run = async () => {
      const c = sql();
      try {
        await c`call app_private.p7_checkin_delay_run()`;
      } finally {
        await c.end();
      }
    };
    const outcome = async (f: { workspaceId: string; assignmentId: string }) =>
      (
        await db`select outcome, entry_id, attempts from app_private.p7_checkin_evaluations
          where workspace_id=${f.workspaceId} and assignment_id=${f.assignmentId}`
      )[0];
    /** As if it had been installed `hours` ago. */
    const installed = (hours: number) =>
      db`update app_private.p7_checkin_evaluator set starts_at = now() - (${hours} * interval '1 hour')`;

    it('is installed once and charges an unanswered check-in once, however often it runs', async () => {
      const [job] =
        await db`select count(*)::int as n, min(schedule) as at, min(command) as does from cron.job where jobname='lifter-p7-overdue-checkins'`;
      expect(job).toEqual({
        n: 1,
        at: '*/10 * * * *',
        does: 'call app_private.p7_checkin_delay_run();',
      });
      await installed(4);
      const f = await checkinFixture({ ageHours: 26 });
      await run();
      await Promise.all([run(), run(), run()]);
      await run();
      const rows = await penalty(f.workspaceId, f.assignmentId);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        points: '-0.50',
        staff_user_id: f.f.trainerA.userId,
      });
      expect(await outcome(f)).toMatchObject({
        outcome: 'deducted',
        entry_id: rows[0]!.id,
        attempts: 1,
      });
      const [state] =
        await db`select last_run_at > now() - interval '1 minute' as fresh, last_result->>'failing' as failing from app_private.p7_checkin_evaluator`;
      expect(state).toEqual({ fresh: true, failing: '0' });
      const [locks] =
        await db`select count(*)::int as n from pg_locks where locktype='advisory' and granted and pid <> pg_backend_pid()
        and (classid::bigint << 32 | objid::bigint) = hashtextextended('p7-checkin-delay-run',0)`;
      expect(locks!.n).toBe(0);
    });

    it('never charges what was already overdue when it was installed', async () => {
      await installed(1);
      const old = await checkinFixture({ ageHours: 26 });
      const older = await checkinFixture({ ageDays: 40 });
      await run();
      for (const f of [old, older]) {
        expect(await penalty(f.workspaceId, f.assignmentId)).toHaveLength(0);
        expect(await outcome(f)).toBeUndefined();
      }
      // Closing that old month does not bring it back either.
      const [m] =
        await db`select (app_private.p7_month_for_trigger(now()) - interval '1 month')::date::text as month`;
      const closed = await older.f.po.client.rpc('p7_finalize_month', {
        p_workspace_id: older.workspaceId,
        p_month: m!.month,
      });
      expect(closed.data).toMatchObject({ status: 'finalized' });
      expect(closed.data).not.toHaveProperty('unsettled');
      expect(await penalty(older.workspaceId, older.assignmentId)).toHaveLength(
        0,
      );
    });

    it('leaves alone what was answered in time and says so when nobody was responsible', async () => {
      await installed(4);
      const fine = await checkinFixture({ ageHours: 26, exactFollowup: true });
      const nobody = await checkinFixture({ ageHours: 26 });
      // U5: unassigned gap at submission time has no responsible coach and no deadline (0 deductions).
      await db`update public.client_trainer_assignments set ended_at = assigned_at + interval '1 minute', ended_by=${nobody.f.po.userId}
        where workspace_id=${nobody.workspaceId} and client_id=${nobody.clientId}`;
      await db`update app_private.responsibility_windows set responsible_trainer_id = null, deadline_at = null, start_reason = 'unassigned_gap'
        where workspace_id=${nobody.workspaceId} and task_kind='checkin' and task_id=${nobody.assignmentId}`;
      await run();
      expect(await penalty(fine.workspaceId, fine.assignmentId)).toHaveLength(
        0,
      );
      expect(await outcome(fine)).toBeUndefined();
      expect(
        await penalty(nobody.workspaceId, nobody.assignmentId),
      ).toHaveLength(0);
    });

    it('writes down a failure, charges the others, and succeeds on a later try', async () => {
      await installed(4);
      const bad = await checkinFixture({ ageHours: 27 });
      const good = await checkinFixture({ ageHours: 26 });
      await db`create or replace function pg_temp.nothing() returns int language sql as 'select 1'`;
      await db.unsafe(`create function public.zz_test_refuse() returns trigger language plpgsql as $$ begin
        if new.source_key = '${bad.assignmentId}' then raise exception 'synthetic_failure'; end if; return new; end $$;
        create trigger zz_test_refuse before insert on public.p7_adjustment_entries for each row execute function public.zz_test_refuse();`);
      try {
        await run();
        expect(await penalty(bad.workspaceId, bad.assignmentId)).toHaveLength(
          0,
        );
        expect(await outcome(bad)).toMatchObject({
          outcome: 'failed',
          attempts: 1,
        });
        expect(await penalty(good.workspaceId, good.assignmentId)).toHaveLength(
          1,
        );
      } finally {
        await db.unsafe(
          'drop trigger zz_test_refuse on public.p7_adjustment_entries; drop function public.zz_test_refuse();',
        );
      }
      await run();
      expect(await outcome(bad)).toMatchObject({
        outcome: 'failed',
        attempts: 1,
      }); // waits an hour before trying again
      await db`update app_private.p7_checkin_evaluations set evaluated_at = now() - interval '61 minutes' where assignment_id=${bad.assignmentId}`;
      await run();
      expect(await outcome(bad)).toMatchObject({
        outcome: 'deducted',
        attempts: 2,
      });
      expect(await penalty(bad.workspaceId, bad.assignmentId)).toHaveLength(1);
    });

    it('and a coach answering late at the same moment make one deduction', async () => {
      await installed(4);
      const f = await checkinFixture({ ageHours: 26 });
      const [confirmed] = await Promise.all([
        f.f.trainerA.client.rpc('confirm_trainer_checkin_followup', {
          p_workspace_id: f.workspaceId,
          p_assignment_id: f.assignmentId,
        }),
        run(),
      ]);
      expect(confirmed.error).toBeNull();
      await run();
      expect(await penalty(f.workspaceId, f.assignmentId)).toHaveLength(1);
      expect(await outcome(f)).toMatchObject({
        entry_id: (await penalty(f.workspaceId, f.assignmentId))[0]!.id,
      });
    });
  });
});
