import { createServerClient } from '@supabase/ssr';
import {
  expect as strict,
  test,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { omitApiKeyBearer } from '../../lib/supabase/api-key-fetch';

/* Owner, 2026-12-28: a day under 800 kcal blocks publishing. Every other warning is acknowledged first, also under 18 and
   underweight with a deficit. The client here is both. */
const expect = strict.configure({ timeout: 20_000 });
test.skip(
  !process.env.LIFTER_SUPABASE_STACK,
  'Requires a disposable local Supabase fixture stack.',
);
test.describe.configure({ mode: 'serial', timeout: 90_000 });
test.use({
  actionTimeout: 20_000,
  viewport: { width: 1440, height: 900 },
});

type Fixture = Awaited<
  ReturnType<
    typeof import('../integration/registration-approval-fixture').clientContext
  >
>;
let fixture: Fixture;
let db: ReturnType<typeof import('../integration/client-notes-fixture').sql>;
let clientId: string;
let planId: string;
let foodId: string;

/** 1,897.5 kcal of food, beside whatever target is asked for. */
const plan = (kcal: string) => ({
  schemaVersion: 1,
  structure: 'single_day',
  implicitDayTypeId: 'every',
  dayTypes: [
    {
      id: 'every',
      name: { ar: 'كل يوم', en: 'Every day' },
      trainingDay: false,
      targets: { kcal, protein: '150', carbs: '200', fat: '60' },
    },
  ],
  meals: [
    {
      id: randomUUID(),
      name: { ar: 'غدا', en: 'Lunch' },
      note: null,
      recipeUrl: null,
      items: [
        {
          id: randomUUID(),
          foodId,
          foodVersion: 1,
          quantity: { value: '1150', unit: { kind: 'basis', value: 'g' } },
          note: null,
          alternatives: [],
        },
      ],
    },
  ],
  title: { ar: 'خطة', en: 'Safety plan' },
  notes: null,
});

test.beforeAll(async () => {
  const { clientContext, graph } =
    await import('../integration/registration-approval-fixture');
  const { sql } = await import('../integration/client-notes-fixture');
  const { seedSubmittedIntake } =
    await import('../integration/f17-plan-publish-fixture');
  fixture = await clientContext();
  db = sql();
  foodId = randomUUID();
  const seeded = await db.begin(async (tx) => {
    const made = await graph(tx, fixture);
    await tx`insert into public.foods (id, created_by, current_version)
      values (${foodId}, ${fixture.trainerA.userId}, 1)`;
    await tx`insert into public.food_versions (
        food_id, version, payload, created_by, name_ar, name_en, basis,
        product_identity_norm, preparation_identity_norm, weighing_state,
        kcal, protein_g, carbohydrate_g, fat_g, fiber_g
      ) values (
        ${foodId}, 1, '{}'::jsonb, ${fixture.trainerA.userId},
        'دجاج مشوي', 'Grilled Chicken', 'g',
        ${`chicken:${foodId}`}, 'grilled', 'cooked', 165, 31, 0, 3.6, null
      )`;
    await tx`insert into public.food_serving_units (
        food_id, food_version, basis, unit_key, label_ar, label_en, basis_qty
      ) values (${foodId}, 1, 'g', 'g', 'جرام', 'Gram', 1)`;
    return made;
  });
  clientId = seeded.client;
  await db.begin((tx) =>
    seedSubmittedIntake(
      tx,
      fixture.wsA.id,
      clientId,
      {
        authoritative: true,
        subscriptionId: seeded.subscription,
        deadlineAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      },
      {
        B02: '16',
        B04: '55',
        B06: 'male',
        N02: '180',
        N03: 'light',
        N04: 'Peanuts',
        T03: '3',
        T04: '60',
      },
    ),
  );
  const made = await fixture.trainerA.client.rpc('create_plan_draft', {
    p_workspace_id: fixture.wsA.id,
    p_client_id: clientId,
    p_plan_kind: 'nutrition',
    p_content: plan('700'),
    p_operation_key: randomUUID(),
  });
  if (made.error) throw new Error(made.error.message);
  planId = made.data as string;
});
test.afterAll(async () => db?.end());

async function review(page: Page, context: BrowserContext, baseURL: string) {
  const { loadEnv } = await import('../integration/harness');
  const env = loadEnv();
  const session = (await fixture.trainerA.client.auth.getSession()).data
    .session;
  if (!session) throw new Error('Missing trainer session.');
  const cookies: { name: string; value: string; url: string }[] = [];
  const cookieClient = createServerClient(env.apiUrl, env.anonKey, {
    global: { fetch: omitApiKeyBearer(env.anonKey) },
    cookies: {
      getAll: () => [],
      setAll: (values) => {
        for (const { name, value } of values)
          cookies.push({ name, value, url: baseURL });
      },
    },
  });
  expect((await cookieClient.auth.setSession(session)).error).toBeNull();
  await context.addCookies([
    ...cookies,
    { name: 'lifter_locale', value: 'en', url: baseURL },
  ]);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(
    `/clients/${clientId}?tab=nutrition&workspace=${fixture.wsA.id}`,
  );
  await expect(
    page.locator('[data-testid=nutrition-lab]:not([data-waiting])'),
  ).toBeVisible();
  await page.getByTestId('publish-plan').click();
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByRole('heading', { name: 'Worth a look' }),
  ).toBeVisible();
  return dialog;
}
const revisions = async () =>
  Number(
    (
      await db`select count(*)::int as n from public.plan_revisions where plan_id=${planId}`
    )[0]!.n,
  );

test('a day under 800 kcal cannot be published', async ({
  page,
  context,
  baseURL,
}) => {
  const dialog = await review(page, context, baseURL!);
  await expect(dialog.locator('[data-code=below-800]')).toContainText(
    'Stops publishing',
  );
  await expect(
    dialog.getByText('The plan cannot be sent while a day is under 800 kcal'),
  ).toBeVisible();
  await expect(dialog.getByRole('checkbox')).toHaveCount(0);
  await expect(
    dialog.getByRole('button', { name: 'Publish plan' }),
  ).toBeDisabled();
  expect(await revisions()).toBe(0);
});

test('under 18, underweight and an allergy are acknowledged first, then the plan is sent', async ({
  page,
  context,
  baseURL,
}) => {
  const saved = await fixture.trainerA.client.rpc('save_plan_draft', {
    p_plan_id: planId,
    p_expected_draft_version: 1,
    p_content: plan('1900'),
    p_operation_key: randomUUID(),
  });
  expect(saved.error).toBeNull();
  const dialog = await review(page, context, baseURL!);
  await expect(dialog.getByText(/Has an allergy: Peanuts/)).toBeVisible();
  await expect(dialog.locator('[data-code=under-18]')).toBeVisible();
  await expect(dialog.locator('[data-code=underweight-loss]')).toBeVisible();
  await expect(dialog.locator('[data-code=below-800]')).toHaveCount(0);
  const send = dialog.getByRole('button', { name: 'Publish plan' });
  await expect(send).toBeDisabled();
  await dialog
    .getByRole('checkbox', { name: /^I reviewed the warnings/ })
    .check();
  await expect(send).toBeEnabled();
  await send.click({ delay: 1_300 });
  await expect(dialog.getByText('Delivered')).toBeVisible();
  expect(await revisions()).toBe(1);
});
