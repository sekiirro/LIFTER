import { randomUUID } from 'node:crypto';
import type postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';
import { createStaff, sql } from './harness';
import { clientContext, pending } from './client-accounts-fixture';
import {
  waitForLock,
  worker,
} from './registration-approval-operations-fixture';
import { withCrashSafeFunctionMutant } from './function-drift-guard';
import {
  validateAnswerSet,
  type FormQuestion,
} from '../../lib/forms/validation';
import starter from '../../lib/forms/s14-starter-content.json';

const db = sql();
afterAll(() => db.end());

const rollback = new Error('T006 synthetic fixture rollback');

it('T151 rechecks Builder authorization after waiting on each writer lock', async () => {
  const context = await clientContext();
  const definitionSnapshot = structuredClone(starter);
  const policy = `t151-builder-${randomUUID()}`;
  const [publishable] =
    await db`select app_private.f15_valid_builder_definition(
    ${db.json(definitionSnapshot)},true) as valid`;
  expect(publishable?.valid).toBe(true);
  await db`insert into app_private.terms_policy_versions(version,policy_kind,status)
    values(${policy},'terms','published')`;
  const operations = ['save', 'publish', 'copy', 'retire'] as const;
  const unexpectedWrites: string[] = [];

  for (const operation of operations) {
    const lockKinds =
      operation === 'copy'
        ? (['request'] as const)
        : operation === 'retire'
          ? (['request', 'default', 'resource'] as const)
          : (['request', 'resource'] as const);
    for (const lockKind of lockKinds) {
      const actor = await createStaff(
        'trainer',
        `t151-builder-${operation}-${lockKind}`,
      );
      const formId = randomUUID();
      const requestId = randomUUID();
      const label = `t151-builder-${operation}-${randomUUID()}`;
      await db`insert into public.workspace_memberships(workspace_id,user_id,granted_by)
      values(${context.wsA.id},${actor.userId},${context.po.userId})`;
      await db`insert into public.forms(id,workspace_id,name)
      values(${formId},${context.wsA.id},${label})`;
      await db`insert into public.form_versions(workspace_id,form_id,version_number,terms_policy_version,definition,status)
      values(${context.wsA.id},${formId},1,${policy},${db.json(definitionSnapshot)},'draft')`;

      const lockKey =
        lockKind === 'request'
          ? `f15-builder-request:${context.wsA.id}:${actor.userId}:${requestId}`
          : lockKind === 'default'
            ? `f15-default-onboarding:${context.wsA.id}`
            : `f15-form:${context.wsA.id}:${formId}`;
      const [formsBefore] =
        await db`select count(*)::int as count from public.forms
      where workspace_id=${context.wsA.id}`;
      const blocker = sql();
      const labelForWait = `t151-${randomUUID().slice(0, 16)}`;
      const writer = worker(labelForWait);
      let signalLock!: () => void;
      let releaseLock!: () => void;
      const lockAcquired = new Promise<void>((resolve) => {
        signalLock = resolve;
      });
      const hold = blocker.begin(async (tx) => {
        await tx`select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(${lockKey},0))`;
        signalLock();
        await new Promise<void>((resolve) => {
          releaseLock = resolve;
        });
      });
      await lockAcquired;
      let attempt: Promise<unknown> | undefined;
      try {
        attempt = writer.begin(async (tx) => {
          await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: actor.userId, role: 'authenticated' })},true)`;
          await tx`set local role authenticated`;
          const [row] =
            operation === 'save'
              ? await tx`select public.save_workspace_form_draft(${context.wsA.id},${formId},1,${tx.json(definitionSnapshot)},${requestId},${label}) as result`
              : operation === 'publish'
                ? await tx`select public.publish_workspace_form(${context.wsA.id},${formId},${requestId}) as result`
                : operation === 'copy'
                  ? await tx`select public.copy_workspace_form(${context.wsA.id},${formId},${requestId}) as result`
                  : await tx`select public.retire_workspace_form(${context.wsA.id},${formId},${requestId}) as result`;
          return row?.result;
        });
        expect(
          await waitForLock(db, labelForWait),
          `${operation} must wait on its ${lockKind} lock`,
        ).toBe(true);
        await db`update public.workspace_memberships
        set revoked_at=clock_timestamp(),revoked_by=${context.po.userId}
        where workspace_id=${context.wsA.id} and user_id=${actor.userId} and revoked_at is null`;
        releaseLock();
        await hold;
        const result = await attempt;
        if (result !== null)
          unexpectedWrites.push(`${operation}/${lockKind}: returned a result`);
        const formsAfter = await db`select id from public.forms
          where workspace_id=${context.wsA.id} and id=${formId}`;
        if (formsAfter.length !== 1)
          unexpectedWrites.push(`${operation}/${lockKind}: form row changed`);
        const versionsAfter =
          await db`select version_number,status from public.form_versions
          where workspace_id=${context.wsA.id} and form_id=${formId}`;
        if (
          versionsAfter.length !== 1 ||
          versionsAfter[0]?.version_number !== 1 ||
          versionsAfter[0]?.status !== 'draft'
        ) {
          unexpectedWrites.push(
            `${operation}/${lockKind}: form version changed`,
          );
        }
        const auditsAfter =
          await db`select 1 from public.audit_events where workspace_id=${context.wsA.id}
          and target_id=${formId} and action in ('form.draft_saved','form.published','form.retired')`;
        if (auditsAfter.length !== 0)
          unexpectedWrites.push(`${operation}/${lockKind}: audit inserted`);
        if (operation === 'copy') {
          const countsAfter =
            await db`select count(*)::int as count from public.forms
            where workspace_id=${context.wsA.id}`;
          if (countsAfter[0]?.count !== formsBefore?.count)
            unexpectedWrites.push(
              `${operation}/${lockKind}: copied form inserted`,
            );
        }
      } finally {
        if (releaseLock) releaseLock();
        await Promise.allSettled([hold, ...(attempt ? [attempt] : [])]);
        await blocker.end();
        await writer.end();
      }
    }
  }
  expect(unexpectedWrites).toEqual([]);
});
type JSONObject = { [key: string]: postgres.JSONValue };
type MutableDefinition = JSONObject & { questions: JSONObject[] };

async function expectInvariantFailure(body: () => Promise<void>) {
  let failure: unknown;
  try {
    await body();
  } catch (error) {
    failure = error;
  }
  expect(failure, 'the named invariant must kill the mutant').toBeDefined();
}

async function workspace(tx: postgres.TransactionSql) {
  const actor = randomUUID();
  const workspaceId = randomUUID();
  await tx`insert into auth.users(id,email) values
    (${actor},${`f15-builder-${actor}@example.test`})`;
  await tx`insert into public.staff_profiles(user_id,role,display_name) values(${actor},'workspace_owner','Workspace Owner')`;
  await tx`insert into public.workspaces(id,name,slug,created_by)
    values(${workspaceId},'Builder fixture',${`f15-builder-${workspaceId}`},${actor})`;
  await tx`insert into public.workspace_memberships(workspace_id,user_id,granted_by)
    values(${workspaceId},${actor},${actor})`;
  const form = await tx`
    select app_private.ensure_default_onboarding_form(${workspaceId},${actor}) as form_id`;
  return { actor, workspaceId, formId: form[0]!.form_id };
}

function definition(label = 'Editable prompt') {
  return {
    title: { en: 'Your First Step', ar: 'عنوان' },
    sections: [
      { id: 'section-1', title: { en: 'Basics', ar: 'أساسيات' } },
      { id: 'section-2', title: { en: 'Follow up', ar: 'أساسيات' } },
      { id: 'section-3', title: { en: 'More', ar: 'أساسيات' } },
    ],
    questions: [
      {
        id: 'parent',
        sectionId: 'section-1',
        type: 'boolean',
        required: false,
        label: { en: 'Parent prompt', ar: 'سؤال رئيسي' },
      },
      {
        id: 'question-1',
        sectionId: 'section-1',
        type: 'singleChoice',
        required: false,
        label: { en: label, ar: 'سؤال' },
        choices: ['one', 'two'],
        optionLabels: [
          { en: 'One', ar: 'واحد' },
          { en: 'Two', ar: 'اثنان' },
        ],
        when: {
          mode: 'all',
          conditions: [{ questionId: 'parent', operator: 'isAnswered' }],
        },
      },
      {
        id: 'question-2',
        sectionId: 'section-2',
        type: 'shortText',
        required: false,
        charLimit: 150,
        label: { en: 'Additional prompt', ar: 'سؤال' },
      },
    ],
    deadlineDays: 3,
    copyStatus: 'draft',
  };
}

it('saves nested conditions and budget-derived option fixtures, and rejects a cycle before writes', async () => {
  await expect(
    db.begin(async (tx) => {
      const fixture = await workspace(tx);
      const policy = `nested-rules-${randomUUID()}`;
      await tx`insert into app_private.terms_policy_versions(version,policy_kind,status) values(${policy},'terms','published')`;
      const nested = definition() as unknown as MutableDefinition;
      nested.questions[1]!.when = {
        mode: 'all',
        conditions: [],
        groups: [
          {
            mode: 'any',
            conditions: [{ questionId: 'parent', operator: 'isAnswered' }],
          },
        ],
      } as never;
      nested.questions[2]!.type = 'multiChoice';
      delete nested.questions[2]!.charLimit;
      nested.questions[2]!.choices = ['food-a', 'food-b'];
      nested.questions[2]!.derivedOptions = {
        sourceQuestionId: 'question-1',
        optionSets: { one: ['food-a'], two: ['food-b'] },
      } as never;
      expect(
        (
          await tx`select app_private.f15_valid_builder_definition(${tx.json(nested)},false) as valid`
        )[0]?.valid,
        'nested and derived-option definition',
      ).toBe(true);
      const oversized = structuredClone(nested);
      oversized.questions.push({
        id: 'long-source',
        sectionId: 'section-3',
        type: 'shortText',
        required: false,
        label: { en: 'Source', ar: 'مصدر' },
      } as never);
      for (let index = 0; index < 3; index += 1) {
        oversized.questions.push({
          id: `long-dependent-${index}`,
          sectionId: 'section-3',
          type: 'boolean',
          required: false,
          label: { en: 'Dependent', ar: 'تابع' },
          when: {
            mode: 'all',
            conditions: Array.from({ length: 16 }, () => ({
              questionId: 'long-source',
              operator: 'equals',
              value: 'x'.repeat(3500),
            })),
          },
        } as never);
      }
      const overByteLimit =
        await tx`select app_private.f15_valid_builder_definition(${tx.json(oversized)},false) as valid`;
      expect(overByteLimit[0]?.valid).toBe(false);
      const matchingBudget =
        await tx`select app_private.f15_answer_values_valid(
        jsonb_build_object('questions',${tx.json(nested.questions)}),${tx.json({ 'question-1': 'one', 'question-2': ['food-a'] })}) as valid`;
      const mismatchedBudget =
        await tx`select app_private.f15_answer_values_valid(
        jsonb_build_object('questions',${tx.json(nested.questions)}),${tx.json({ 'question-1': 'one', 'question-2': ['food-b'] })}) as valid`;
      expect(matchingBudget[0]?.valid).toBe(true);
      expect(mismatchedBudget[0]?.valid).toBe(false);

      const saved = await tx`select app_private.save_workspace_form_draft(
      ${fixture.workspaceId},${fixture.formId},1,${tx.json(nested)},${randomUUID()},${fixture.actor},'Nested fixture') as result`;
      expect(saved[0]?.result.status).toBe('ok');
      const published = await tx`select app_private.publish_workspace_form(
        ${fixture.workspaceId},${fixture.formId},${randomUUID()},${fixture.actor}) as result`;
      expect(published[0]?.result.status).toBe('ok');

      const cyclic = structuredClone(nested);
      cyclic.questions[0]!.when = {
        mode: 'all',
        conditions: [{ questionId: 'question-1', operator: 'isAnswered' }],
      } as never;
      const cycleResult =
        await tx`select app_private.f15_valid_builder_definition(${tx.json(cyclic)},false) as valid`;
      expect(cycleResult[0]?.valid).toBe(false);
      throw rollback;
    }),
  ).rejects.toBe(rollback);
});

it('kills the selected-budget option-set answer-validation mutant', async () => {
  const snapshot = {
    questions: [
      { id: 'budget', type: 'singleChoice', choices: ['low', 'high'] },
      {
        id: 'foods',
        type: 'multiChoice',
        choices: ['low:eggs', 'high:fish'],
        derivedOptions: {
          sourceQuestionId: 'budget',
          optionSets: { low: ['low:eggs'], high: ['high:fish'] },
        },
      },
    ],
  };
  await withCrashSafeFunctionMutant(
    'app_private.f15_answer_values_valid(jsonb,jsonb)',
    (body) =>
      body.replace(
        "selected_options:=question->'derivedOptions'->'optionSets'->(p_answers->>source_id);",
        "selected_options:=question->'choices';",
      ),
    async () =>
      expectInvariantFailure(async () => {
        const [row] = await db`select app_private.f15_answer_values_valid(
        ${db.json(snapshot)},${db.json({ budget: 'low', foods: ['high:fish'] })}) as valid`;
        expect(row?.valid).toBe(false);
      }),
  );
});

it('accepts the approved B06 identifier for the N12 series selector', async () => {
  const value = structuredClone(starter) as unknown as MutableDefinition;
  value.questions = value.questions.filter(
    (question) => question['id'] !== 'B06',
  );
  value.questions.unshift({
    id: 'B06',
    sectionId: 'basic',
    type: 'singleChoice',
    required: true,
    privacy: 'personal',
    purpose: 'n12-series',
    label: { en: 'Gender', ar: 'النوع' },
    choices: ['male', 'female'],
    optionLabels: [
      { en: 'Male', ar: 'ذكر' },
      { en: 'Female', ar: 'أنثى' },
    ],
  } as never);
  const [result] = await db`
    select app_private.f15_valid_builder_definition(${db.json(value)},false) as valid`;
  expect(result!.valid).toBe(true);
});

it('rejects N12 and derived definitions with absent required selector metadata', async () => {
  const base = definition();
  const selector = {
    id: 'B06',
    sectionId: 'section-1',
    type: 'singleChoice',
    required: true,
    privacy: 'personal',
    purpose: 'n12-series',
    label: { en: 'Gender', ar: 'النوع' },
    choices: ['male', 'female'],
  };
  const derived = {
    id: 'N07.training_timing',
    sectionId: 'section-2',
    type: 'derivedChoice',
    required: false,
    label: { en: 'Training timing', ar: 'وقت التمرين' },
    choices: ['meal-1', 'before-first', 'no-fixed-time'],
    derivedOptions: {
      sourceQuestionId: 'N07.meal_count',
      fixedChoices: ['before-first', 'no-fixed-time'],
    },
  };
  const mealCount = {
    id: 'N07.meal_count',
    sectionId: 'section-2',
    type: 'mealCount',
    required: false,
    label: { en: 'Meal count', ar: 'عدد الوجبات' },
    choices: ['2', '3', '4', '5'],
  };
  const cases = [
    { ...base, questions: [{ ...selector, privacy: undefined }] },
    { ...base, questions: [{ ...selector, choices: undefined }] },
    { ...base, questions: [{ ...derived, derivedOptions: undefined }] },
    {
      ...base,
      questions: [
        mealCount,
        {
          ...derived,
          derivedOptions: { fixedChoices: ['before-first', 'no-fixed-time'] },
        },
      ],
    },
  ];
  const control = { ...base, questions: [selector, mealCount, derived] };
  const [controlResult] = await db`
    select app_private.f15_valid_builder_definition(${db.json(control)},false) as valid`;
  expect(controlResult!.valid).toBe(true);
  for (const invalid of cases) {
    const [result] = await db`
      select app_private.f15_valid_builder_definition(${db.json(invalid)},false) as valid`;
    expect(result!.valid).toBe(false);
  }
});

it('T081 keeps SQL and TypeScript derived-answer checks in parity', async () => {
  const questions: FormQuestion[] = [
    {
      id: 'N07.meal_count',
      sectionId: 'nutrition',
      type: 'mealCount',
      required: false,
      choices: ['2', '3', '4', '5'],
    },
    {
      id: 'N07.training_timing',
      sectionId: 'nutrition',
      type: 'derivedChoice',
      required: false,
      choices: [
        'meal-1',
        'meal-2',
        'meal-3',
        'meal-4',
        'meal-5',
        'before-first',
        'no-fixed-time',
      ],
      derivedOptions: {
        sourceQuestionId: 'N07.meal_count',
        fixedChoices: ['before-first', 'no-fixed-time'],
      },
    },
  ];
  const snapshot = { questions };
  const cases = [
    {
      answers: { 'N07.meal_count': '2', 'N07.training_timing': 'meal-3' },
      valid: false,
    },
    { answers: { 'N07.training_timing': 'before-first' }, valid: false },
    {
      answers: { 'N07.meal_count': '2', 'N07.training_timing': 'meal-2' },
      valid: true,
    },
  ];
  for (const { answers, valid } of cases) {
    const [sqlResult] = await db`
      select app_private.f15_answer_values_valid(${db.json(snapshot)},${db.json(answers)}) as valid`;
    expect(sqlResult?.valid).toBe(valid);
    expect(validateAnswerSet(questions, answers).length === 0).toBe(valid);
  }
});

it('T081 kills the SQL absent-selector guard mutant', async () => {
  await withCrashSafeFunctionMutant(
    'app_private.f15_answer_values_valid(jsonb,jsonb)',
    (body) =>
      body.replace(
        "if source_id is null or jsonb_typeof(p_answers->source_id) is distinct from 'string' then return false; end if;",
        'if source_id is null then return false; end if;',
      ),
    async () => {
      const snapshot = {
        questions: [
          {
            id: 'N07.training_timing',
            type: 'derivedChoice',
            choices: ['before-first'],
            derivedOptions: {
              sourceQuestionId: 'N07.meal_count',
              fixedChoices: ['before-first'],
            },
          },
        ],
      };
      const answers = { 'N07.training_timing': 'before-first' };
      let namedAssertionFailed = false;
      try {
        const [result] = await db`
          select app_private.f15_answer_values_valid(${db.json(snapshot)},${db.json(answers)}) as valid`;
        expect(result?.valid).toBe(false);
      } catch (error) {
        if (error instanceof Error && error.name === 'AssertionError') {
          namedAssertionFailed = true;
        } else {
          throw error;
        }
      }
      expect(namedAssertionFailed).toBe(true);
    },
  );
});

it('rejects a slider definition without its validation object', async () => {
  const invalid = structuredClone(starter) as unknown as MutableDefinition;
  const slider = invalid.questions.find(
    (question) => question['type'] === 'slider',
  );
  expect(slider).toBeDefined();
  delete slider!['validation'];
  const [row] = await db`
    select app_private.f15_valid_builder_definition(${db.json(invalid)},false) as valid
  `;
  expect(row?.valid).toBe(false);
});

describe('T006/T009 persisted Builder writes', () => {
  it('rejects a null expected revision before hashing or first-save work', async () => {
    await expect(
      db.begin(async (tx) => {
        const fixture = await workspace(tx);
        const formId = randomUUID();
        const policy = `null-revision-${fixture.workspaceId}`;
        await tx`insert into app_private.terms_policy_versions(version,policy_kind,status)
          values(${policy},'terms','published')`;
        const [result] = await tx`
          select app_private.save_workspace_form_draft(
            ${fixture.workspaceId},${formId},null::integer,${tx.json(definition())},${randomUUID()},${fixture.actor},'Null revision'
          ) as result`;
        expect(result?.result).toEqual({ status: 'invalid' });
        expect(
          await tx`select id from public.forms where workspace_id=${fixture.workspaceId} and id=${formId}`,
        ).toHaveLength(0);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('requires both localized slider labels to be nonblank and within the byte bound', async () => {
    const [valid] = await db`
      select app_private.f15_valid_slider_label(${db.json({ en: 'Low', ar: 'منخفض' })}) as valid`;
    const [blankArabic] = await db`
      select app_private.f15_valid_slider_label(${db.json({ en: 'Low', ar: '   ' })}) as valid`;
    const [oversizedEnglish] = await db`
      select app_private.f15_valid_slider_label(${db.json({ en: 'x'.repeat(4097), ar: 'منخفض' })}) as valid`;

    expect(valid?.valid).toBe(true);
    expect(blankArabic?.valid).toBe(false);
    expect(oversizedEnglish?.valid).toBe(false);
  });

  it('rejects whitespace English form names before creating a draft', async () => {
    await expect(
      db.begin(async (tx) => {
        const fixture = await workspace(tx);
        const formId = randomUUID();
        const policy = `blank-title-${fixture.workspaceId}`;
        await tx`insert into app_private.terms_policy_versions(version,policy_kind,status)
          values(${policy},'terms','published')`;
        const result = await tx`
          select app_private.save_workspace_form_draft(
            ${fixture.workspaceId},${formId},0,${tx.json(definition())},${randomUUID()},${fixture.actor},'   '
          ) as result`;
        expect(result[0]?.result).toEqual({ status: 'invalid' });
        expect(
          await tx`select id from public.forms where workspace_id=${fixture.workspaceId} and id=${formId}`,
        ).toHaveLength(0);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('creates a new form and version on the first Save with revision zero', async () => {
    await expect(
      db.begin(async (tx) => {
        const fixture = await workspace(tx);
        const formId = randomUUID();
        const policy = `first-save-${fixture.workspaceId}`;
        await tx`insert into app_private.terms_policy_versions(version,policy_kind,status)
          values(${policy},'terms','published')`;
        const result = await tx`
          select app_private.save_workspace_form_draft(
            ${fixture.workspaceId},${formId},0,${tx.json(definition())},${randomUUID()},${fixture.actor},'First draft'
          ) as result`;
        expect(result[0]?.result).toMatchObject({
          status: 'ok',
          formId,
          revision: 1,
        });
        const rows = await tx`
          select f.name,v.version_number,v.status from public.forms f
          join public.form_versions v on v.workspace_id=f.workspace_id and v.form_id=f.id
          where f.workspace_id=${fixture.workspaceId} and f.id=${formId}`;
        expect(rows).toEqual([
          { name: 'First draft', version_number: 1, status: 'draft' },
        ]);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('rejects choices on non-choice types and contains on a non-multiChoice source', async () => {
    await expect(
      db.begin(async (tx) => {
        const invalidChoices = structuredClone(
          definition(),
        ) as unknown as MutableDefinition;
        invalidChoices.questions[0]!.choices = ['unexpected'];
        const choicesResult = await tx`
          select app_private.f15_valid_builder_definition(${tx.json(invalidChoices)},false) as valid`;
        expect(choicesResult[0]?.valid).toBe(false);
        const invalidContains = structuredClone(
          definition(),
        ) as unknown as MutableDefinition;
        invalidContains.questions[1]!.when = {
          mode: 'all',
          conditions: [
            { questionId: 'question-2', operator: 'contains', value: 'x' },
          ],
        };
        const containsResult = await tx`
          select app_private.f15_valid_builder_definition(${tx.json(invalidContains)},false) as valid`;
        expect(containsResult[0]?.valid).toBe(false);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('lets a draft wait for its slider middle label, and refuses to publish without it', async () => {
    await db.begin(async (tx) => {
      const invalid = structuredClone(
        definition(),
      ) as unknown as MutableDefinition;
      invalid.questions[0]!.type = 'slider';
      invalid.questions[0]!.labels = {
        minimum: 'Low',
        maximum: 'High',
      };
      invalid.questions[0]!.validation = { min: 0, max: 10, step: 1 };
      invalid.questions[0]!.feedbackBands = [
        { min: 0, max: 10, text: 'Hunger' },
      ];
      const complete = structuredClone(invalid);
      complete.questions[0]!.labels = {
        minimum: 'Low',
        middle: 'Moderate',
        maximum: 'High',
      };
      const [row] = await tx`
        select app_private.f15_valid_builder_definition(${tx.json(invalid)},false) as draft,
          app_private.f15_valid_builder_definition(${tx.json(invalid)},true) as published,
          app_private.f15_valid_builder_definition(${tx.json(complete)},true) as complete`;
      expect(row).toEqual({ draft: true, published: false, complete: true });
    });
  });

  it('kills the SQL missing-middle-label mutant', async () => {
    await withCrashSafeFunctionMutant(
      'app_private.f15_valid_builder_definition_flat(jsonb,boolean)',
      (body) =>
        body
          .replace(
            "or p_publishing and not app_private.f15_valid_slider_label(question->'labels'->'middle')",
            'or false',
          )
          .replace(
            "or p_publishing and btrim(coalesce(question->'labels'->'middle'->>'en',question->'labels'->'middle'->>'ar',question->'labels'->>'middle',''))=''",
            'or false',
          ),
      async () =>
        expectInvariantFailure(async () => {
          const invalid = structuredClone(
            definition(),
          ) as unknown as MutableDefinition;
          invalid.questions[0]!.type = 'slider';
          invalid.questions[0]!.labels = { minimum: 'Low', maximum: 'High' };
          invalid.questions[0]!.validation = { min: 0, max: 10, step: 1 };
          invalid.questions[0]!.feedbackBands = [
            { min: 0, max: 10, text: 'Hunger' },
          ];
          const [row] = await db`
          select app_private.f15_valid_builder_definition(${db.json(invalid)},true) as valid`;
          expect(row?.valid).toBe(false);
        }),
    );
  });

  it('kills SQL validator parity mutants for choices and contains', async () => {
    const identity =
      'app_private.f15_valid_builder_definition_flat(jsonb,boolean)';
    await withCrashSafeFunctionMutant(
      identity,
      (body) =>
        body.replace(
          /\n\s*if question \? 'choices' and answer_type not in \('singleChoice','multiChoice','imageChoice','mealCount','derivedChoice'\) then return false; end if;/,
          '\n    -- killed mutant',
        ),
      async () =>
        expectInvariantFailure(async () => {
          const invalid = structuredClone(
            definition(),
          ) as unknown as MutableDefinition;
          invalid.questions[0]!.choices = ['unexpected'];
          const [row] =
            await db`select app_private.f15_valid_builder_definition(${db.json(invalid)},false) as valid`;
          expect(row?.valid).toBe(false);
        }),
    );
    await withCrashSafeFunctionMutant(
      'app_private.f15_nested_condition_tree_valid(jsonb,jsonb,integer)',
      (body) =>
        body.replace(
          "return jsonb_typeof(p_node->'value')='string'\n      and source->>'type'='multiChoice' and source->'choices' @> jsonb_build_array(p_node->'value');",
          'return true;',
        ),
      async () =>
        expectInvariantFailure(async () => {
          const invalid = definition() as unknown as MutableDefinition;
          invalid.questions[2]!.when = {
            mode: 'all',
            conditions: [
              { questionId: 'question-1', operator: 'contains', value: 'x' },
            ],
          };
          const [row] =
            await db`select app_private.f15_valid_builder_definition(${db.json(invalid)},false) as valid`;
          expect(row?.valid).toBe(false);
        }),
    );
  });

  it('kills the first-save missing-row RPC mutant', async () => {
    await withCrashSafeFunctionMutant(
      'app_private.save_workspace_form_draft(uuid,uuid,integer,jsonb,uuid,uuid,text)',
      (body) =>
        body.replace(
          "if p_expected_revision<>0 then return jsonb_build_object('status','missing'); end if;",
          "if true then return jsonb_build_object('status','missing'); end if;",
        ),
      async () =>
        expectInvariantFailure(() =>
          db.begin(async (tx) => {
            const fixture = await workspace(tx);
            const policy = `first-save-${fixture.workspaceId}`;
            await tx`insert into app_private.terms_policy_versions(version,policy_kind,status) values(${policy},'terms','published')`;
            const result =
              await tx`select app_private.save_workspace_form_draft(${fixture.workspaceId},${randomUUID()},0,${tx.json(definition())},${randomUUID()},${fixture.actor},'First draft') as result`;
            expect(result[0]?.result.status).toBe('ok');
          }),
        ),
    );
  });

  it('saves a draft with CAS and an idempotent request key, and audits once', async () => {
    await expect(
      db.begin(async (tx) => {
        const fixture = await workspace(tx);
        const requestId = randomUUID();
        const payload = definition();
        const first = await tx`
          select app_private.save_workspace_form_draft(
            ${fixture.workspaceId},${fixture.formId},1,${tx.json(payload)},${requestId},${fixture.actor},'Your First Step'
          ) as result`;
        expect(first[0]?.result).toMatchObject({ status: 'ok', revision: 2 });
        const replay = await tx`
          select app_private.save_workspace_form_draft(
            ${fixture.workspaceId},${fixture.formId},1,${tx.json(payload)},${requestId},${fixture.actor},'Your First Step'
          ) as result`;
        expect(replay[0]?.result).toEqual(first[0]?.result);
        const changedReplay = await tx`
          select app_private.save_workspace_form_draft(
            ${fixture.workspaceId},${fixture.formId},1,${tx.json(definition('Changed'))},${requestId},${fixture.actor},'Your First Step'
          ) as result`;
        expect(changedReplay[0]?.result).toEqual({
          status: 'idempotency_conflict',
        });
        const stale = await tx`
          select app_private.save_workspace_form_draft(
            ${fixture.workspaceId},${fixture.formId},1,${tx.json(payload)},${randomUUID()},${fixture.actor},'Your First Step'
          ) as result`;
        expect(stale[0]?.result).toEqual({ status: 'conflict' });
        const rows = await tx`
          select version_number,definition,status from public.form_versions
          where workspace_id=${fixture.workspaceId} and form_id=${fixture.formId}
          order by version_number`;
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
          version_number: 2,
          definition: payload,
          status: 'draft',
        });
        const audits = await tx`
          select details from public.audit_events
          where workspace_id=${fixture.workspaceId} and action='form.draft_saved'`;
        expect(audits).toHaveLength(1);
        expect(audits[0]?.details).toEqual({
          form_id: fixture.formId,
          revision: 2,
        });
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('persists section reorder and question removal through a new draft revision', async () => {
    await expect(
      db.begin(async (tx) => {
        const fixture = await workspace(tx);
        const first = await tx`
          select app_private.save_workspace_form_draft(
            ${fixture.workspaceId},${fixture.formId},1,${tx.json(definition())},${randomUUID()},${fixture.actor},'Your First Step'
          ) as result`;
        expect(first[0]?.result).toMatchObject({ status: 'ok', revision: 2 });
        const edited = definition();
        edited.sections.reverse();
        edited.sections = edited.sections.filter(
          (section) => section.id !== 'section-2',
        );
        edited.questions = edited.questions.filter(
          (question) => question.id !== 'question-2',
        );
        const editedChoice = edited.questions[1]! as {
          label: { en: string; ar: string };
          choices: string[];
        };
        editedChoice.label.en = 'Updated conditional prompt';
        editedChoice.choices = ['updated-one', 'updated-two'];
        const second = await tx`
          select app_private.save_workspace_form_draft(
            ${fixture.workspaceId},${fixture.formId},2,${tx.json(edited)},${randomUUID()},${fixture.actor},'Your First Step'
          ) as result`;
        expect(second[0]?.result).toMatchObject({ status: 'ok', revision: 3 });
        const stored = await tx`
          select definition from public.form_versions
          where workspace_id=${fixture.workspaceId} and form_id=${fixture.formId} and version_number=3`;
        expect(stored[0]?.definition).toEqual(edited);
        expect(edited.sections.map((section) => section.id)).toEqual([
          'section-3',
          'section-1',
        ]);
        expect(edited.questions.map((question) => question.id)).toEqual([
          'parent',
          'question-1',
        ]);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('keeps retirement blocked for the selected default and replays a completed retirement', async () => {
    await expect(
      db.begin(async (tx) => {
        const fixture = await workspace(tx);
        const blocked = await tx`
          select app_private.retire_workspace_form(
            ${fixture.workspaceId},${fixture.formId},${randomUUID()},${fixture.actor}
          ) as result`;
        expect(blocked[0]?.result).toEqual({ status: 'default_selected' });
        const replacement = randomUUID();
        await tx`insert into public.forms(id,workspace_id,name)
          values(${replacement},${fixture.workspaceId},'Eligible replacement')`;
        await tx`insert into public.form_versions(
          workspace_id,form_id,version_number,terms_policy_version,definition,status
        ) values(
          ${fixture.workspaceId},${replacement},1,'f15-terms-s14-draft-2026-10-30',
          ${tx.json(definition())},'draft'
        )`;
        await tx`select app_private.set_default_onboarding_form(
          ${fixture.workspaceId},${replacement},${fixture.actor}
        )`;
        const requestId = randomUUID();
        const retired = await tx`
          select app_private.retire_workspace_form(
            ${fixture.workspaceId},${fixture.formId},${requestId},${fixture.actor}
          ) as result`;
        expect(retired[0]?.result).toMatchObject({
          status: 'ok',
          formStatus: 'retired',
        });
        const replay = await tx`
          select app_private.retire_workspace_form(
            ${fixture.workspaceId},${fixture.formId},${requestId},${fixture.actor}
          ) as result`;
        expect(replay[0]?.result).toEqual(retired[0]?.result);
        const count =
          await tx`select count(*)::int as count from public.form_versions
          where workspace_id=${fixture.workspaceId} and form_id=${fixture.formId} and status='retired'`;
        expect(count[0]?.count).toBe(1);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('publishes a new immutable version and copies its options and conditional rules', async () => {
    await expect(
      db.begin(async (tx) => {
        const fixture = await workspace(tx);
        const policy = `builder-terms-${fixture.workspaceId}`;
        await tx`insert into app_private.terms_policy_versions(version,policy_kind,status)
          values(${policy},'terms','published')`;
        const saved = await tx`
          select app_private.save_workspace_form_draft(
            ${fixture.workspaceId},${fixture.formId},1,${tx.json(definition())},${randomUUID()},${fixture.actor},'Your First Step'
          ) as result`;
        expect(saved[0]?.result.status).toBe('ok');
        const publishRequest = randomUUID();
        const published = await tx`
          select app_private.publish_workspace_form(${fixture.workspaceId},${fixture.formId},${publishRequest},${fixture.actor}) as result`;
        expect(published[0]?.result).toMatchObject({
          status: 'ok',
          revision: 3,
        });
        const publishReplay = await tx`
          select app_private.publish_workspace_form(${fixture.workspaceId},${fixture.formId},${publishRequest},${fixture.actor}) as result`;
        expect(publishReplay[0]?.result).toEqual(published[0]?.result);
        const version = await tx`
          select status,terms_policy_version,definition from public.form_versions
          where workspace_id=${fixture.workspaceId} and form_id=${fixture.formId} and version_number=3`;
        expect(version[0]).toMatchObject({
          status: 'published',
          terms_policy_version: policy,
          definition: definition(),
        });
        await expect(
          tx.savepoint(
            (sp) => sp`
          update public.form_versions set definition=${sp.json(definition('mutated'))}
          where workspace_id=${fixture.workspaceId} and form_id=${fixture.formId} and version_number=3
        `,
          ),
        ).rejects.toThrow();
        await expect(
          tx.savepoint(
            (sp) => sp`
              delete from public.form_versions
              where workspace_id=${fixture.workspaceId} and form_id=${fixture.formId} and version_number=3
            `,
          ),
        ).rejects.toThrow();
        const copyRequest = randomUUID();
        const copied = await tx`
          select app_private.copy_workspace_form(${fixture.workspaceId},${fixture.formId},${copyRequest},${fixture.actor}) as result`;
        expect(copied[0]?.result).toMatchObject({ status: 'ok', revision: 1 });
        const copyReplay = await tx`
          select app_private.copy_workspace_form(${fixture.workspaceId},${fixture.formId},${copyRequest},${fixture.actor}) as result`;
        expect(copyReplay[0]?.result).toEqual(copied[0]?.result);
        const copies = await tx`select count(*)::int as count from public.forms
          where workspace_id=${fixture.workspaceId} and id=${copied[0]!.result.formId}`;
        expect(copies[0]?.count).toBe(1);
        const copyVersion = await tx`
          select definition,status from public.form_versions
          where workspace_id=${fixture.workspaceId} and form_id=${copied[0]!.result.formId}`;
        expect(copyVersion[0]?.status).toBe('draft');
        expect(copyVersion[0]?.definition).toEqual(
          copied[0]?.result.definition,
        );
        expect(copyVersion[0]?.definition.questions[1]?.choices).toEqual([
          'one',
          'two',
        ]);
        expect(
          copyVersion[0]?.definition.questions[1]?.when.conditions[0]
            ?.questionId,
        ).toBe(copyVersion[0]?.definition.questions[0]?.id);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('keeps assignment snapshot bytes unchanged after draft, publish, retire, and copy RPCs', async () => {
    const clientFixture = await clientContext();
    await expect(
      db.begin(async (tx) => {
        const actor = randomUUID();
        const workspaceId = clientFixture.wsA.id;
        const formId = randomUUID();
        const policy = `builder-snapshot-${workspaceId}`;
        await tx`insert into auth.users(id,email) values(${actor},${`f15-builder-snapshot-${actor}@example.test`})`;
        await tx`insert into public.staff_profiles(user_id,role,display_name) values(${actor},'workspace_owner','Workspace Owner')`;
        await tx`insert into public.workspace_memberships(workspace_id,user_id,granted_by)
          values(${workspaceId},${actor},${actor})`;
        await tx`insert into app_private.terms_policy_versions(version,policy_kind,status)
          values(${policy},'terms','published')`;
        const original = structuredClone(starter);
        await tx`insert into public.forms(id,workspace_id,name)
          values(${formId},${workspaceId},'Snapshot source')`;
        await tx`insert into public.form_versions(
          workspace_id,form_id,version_number,terms_policy_version,definition,status,published_at
        ) values(
          ${workspaceId},${formId},1,${policy},${tx.json(original)},'published',clock_timestamp()
        )`;
        const client = await pending(tx, clientFixture);
        await tx`insert into public.form_assignments(
          workspace_id,client_id,form_id,version_number,terms_policy_version,version_snapshot
        ) values(
          ${workspaceId},${client.id},${formId},1,${policy},${tx.json(original)}
        )`;
        const before = await tx`select terms_policy_version,version_snapshot
          from public.form_assignments
          where workspace_id=${workspaceId} and client_id=${client.id} and form_id=${formId}`;

        const saved = await tx`select app_private.save_workspace_form_draft(
          ${workspaceId},${formId},1,${tx.json(original)},${randomUUID()},${actor},'Snapshot source'
        ) as result`;
        expect(saved[0]?.result.status).toBe('ok');
        const published = await tx`select app_private.publish_workspace_form(
          ${workspaceId},${formId},${randomUUID()},${actor}
        ) as result`;
        expect(published[0]?.result.status).toBe('ok');
        const copied = await tx`select app_private.copy_workspace_form(
          ${workspaceId},${formId},${randomUUID()},${actor}
        ) as result`;
        expect(copied[0]?.result.status).toBe('ok');
        const copiedDefinition = copied[0]?.result
          .definition as typeof original;
        const conditionalIndex = original.questions.findIndex(
          (question) => question.when?.conditions.length,
        );
        const derivedIndex = original.questions.findIndex(
          (question) => question.type === 'derivedChoice',
        );
        const conditionalTargetId =
          original.questions[conditionalIndex]!.when!.conditions[0]!.questionId;
        const conditionalTargetIndex = original.questions.findIndex(
          (question) => question.id === conditionalTargetId,
        );
        const derivedTargetId =
          original.questions[derivedIndex]!.derivedOptions!.sourceQuestionId;
        const derivedTargetIndex = original.questions.findIndex(
          (question) => question.id === derivedTargetId,
        );
        expect(conditionalIndex).toBeGreaterThanOrEqual(0);
        expect(derivedIndex).toBeGreaterThanOrEqual(0);
        expect(
          copiedDefinition.questions[conditionalIndex]!.when!.conditions[0]!
            .questionId,
        ).toBe(copiedDefinition.questions[conditionalTargetIndex]!.id);
        expect(
          copiedDefinition.questions[derivedIndex]!.derivedOptions!
            .sourceQuestionId,
        ).toBe(copiedDefinition.questions[derivedTargetIndex]!.id);
        // An id is the meaning of a question (B04 is the weight), so a copy
        // keeps every one of them.
        expect(copiedDefinition).toEqual(original);
        expect(
          original.questions[conditionalIndex]!.when!.conditions[0]!.questionId,
        ).toBe(conditionalTargetId);
        expect(
          original.questions[derivedIndex]!.derivedOptions!.sourceQuestionId,
        ).toBe(derivedTargetId);
        const retired = await tx`select app_private.retire_workspace_form(
          ${workspaceId},${formId},${randomUUID()},${actor}
        ) as result`;
        expect(retired[0]?.result.status).toBe('ok');

        const after = await tx`select terms_policy_version,version_snapshot
          from public.form_assignments
          where workspace_id=${workspaceId} and client_id=${client.id} and form_id=${formId}`;
        expect(after).toEqual(before);
        const originalVersion = await tx`select status,definition
          from public.form_versions where workspace_id=${workspaceId}
            and form_id=${formId} and version_number=1`;
        expect(originalVersion).toEqual([
          { status: 'published', definition: original },
        ]);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('kills a copy that renames the questions its other questions point to', async () => {
    await withCrashSafeFunctionMutant(
      'app_private.copy_workspace_form(uuid,uuid,uuid,uuid)',
      (body) =>
        body.replace(
          'new_definition:=source_version.definition;',
          `select jsonb_set(source_version.definition,'{questions}',jsonb_agg(
            q.value||jsonb_build_object('id',gen_random_uuid()::text) order by q.ordinality))
            into new_definition
            from jsonb_array_elements(source_version.definition->'questions') with ordinality q;`,
        ),
      async () => {
        let namedAssertionFailed = false;
        const mutationRollback = new Error('rollback T094 copy mutant probe');
        await expect(
          db.begin(async (tx) => {
            const fixture = await workspace(tx);
            const [source] = await tx`
              select definition from public.form_versions
              where workspace_id=${fixture.workspaceId} and form_id=${fixture.formId}
              order by version_number desc limit 1`;
            const copied = await tx`
              select app_private.copy_workspace_form(
                ${fixture.workspaceId},${fixture.formId},${randomUUID()},${fixture.actor}
              ) as result`;
            const sourceDefinition = source!.definition;
            const derivedIndex = sourceDefinition.questions.findIndex(
              (question: { derivedOptions?: { sourceQuestionId?: string } }) =>
                question.derivedOptions?.sourceQuestionId,
            );
            const targetIndex = sourceDefinition.questions.findIndex(
              (question: { id: string }) =>
                question.id ===
                sourceDefinition.questions[derivedIndex]!.derivedOptions!
                  .sourceQuestionId,
            );
            try {
              expect(
                copied[0]?.result.definition.questions[derivedIndex]!
                  .derivedOptions!.sourceQuestionId,
              ).toBe(copied[0]?.result.definition.questions[targetIndex]!.id);
            } catch (error) {
              if (error instanceof Error && error.name === 'AssertionError') {
                namedAssertionFailed = true;
              } else {
                throw error;
              }
            }
            throw mutationRollback;
          }),
        ).rejects.toBe(mutationRollback);
        expect(namedAssertionFailed).toBe(true);
      },
    );
  });

  it('rejects invalid authoring bounds and rolls back a write if its audit append fails', async () => {
    await expect(
      db.begin(async (tx) => {
        const fixture = await workspace(tx);
        const invalidCharLimit = definition();
        (invalidCharLimit.questions[2]! as { charLimit?: number }).charLimit =
          151;
        const validLongTextLimit = definition();
        validLongTextLimit.questions[2]!.type = 'longText';
        (validLongTextLimit.questions[2]! as { charLimit?: number }).charLimit =
          1000;
        const invalidLongTextLimit = definition();
        invalidLongTextLimit.questions[2]!.type = 'longText';
        (
          invalidLongTextLimit.questions[2]! as { charLimit?: number }
        ).charLimit = 1001;
        const acceptedBounds = await tx`
          select app_private.f15_valid_builder_definition(${tx.json(validLongTextLimit)},false) as valid`;
        expect(acceptedBounds[0]?.valid).toBe(true);
        const tooManyPerSection = definition();
        tooManyPerSection.questions = Array.from(
          { length: 21 },
          (_, index) => ({
            id: `bounded-${index}`,
            sectionId: 'section-1',
            type: 'shortText',
            required: false,
            charLimit: 150,
            label: { en: `Prompt ${index}`, ar: 'سؤال' },
          }),
        );
        const tooManyTotal = definition();
        const cyclic = definition();
        (cyclic.questions[1]! as { when?: unknown }).when = {
          mode: 'all',
          conditions: [{ questionId: 'question-1', operator: 'isAnswered' }],
        };
        const executableExtension = definition() as ReturnType<
          typeof definition
        > & {
          script?: string;
        };
        executableExtension.script = 'javascript:alert(1)';
        const unapprovedCopy = definition();
        unapprovedCopy.copyStatus = 'approved';
        const oversizedTitle = definition();
        oversizedTitle.title.en = 'x'.repeat(4097);
        tooManyTotal.sections = Array.from({ length: 4 }, (_, index) => ({
          id: `cap-section-${index}`,
          title: { en: `Section ${index}`, ar: 'أساسيات' },
        }));
        tooManyTotal.questions = Array.from({ length: 61 }, (_, index) => ({
          id: `cap-question-${index}`,
          sectionId: `cap-section-${Math.floor(index / 16)}`,
          type: 'shortText',
          required: false,
          charLimit: 150,
          label: { en: `Prompt ${index}`, ar: 'سؤال' },
        }));
        for (const invalid of [
          invalidCharLimit,
          invalidLongTextLimit,
          tooManyPerSection,
          tooManyTotal,
          cyclic,
          executableExtension,
          unapprovedCopy,
          oversizedTitle,
        ]) {
          const rejected = await tx`
            select app_private.save_workspace_form_draft(
              ${fixture.workspaceId},${fixture.formId},1,${tx.json(invalid)},${randomUUID()},${fixture.actor},'Your First Step'
            ) as result`;
          expect(rejected[0]?.result).toEqual({ status: 'invalid' });
        }
        await tx.unsafe(`create function app_private.f15_test_reject_builder_audit() returns trigger
          language plpgsql set search_path='' as $$ begin
            if new.action='form.draft_saved' then raise exception 'synthetic audit failure'; end if;
            return new;
          end $$`);
        await tx.unsafe(`create trigger f15_test_reject_builder_audit before insert on public.audit_events
          for each row execute function app_private.f15_test_reject_builder_audit()`);
        await expect(
          tx.savepoint(
            (sp) => sp`
          select app_private.save_workspace_form_draft(
            ${fixture.workspaceId},${fixture.formId},1,${tx.json(definition())},${randomUUID()},${fixture.actor},'Your First Step'
          )
        `,
          ),
        ).rejects.toThrow();
        const versions = await tx`
          select version_number from public.form_versions
          where workspace_id=${fixture.workspaceId} and form_id=${fixture.formId}`;
        expect(versions.map((row) => row.version_number)).toEqual([1]);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it.each(['workspace_owner', 'platform_owner', 'trainer'] as const)(
    'allows %s to call the author_forms Builder RPC (pending T049)',
    async (role) => {
      await db
        .begin(async (tx) => {
          const fixture = await workspace(tx);
          if (role !== 'workspace_owner') {
            const userId = randomUUID();
            await tx`insert into auth.users(id,email) values(${userId},${`f15-builder-${role}-${userId}@example.test`})`;
            await tx`insert into public.staff_profiles(user_id,role,display_name) values(${userId},${role},'Fixture Staff')`;
            await tx`insert into public.workspace_memberships(workspace_id,user_id,granted_by)
            values(${fixture.workspaceId},${userId},${fixture.actor})`;
            fixture.actor = userId;
          }
          await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: fixture.actor, role: 'authenticated' })},true)`;
          await tx`set local role authenticated`;
          const result = await tx`
          select public.save_workspace_form_draft(
            ${fixture.workspaceId},${fixture.formId},1,${tx.json(definition())},${randomUUID()},'Your First Step'
          ) as result`;
          expect(result[0]?.result).toMatchObject({ status: 'ok' });
          throw rollback;
        })
        .catch((error) => {
          if (error !== rollback) throw error;
        });
    },
  );

  it('does not copy a form across workspaces', async () => {
    await expect(
      db.begin(async (tx) => {
        const target = await workspace(tx);
        const foreign = await workspace(tx);
        const result = await tx`
          select app_private.copy_workspace_form(
            ${target.workspaceId},${foreign.formId},${randomUUID()},${target.actor}
          ) as result`;
        expect(result[0]?.result).toEqual({ status: 'missing' });
        const created = await tx`
          select count(*)::int as count from public.forms where workspace_id=${target.workspaceId}`;
        expect(created[0]?.count).toBe(1);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('denies Sales and unknown callers across every Builder RPC without revealing a form', async () => {
    await db
      .begin(async (tx) => {
        const fixture = await workspace(tx);
        await tx`update public.staff_profiles set role='sales' where user_id=${fixture.actor}`;
        await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: fixture.actor, role: 'authenticated' })},true)`;
        await tx`set local role authenticated`;
        const sales = await tx`
        select public.save_workspace_form_draft(
          ${fixture.workspaceId},${fixture.formId},1,${tx.json(definition())},${randomUUID()},'Your First Step'
        ) as result`;
        expect(sales[0]?.result).toBeNull();
        const salesPublish = await tx`select public.publish_workspace_form(
          ${fixture.workspaceId},${fixture.formId},${randomUUID()}
        ) as result`;
        const salesRetire = await tx`select public.retire_workspace_form(
          ${fixture.workspaceId},${fixture.formId},${randomUUID()}
        ) as result`;
        const salesCopy = await tx`select public.copy_workspace_form(
          ${fixture.workspaceId},${fixture.formId},${randomUUID()}
        ) as result`;
        expect([
          salesPublish[0]?.result,
          salesRetire[0]?.result,
          salesCopy[0]?.result,
        ]).toEqual([null, null, null]);
        const unknown = randomUUID();
        await tx`reset role`;
        await tx`insert into auth.users(id,email) values(${unknown},${`f15-builder-unknown-${unknown}@example.test`})`;
        await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: unknown, role: 'authenticated' })},true)`;
        await tx`set local role authenticated`;
        const unknownResult = await tx`
        select public.save_workspace_form_draft(
          ${fixture.workspaceId},${fixture.formId},1,${tx.json(definition())},${randomUUID()},'Your First Step'
        ) as result`;
        expect(unknownResult[0]?.result).toBeNull();
        const unknownPublish = await tx`select public.publish_workspace_form(
          ${fixture.workspaceId},${fixture.formId},${randomUUID()}
        ) as result`;
        const unknownRetire = await tx`select public.retire_workspace_form(
          ${fixture.workspaceId},${fixture.formId},${randomUUID()}
        ) as result`;
        const unknownCopy = await tx`select public.copy_workspace_form(
          ${fixture.workspaceId},${fixture.formId},${randomUUID()}
        ) as result`;
        expect([
          unknownPublish[0]?.result,
          unknownRetire[0]?.result,
          unknownCopy[0]?.result,
        ]).toEqual([null, null, null]);
        await tx`reset role`;
        const forms = await tx`select count(*)::int as count from public.forms
          where workspace_id=${fixture.workspaceId}`;
        expect(forms[0]?.count).toBe(1);
        throw rollback;
      })
      .catch((error) => {
        if (error !== rollback) throw error;
      });
  });
});
