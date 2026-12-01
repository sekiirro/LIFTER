import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import type { JSONValue, TransactionSql } from 'postgres';
import { sql } from './harness';
import { clientContext, graph } from './registration-approval-fixture';
import { issue } from './registration-links-fixture';

const db = sql();
afterAll(() => db.end());

type Tx = TransactionSql;
type Actor = { userId: string; role?: string };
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

async function asUser<T>(tx: Tx, actor: Actor, run: (sp: Tx) => Promise<T>) {
  return (await tx.savepoint(async (sp) => {
    await sp`select set_config('request.jwt.claims',${JSON.stringify({ sub: actor.userId, role: actor.role ?? 'authenticated' })},true)`;
    if (actor.role === 'anon') await sp`set local role anon`;
    else await sp`set local role authenticated`;
    try {
      return await run(sp as Tx);
    } finally {
      await sp`reset role`;
    }
  })) as T;
}

async function denied(tx: Tx, actor: Actor, run: (sp: Tx) => Promise<unknown>) {
  await expect(asUser(tx, actor, run)).rejects.toMatchObject({ code: '42501' });
}

describe('T036 rollback-scoped fixture group', () => {
  // Fixture consumers run in rollback-scoped transactions and throw a rollback sentinel.
  async function lateFollowups(
    tx: Tx,
    f: Awaited<ReturnType<typeof clientContext>>,
  ) {
    const links = [f.link];
    for (let index = 0; index < 3; index++) {
      const issued = await issue(f);
      if (issued.error) throw new Error(issued.error.message);
      links.push(issued.data as string);
    }
    const clients = [];
    for (const linkId of links) clients.push(await graph(tx, f, { linkId }));
    const [todayRow] = await tx`
    select (clock_timestamp() at time zone 'Africa/Cairo')::date::text as today
  `;
    const today = todayRow!.today as string;
    for (const ids of clients) {
      await tx`insert into public.subscription_activations(
      workspace_id,subscription_id,activated_at,delivery_event_id,activation_source
    ) values(
      ${f.wsA.id},${ids.subscription},
      ((${today}::date - 7)::timestamp + interval '9 hours') at time zone 'Africa/Cairo',
      ${randomUUID()},'po_override'
    )`;
    }

    const terms = `p7-dispute-${randomUUID()}`;
    const formId = randomUUID();
    // Caller runs this fixture inside a transaction that throws a rollback sentinel.
    await tx`insert into app_private.terms_policy_versions(version,policy_kind,status)
    values(${terms},'terms','published')`;
    await tx`insert into public.forms(id,workspace_id,name)
    values(${formId},${f.wsA.id},'P7 synthetic check-in dispute')`;
    await tx`insert into public.form_versions(
    workspace_id,form_id,version_number,terms_policy_version,definition,status
  ) values(${f.wsA.id},${formId},1,${terms},${tx.json(definition as JSONValue)},'published')`;
    await asUser(
      tx,
      { userId: f.trainerA.userId },
      (sp) =>
        sp`select public.configure_weekly_checkin_form(${f.wsA.id},${formId},1)`,
    );
    await tx`select app_private.f23_weekly_checkin_run(${today}::date)`;

    const result: Array<{
      assignmentId: string;
      clientId: string;
      clientUserId: string;
    }> = [];
    for (const [index, ids] of clients.entries()) {
      const [assignment] = await tx`
      select id from public.form_assignments
      where workspace_id=${f.wsA.id} and client_id=${ids.client}
        and form_id=${formId} and occurrence_key=${'weekly_checkin:' + today}
    `;
      expect(assignment).toBeDefined();
      const assignmentId = assignment!.id as string;
      await tx`insert into public.form_answer_revisions(workspace_id,assignment_id,revision,answer_values)
      values(${f.wsA.id},${assignmentId},1,${tx.json({} as JSONValue)})`;
      const [submission] = await tx`
      insert into app_private.form_submissions(workspace_id,assignment_id,revision,submitted_at)
      values(${f.wsA.id},${assignmentId},1,clock_timestamp()-interval '26 hours')
      returning submitted_at
    `;
      await tx`insert into public.client_trainer_assignments(
      workspace_id,client_id,trainer_user_id,assigned_by,assigned_at,workspace_membership_id
    ) select ${f.wsA.id},${ids.client},${f.trainerA.userId},${f.po.userId},
      ${submission!.submitted_at} - interval '1 hour',m.id
      from public.workspace_memberships m
      where m.workspace_id=${f.wsA.id} and m.user_id=${f.trainerA.userId}`;
      await tx`set local session_replication_role = replica`;
      await tx`insert into app_private.workforce_checkin_transitions(
      workspace_id,assignment_id,status,occurred_at
    ) values(
      ${f.wsA.id},${assignmentId},'Late',${submission!.submitted_at} + interval '24 hours'
    )`;
      if (index < 3) {
        await tx`insert into public.p7_adjustment_entries(
        workspace_id,staff_user_id,points,effective_month,source_key,source_hash,reason_code
      ) values(
        ${f.wsA.id},${f.trainerA.userId},-0.50,
        date_trunc('month',clock_timestamp() at time zone 'Africa/Cairo')::date,
        ${assignmentId},${'a'.repeat(64)},'checkin_delay'
      )`;
      }
      await tx`set local session_replication_role = origin`;
      const [client] = await tx`select auth_user_id from public.clients
      where workspace_id=${f.wsA.id} and id=${ids.client}`;
      result.push({
        assignmentId,
        clientId: ids.client,
        clientUserId: client!.auth_user_id as string,
      });
    }
    return { today, followups: result };
  }

  async function openDispute(
    tx: Tx,
    actorId: string,
    workspaceId: string,
    assignmentId: string,
    key: string,
  ) {
    const [row] = await asUser(
      tx,
      { userId: actorId },
      (sp) =>
        sp`select public.open_workforce_checkin_dispute(
      ${workspaceId},${assignmentId},'follow_up_not_recorded',${key}::uuid
    ) as result`,
    );
    return row!.result as {
      status: string;
      dispute_id?: string;
      replayed?: boolean;
    };
  }

  async function resolveDispute(
    tx: Tx,
    actorId: string,
    workspaceId: string,
    disputeId: string,
    outcome: string,
    amount: string | null,
    key: string,
  ) {
    const [row] = await asUser(
      tx,
      { userId: actorId },
      (sp) =>
        sp`select public.resolve_workforce_checkin_dispute(
      ${workspaceId},${disputeId},${outcome},${amount},${key}::uuid
    ) as result`,
    );
    return row!.result as {
      status: string;
      dispute_id?: string;
      ledger_entry_id?: string;
      replayed?: boolean;
    };
  }

  describe('P7 T036 PO follow-up disputes', () => {
    it('keeps opening/resolution PO-only and applies the three S74-PO-1/S74-PO-4 ledger outcomes exactly once', async () => {
      const f = await clientContext();
      const rollback = new Error('rollback T036 dispute fixtures');
      try {
        await db.begin(async (tx) => {
          const { followups } = await lateFollowups(tx, f);
          const valid = followups[0]!;
          const missingPenalty = followups[3]!;
          const keys = [randomUUID(), randomUUID(), randomUUID()];
          const opened = [];
          for (let index = 0; index < 3; index++) {
            const item = followups[index]!;
            opened.push(
              await openDispute(
                tx,
                f.po.userId,
                f.wsA.id,
                item.assignmentId,
                keys[index]!,
              ),
            );
          }
          expect(opened.map((item) => item.status)).toEqual(['ok', 'ok', 'ok']);
          const validId = opened[0]!.dispute_id!;
          const falseId = opened[1]!.dispute_id!;
          const additionalId = opened[2]!.dispute_id!;

          const [reportRow] = await asUser(
            tx,
            { userId: f.po.userId },
            (sp) =>
              sp`select public.p7_workforce_report(
                ${f.wsA.id},
                date_trunc('month',clock_timestamp() at time zone 'Africa/Cairo')::date
              ) as result`,
          );
          const reportLedger = (
            reportRow!.result as {
              ledger: Array<Record<string, unknown>>;
            }
          ).ledger;
          expect(
            reportLedger.find(
              (entry) => entry.dispute_assignment_id === valid!.assignmentId,
            ),
          ).toMatchObject({
            points: '-0.50',
            reason_code: 'checkin_delay',
            is_disputed: true,
          });

          const replay = await openDispute(
            tx,
            f.po.userId,
            f.wsA.id,
            valid!.assignmentId,
            keys[0]!,
          );
          expect(replay).toMatchObject({
            status: 'ok',
            dispute_id: validId,
            replayed: true,
          });
          const duplicate = await openDispute(
            tx,
            f.po.userId,
            f.wsA.id,
            valid!.assignmentId,
            randomUUID(),
          );
          expect(duplicate.status).toBe('duplicate');
          const [openedCount] = await tx`
          select count(*)::int as count from app_private.workforce_checkin_disputes
          where workspace_id=${f.wsA.id} and assignment_id=${valid!.assignmentId}
        `;
          expect(openedCount!.count).toBe(1);

          const [validStatus] = await asUser(
            tx,
            { userId: f.trainerA.userId },
            (sp) =>
              sp`select followup_status from public.get_trainer_checkins(
            ${f.wsA.id},(clock_timestamp() at time zone 'Africa/Cairo')::date,
            (clock_timestamp() at time zone 'Africa/Cairo')::date,100,0
          ) where assignment_id=${valid!.assignmentId}`,
          );
          expect(validStatus!.followup_status).toBe('Disputed');

          const before = await tx`
          select source_key,points::text as points,reason_code,id
          from public.p7_adjustment_entries
          where workspace_id=${f.wsA.id} and source_key=any(${followups.map((item) => item.assignmentId).filter((id): id is string => Boolean(id))}::uuid[])
          order by source_key
        `;
          expect(before).toHaveLength(3);
          expect(before.every((entry) => entry.points === '-0.50')).toBe(true);

          // T036-01 C: without the posted -0.5, opening refuses with no writes.
          const [ledgerBeforeRefusal] = await tx`
          select count(*)::int as count from public.p7_adjustment_entries where workspace_id=${f.wsA.id}
        `;
          const refused = await openDispute(
            tx,
            f.po.userId,
            f.wsA.id,
            missingPenalty!.assignmentId,
            randomUUID(),
          );
          expect(refused.status).toBe('missing_checkin_penalty');
          const [ledgerAfterRefusal] = await tx`
          select count(*)::int as count from public.p7_adjustment_entries where workspace_id=${f.wsA.id}
        `;
          expect(ledgerAfterRefusal!.count).toBe(ledgerBeforeRefusal!.count);
          const [refusedState] = await tx`
          select count(*)::int as disputes from app_private.workforce_checkin_disputes
          where workspace_id=${f.wsA.id} and assignment_id=${missingPenalty!.assignmentId}
        `;
          expect(refusedState!.disputes).toBe(0);

          const deniedActors: Actor[] = [
            { userId: f.woA.userId },
            { userId: f.trainerA.userId },
            { userId: f.salesA.userId },
            { userId: f.trainerB.userId },
            { userId: valid!.clientUserId },
            { userId: randomUUID(), role: 'anon' },
          ];
          for (const actor of deniedActors) {
            await denied(
              tx,
              actor,
              (sp) =>
                sp`select public.open_workforce_checkin_dispute(
              ${f.wsA.id},${valid!.assignmentId},'follow_up_not_recorded',${randomUUID()}::uuid
            )`,
            );
            await denied(
              tx,
              actor,
              (sp) =>
                sp`select public.resolve_workforce_checkin_dispute(
              ${f.wsA.id},${validId},'valid',null,${randomUUID()}::uuid
            )`,
            );
            await denied(
              tx,
              actor,
              (sp) =>
                sp`select public.open_workforce_checkin_dispute(
              ${f.wsA.id},${randomUUID()},'follow_up_not_recorded',${randomUUID()}::uuid
            )`,
            );
          }

          const invalidAmounts = [
            '0.00',
            '-1.00',
            '1.2',
            '1.234',
            '100000000.00',
            '00000001.00',
          ];
          for (const amount of invalidAmounts) {
            const invalid = await resolveDispute(
              tx,
              f.po.userId,
              f.wsA.id,
              additionalId,
              'additionalPenalty',
              amount,
              randomUUID(),
            );
            expect(invalid.status).toBe('invalid_input');
          }
          const missingAmount = await resolveDispute(
            tx,
            f.po.userId,
            f.wsA.id,
            additionalId,
            'additionalPenalty',
            null,
            randomUUID(),
          );
          expect(missingAmount.status).toBe('invalid_input');
          const missingOutcome = await resolveDispute(
            tx,
            f.po.userId,
            f.wsA.id,
            additionalId,
            '',
            null,
            randomUUID(),
          );
          expect(missingOutcome.status).toBe('invalid_input');

          const validKey = randomUUID();
          const [positiveBefore] = await tx`
          select count(*)::int as count from public.p7_adjustment_entries
          where workspace_id=${f.wsA.id} and staff_user_id=${f.trainerA.userId} and points=0.50
        `;
          const resolvedValid = await resolveDispute(
            tx,
            f.po.userId,
            f.wsA.id,
            validId,
            'valid',
            null,
            validKey,
          );
          expect(resolvedValid).toMatchObject({
            status: 'ok',
            replayed: false,
          });
          const [resolvedDisplay] = await asUser(
            tx,
            { userId: f.trainerA.userId },
            (sp) =>
              sp`select followup_status,followup_history from public.get_trainer_checkins(
            ${f.wsA.id},(clock_timestamp() at time zone 'Africa/Cairo')::date,
            (clock_timestamp() at time zone 'Africa/Cairo')::date,100,0
          ) where assignment_id=${valid!.assignmentId}`,
          );
          expect(resolvedDisplay!.followup_status).toBe('Late');
          expect(resolvedDisplay!.followup_history).toEqual(
            expect.arrayContaining([
              expect.objectContaining({ status: 'Disputed' }),
              expect.objectContaining({ status: 'Resolved: valid' }),
            ]),
          );
          const validReplay = await resolveDispute(
            tx,
            f.po.userId,
            f.wsA.id,
            validId,
            'valid',
            null,
            validKey,
          );
          expect(validReplay).toEqual({ ...resolvedValid, replayed: true });
          const [positiveAfterReplay] = await tx`
          select count(*)::int as count from public.p7_adjustment_entries
          where workspace_id=${f.wsA.id} and staff_user_id=${f.trainerA.userId} and points=0.50
        `;
          expect(positiveAfterReplay!.count).toBe(positiveBefore!.count + 1);
          const validConflict = await resolveDispute(
            tx,
            f.po.userId,
            f.wsA.id,
            validId,
            'falseFollowUp',
            null,
            validKey,
          );
          expect(validConflict.status).toBe('key_conflict');
          expect(
            (
              await resolveDispute(
                tx,
                f.po.userId,
                f.wsA.id,
                validId,
                'valid',
                null,
                randomUUID(),
              )
            ).status,
          ).toBe('already_resolved');
          const [positiveAfterRepeat] = await tx`
          select count(*)::int as count from public.p7_adjustment_entries
          where workspace_id=${f.wsA.id} and staff_user_id=${f.trainerA.userId} and points=0.50
        `;
          expect(positiveAfterRepeat!.count).toBe(positiveBefore!.count + 1);

          const mixedStateList = await asUser(
            tx,
            { userId: f.po.userId },
            (sp) => sp`
            select * from public.p7_list_followup_disputes(${f.wsA.id},50,null,null)
          `,
          );
          expect(mixedStateList).toHaveLength(3);
          expect(mixedStateList).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                dispute_id: validId,
                state: 'resolved',
                outcome: 'valid',
              }),
              expect.objectContaining({
                dispute_id: falseId,
                state: 'open',
                outcome: null,
                resolved_at: null,
              }),
              expect.objectContaining({
                dispute_id: additionalId,
                state: 'open',
                outcome: null,
                resolved_at: null,
              }),
            ]),
          );

          const falseResolved = await resolveDispute(
            tx,
            f.po.userId,
            f.wsA.id,
            falseId,
            'falseFollowUp',
            null,
            randomUUID(),
          );
          expect(falseResolved.status).toBe('ok');
          const additionalResolved = await resolveDispute(
            tx,
            f.po.userId,
            f.wsA.id,
            additionalId,
            'additionalPenalty',
            '125.40',
            randomUUID(),
          );
          expect(additionalResolved.status).toBe('ok');

          const list = (
            actorId: string,
            limit = 50,
            afterOpenedAt: string | null = null,
            afterId: string | null = null,
          ) =>
            asUser(
              tx,
              { userId: actorId },
              (sp) => sp`
              select * from public.p7_list_followup_disputes(
                ${f.wsA.id},${limit},${afterOpenedAt}::timestamptz,${afterId}::uuid
              )
            `,
            );
          const listed = await list(f.po.userId);
          expect(listed).toHaveLength(3);
          expect(listed).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                dispute_id: validId,
                assignment_id: valid!.assignmentId,
                workspace_id: f.wsA.id,
                responsible_trainer_id: f.trainerA.userId,
                reason_code: 'follow_up_not_recorded',
                state: 'resolved',
                outcome: 'valid',
                additional_amount: null,
                opened_by_user_id: f.po.userId,
                resolved_by_user_id: f.po.userId,
              }),
              expect.objectContaining({
                dispute_id: falseId,
                state: 'resolved',
                outcome: 'falseFollowUp',
                additional_amount: null,
                resolved_by_user_id: f.po.userId,
              }),
              expect.objectContaining({
                dispute_id: additionalId,
                state: 'resolved',
                outcome: 'additionalPenalty',
                additional_amount: '125.40',
                resolved_by_user_id: f.po.userId,
              }),
            ]),
          );
          const firstPage = await list(f.po.userId, 2);
          expect(firstPage).toHaveLength(2);
          const nextPage = await list(
            f.po.userId,
            2,
            firstPage[1]!.opened_at as string,
            firstPage[1]!.dispute_id as string,
          );
          expect(nextPage).toHaveLength(1);
          expect(nextPage[0]!.dispute_id).not.toBe(firstPage[0]!.dispute_id);
          await expect(list(f.po.userId, 101)).rejects.toMatchObject({
            code: '22023',
          });
          await expect(list(f.po.userId, 0)).rejects.toMatchObject({
            code: '22023',
          });
          await expect(
            list(f.po.userId, 50, '2026-01-01T00:00:00Z', null),
          ).rejects.toMatchObject({ code: '22023' });
          await denied(
            tx,
            { userId: randomUUID(), role: 'anon' },
            (sp) => sp`
            select * from public.p7_list_followup_disputes(${f.wsA.id},50,null,null)
          `,
          );
          for (const actor of [
            f.trainerA.userId,
            f.salesA.userId,
            f.woA.userId,
            valid!.clientUserId,
            f.trainerB.userId,
          ]) {
            await denied(
              tx,
              { userId: actor },
              (sp) => sp`
              select * from public.p7_list_followup_disputes(${f.wsA.id},50,null,null)
            `,
            );
          }
          await denied(
            tx,
            { userId: f.trainerA.userId },
            (sp) => sp`
            select * from public.p7_list_followup_disputes(${f.wsB.id},50,null,null)
          `,
          );

          const [entries] = await tx`
          select
            (select points::text from public.p7_adjustment_entries where id=${resolvedValid.ledger_entry_id!}::uuid) as valid_points,
            (select points::text from public.p7_adjustment_entries where id=${additionalResolved.ledger_entry_id!}::uuid) as additional_points,
            (select count(*)::int from public.p7_adjustment_entries where workspace_id=${f.wsA.id}
              and source_key=any(${followups.map((item) => item.assignmentId).filter((id): id is string => Boolean(id))}::uuid[])) as original_count,
            (select count(*)::int from public.p7_adjustment_entries where id=${falseResolved.ledger_entry_id ?? randomUUID()}::uuid) as false_entries
        `;
          expect(entries).toEqual({
            valid_points: '0.50',
            additional_points: '-125.40',
            original_count: 3,
            false_entries: 0,
          });
          const [originalsAfter] = await tx`
          select array_agg(points::text order by source_key) as points
          from public.p7_adjustment_entries
          where workspace_id=${f.wsA.id} and source_key=any(${followups.map((item) => item.assignmentId).filter((id): id is string => Boolean(id))}::uuid[])
        `;
          expect(originalsAfter!.points).toEqual(['-0.50', '-0.50', '-0.50']);

          const [resolutions] = await tx`
          select count(*)::int as count from app_private.workforce_checkin_dispute_resolutions
          where workspace_id=${f.wsA.id} and dispute_id=any(${opened.map((item) => item.dispute_id).filter((id): id is string => Boolean(id))}::uuid[])
        `;
          expect(resolutions!.count).toBe(3);
          throw rollback;
        });
      } catch (error) {
        if (error !== rollback) throw error;
      }
    });

    it('refuses reopening a resolved assignment dispute and keeps one valid reversal', async () => {
      const f = await clientContext();
      const rollback = new Error(
        'rollback T036 resolved-dispute reopen fixture',
      );
      try {
        await db.begin(async (tx) => {
          const { followups } = await lateFollowups(tx, f);
          const followup = followups[0]!;
          const opened = await openDispute(
            tx,
            f.po.userId,
            f.wsA.id,
            followup.assignmentId,
            randomUUID(),
          );
          expect(opened.status).toBe('ok');
          const resolved = await resolveDispute(
            tx,
            f.po.userId,
            f.wsA.id,
            opened.dispute_id!,
            'valid',
            null,
            randomUUID(),
          );
          expect(resolved.status).toBe('ok');

          const reopened = await openDispute(
            tx,
            f.po.userId,
            f.wsA.id,
            followup.assignmentId,
            randomUUID(),
          );
          expect(reopened.status).toBe('duplicate');
          const [state] = await tx`
            select
              (select count(*)::int from app_private.workforce_checkin_disputes
                where workspace_id=${f.wsA.id} and assignment_id=${followup.assignmentId}) as disputes,
              (select count(*)::int
                from app_private.workforce_checkin_dispute_resolutions r
                join app_private.workforce_checkin_disputes d
                  on d.workspace_id=r.workspace_id and d.id=r.dispute_id
                join public.p7_adjustment_entries e on e.id=r.ledger_entry_id
                where d.workspace_id=${f.wsA.id} and d.assignment_id=${followup.assignmentId}
                  and r.outcome='valid' and e.points=0.50) as valid_reversals
          `;
          expect(state).toEqual({ disputes: 1, valid_reversals: 1 });
          throw rollback;
        });
      } catch (error) {
        if (error !== rollback) throw error;
      }
    });

    it('rejects a second direct ledger reversal for the original penalty source', async () => {
      const f = await clientContext();
      const rollback = new Error(
        'rollback T036 direct duplicate reversal fixture',
      );
      try {
        await db.begin(async (tx) => {
          const { followups } = await lateFollowups(tx, f);
          const followup = followups[0]!;
          const opened = await openDispute(
            tx,
            f.po.userId,
            f.wsA.id,
            followup.assignmentId,
            randomUUID(),
          );
          expect(opened.status).toBe('ok');
          const resolved = await resolveDispute(
            tx,
            f.po.userId,
            f.wsA.id,
            opened.dispute_id!,
            'valid',
            null,
            randomUUID(),
          );
          expect(resolved.status).toBe('ok');
          const [penalty] = await tx`
            select id from public.p7_adjustment_entries
            where workspace_id=${f.wsA.id} and source_key=${followup.assignmentId}
              and reason_code='checkin_delay' and points=-0.50
          `;
          expect(penalty).toBeDefined();

          await expect(tx`
            insert into public.p7_adjustment_entries(
              workspace_id,staff_user_id,points,effective_month,source_key,source_hash,
              reason,actor_user_id,operation,idempotency_key,reversal_of_entry_id
            ) values (
              ${f.wsA.id},${f.trainerA.userId},0.50,date_trunc('month',clock_timestamp())::date,
              ${randomUUID()},${'b'.repeat(64)},'Follow-up dispute duplicate reversal test',
              ${f.po.userId},'add',${randomUUID()},${penalty!.id}
            )
          `).rejects.toMatchObject({ code: '23505' });
          throw rollback;
        });
      } catch (error) {
        if (error !== rollback) throw error;
      }
    });

    it('holds F26 client erasure while a dispute is open and for 30 days after resolution', async () => {
      const f = await clientContext();
      const rollback = new Error('rollback T036 retention fixture');
      try {
        await db.begin(async (tx) => {
          const { followups } = await lateFollowups(tx, f);
          const item = followups[0]!;
          const opened = await openDispute(
            tx,
            f.po.userId,
            f.wsA.id,
            item.assignmentId,
            randomUUID(),
          );
          expect(opened.status).toBe('ok');
          await tx`set local session_replication_role = replica`;
          await tx`update public.clients set deactivated_at=clock_timestamp()-interval '31 days',
          deactivation_reason='closure' where workspace_id=${f.wsA.id} and id=${item.clientId}`;
          await tx`set local session_replication_role = origin`;
          const [openHold] = await tx`
          select app_private.p7_retention_has_open_dispute(${f.wsA.id},${item.clientId}) as held
        `;
          expect(openHold!.held).toBe(true);
          const [candidate] = await tx`
          select count(*)::int as count from app_private.purge_retention_candidates(clock_timestamp())
          where client_id=${item.clientId}
        `;
          expect(candidate!.count).toBe(0);

          const resolved = await resolveDispute(
            tx,
            f.po.userId,
            f.wsA.id,
            opened.dispute_id!,
            'falseFollowUp',
            null,
            randomUUID(),
          );
          expect(resolved.status).toBe('ok');
          const [recentResolutionHold] = await tx`
          select app_private.p7_retention_has_open_dispute(${f.wsA.id},${item.clientId}) as held
        `;
          expect(recentResolutionHold!.held).toBe(true);

          await tx`set local session_replication_role = replica`;
          await tx`update app_private.workforce_checkin_dispute_resolutions
          set resolved_at=clock_timestamp()-interval '31 days'
          where dispute_id=${opened.dispute_id!}::uuid`;
          await tx`set local session_replication_role = origin`;
          const [expiredResolutionHold] = await tx`
          select app_private.p7_retention_has_open_dispute(${f.wsA.id},${item.clientId}) as held
        `;
          expect(expiredResolutionHold!.held).toBe(false);
          const [eligibleAfterGrace] = await tx`
          select count(*)::int as count from app_private.purge_retention_candidates(clock_timestamp())
          where client_id=${item.clientId}
        `;
          expect(eligibleAfterGrace!.count).toBeGreaterThan(0);
          throw rollback;
        });
      } catch (error) {
        if (error !== rollback) throw error;
      }
    });
  });
});
