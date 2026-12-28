import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type postgres from 'postgres';
import {
  clientNotesFixture,
  type ClientNotesFixture,
} from './client-notes-fixture';
import { withFormsPolicyF13Fixtures } from './forms-policy-fixtures';

/* 20270309000000: a draft that is put away, presets that follow the coach, targets that stay in the template, and the
   names Nutrition Lab may ask for. Every case is rolled back. */
type Tx = postgres.TransactionSql;
type Json = postgres.JSONValue;
let fixture: ClientNotesFixture;
const db = {
  begin: (body: (tx: Tx) => Promise<void>) => fixture.db.begin(body),
};
/** Two workspaces, a coach in each, and one approved client of the first. */
let f: Pick<
  ClientNotesFixture['context'],
  'wsA' | 'wsB' | 'trainerA' | 'trainerB'
>;
let client: { clientId: string; userId: string };
const ROLLBACK = 'nutrition_lab_integration_rollback';

beforeAll(async () => {
  fixture = await clientNotesFixture();
  f = fixture.context;
  const [row] =
    await fixture.db`select auth_user_id from public.clients where id=${fixture.clientId}`;
  client = {
    clientId: fixture.clientId,
    userId: row!.auth_user_id as string,
  };
});
afterAll(async () => fixture?.close());

const as = async (tx: Tx, id: string) => {
  await tx`select set_config('role', 'authenticated', true)`;
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: id, role: 'authenticated' })}, true)`;
};
const alone = (tx: Tx) => tx`select set_config('role', 'postgres', true)`;
/** Runs, then takes everything back. */
const once = (body: (tx: Tx) => Promise<void>) =>
  expect(
    db.begin(async (tx) => {
      await body(tx);
      throw new Error(ROLLBACK);
    }),
  ).rejects.toThrow(ROLLBACK);
/** One statement that must be refused, without ending the case. */
const refused = async (
  tx: Tx,
  code: string,
  run: (point: Tx) => Promise<unknown>,
) =>
  expect(
    tx.savepoint((point) => run(point as unknown as Tx)),
  ).rejects.toMatchObject({ code });

const plan = (targets: Json = null) => {
  const every = randomUUID();
  return {
    schemaVersion: 1,
    structure: 'single_day',
    title: { ar: 'خطة', en: 'Plan' },
    notes: null,
    implicitDayTypeId: every,
    dayTypes: [{ id: every, name: { ar: 'كل يوم', en: 'Every day' }, targets }],
    meals: [],
  };
};
const draftOf = async (tx: Tx, content: Json = plan()) => {
  const [row] =
    await tx`select public.create_plan_draft(${f.wsA.id}, ${client.clientId},
    'nutrition', ${tx.json(content)}, ${randomUUID()}) as id`;
  return row!.id as string;
};
const discard = async (tx: Tx, id: string, version: number) =>
  (await tx`select public.discard_plan_draft(${id}, ${version}) as answer`)[0]!
    .answer as { status: string };

describe('a draft that is put away', () => {
  it('disappears from every read, refuses every write, and comes back whole', () =>
    once(async (tx) => {
      await as(tx, f.trainerA.userId);
      const id = await draftOf(tx);
      expect(await discard(tx, id, 1)).toMatchObject({ status: 'ok' });
      expect(await tx`select 1 from public.plan_roots where id=${id}`).toEqual(
        [],
      );
      expect(
        await tx`select 1 from public.plan_drafts where plan_id=${id}`,
      ).toEqual([]);
      await refused(
        tx,
        '55000',
        (point) =>
          point`select public.save_plan_draft(${id}, 1, ${tx.json(plan())}, ${randomUUID()})`,
      );
      await tx`select public.restore_plan_draft(${id})`;
      expect(
        await tx`select draft_version::int as v from public.plan_drafts where plan_id=${id}`,
      ).toEqual([{ v: 1 }]);
      await alone(tx);
      expect(
        (
          await tx`select action from public.plan_audit_events where plan_id=${id} order by recorded_at, id`
        ).map((row) => row.action),
      ).toEqual(
        expect.arrayContaining(['plan.draft_discarded', 'plan.draft_restored']),
      );
    }));

  it('is refused when somebody edited it since, and when the client already has the plan', () =>
    once(async (tx) => {
      await as(tx, f.trainerA.userId);
      const id = await draftOf(tx);
      await tx`select public.save_plan_draft(${id}, 1, ${tx.json(plan())}, ${randomUUID()})`;
      expect(await discard(tx, id, 1)).toMatchObject({
        status: 'stale_version',
      });
      await alone(tx);
      await tx`insert into public.plan_revisions(workspace_id, plan_id, revision_number, source_draft_version,
          plan_kind, content, authored_by)
        values (${f.wsA.id}, ${id}, 1, 2, 'nutrition', ${tx.json(plan())}, ${f.trainerA.userId})`;
      await as(tx, f.trainerA.userId);
      expect(await discard(tx, id, 2)).toMatchObject({ status: 'published' });
      expect(
        await tx`select 1 as here from public.plan_drafts where plan_id=${id}`,
      ).toHaveLength(1);
    }));

  it('belongs to the workspace it was made in', () =>
    once(async (tx) => {
      await as(tx, f.trainerA.userId);
      const id = await draftOf(tx);
      await as(tx, f.trainerB.userId);
      await refused(
        tx,
        '42501',
        (point) => point`select public.discard_plan_draft(${id}, 1)`,
      );
      await refused(
        tx,
        '42501',
        (point) => point`select public.restore_plan_draft(${id})`,
      );
    }));
});

describe('a coach’s own calculator', () => {
  const cut = {
    setting: { mode: 'kcal', value: -400 },
    protein: { basis: 'weight', perKg: 1.8 },
    fat: { basis: 'percent', value: 28 },
  };
  const save = async (tx: Tx, goals: Json, version: number) =>
    (
      await tx`select public.save_coach_calculator_presets(${tx.json(goals)}, ${version}) as answer`
    )[0]!.answer as { status: string; version: number; goals: Json };

  it('is one for the person, seen by nobody else, and the older of two saves loses', () =>
    once(async (tx) => {
      await as(tx, f.trainerA.userId);
      const method = { equation: 'ten-haaf', activityMethod: 'split' };
      expect(await save(tx, { cut, method }, 0)).toMatchObject({
        status: 'ok',
        version: 1,
      });
      expect(await save(tx, {}, 0)).toMatchObject({
        status: 'stale_version',
        version: 1,
        goals: { cut, method },
      });
      expect(await save(tx, { method }, 1)).toMatchObject({
        status: 'ok',
        version: 2,
      });
      await as(tx, f.trainerB.userId);
      expect(await tx`select 1 from public.coach_calculator_presets`).toEqual(
        [],
      );
    }));
  it('takes nothing that is not a preset, and nothing from a client', () =>
    once(async (tx) => {
      await as(tx, f.trainerA.userId);
      await refused(tx, '22023', (point) => save(point, { shred: cut }, 0));
      await refused(tx, '22023', (point) => save(point, { cut: 'x' }, 0));
      await as(tx, client.userId);
      await refused(tx, '42501', (point) => save(point, { cut }, 0));
    }));
});

describe('the names Nutrition Lab may ask for', () => {
  const names = (tx: Tx, workspace: string, ids: string[]) =>
    tx`select client_id from public.nutrition_client_names(${workspace}, ${ids}::uuid[])`;
  it('answers for clients of the coach’s own workspace only', () =>
    once(async (tx) => {
      await as(tx, f.trainerA.userId);
      expect(
        await names(tx, f.wsA.id, [client.clientId, randomUUID()]),
      ).toEqual([{ client_id: client.clientId }]);
      await refused(tx, '42501', (point) =>
        names(point, f.wsB.id, [client.clientId]),
      );
      await as(tx, client.userId);
      await refused(tx, '42501', (point) =>
        names(point, f.wsA.id, [client.clientId]),
      );
    }));
});

describe('the client’s answers in Nutrition Lab', () => {
  type People = Parameters<Parameters<typeof withFormsPolicyF13Fixtures>[0]>[1];
  /** The profile as one person reads it, and one form the client has answered. */
  const bench = (tx: Tx, who: People, id: string) => ({
    profile: async (point: Tx = tx) =>
      (
        await point`select public.read_client_nutrition_profile(${who.wsA.id}, ${id}) as answer`
      )[0]!.answer as { answers: Json; laterWeights: { raw: number }[] },
    answered: async (question: string, value: Json, ago: string) => {
      const [form, assignment] = [randomUUID(), randomUUID()];
      const policy = `nutrition-lab-${form}`;
      const definition = {
        questions: [
          {
            id: question,
            type: 'number',
            label: { ar: 'الوزن', en: 'Weight' },
          },
        ],
      };
      await alone(tx);
      await tx`insert into app_private.terms_policy_versions(version, policy_kind, status) values(${policy}, 'terms', 'published')`;
      await tx`insert into public.forms(id, workspace_id, name) values(${form}, ${who.wsA.id}, 'Synthetic form')`;
      await tx`insert into public.form_versions(workspace_id, form_id, version_number, terms_policy_version, definition, status)
        values(${who.wsA.id}, ${form}, 1, ${policy}, ${tx.json(definition)}, 'published')`;
      await tx`insert into public.form_assignments(id, workspace_id, client_id, form_id, version_number, terms_policy_version, version_snapshot)
        values(${assignment}, ${who.wsA.id}, ${id}, ${form}, 1, ${policy}, ${tx.json(definition)})`;
      await tx`insert into public.form_answer_revisions(workspace_id, assignment_id, revision, answer_values)
        values(${who.wsA.id}, ${assignment}, 1, ${tx.json({ [question]: value })})`;
      await tx`insert into app_private.form_submissions(workspace_id, assignment_id, revision, submitted_at)
        values(${who.wsA.id}, ${assignment}, 1, now() - ${ago}::interval)`;
      return assignment;
    },
    views: async () => {
      await alone(tx);
      return tx`select target_id, details from public.audit_events
        where action = 'form.answer_viewed' and workspace_id = ${who.wsA.id}
          and details->>'purpose' = 'nutrition_lab_profile' order by id`;
    },
  });

  it('leaves one record for each reading, also when only check-in weights were read', () =>
    withFormsPolicyF13Fixtures(async (tx, who, clients) => {
      const { profile, answered, views } = bench(
        tx,
        who,
        clients.recurringActive.clientId,
      );
      const weight = await answered('weight_kg', 81, '1 day');
      await as(tx, who.trainerA.userId);
      expect((await profile()).laterWeights).toMatchObject([{ raw: 81 }]);
      expect(await views()).toMatchObject([
        { target_id: weight, details: { weight_forms: [weight] } },
      ]);
      const intake = await answered('B03', 84, '30 days');
      await as(tx, who.trainerA.userId);
      expect(await profile()).toMatchObject({
        answers: { B03: 84 },
        laterWeights: [{ raw: 81 }],
      });
      expect((await views())[1]).toMatchObject({
        target_id: intake,
        details: { revision: 1, weight_forms: [weight] },
      });
    }));
  it('is closed to sales, to another workspace and to the client’s own account', () =>
    withFormsPolicyF13Fixtures(async (tx, who, clients) => {
      const id = clients.recurringActive.clientId;
      const { profile, answered, views } = bench(tx, who, id);
      await answered('B03', 84, '30 days');
      const [own] =
        await tx`select auth_user_id from public.clients where id = ${id}`;
      for (const person of [
        who.salesA.userId,
        who.trainerB.userId,
        own!.auth_user_id as string,
      ]) {
        await as(tx, person);
        await refused(tx, '42501', (point) => profile(point));
      }
      expect(await views()).toEqual([]);
    }));
});

describe('a target stays in the template', () => {
  it('and out of every plan made from it', () =>
    once(async (tx) => {
      const targets = { kcal: '3100', protein: '185', carbs: '390', fat: '85' };
      await as(tx, f.trainerA.userId);
      const [made] = await tx`select public.create_nutrition_workspace_template(
        p_operation_key => ${randomUUID()}, p_workspace_id => ${f.wsA.id},
        p_display_name => 'Bulk', p_document => ${tx.json(plan(targets))}, p_schema_version => 1) as answer`;
      const template = (made!.answer as { template_id: string }).template_id;
      const [kept] =
        await tx`select document from public.nutrition_workspace_template_versions where template_id=${template}`;
      expect(kept!.document.dayTypes[0].targets).toEqual(targets);
      const [copied] =
        await tx`select public.copy_plan_to_draft(${f.wsA.id}, ${client.clientId}, 'template', ${template},
          ${randomUUID()}) as id`;
      const open = await draftOf(tx, {});
      await tx`select public.load_nutrition_template_version(${open}, 'workspace', ${template}, 1, ${randomUUID()})`;
      const drafts =
        await tx`select content from public.plan_drafts where plan_id = any(${[copied!.id, open]}::uuid[])`;
      expect(drafts).toHaveLength(2);
      for (const { content } of drafts) {
        expect(content.title).toEqual({ ar: 'Bulk', en: 'Bulk' });
        expect(content.dayTypes[0].targets).toBeNull();
      }
    }));
});
