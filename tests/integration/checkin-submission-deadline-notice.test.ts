import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { JSONValue, TransactionSql } from 'postgres';
import { clientContext, graph, probe } from './registration-approval-fixture';
import { checked, issue } from './registration-links-fixture';

type Tx = TransactionSql;

const checkinDefinition = {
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

describe('F23 client check-in submission deadline notice', () => {
  async function asUser<T>(
    tx: Tx,
    userId: string,
    run: (sp: Tx) => Promise<T>,
  ) {
    return (await tx.savepoint(async (sp) => {
      await sp`select set_config('request.jwt.claims',${JSON.stringify({ sub: userId, role: 'authenticated' })},true)`;
      await sp`set local role authenticated`;
      const result = await run(sp as Tx);
      await sp`reset role`;
      return result;
    })) as T;
  }

  it('notifies only the client with an open check-in at its deadline, once', async () => {
    const f = await clientContext();
    const otherLink = checked(await issue(f)) as string;
    await probe(async (tx) => {
      const ws = f.wsA.id;
      const open = await graph(tx, f);
      const submitted = await graph(tx, f, { linkId: otherLink });
      const [clock] = await tx`
        select (clock_timestamp() at time zone 'Africa/Cairo')::date::text as today`;
      const today = clock!.today as string;
      await tx`select set_config('request.jwt.claims','{}',true)`;
      for (const subscription of [open.subscription, submitted.subscription]) {
        await tx`insert into public.subscription_activations(
          workspace_id,subscription_id,activated_at,delivery_event_id,activation_source)
          values(${ws},${subscription},
            ((${today}::date - 7)::timestamp + interval '9 hours') at time zone 'Africa/Cairo',
            ${randomUUID()},'po_override')`;
      }

      const terms = `f23-deadline-${randomUUID()}`;
      await tx`insert into app_private.terms_policy_versions(version,policy_kind,status)
        values(${terms},'terms','published')`;
      const formId = randomUUID();
      await tx`insert into public.forms(id,workspace_id,name)
        values(${formId},${ws},'F23 deadline check-in')`;
      await tx`insert into public.form_versions(
        workspace_id,form_id,version_number,terms_policy_version,definition,status)
        values(${ws},${formId},1,${terms},${tx.json(checkinDefinition as JSONValue)},'published')`;
      const configured = await asUser(
        tx,
        f.trainerA.userId,
        (sp) =>
          sp`select public.configure_weekly_checkin_form(${ws},${formId},1) as r`,
      );
      expect(configured[0]!.r).toMatchObject({ status: 'configured' });
      await tx`select app_private.f23_weekly_checkin_run(${today}::date)`;

      const assignmentFor = async (clientId: string) => {
        const [assignment] = await tx`select id from public.form_assignments
          where workspace_id = ${ws} and client_id = ${clientId}
            and occurrence_key = ${'weekly_checkin:' + today}`;
        return assignment!.id as string;
      };
      const openAssignment = await assignmentFor(open.client);
      const submittedAssignment = await assignmentFor(submitted.client);
      const deadline = await tx`select client_deadline_at as t
        from public.form_assignments where workspace_id = ${ws} and id = ${openAssignment}`;
      const deadlineAt = deadline[0]!.t as Date;
      await tx`insert into public.form_answer_revisions(
        workspace_id,assignment_id,revision,answer_values)
        values(${ws},${submittedAssignment},1,${tx.json({ workoutAdherence: 6, dietAdherence: 7 })})`;
      await tx`insert into app_private.form_submissions(
        workspace_id,assignment_id,revision,submitted_at)
        values(${ws},${submittedAssignment},1,${deadlineAt})`;

      const run = async (instant: Date) =>
        (
          await tx`select app_private.f23_checkin_deadline_notices_run(
          ${instant.toISOString()}::timestamptz) as n`
        )[0]!.n as number;
      const notices = (clientId: string) => tx`
        select notice_kind, source_key from app_private.client_inbox_notices
        where workspace_id = ${ws} and client_id = ${clientId}
          and notice_kind = 'checkin_submission_deadline' order by created_at`;

      expect(await run(new Date(deadlineAt.getTime() - 1))).toBe(0);
      expect(await run(deadlineAt)).toBe(1);
      expect(await run(deadlineAt)).toBe(0);
      expect(await notices(open.client)).toEqual([
        {
          notice_kind: 'checkin_submission_deadline',
          source_key: openAssignment,
        },
      ]);
      expect(await notices(submitted.client)).toEqual([]);

      const [ownership] = await tx`
        select client_id from app_private.client_inbox_notices
        where workspace_id = ${ws} and notice_kind = 'checkin_submission_deadline'
          and source_key = ${openAssignment}`;
      expect(ownership!.client_id).toBe(open.client);
    });
  });

  it('keeps the producer owner-only and registers it in the hourly F23 job', async () => {
    const f = await clientContext();
    await probe(async (tx) => {
      for (const actor of [f.po.userId, f.trainerA.userId, f.trainerB.userId]) {
        await expect(
          asUser(
            tx,
            actor,
            (sp) => sp`select app_private.f23_checkin_deadline_notices_run()`,
          ),
        ).rejects.toMatchObject({ code: '42501' });
      }
      const [cron] = await tx`
        select command from cron.job where jobname = 'lifter-f23-weekly-checkins'
          and command like '%f23_checkin_deadline_notices_run%' limit 1`;
      // Scheduler activation is intentionally gated in local environments. The
      // activation function itself contains the new producer call.
      const [activation] = await tx`
        select pg_catalog.pg_get_functiondef(
          'app_private.f23_weekly_checkin_schedule_activate()'::regprocedure) as body`;
      expect((cron?.command ?? activation!.body) as string).toContain(
        'f23_checkin_deadline_notices_run',
      );
    });
  });
});
