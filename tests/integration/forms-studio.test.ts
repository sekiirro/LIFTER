import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import type { JSONValue, TransactionSql } from 'postgres';
import starter from '../../lib/forms/s14-starter-content.json';
import { withFormsPolicyF13Fixtures } from './forms-policy-fixtures';
import {
  request as approvalRequest,
  sql,
  sqlCall,
  type Context,
} from './registration-approval-operations-fixture';

const db = sql();
afterAll(() => db.end());

type Tx = TransactionSql;
type Json = Record<string, unknown>;

/** Runs as one signed-in person (null = a visitor), then gives the owner's role back. */
async function as<T>(
  tx: Tx,
  who: string | null,
  body: (sp: Tx) => Promise<T>,
): Promise<T> {
  return tx.savepoint(async (sp) => {
    await sp`select set_config('request.jwt.claims', ${JSON.stringify(who ? { sub: who, role: 'authenticated' } : { role: 'anon' })}, true)`;
    await sp.unsafe(`set local role ${who ? 'authenticated' : 'anon'}`);
    const result = await body(sp);
    await sp`reset role`;
    return result;
  }) as Promise<T>;
}
const refused = (work: Promise<unknown>, code: string) =>
  expect(work).rejects.toMatchObject({ code });
const notFound = { status: 'not_found' };

const question = (id: string, more: Json = {}) => ({
  id,
  sectionId: 's1',
  type: 'shortText',
  required: false,
  label: { ar: `سؤال ${id}`, en: `Question ${id}` },
  ...more,
});
const definitionOf = (...questions: Json[]) => ({
  sections: [{ id: 's1', title: { ar: 'عام', en: 'General' } }],
  questions: questions.length
    ? questions
    : [question('q1', { required: true })],
});

async function terms(tx: Tx) {
  const version = `forms-studio-${randomUUID()}`;
  await tx`insert into app_private.terms_policy_versions(version, policy_kind, status) values(${version}, 'terms', 'published')`;
  return version;
}
async function form(
  tx: Tx,
  workspaceId: string,
  policy: string,
  definition: Json = definitionOf(),
  status = 'published',
) {
  const id = randomUUID();
  await tx`insert into public.forms(id, workspace_id, name) values(${id}, ${workspaceId}, 'Studio form')`;
  await tx`insert into public.form_versions(workspace_id, form_id, version_number, terms_policy_version, definition, status)
    values(${workspaceId}, ${id}, 1, ${policy}, ${tx.json(definition as JSONValue)}, ${status})`;
  return id;
}
const today = async (tx: Tx, plus = 0) =>
  (
    await tx`select ((clock_timestamp() at time zone 'Africa/Cairo')::date + ${plus}::int)::text as day`
  )[0]!.day as string;

const sending = (
  tx: Tx,
  who: string | null,
  workspaceId: string,
  formId: string,
  trigger: string,
  timing: Json,
  options: { paused?: boolean; clients?: string[]; version?: number } = {},
) =>
  as(tx, who, async (sp) => {
    const [row] = await sp`select public.save_form_sending(
      ${workspaceId}, ${formId}, ${options.version ?? 1},
      ${options.clients ? 'specific_clients' : 'all_active_clients'}, ${options.clients ?? []}::uuid[],
      ${trigger}, ${sp.json(timing as JSONValue)}, ${options.paused ?? false}) as result`;
    return row!.result as Json;
  });
const call = (
  tx: Tx,
  who: string | null,
  name:
    | 'send_form_now'
    | 'restore_workspace_form'
    | 'copy_workspace_form'
    | 'retire_workspace_form',
  workspaceId: string,
  formId: string,
  request: string = randomUUID(),
) =>
  as(tx, who, async (sp) => {
    const [row] = await sp.unsafe(
      `select public.${name}($1, $2, $3) as result`,
      [workspaceId, formId, request],
    );
    return row!.result as Json | null;
  });
const daily = async (tx: Tx, day: string, workspaceId: string) =>
  (
    await tx`select app_private.f15_intake_delivery_run(${day}::date, ${workspaceId}::uuid) as sent`
  )[0]!.sent as number;
const sentTo = async (tx: Tx, formId: string) =>
  (
    await tx`select client_id from public.form_assignments where form_id = ${formId} order by created_at, id`
  ).map((row) => row.client_id as string);

const read = (tx: Tx, who: string | null, workspaceId: string) =>
  as(tx, who, async (sp) => {
    const [row] =
      await sp`select public.read_forms_studio(${workspaceId}) as result`;
    return row!.result as Json & {
      forms: (Json & { id: string; rule?: Json })[];
      clients: { id: string; status: string }[];
    };
  });
const replies = (
  tx: Tx,
  who: string | null,
  workspaceId: string,
  formId: string | null = null,
) =>
  as(tx, who, async (sp) => {
    const [row] =
      await sp`select public.read_form_replies(${workspaceId}, ${formId}) as result`;
    return row!.result as {
      status: string;
      replies: (Json & { id: string; state: string; answers: Json })[];
      versions: Json[];
    };
  });

/** One client answers one assignment the way the client portal does it. */
async function answer(
  tx: Tx,
  f: Context,
  clientId: string,
  assignmentId: string,
  values: Json,
) {
  const [client] =
    await tx`select auth_user_id from public.clients where id = ${clientId}`;
  await as(tx, client!.auth_user_id as string, async (sp) => {
    const [saved] =
      await sp`select public.save_form_draft(${f.wsA.id}, ${assignmentId}, 0, ${randomUUID()}, ${sp.json(values as JSONValue)}) as result`;
    expect(saved!.result).toMatchObject({ status: 'saved', revision: 1 });
    const [sent] =
      await sp`select public.submit_form_assignment(${f.wsA.id}, ${assignmentId}, 1, ${randomUUID()}) as result`;
    expect(sent!.result).toMatchObject({ status: 'submitted' });
  });
}

describe('who may use the studio', () => {
  it('opens the studio for its own team only, and refuses sales, other workspaces, clients and visitors', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const policy = await terms(tx);
      const mine = await form(tx, f.wsA.id, policy);
      const theirs = await form(tx, f.wsB.id, policy);
      const [client] =
        await tx`select auth_user_id from public.clients where id = ${scenarios.recurringActive.clientId}`;

      for (const who of [f.po, f.woA, f.trainerA]) {
        const studio = await read(tx, who.userId, f.wsA.id);
        expect(studio.status).toBe('ok');
        expect(studio.forms.map((each) => each.id)).toContain(mine);
        expect(studio.forms.map((each) => each.id)).not.toContain(theirs);
        expect(studio.clients.map((each) => each.id)).toContain(
          scenarios.recurringActive.clientId,
        );
      }
      const outsiders = [
        f.salesA.userId,
        f.trainerB.userId,
        client!.auth_user_id as string,
        randomUUID(),
      ];
      for (const who of outsiders) {
        expect(await read(tx, who, f.wsA.id)).toEqual(notFound);
        expect(await replies(tx, who, f.wsA.id)).toEqual(notFound);
        expect(
          await sending(tx, who, f.wsA.id, mine, 'manual', {
            client_deadline_days: 3,
          }),
        ).toEqual(notFound);
        expect(await call(tx, who, 'send_form_now', f.wsA.id, mine)).toEqual(
          notFound,
        );
        expect(
          await call(tx, who, 'restore_workspace_form', f.wsA.id, mine),
        ).toBeNull();
        await refused(
          as(
            tx,
            who,
            (sp) =>
              sp`select public.mark_form_replies_read(${f.wsA.id}, ${[randomUUID()]}::uuid[], true)`,
          ),
          '42501',
        );
      }
      // Naming your own workspace does not open another one's form.
      expect(
        await sending(tx, f.woA.userId, f.wsA.id, theirs, 'manual', {
          client_deadline_days: 3,
        }),
      ).not.toMatchObject({ status: 'configured' });
      expect(
        await call(tx, f.woA.userId, 'send_form_now', f.wsA.id, theirs),
      ).toEqual(notFound);
      expect(
        await call(
          tx,
          f.woA.userId,
          'restore_workspace_form',
          f.wsA.id,
          theirs,
        ),
      ).toEqual({ status: 'missing' });
      expect(
        (await replies(tx, f.woA.userId, f.wsA.id, theirs)).replies,
      ).toEqual([]);

      for (const statement of [
        `select public.read_forms_studio('${f.wsA.id}')`,
        `select public.read_form_replies('${f.wsA.id}', null)`,
        `select public.mark_form_replies_read('${f.wsA.id}', '{}', true)`,
        `select public.send_form_now('${f.wsA.id}', '${mine}', '${randomUUID()}')`,
        `select public.restore_workspace_form('${f.wsA.id}', '${mine}', '${randomUUID()}')`,
        `select public.use_form_for_new_clients('${f.wsA.id}', '${mine}', 1)`,
        `select public.save_form_sending('${f.wsA.id}', '${mine}', 1, 'all_active_clients', '{}', 'manual', '{}', false)`,
      ])
        await refused(
          as(tx, null, (sp) => sp.unsafe(statement)),
          '42501',
        );
      await refused(
        as(
          tx,
          f.woA.userId,
          (sp) => sp`select * from app_private.form_reply_reads`,
        ),
        '42501',
      );
    });
  });

  it('lets owners alone change the form new clients start with, and hands the place over once', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f) => {
      const policy = await terms(tx);
      const first = await form(tx, f.wsA.id, policy);
      const next = await form(tx, f.wsA.id, policy);
      const use = (who: string, formId: string, workspaceId = f.wsA.id) =>
        as(tx, who, async (sp) => {
          const [row] =
            await sp`select public.use_form_for_new_clients(${workspaceId}, ${formId}, 1) as result`;
          return row!.result as Json;
        });
      expect(await use(f.trainerA.userId, first)).toEqual({
        status: 'forbidden',
      });
      expect(await use(f.salesA.userId, first)).toEqual(notFound);
      expect(await use(f.woA.userId, first, f.wsB.id)).toEqual(notFound);

      expect(await use(f.woA.userId, first)).toMatchObject({
        status: 'configured',
      });
      expect(await use(f.woA.userId, next)).toMatchObject({
        status: 'configured',
        before: first,
      });
      const [chosen] =
        await tx`select form_id from public.workspace_default_onboarding_forms where workspace_id = ${f.wsA.id}`;
      expect(chosen!.form_id).toBe(next);
      const rules =
        await tx`select form_id, active from app_private.form_assignment_policies where form_id in (${first}, ${next}) and trigger_kind = 'onboarding'`;
      expect(
        Object.fromEntries(rules.map((rule) => [rule.form_id, rule.active])),
      ).toEqual({ [first]: false, [next]: true });
      // The first form keeps its fixed way of going out.
      expect(
        await sending(tx, f.woA.userId, f.wsA.id, next, 'manual', {
          client_deadline_days: 3,
        }),
      ).toEqual({ status: 'invalid' });
    });
  });
});

describe('approving a client', () => {
  it.each(['the first form', 'a form picked for them'])(
    'works when the rule of %s was switched off before',
    async (which) => {
      await withFormsPolicyF13Fixtures(
        async (tx, f, scenarios) => {
          const policy = await terms(tx);
          const [first, next] = [
            await form(tx, f.wsA.id, policy),
            await form(tx, f.wsA.id, policy),
          ];
          const use = (formId: string) =>
            as(
              tx,
              f.woA.userId,
              (sp) =>
                sp`select public.use_form_for_new_clients(${f.wsA.id}, ${formId}, 1)`,
            );
          await use(first);
          const candidate = scenarios.pendingCandidate!;
          if (which === 'the first form')
            await tx`update app_private.form_assignment_policies set active = false where form_id = ${first}`;
          else {
            // Picked by hand, and then another form took the first place, which switches the old one's rule off.
            await tx`insert into app_private.form_assignment_selections(workspace_id, client_id, form_id, version_number, terms_policy_version, selected_by)
              values(${f.wsA.id}, ${candidate.id}, ${first}, 1, ${policy}, ${f.woA.userId})`;
            await use(next);
          }
          const approved = await sqlCall(
            tx,
            f.po.userId,
            'approve',
            approvalRequest(f, candidate),
          );
          expect(approved.status).toBe('ok');
          const got =
            await tx`select form_id, occurrence_key from public.form_assignments where client_id = ${candidate.id}`;
          expect(got).toEqual([
            { form_id: first, occurrence_key: `initial:${candidate.id}` },
          ]);
          // A switched-off rule still sends nothing by itself.
          await refused(
            tx.savepoint(
              (
                sp,
              ) => sp`insert into app_private.form_assignment_occurrences(workspace_id, policy_id, occurrence_key, snapshot_at, audience_client_ids, version_number, trigger_kind, created_by)
                select workspace_id, id, ${`renewal:${randomUUID()}`}, now(), '{}', 1, 'renewal', ${f.po.userId} from app_private.form_assignment_policies where form_id = ${first}`,
            ),
            '42501',
          );
        },
        { pendingCandidate: true },
      );
    },
  );
});

describe('ways of sending', () => {
  it('sends once on the chosen day, never before, never twice, never a week late', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const policy = await terms(tx);
      const active = scenarios.recurringActive.clientId;
      const day = await today(tx, 2);
      const once = (formId: string, sendOn: unknown) =>
        sending(
          tx,
          f.trainerA.userId,
          f.wsA.id,
          formId,
          'once',
          { client_deadline_days: 3, send_on: sendOn },
          { clients: [active, scenarios.futureSubscription.clientId] },
        );
      const on = await form(tx, f.wsA.id, policy);
      for (const wrong of ['2026-02-31', 'tomorrow', '', null, 7])
        expect(await once(on, wrong)).toEqual(notFound);
      expect(await once(on, day)).toMatchObject({ status: 'configured' });
      await daily(tx, await today(tx, 1), f.wsA.id);
      expect(await sentTo(tx, on)).toEqual([]);
      await daily(tx, day, f.wsA.id);
      // Only the person whose plan runs that day.
      expect(await sentTo(tx, on)).toContain(active);
      const count = (await sentTo(tx, on)).length;
      for (const later of [2, 3, 5])
        await daily(tx, await today(tx, later), f.wsA.id);
      expect(await sentTo(tx, on)).toHaveLength(count);

      const late = await form(tx, f.wsA.id, policy);
      expect(await once(late, day)).toMatchObject({ status: 'configured' });
      await daily(tx, await today(tx, 6), f.wsA.id);
      expect(await sentTo(tx, late)).toEqual([]);

      // A sending day belongs to this way of sending alone.
      expect(
        await sending(tx, f.trainerA.userId, f.wsA.id, late, 'recurring', {
          client_deadline_days: 3,
          recurrence_interval_days: 7,
          recurrence_starts_on: day,
          send_on: day,
        }),
      ).toEqual(notFound);
    });
  });

  it('holds a paused form, and does not make up for the held days', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const formId = await form(tx, f.wsA.id, await terms(tx));
      const clients = [scenarios.recurringActive.clientId];
      const timing = {
        client_deadline_days: 3,
        recurrence_interval_days: 7,
        recurrence_starts_on: await today(tx),
      };
      const save = (paused: boolean) =>
        sending(tx, f.woA.userId, f.wsA.id, formId, 'recurring', timing, {
          paused,
          clients,
        });
      const rule = async () =>
        (
          await tx`select active, paused_at is not null as paused from app_private.form_assignment_policies where form_id = ${formId}`
        )[0];
      expect(await save(true)).toMatchObject({ status: 'configured' });
      expect(await rule()).toEqual({ active: false, paused: true });
      await daily(tx, await today(tx), f.wsA.id);
      expect(await sentTo(tx, formId)).toEqual([]);
      const studio = await read(tx, f.woA.userId, f.wsA.id);
      expect(
        studio.forms.find((each) => each.id === formId)?.rule,
      ).toMatchObject({ paused: true, trigger: 'recurring' });

      expect(await save(false)).toMatchObject({ status: 'configured' });
      expect(await rule()).toEqual({ active: true, paused: false });
      const log =
        await tx`select action from public.audit_events where target_id = ${formId} and action like 'form.sending_%' order by occurred_at, action`;
      expect(log.map((row) => row.action)).toEqual([
        'form.sending_paused',
        'form.sending_resumed',
      ]);
      // The table itself refuses "paused and on".
      await refused(
        tx.savepoint(
          (sp) =>
            sp`update app_private.form_assignment_policies set paused_at = now() where form_id = ${formId}`,
        ),
        '23514',
      );
    });
  });

  it('sends now to people with a running plan, and never a second open copy', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const formId = await form(tx, f.wsA.id, await terms(tx));
      const active = scenarios.recurringActive.clientId;
      const clients = [active, scenarios.expiredSubscription.clientId];
      expect(
        await call(tx, f.trainerA.userId, 'send_form_now', f.wsA.id, formId),
      ).toEqual(notFound);
      expect(
        await sending(
          tx,
          f.trainerA.userId,
          f.wsA.id,
          formId,
          'manual',
          { client_deadline_days: 5 },
          { clients },
        ),
      ).toMatchObject({ status: 'configured' });
      const request = randomUUID();
      const send = (key?: string) =>
        call(tx, f.trainerA.userId, 'send_form_now', f.wsA.id, formId, key);
      expect(await send(request)).toEqual({
        status: 'sent',
        count: 1,
        open: 0,
      });
      expect(await send(request)).toEqual({
        status: 'sent',
        count: 1,
        open: 0,
      });
      expect(await send()).toEqual({ status: 'sent', count: 0, open: 1 });
      expect(await sentTo(tx, formId)).toEqual([active]);
      const [sent] =
        await tx`select id from public.form_assignments where form_id = ${formId}`;
      await answer(tx, f, active, sent!.id as string, { q1: 'Stronger' });
      expect(await send()).toEqual({ status: 'sent', count: 1, open: 0 });
      expect(await sentTo(tx, formId)).toEqual([active, active]);
    });
  });

  it('turns a removed weekly check-in back on, and sends nothing while it is off', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const policy = await terms(tx);
      const [held] =
        await tx`select form_id from app_private.form_assignment_policies where workspace_id = ${f.wsA.id} and trigger_kind = 'weekly_checkin'`;
      expect(held).toBeUndefined();
      const weekly = await form(
        tx,
        f.wsA.id,
        policy,
        definitionOf(
          ...['workoutAdherence', 'dietAdherence'].map((id) =>
            question(id, {
              type: 'slider',
              validation: { min: 0, max: 10, step: 1 },
            }),
          ),
        ),
      );
      const choose = () =>
        as(tx, f.woA.userId, async (sp) => {
          const [row] =
            await sp`select public.configure_weekly_checkin_form(${f.wsA.id}, ${weekly}, 1) as result`;
          return (row!.result as Json).status;
        });
      expect(await choose()).toBe('configured');
      const [due] =
        await tx`select app_private.f23_client_checkin_anchor(${f.wsA.id}, ${scenarios.recurringActive.clientId})::text as day`;
      expect(due!.day).toBeTruthy();
      const dueDay = (
        await tx`select d.day::date::text as day from generate_series(${await today(tx)}::date, ${await today(tx, 8)}::date, interval '1 day') d(day)
          where app_private.f23_checkin_due_index(${f.wsA.id}, ${scenarios.recurringActive.clientId}, d.day::date) is not null order by 1 limit 1`
      )[0]!.day as string;

      await tx`update app_private.form_assignment_policies set active = false where form_id = ${weekly}`;
      await tx`select app_private.f23_weekly_checkin_run(${dueDay}::date)`;
      expect(await sentTo(tx, weekly)).toEqual([]);
      expect(await choose()).toBe('configured');
      const [rule] =
        await tx`select active from app_private.form_assignment_policies where form_id = ${weekly}`;
      expect(rule!.active).toBe(true);
      await tx`select app_private.f23_weekly_checkin_run(${dueDay}::date)`;
      expect(await sentTo(tx, weekly)).toContain(
        scenarios.recurringActive.clientId,
      );
      // The weekly check-in keeps its own rhythm.
      expect(
        await sending(tx, f.woA.userId, f.wsA.id, weekly, 'manual', {
          client_deadline_days: 3,
        }),
      ).toEqual({ status: 'invalid' });
    });
  });
});

describe('forms and their history', () => {
  it('counts nested conditions, so nobody is held back by a question they never saw', async () => {
    const nested = (mode: string) => ({
      mode,
      conditions: [],
      groups: [
        {
          mode: 'all',
          conditions: [
            { questionId: 'train', operator: 'equals', value: 'yes' },
            { questionId: 'place', operator: 'equals', value: 'gym' },
          ],
        },
      ],
    });
    const pair = (id: string, values: string[]) =>
      question(id, {
        type: 'singleChoice',
        required: true,
        choices: values,
        optionLabels: values.map((value) => ({ ar: value, en: value })),
      });
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const questions = [
        pair('train', ['yes', 'no']),
        pair('place', ['gym', 'home']),
        question('which', { required: true, when: nested('all') }),
      ];
      const formId = await form(
        tx,
        f.wsA.id,
        await terms(tx),
        definitionOf(...questions),
      );
      const applies = async (answers: Json) =>
        (
          await tx`select app_private.f15_question_applies(${tx.json(questions as unknown as JSONValue)}, ${tx.json(questions[2] as unknown as JSONValue)}, ${tx.json(answers as JSONValue)}) as yes`
        )[0]!.yes;
      expect(await applies({ train: 'yes', place: 'gym' })).toBe(true);
      expect(await applies({ train: 'yes', place: 'home' })).toBe(false);
      expect(await applies({ train: 'no', place: 'gym' })).toBe(false);

      await sending(
        tx,
        f.woA.userId,
        f.wsA.id,
        formId,
        'manual',
        { client_deadline_days: 3 },
        { clients: [scenarios.recurringActive.clientId] },
      );
      await call(tx, f.woA.userId, 'send_form_now', f.wsA.id, formId);
      const [sent] =
        await tx`select id from public.form_assignments where form_id = ${formId}`;
      // The third question was never shown, and the form goes through without it.
      await answer(
        tx,
        f,
        scenarios.recurringActive.clientId,
        sent!.id as string,
        { train: 'yes', place: 'home' },
      );
    });
  });

  it('copies a form with the meaning of its questions, and brings an archived one back as a draft that sends nothing', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const source = await form(
        tx,
        f.wsA.id,
        await terms(tx),
        starter as unknown as Json,
      );
      const copy = (await call(
        tx,
        f.trainerA.userId,
        'copy_workspace_form',
        f.wsA.id,
        source,
      ))!;
      expect(copy.status).toBe('ok');
      expect(
        (copy.definition as typeof starter).questions.map(({ id }) => id),
      ).toEqual(starter.questions.map(({ id }) => id));

      const formId = await form(tx, f.wsA.id, await terms(tx));
      const clients = [scenarios.recurringActive.clientId];
      await sending(
        tx,
        f.woA.userId,
        f.wsA.id,
        formId,
        'manual',
        { client_deadline_days: 3 },
        { clients },
      );
      await call(tx, f.woA.userId, 'send_form_now', f.wsA.id, formId);
      const [sent] =
        await tx`select id from public.form_assignments where form_id = ${formId}`;
      await answer(tx, f, clients[0]!, sent!.id as string, { q1: 'Kept' });
      const history = () =>
        tx`select version_number, status, definition, published_at from public.form_versions where form_id = ${formId} and version_number = 1`;
      const before = await history();

      expect(
        (await call(
          tx,
          f.woA.userId,
          'retire_workspace_form',
          f.wsA.id,
          formId,
        ))!.status,
      ).toBe('ok');
      expect(
        await call(tx, f.woA.userId, 'send_form_now', f.wsA.id, formId),
      ).toEqual(notFound);
      const request = randomUUID();
      const back = () =>
        call(
          tx,
          f.trainerA.userId,
          'restore_workspace_form',
          f.wsA.id,
          formId,
          request,
        );
      const restored = (await back())!;
      expect(restored).toMatchObject({ status: 'ok', formStatus: 'draft' });
      expect(await back()).toEqual(restored);
      expect(
        await call(tx, f.woA.userId, 'send_form_now', f.wsA.id, formId),
      ).toEqual(notFound);
      const studio = await read(tx, f.woA.userId, f.wsA.id);
      const row = studio.forms.find((each) => each.id === formId)!;
      expect(row).toMatchObject({ status: 'draft', liveVersion: 1 });
      expect(row.rule).toBeUndefined();
      // Version one, what was sent and what was answered are as they were.
      expect(await history()).toEqual(before);
      const mine = await replies(tx, f.woA.userId, f.wsA.id, formId);
      expect(mine.replies).toMatchObject([
        { id: sent!.id, version: 1, answers: { q1: 'Kept' } },
      ]);
    });
  });
});

describe('replies', () => {
  it('audits inside the statement that reads the answers, without copying an answer into the log', async () => {
    const [reader] =
      await db`select prosrc as body from pg_catalog.pg_proc where oid = 'public.read_form_replies(uuid,uuid,uuid,integer,boolean)'::regprocedure`;
    const body = reader!.body as string;
    const audit = body.slice(
      body.indexOf('insert into public.audit_events'),
      body.indexOf(
        'from answered',
        body.indexOf('insert into public.audit_events'),
      ),
    );
    expect(
      body.indexOf('return pg_catalog.jsonb_build_object'),
    ).toBeGreaterThan(body.indexOf('insert into public.audit_events'));
    expect(audit).toContain("'form.answer_viewed'");
    expect(audit).not.toMatch(/answer_values/iu);
    expect(body).not.toMatch(/form_answer_drafts/iu);
  });

  it('keeps a personal mark per reader, leaves a trace of every reading, and shows drafts to nobody', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const formId = await form(tx, f.wsA.id, await terms(tx));
      const clients = [
        scenarios.recurringActive.clientId,
        scenarios.missedRenewal.clientId,
      ];
      await sending(
        tx,
        f.woA.userId,
        f.wsA.id,
        formId,
        'manual',
        { client_deadline_days: 3 },
        { clients },
      );
      expect(
        await call(tx, f.woA.userId, 'send_form_now', f.wsA.id, formId),
      ).toMatchObject({ count: 2 });
      const sent =
        await tx`select id, client_id from public.form_assignments where form_id = ${formId}`;
      const answered = sent.find((row) => row.client_id === clients[0])!
        .id as string;
      const typing = sent.find((row) => row.client_id === clients[1])!;
      await answer(tx, f, clients[0]!, answered, { q1: 'Sleep better' });
      const [client] =
        await tx`select auth_user_id from public.clients where id = ${clients[1]!}`;
      await as(tx, client!.auth_user_id as string, async (sp) => {
        await sp`select public.save_form_draft(${f.wsA.id}, ${typing.id as string}, 0, ${randomUUID()}, ${sp.json({ q1: 'not sent yet' })})`;
      });

      const state = async (who: string) =>
        (await replies(tx, who, f.wsA.id, formId)).replies.find(
          (each) => each.id === answered,
        )!.state;
      const views = async () =>
        (
          await tx`select count(*)::int as n from public.audit_events where action = 'form.answer_viewed' and target_id = ${answered}`
        )[0]!.n as number;
      const start = await views();
      const list = await replies(tx, f.trainerA.userId, f.wsA.id, formId);
      expect(await views()).toBe(start + 1);
      expect(JSON.stringify(list)).not.toContain('not sent yet');
      expect(list.replies.find((each) => each.id === typing.id)).toMatchObject({
        state: 'waiting',
        answers: {},
      });

      const mark = (who: string, on: boolean, ids = [answered]) =>
        as(tx, who, async (sp) => {
          const [row] =
            await sp`select public.mark_form_replies_read(${f.wsA.id}, ${ids}::uuid[], ${on}) as done`;
          return row!.done as number;
        });
      expect(await state(f.trainerA.userId)).toBe('new');
      expect(await mark(f.trainerA.userId, true)).toBe(1);
      expect(await mark(f.trainerA.userId, true)).toBe(0);
      expect(await state(f.trainerA.userId)).toBe('seen');
      expect(await state(f.woA.userId)).toBe('new');
      expect(
        (await replies(tx, f.trainerA.userId, f.wsA.id)).replies.map(
          (each) => each.id,
        ),
      ).not.toContain(answered);
      expect(await mark(f.woA.userId, false)).toBe(0);
      expect(await mark(f.trainerA.userId, false)).toBe(1);
      expect(await state(f.trainerA.userId)).toBe('new');
      // What was never sent cannot be read, and a list has an end.
      expect(await mark(f.trainerA.userId, true, [typing.id as string])).toBe(
        0,
      );
      await refused(mark(f.trainerA.userId, true, []), '22023');
      await refused(
        mark(
          f.trainerA.userId,
          true,
          Array.from({ length: 501 }, () => randomUUID()),
        ),
        '22023',
      );
    });
  });

  it('says who replied without what they wrote, and then writes nothing into the log', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const formId = await form(tx, f.wsA.id, await terms(tx));
      const clients = [
        scenarios.recurringActive.clientId,
        scenarios.missedRenewal.clientId,
      ];
      await sending(
        tx,
        f.woA.userId,
        f.wsA.id,
        formId,
        'manual',
        { client_deadline_days: 3 },
        { clients },
      );
      // Two rounds: the last reply, the one before it, and one that is still waiting.
      for (const word of ['Zanzibar one', 'Zanzibar two']) {
        await call(tx, f.woA.userId, 'send_form_now', f.wsA.id, formId);
        const [open] =
          await tx`select a.id from public.form_assignments a where a.form_id = ${formId} and a.client_id = ${clients[0]!}
            and not exists (select 1 from app_private.form_submissions s where s.assignment_id = a.id) order by a.created_at desc limit 1`;
        await answer(tx, f, clients[0]!, open!.id as string, { q1: word });
      }
      type Reply = Record<string, unknown> & { answers: object };
      type Read = Record<string, unknown> & { replies: Reply[] };
      const lines = async () =>
        (
          await tx`select count(*)::int as n from public.audit_events where action = 'form.answer_viewed'`
        )[0]!.n as number;
      const ask = (who: string, at: (string | null)[], answers?: boolean) =>
        as(tx, who, async (sp) => {
          const [row] =
            answers === undefined
              ? await sp`select public.read_form_replies(${at[0]!}, ${at[1]!}, ${at[2]!}, 0) as result`
              : await sp`select public.read_form_replies(${at[0]!}, ${at[1]!}, ${at[2]!}, 0, ${answers}) as result`;
          return row!.result as Read;
        });
      /** What may be told of a reply without reading it. */
      const outside = (read: Read) => ({
        ...read,
        versions: null,
        replies: read.replies.map(
          ({ answers: _a, age: _b, brief: _c, ...rest }) => {
            void [_a, _b, _c];
            return rest;
          },
        ),
      });
      for (const who of [
        f.po.userId,
        f.woA.userId,
        f.trainerA.userId,
      ] as string[])
        for (const at of [
          [f.wsA.id, null, null],
          [f.wsA.id, formId, null],
          [f.wsA.id, formId, clients[0]!],
        ]) {
          const start = await lines();
          const bare = await ask(who, at, false);
          expect(await lines()).toBe(start);
          expect(JSON.stringify(bare)).not.toMatch(/Zanzibar/u);
          expect(bare.versions).toEqual([]);
          for (const reply of bare.replies) {
            expect(reply.answers).toEqual({});
            expect(reply).not.toHaveProperty('age');
            expect(reply.brief).toBe(reply.answeredOn ? true : undefined);
          }
          const whole = await ask(who, at, true);
          const delivered = whole.replies.filter(
            (reply) => Object.keys(reply.answers).length,
          ).length;
          expect(delivered).toBeGreaterThan(0);
          expect(await lines()).toBe(start + delivered);
          expect(outside(bare)).toEqual(outside(whole));
          // An app that does not know the choice is answered, and logged, as before.
          expect(await ask(who, at)).toEqual(whole);
          expect(await lines()).toBe(start + 2 * delivered);
        }
      expect(
        await ask(f.trainerB.userId, [f.wsA.id, formId, null], false),
      ).toEqual({ status: 'not_found' });
      // Forty newer replies of somebody else do not hide who has waited longest.
      await tx`set local session_replication_role = replica`;
      await tx`with a as (insert into public.form_assignments select (jsonb_populate_record(null::public.form_assignments, to_jsonb(x) || jsonb_build_object('id', gen_random_uuid(), 'client_id', ${clients[1]!}::uuid, 'occurrence_key', x.occurrence_key || ':' || n))).* from public.form_assignments x, generate_series(1, 45) n where x.id = (select s.assignment_id from app_private.form_submissions s join public.form_assignments y on y.id = s.assignment_id where y.form_id = ${formId} limit 1) returning id)
        insert into app_private.form_submissions select (jsonb_populate_record(null::app_private.form_submissions, to_jsonb(s) || jsonb_build_object('assignment_id', a.id, 'submitted_at', clock_timestamp()))).* from a, (select * from app_private.form_submissions s join public.form_assignments y on y.id = s.assignment_id where y.form_id = ${formId} limit 1) s`;
      await tx`update app_private.form_submissions set submitted_at = clock_timestamp() - interval '9 days' where assignment_id in (select id from public.form_assignments where client_id = ${clients[0]!} and form_id = ${formId})`;
      await tx`set local session_replication_role = origin`;
      const crowd = await ask(f.woA.userId, [f.wsA.id, null, null], false);
      expect(crowd.replies.map((reply) => reply.clientId)).toContain(
        clients[0],
      );
    });
  });

  it('counts what waits to be read exactly, tells one client from the page, and answers no other gym', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const formId = await form(tx, f.wsA.id, await terms(tx));
      const clients = [
        scenarios.recurringActive.clientId,
        scenarios.missedRenewal.clientId,
      ];
      await sending(
        tx,
        f.woA.userId,
        f.wsA.id,
        formId,
        'manual',
        { client_deadline_days: 3 },
        { clients },
      );
      type Page = {
        status: string;
        replies: {
          id: string;
          clientId: string;
          state: string;
          brief?: boolean;
        }[];
        people: Record<string, string>;
        fresh: Record<string, number>;
        tally?: Record<string, number>;
        next?: number | null;
      };
      const ask = (
        who: string,
        workspaceId: string,
        o: { form?: string; client?: string; from?: number } = {},
      ) =>
        as(tx, who, async (sp) => {
          const [row] =
            await sp`select public.read_form_replies(${workspaceId}, ${o.form ?? null}, ${o.client ?? null}, ${o.from ?? 0}) as result`;
          return row!.result as Page;
        });
      await call(tx, f.woA.userId, 'send_form_now', f.wsA.id, formId);
      const first = (
        await tx`select id from public.form_assignments where form_id = ${formId} and client_id = ${clients[0]!}`
      )[0]!.id as string;
      await answer(tx, f, clients[0]!, first, { q1: 'One' });
      // The next one is out before anybody read the first.
      await call(tx, f.woA.userId, 'send_form_now', f.wsA.id, formId);

      const page = await ask(f.woA.userId, f.wsA.id, { form: formId });
      expect(page.tally).toEqual({
        total: 2,
        new: 1,
        missed: 0,
        waiting: 1,
        seen: 0,
      });
      expect(page.fresh).toEqual({ [formId]: 1 });
      expect(page.next).toBeNull();
      expect(Object.keys(page.people).sort()).toEqual([...clients].sort());
      expect((await ask(f.woA.userId, f.wsA.id)).fresh[formId]).toBe(1);

      const one = await ask(f.woA.userId, f.wsA.id, {
        form: formId,
        client: clients[0]!,
      });
      expect(one).not.toHaveProperty('tally');
      expect(new Set(one.replies.map((r) => r.clientId))).toEqual(
        new Set([clients[0]]),
      );
      expect(
        (await ask(f.woA.userId, f.wsA.id, { form: formId, from: 100 }))
          .replies,
      ).toEqual([]);

      await as(
        tx,
        f.woA.userId,
        (sp) =>
          sp`select public.mark_form_replies_read(${f.wsA.id}, ${[first]}::uuid[], true)`,
      );
      expect(
        (await ask(f.woA.userId, f.wsA.id, { form: formId })).tally,
      ).toMatchObject({ new: 0, waiting: 2 });

      expect(
        await ask(f.trainerB.userId, f.wsA.id, {
          form: formId,
          client: clients[0]!,
        }),
      ).toEqual({ status: 'not_found' });
      // Another gym's name on somebody else's form finds nothing of it.
      expect(
        (await ask(f.trainerB.userId, f.wsB.id, { form: formId })).replies,
      ).toEqual([]);
      const list = (who: string) =>
        as(tx, who, async (sp) => {
          const [row] =
            await sp`select public.read_forms_studio_clients(${f.wsA.id}) as result`;
          return row!.result as { status: string; clients?: unknown[] };
        });
      const whole = await read(tx, f.woA.userId, f.wsA.id);
      expect((await list(f.woA.userId)).clients).toEqual(whole.clients);
      expect(await list(f.trainerB.userId)).toEqual({ status: 'not_found' });
    });
  });
});
