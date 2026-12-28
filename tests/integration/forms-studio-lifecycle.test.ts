import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import type { JSONValue, TransactionSql } from 'postgres';
import { withFormsPolicyF13Fixtures } from './forms-policy-fixtures';
import { sql, type Context } from './registration-approval-operations-fixture';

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
/** One public function, called by one person. Uuids, numbers, arrays and flags are passed as they are. */
const rpc = <T = Json | null>(
  tx: Tx,
  who: string | null,
  name: string,
  casts: string,
  ...values: unknown[]
) =>
  as(tx, who, async (sp) => {
    const [row] = await sp.unsafe(
      `select public.${name}(${casts
        .split(' ')
        .map((cast, i) => `$${i + 1}::${cast}`)
        .join(', ')}) as result`,
      values as never[],
    );
    return row!.result as T;
  });
const refused = (work: Promise<unknown>, code: string) =>
  expect(work).rejects.toMatchObject({ code });

const question = (id: string, more: Json = {}) => ({
  id,
  sectionId: 's1',
  type: 'shortText',
  required: false,
  label: { ar: `سؤال ${id}`, en: `Question ${id}` },
  ...more,
});
const definitionOf = (...questions: Json[]) => ({
  title: { ar: 'استمارة', en: 'Form' },
  sections: [{ id: 's1', title: { ar: 'عام', en: 'General' } }],
  questions: questions.length ? questions : [question('q1')],
});
const rating = (id: string) =>
  question(id, {
    type: 'slider',
    validation: { min: 0, max: 10, step: 1 },
    feedbackBands: [{ min: 0, max: 10, text: '\u00a0' }],
    labels: Object.fromEntries(
      ['minimum', 'middle', 'maximum'].map((at) => [at, { ar: at, en: at }]),
    ),
  });
const weeklyQuestions = [rating('workoutAdherence'), rating('dietAdherence')];

async function terms(tx: Tx) {
  const version = `forms-lifecycle-${randomUUID()}`;
  await tx`insert into app_private.terms_policy_versions(version, policy_kind, status) values(${version}, 'terms', 'published')`;
  return version;
}
const version = (
  tx: Tx,
  workspaceId: string,
  formId: string,
  number: number,
  policy: string,
  definition: Json,
  status: string,
) =>
  tx`insert into public.form_versions(workspace_id, form_id, version_number, terms_policy_version, definition, status)
    values(${workspaceId}, ${formId}, ${number}, ${policy}, ${tx.json(definition as JSONValue)}, ${status})`;
async function form(
  tx: Tx,
  workspaceId: string,
  policy: string,
  definition: Json = definitionOf(),
  status = 'published',
) {
  const id = randomUUID();
  await tx`insert into public.forms(id, workspace_id, name) values(${id}, ${workspaceId}, 'Lifecycle form')`;
  await version(tx, workspaceId, id, 1, policy, definition, status);
  return id;
}
const day = async (tx: Tx, plus = 0) =>
  (
    await tx`select ((clock_timestamp() at time zone 'Africa/Cairo')::date + ${plus}::int)::text as day`
  )[0]!.day as string;
const daily = (tx: Tx, on: string, workspaceId: string) =>
  tx`select app_private.f15_intake_delivery_run(${on}::date, ${workspaceId}::uuid)`;
const got = (tx: Tx, formId: string) =>
  tx`select client_id, version_number, occurrence_key from public.form_assignments where form_id = ${formId} order by created_at, occurrence_key, client_id`;
const rule = async (tx: Tx, formId: string) =>
  (
    await tx`select version_number, active, paused_at is not null as paused, follows_published, trigger_kind, configured_at
      from app_private.form_assignment_policies where form_id = ${formId}`
  )[0];

const everyWeek = async (tx: Tx) => ({
  client_deadline_days: 3,
  recurrence_interval_days: 7,
  recurrence_starts_on: await day(tx),
});
const send = (
  tx: Tx,
  who: string,
  workspaceId: string,
  formId: string,
  trigger: string,
  timing: Json,
  clients: string[],
  number = 1,
  paused = false,
) =>
  as(tx, who, async (sp) => {
    const [row] =
      await sp`select public.save_form_sending(${workspaceId}, ${formId}, ${number}, 'specific_clients', ${clients}::uuid[], ${trigger}, ${sp.json(timing as JSONValue)}, ${paused}) as result`;
    return row!.result as Json;
  });
const publish = (
  tx: Tx,
  who: string | null,
  workspaceId: string,
  formId: string,
  move: boolean | null = true,
  request: string = randomUUID(),
) =>
  rpc(
    tx,
    who,
    'publish_form_and_send',
    'uuid uuid uuid boolean',
    workspaceId,
    formId,
    request,
    move,
  );

describe('publishing a new version', () => {
  it('moves what is sent from now on, keeps every version and everything already sent', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const policy = await terms(tx);
      const client = scenarios.recurringActive.clientId;
      const formId = await form(tx, f.wsA.id, policy);
      const ruled = await send(
        tx,
        f.trainerA.userId,
        f.wsA.id,
        formId,
        'recurring',
        await everyWeek(tx),
        [client],
      );
      expect(ruled).toMatchObject({ status: 'configured' });
      await daily(tx, await day(tx), f.wsA.id);
      const before = await rule(tx, formId);
      const [sent] =
        await tx`select id, version_snapshot from public.form_assignments where form_id = ${formId}`;

      const newer = definitionOf(question('q1'), question('q2'));
      await version(tx, f.wsA.id, formId, 2, policy, newer, 'draft');
      const request = randomUUID();
      const answer = await publish(
        tx,
        f.trainerA.userId,
        f.wsA.id,
        formId,
        true,
        request,
      );
      expect(answer).toMatchObject({ status: 'ok', revision: 3, sends: 3 });
      // The same press asked again is the same press.
      expect(
        await publish(tx, f.trainerA.userId, f.wsA.id, formId, true, request),
      ).toMatchObject({ status: 'ok', revision: 3, sends: 3 });
      const after = await rule(tx, formId);
      expect(after).toMatchObject({ version_number: 3, active: true });
      // Whoever counted as a new client still does.
      expect(after!.configured_at).toEqual(before!.configured_at);

      // The day it already went out on sends nothing more; the next one sends the new version.
      await daily(tx, await day(tx), f.wsA.id);
      expect(await got(tx, formId)).toHaveLength(1);
      await daily(tx, await day(tx, 7), f.wsA.id);
      expect(
        (await got(tx, formId)).map((each) => each.version_number),
      ).toEqual([1, 3]);
      const [kept] =
        await tx`select version_number, version_snapshot from public.form_assignments where id = ${sent!.id}`;
      expect(kept).toEqual({
        version_number: 1,
        version_snapshot: sent!.version_snapshot,
      });
      const versions =
        await tx`select version_number, status from public.form_versions where form_id = ${formId} order by 1`;
      expect(versions).toEqual([
        { version_number: 1, status: 'published' },
        { version_number: 2, status: 'draft' },
        { version_number: 3, status: 'published' },
      ]);
      const log =
        await tx`select details from public.audit_events where action = 'form.sending_moved' and details ->> 'form_id' = ${formId}`;
      expect(log).toHaveLength(1);
    });
  });

  it('stays on the version before when asked to, remembers it, and moves when asked again', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const policy = await terms(tx);
      const formId = await form(tx, f.wsA.id, policy);
      const newer = definitionOf(question('q1'), question('q2'));
      await send(
        tx,
        f.woA.userId,
        f.wsA.id,
        formId,
        'recurring',
        await everyWeek(tx),
        [scenarios.recurringActive.clientId],
      );
      // A press that publishes nothing chooses nothing.
      expect(
        await publish(tx, f.woA.userId, f.wsA.id, formId, false),
      ).toMatchObject({ status: 'invalid' });
      expect(await rule(tx, formId)).toMatchObject({ follows_published: true });

      await version(tx, f.wsA.id, formId, 2, policy, newer, 'draft');
      expect(
        await publish(tx, f.woA.userId, f.wsA.id, formId, false),
      ).toMatchObject({ status: 'ok', revision: 3, sends: 1 });
      const studio = await rpc<Json & { forms: Json[] }>(
        tx,
        f.woA.userId,
        'read_forms_studio',
        'uuid',
        f.wsA.id,
      );
      expect(
        studio.forms.find((each) => each.id === formId)!.rule,
      ).toMatchObject({ version: 1, follows: false });
      await daily(tx, await day(tx), f.wsA.id);
      expect(await got(tx, formId)).toMatchObject([{ version_number: 1 }]);

      // The way of publishing before this one follows the same choice.
      await version(tx, f.wsA.id, formId, 4, policy, newer, 'draft');
      await rpc(
        tx,
        f.woA.userId,
        'publish_workspace_form',
        'uuid uuid uuid',
        f.wsA.id,
        formId,
        randomUUID(),
      );
      expect(await rule(tx, formId)).toMatchObject({ version_number: 1 });
      await version(tx, f.wsA.id, formId, 6, policy, newer, 'draft');
      expect(
        await publish(tx, f.woA.userId, f.wsA.id, formId, true),
      ).toMatchObject({ revision: 7, sends: 7 });
      await version(tx, f.wsA.id, formId, 8, policy, newer, 'draft');
      await rpc(
        tx,
        f.woA.userId,
        'publish_workspace_form',
        'uuid uuid uuid',
        f.wsA.id,
        formId,
        randomUUID(),
      );
      expect(await rule(tx, formId)).toMatchObject({ version_number: 9 });
    });
  });

  it('keeps a held rule held, leaves a stopped one alone, and says nothing about a form that is not sent', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const policy = await terms(tx);
      const newer = definitionOf(question('q1'), question('q2'));
      const [held, stopped, unsent] = [
        await form(tx, f.wsA.id, policy),
        await form(tx, f.wsA.id, policy),
        await form(tx, f.wsA.id, policy),
      ];
      for (const id of [held, stopped]) {
        await send(
          tx,
          f.woA.userId,
          f.wsA.id,
          id,
          'recurring',
          await everyWeek(tx),
          [scenarios.recurringActive.clientId],
          1,
          id === held,
        );
      }
      await tx`update app_private.form_assignment_policies set active = false where form_id = ${stopped}`;
      for (const id of [held, stopped, unsent])
        await version(tx, f.wsA.id, id, 2, policy, newer, 'draft');
      expect(await publish(tx, f.woA.userId, f.wsA.id, held)).toMatchObject({
        status: 'ok',
        sends: 3,
      });
      expect(await rule(tx, held)).toMatchObject({
        version_number: 3,
        active: false,
        paused: true,
      });
      expect(await publish(tx, f.woA.userId, f.wsA.id, stopped)).toMatchObject({
        status: 'ok',
        sends: null,
      });
      expect(await rule(tx, stopped)).toMatchObject({
        version_number: 1,
        active: false,
      });
      expect(await publish(tx, f.woA.userId, f.wsA.id, unsent)).toMatchObject({
        status: 'ok',
        sends: null,
      });
      expect(await rule(tx, unsent)).toBeUndefined();
    });
  });

  it('keeps the weekly check-in on the version that still has both commitment questions', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f) => {
      const policy = await terms(tx);
      const weekly = await form(
        tx,
        f.wsA.id,
        policy,
        definitionOf(...weeklyQuestions),
      );
      expect(
        await rpc(
          tx,
          f.woA.userId,
          'replace_weekly_checkin_form',
          'uuid uuid int uuid',
          f.wsA.id,
          weekly,
          1,
          null,
        ),
      ).toMatchObject({ status: 'configured', before: null });
      await version(tx, f.wsA.id, weekly, 2, policy, definitionOf(), 'draft');
      expect(await publish(tx, f.woA.userId, f.wsA.id, weekly)).toMatchObject({
        status: 'ok',
        revision: 3,
        sends: 1,
      });
      await version(
        tx,
        f.wsA.id,
        weekly,
        4,
        policy,
        definitionOf(...weeklyQuestions, question('sleep')),
        'draft',
      );
      expect(await publish(tx, f.woA.userId, f.wsA.id, weekly)).toMatchObject({
        status: 'ok',
        revision: 5,
        sends: 5,
      });
    });
  });

  it('refuses a form in one language, and everyone outside the team', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const policy = await terms(tx);
      const formId = await form(tx, f.wsA.id, policy);
      await send(
        tx,
        f.woA.userId,
        f.wsA.id,
        formId,
        'manual',
        { client_deadline_days: 3 },
        [scenarios.recurringActive.clientId],
      );
      await version(
        tx,
        f.wsA.id,
        formId,
        2,
        policy,
        definitionOf(question('q1', { label: { ar: 'عربي بس', en: '' } })),
        'draft',
      );
      expect(await publish(tx, f.woA.userId, f.wsA.id, formId)).toMatchObject({
        status: 'invalid_translation',
      });
      expect(await rule(tx, formId)).toMatchObject({ version_number: 1 });
      for (const who of [f.salesA.userId, f.trainerB.userId, randomUUID()])
        expect(await publish(tx, who, f.wsA.id, formId)).toBeNull();
      await refused(publish(tx, null, f.wsA.id, formId), '42501');
    });
  });
});

describe('deleting a draft', () => {
  const erase = (
    tx: Tx,
    who: string | null,
    workspaceId: string,
    formId: string,
    request: string = randomUUID(),
  ) =>
    rpc(
      tx,
      who,
      'delete_form_draft',
      'uuid uuid uuid',
      workspaceId,
      formId,
      request,
    );
  const left = async (tx: Tx, formId: string) =>
    (
      await tx`select (select count(*) from public.forms where id = ${formId})::int as forms,
        (select count(*) from public.form_versions where form_id = ${formId})::int as versions,
        (select count(*) from app_private.form_draft_sending_rules where form_id = ${formId})::int as rules,
        (select count(*) from app_private.form_builder_requests where result ->> 'formId' = ${formId})::int as answers`
    )[0];

  it('takes the draft, its waiting rule and its words, once and for good', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const [formId, other] = [randomUUID(), randomUUID()];
      await terms(tx);
      for (const id of [formId, other])
        expect(
          await as(tx, f.trainerA.userId, async (sp) => {
            const [row] =
              await sp`select public.save_workspace_form_draft(${f.wsA.id}, ${id}, 0, ${sp.json(definitionOf() as JSONValue)}, ${randomUUID()}, 'Draft') as result`;
            return row!.result as Json;
          }),
        ).toMatchObject({ status: 'ok' });
      await as(
        tx,
        f.trainerA.userId,
        (sp) => sp`select public.configure_form_draft_sending_rule(
          ${f.wsA.id}, ${formId}, 1, 'specific_clients', ${[scenarios.recurringActive.clientId]}::uuid[], 'manual',
          '{"client_deadline_days":3}'::jsonb, '{"frozen":true,"inactive":true}'::jsonb)`,
      );
      expect(await left(tx, formId)).toEqual({
        forms: 1,
        versions: 1,
        rules: 1,
        answers: 1,
      });
      const studio = await rpc<{ forms: Json[] }>(
        tx,
        f.trainerA.userId,
        'read_forms_studio',
        'uuid',
        f.wsA.id,
      );
      expect(studio.forms.find((each) => each.id === formId)).toMatchObject({
        removable: true,
      });

      for (const who of [f.salesA.userId, f.trainerB.userId, randomUUID()])
        expect(await erase(tx, who, f.wsA.id, formId)).toBeNull();
      await refused(erase(tx, null, f.wsA.id, formId), '42501');
      // Naming your own workspace does not reach another one's draft.
      expect(await erase(tx, f.po.userId, f.wsB.id, formId)).toEqual({
        status: 'missing',
      });
      expect(await left(tx, formId)).toMatchObject({ forms: 1, versions: 1 });

      const request = randomUUID();
      expect(
        await erase(tx, f.trainerA.userId, f.wsA.id, formId, request),
      ).toEqual({ status: 'ok' });
      expect(await left(tx, formId)).toEqual({
        forms: 0,
        versions: 0,
        rules: 0,
        answers: 0,
      });
      expect(await left(tx, other)).toMatchObject({ forms: 1, versions: 1 });
      expect(
        await erase(tx, f.trainerA.userId, f.wsA.id, formId, request),
      ).toEqual({ status: 'ok' });
      expect(await erase(tx, f.trainerA.userId, f.wsA.id, formId)).toEqual({
        status: 'missing',
      });
      const log =
        await tx`select actor_user_id, details from public.audit_events where action = 'form.draft_deleted' and target_id = ${formId}`;
      expect(log).toEqual([
        {
          actor_user_id: f.trainerA.userId,
          details: { form_id: formId, versions: 1 },
        },
      ]);
    });
  });

  it('also takes a draft that was archived and brought back, and never anything that was published or is in use', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f) => {
      const policy = await terms(tx);
      const back = await form(tx, f.wsA.id, policy, definitionOf(), 'draft');
      for (const name of ['retire_workspace_form', 'restore_workspace_form'])
        await rpc(
          tx,
          f.woA.userId,
          name,
          'uuid uuid uuid',
          f.wsA.id,
          back,
          randomUUID(),
        );
      expect(await left(tx, back)).toMatchObject({ versions: 3 });
      expect(await erase(tx, f.woA.userId, f.wsA.id, back)).toEqual({
        status: 'ok',
      });

      const live = await form(tx, f.wsA.id, policy);
      expect(await erase(tx, f.woA.userId, f.wsA.id, live)).toEqual({
        status: 'published',
      });
      // Archived later, or edited since: it was published once, so it stays.
      await rpc(
        tx,
        f.woA.userId,
        'retire_workspace_form',
        'uuid uuid uuid',
        f.wsA.id,
        live,
        randomUUID(),
      );
      expect(await erase(tx, f.woA.userId, f.wsA.id, live)).toEqual({
        status: 'published',
      });
      for (const status of ['published', 'retired'])
        await refused(
          tx.savepoint(
            (sp) =>
              sp`delete from public.form_versions where form_id = ${live} and status = ${status}`,
          ),
          '23514',
        );

      const first = await form(tx, f.wsA.id, policy, definitionOf(), 'draft');
      await tx`delete from public.workspace_default_onboarding_forms where workspace_id = ${f.wsA.id}`;
      await tx`insert into public.workspace_default_onboarding_forms(workspace_id, form_id, selected_by) values(${f.wsA.id}, ${first}, ${f.woA.userId})`;
      expect(await erase(tx, f.woA.userId, f.wsA.id, first)).toEqual({
        status: 'in_use',
      });
      expect(await left(tx, first)).toMatchObject({ forms: 1, versions: 1 });
    });
  });
});

/** The next day this client's weekly check-in is due. */
const dueDay = async (tx: Tx, workspaceId: string, clientId: string) =>
  (
    await tx`select d.day::date::text as day from generate_series(${await day(tx)}::date, ${await day(tx, 8)}::date, interval '1 day') d(day)
      where app_private.f23_checkin_due_index(${workspaceId}, ${clientId}, d.day::date) is not null order by 1 limit 1`
  )[0]!.day as string;
const replace = (
  tx: Tx,
  who: string | null,
  workspaceId: string,
  formId: string,
  insteadOf: string | null,
  number = 1,
) =>
  rpc(
    tx,
    who,
    'replace_weekly_checkin_form',
    'uuid uuid int uuid',
    workspaceId,
    formId,
    number,
    insteadOf,
  );

describe('another form as the weekly check-in', () => {
  it('takes the place without a second delivery, and keeps the history of the one before', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const policy = await terms(tx);
      const client = scenarios.recurringActive.clientId;
      const make = () =>
        form(tx, f.wsA.id, policy, definitionOf(...weeklyQuestions));
      const [old, next] = [await make(), await make()];
      expect(
        await replace(tx, f.trainerA.userId, f.wsA.id, old, null),
      ).toMatchObject({ status: 'configured' });
      const due = await dueDay(tx, f.wsA.id, client);
      const weekly = (on: string) =>
        tx`select app_private.f23_weekly_checkin_run(${on}::date)`;
      await weekly(due);
      const first = (await got(tx, old)).map((each) => each.client_id);
      expect(first).toContain(client);
      expect(new Set(first).size).toBe(first.length);

      expect(
        await replace(tx, f.trainerA.userId, f.wsA.id, next, old),
      ).toMatchObject({ status: 'configured', before: old });
      expect(await rule(tx, old)).toMatchObject({
        active: false,
        trigger_kind: 'weekly_checkin',
      });
      // The hourly run comes again the same day: everybody got the first one, so nobody gets the second.
      await weekly(due);
      await weekly(due);
      expect(await got(tx, next)).toEqual([]);

      // A week later the new one goes out, to everybody whose plan still runs, and the old one to nobody.
      const [later] =
        await tx`select (${due}::date + 7)::text as day, coalesce(array_agg(c.id order by c.id), '{}') as clients from public.clients c
          where c.workspace_id = ${f.wsA.id} and c.approval_state = 'approved' and c.deactivated_at is null
            and app_private.f23_checkin_due_index(c.workspace_id, c.id, ${due}::date + 7) is not null
            and exists (select 1 from public.subscriptions s where s.workspace_id = c.workspace_id and s.client_id = c.id
              and app_private.f13_project_entitlement(s.workspace_id, s.id, ${due}::date + 7) ->> 'status' = 'active')`;
      expect(later!.clients).toContain(client);
      await weekly(later!.day as string);
      expect(await got(tx, old)).toHaveLength(first.length);
      expect(
        (await got(tx, next)).map((each) => each.client_id).sort(),
      ).toEqual(later!.clients);

      // Both are still weekly check-ins of this client.
      const history = await as(
        tx,
        f.po.userId,
        (sp) =>
          sp`select assignment_id from public.get_client_checkins(${f.wsA.id}, ${client}, ${due}::date - 30, ${due}::date + 30)`,
      );
      expect(history).toHaveLength(2);
      const log =
        await tx`select details from public.audit_events where action = 'progress.checkin_form_replaced' and target_id = ${next}`;
      expect(log).toEqual([{ details: { form_id: next, instead_of: old } }]);

      // And back again, with the version it has now.
      expect(
        await replace(tx, f.trainerA.userId, f.wsA.id, old, next),
      ).toMatchObject({ status: 'configured', before: next });
      const on =
        await tx`select form_id from app_private.form_assignment_policies where workspace_id = ${f.wsA.id} and trigger_kind = 'weekly_checkin' and active`;
      expect(on).toEqual([{ form_id: old }]);
    });
  });

  it('changes nothing when the new form cannot be it, or when somebody else changed it first', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const policy = await terms(tx);
      const make = (...questions: Json[]) =>
        form(tx, f.wsA.id, policy, definitionOf(...questions));
      const [old, next, plain, busy] = [
        await make(...weeklyQuestions),
        await make(...weeklyQuestions),
        await make(),
        await make(...weeklyQuestions),
      ];
      await replace(tx, f.woA.userId, f.wsA.id, old, null);
      await send(
        tx,
        f.woA.userId,
        f.wsA.id,
        busy,
        'manual',
        { client_deadline_days: 3 },
        [scenarios.recurringActive.clientId],
      );
      const still = async () =>
        expect(await rule(tx, old)).toMatchObject({ active: true });
      expect(await replace(tx, f.woA.userId, f.wsA.id, plain, old)).toEqual({
        status: 'invalid',
      });
      await still();
      expect(await replace(tx, f.woA.userId, f.wsA.id, busy, old)).toEqual({
        status: 'conflict',
      });
      await still();
      expect(await replace(tx, f.woA.userId, f.wsA.id, next, null)).toEqual({
        status: 'conflict',
      });
      expect(await replace(tx, f.woA.userId, f.wsA.id, next, plain)).toEqual({
        status: 'conflict',
      });
      await still();
      for (const who of [f.salesA.userId, f.trainerB.userId, randomUUID()])
        expect(await replace(tx, who, f.wsA.id, next, old)).toEqual({
          status: 'not_found',
        });
      await refused(replace(tx, null, f.wsA.id, next, old), '42501');
      await still();

      // The one that gave its place still counts as weekly: it cannot be turned into another way of sending.
      const due = await dueDay(
        tx,
        f.wsA.id,
        scenarios.recurringActive.clientId,
      );
      await tx`select app_private.f23_weekly_checkin_run(${due}::date)`;
      await replace(tx, f.woA.userId, f.wsA.id, next, old);
      const studio = await rpc<Json & { forms: Json[] }>(
        tx,
        f.woA.userId,
        'read_forms_studio',
        'uuid',
        f.wsA.id,
      );
      expect(studio.checkinHeldBy).toBe(next);
      const before = studio.forms.find((each) => each.id === old)!;
      expect(before).toMatchObject({ before: 'weekly_checkin' });
      expect(before.rule).toBeUndefined();
      expect(
        await send(
          tx,
          f.woA.userId,
          f.wsA.id,
          old,
          'manual',
          { client_deadline_days: 3 },
          [scenarios.recurringActive.clientId],
        ),
      ).toEqual({ status: 'invalid' });
      await refused(
        tx.savepoint(
          (sp) =>
            sp`update app_private.form_assignment_policies set trigger_kind = 'manual' where form_id = ${old}`,
        ),
        '23514',
      );
      // Two at once is refused by the table itself.
      await refused(
        tx.savepoint(
          (sp) =>
            sp`update app_private.form_assignment_policies set active = true where form_id = ${old}`,
        ),
        '23505',
      );
      // The current one can still move to a newer version of itself.
      await version(
        tx,
        f.wsA.id,
        next,
        2,
        policy,
        definitionOf(...weeklyQuestions),
        'published',
      );
      expect(
        await replace(tx, f.woA.userId, f.wsA.id, next, next, 2),
      ).toMatchObject({ status: 'configured' });
      expect(await rule(tx, next)).toMatchObject({ version_number: 2 });
    });
  });
});

describe('a follow-up', () => {
  async function answered(tx: Tx, f: Context, client: string) {
    const formId = await form(
      tx,
      f.wsA.id,
      await terms(tx),
      definitionOf(...weeklyQuestions),
    );
    await replace(tx, f.woA.userId, f.wsA.id, formId, null);
    await tx`select app_private.f23_weekly_checkin_run(${await dueDay(tx, f.wsA.id, client)}::date)`;
    const [sent] =
      await tx`select a.id, c.auth_user_id from public.form_assignments a join public.clients c on c.id = a.client_id
        where a.form_id = ${formId} and a.client_id = ${client}`;
    const id = sent!.id as string;
    await as(tx, sent!.auth_user_id as string, async (sp) => {
      await sp`select public.save_form_draft(${f.wsA.id}, ${id}, 0, ${randomUUID()}, '{"workoutAdherence":8,"dietAdherence":6}'::jsonb)`;
      const [done] =
        await sp`select public.submit_form_assignment(${f.wsA.id}, ${id}, 1, ${randomUUID()}) as result`;
      expect(done!.result).toMatchObject({ status: 'submitted' });
    });
    return { id, formId };
  }
  const stateOf = async (tx: Tx, workspaceId: string, id: string) =>
    (
      await tx`select app_private.checkin_followup_state(${workspaceId}, ${id}) ->> 'state' as state`
    )[0]!.state as string;
  const trail = async (tx: Tx, id: string) =>
    (
      await tx`select status from app_private.workforce_checkin_transitions where assignment_id = ${id} order by occurred_at`
    ).map((row) => row.status);
  const points = async (tx: Tx, id: string) =>
    (
      await tx`select count(*)::int as n from public.p7_adjustment_entries where source_key = ${id}`
    )[0]!.n as number;

  it('is never completed by reading, whoever reads and however often', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const client = scenarios.recurringActive.clientId;
      const { id, formId } = await answered(tx, f, client);
      expect(await trail(tx, id)).toEqual(['Pending']);
      const due = await day(tx);
      for (const who of [f.po, f.woA, f.trainerA])
        for (let times = 0; times < 2; times += 1) {
          await rpc(
            tx,
            who.userId,
            'read_form_answer',
            'uuid uuid text',
            f.wsA.id,
            id,
            'current',
          );
          await rpc(
            tx,
            who.userId,
            'read_form_replies',
            'uuid uuid',
            f.wsA.id,
            formId,
          );
          for (const seen of [true, false, true])
            await as(
              tx,
              who.userId,
              (sp) =>
                sp`select public.mark_form_replies_read(${f.wsA.id}, ${[id]}::uuid[], ${seen})`,
            );
          await rpc(tx, who.userId, 'read_forms_studio', 'uuid', f.wsA.id);
        }
      await as(
        tx,
        f.po.userId,
        (sp) =>
          sp`select * from public.get_client_checkins(${f.wsA.id}, ${client}, ${due}::date - 30, ${due}::date + 30)`,
      );
      await as(
        tx,
        f.trainerA.userId,
        (sp) =>
          sp`select * from public.get_trainer_checkins(${f.wsA.id}, ${due}::date - 30, ${due}::date + 30, 50, 0)`,
      );
      await rpc(
        tx,
        f.po.userId,
        'checkins_waiting_for_confirmation',
        'uuid uuid[]',
        f.wsA.id,
        [id],
      );
      expect(await trail(tx, id)).toEqual(['Pending']);
      expect(await stateOf(tx, f.wsA.id, id)).toBe('none');
      expect(await points(tx, id)).toBe(0);
    });
  });

  it('is complete only when the platform owner confirms it, and moves no point', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const { id } = await answered(tx, f, scenarios.recurringActive.clientId);
      const waiting = () =>
        rpc<string[]>(
          tx,
          f.po.userId,
          'checkins_waiting_for_confirmation',
          'uuid uuid[]',
          f.wsA.id,
          [id, id, randomUUID()],
        );
      const confirm = (who: string | null, ids: string[]) =>
        rpc(tx, who, 'confirm_checkin_followups', 'uuid uuid[]', f.wsA.id, ids);
      expect(await waiting()).toEqual([]);
      await rpc(
        tx,
        f.trainerA.userId,
        'confirm_trainer_checkin_followup',
        'uuid uuid',
        f.wsA.id,
        id,
      );
      expect(await stateOf(tx, f.wsA.id, id)).toBe('reported');
      expect(await waiting()).toEqual([id]);

      for (const who of [
        f.trainerA.userId,
        f.woA.userId,
        f.salesA.userId,
        null,
      ]) {
        await refused(confirm(who, [id]), '42501');
        await refused(
          rpc(
            tx,
            who,
            'checkins_waiting_for_confirmation',
            'uuid uuid[]',
            f.wsA.id,
            [id],
          ),
          '42501',
        );
      }
      // One wrong check-in in the list stops the whole press.
      await refused(confirm(f.po.userId, [id, randomUUID()]), '42501');
      expect(await confirm(f.po.userId, [])).toEqual({
        status: 'invalid_input',
      });
      expect(await stateOf(tx, f.wsA.id, id)).toBe('reported');

      expect(await confirm(f.po.userId, [id, id])).toEqual({
        status: 'ok',
        confirmed: 1,
        rejected: 0,
      });
      expect(await confirm(f.po.userId, [id])).toEqual({
        status: 'ok',
        confirmed: 0,
        rejected: 0,
      });
      expect(await stateOf(tx, f.wsA.id, id)).toBe('confirmed');
      expect(await waiting()).toEqual([]);
      expect(await points(tx, id)).toBe(0);
      await refused(
        tx.savepoint(
          (sp) =>
            sp`delete from app_private.checkin_followup_confirmations where assignment_id = ${id}`,
        ),
        '23514',
      );
      await refused(
        as(
          tx,
          f.po.userId,
          (sp) => sp`select * from app_private.checkin_followup_confirmations`,
        ),
        '42501',
      );
    });
  });

  it('asks nothing about follow-ups from before the rule', async () => {
    await withFormsPolicyF13Fixtures(async (tx, f, scenarios) => {
      const { id } = await answered(tx, f, scenarios.recurringActive.clientId);
      await rpc(
        tx,
        f.trainerA.userId,
        'confirm_trainer_checkin_followup',
        'uuid uuid',
        f.wsA.id,
        id,
      );
      await tx`update app_private.checkin_confirmation_rule set starts_at = clock_timestamp() + interval '1 hour'`;
      expect(await stateOf(tx, f.wsA.id, id)).toBe('confirmed');
    });
  });
});
