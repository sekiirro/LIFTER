import AxeBuilder from '@axe-core/playwright';
import { createServerClient } from '@supabase/ssr';
import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { blankNutritionDocument } from '../../lib/plans/nutrition/blank';
import { omitApiKeyBearer } from '../../lib/supabase/api-key-fetch';

test('a trainer puts a saved template into a client’s empty draft, and takes it back', async ({
  page,
  context,
  baseURL,
}) => {
  test.skip(
    !process.env.LIFTER_SUPABASE_STACK,
    'Requires a disposable local Supabase fixture stack.',
  );
  test.setTimeout(90_000);
  if (!baseURL) throw new Error('Playwright base URL is required.');
  const { loadEnv } = await import('../integration/harness');
  const { clientNotesFixture } =
    await import('../integration/client-notes-fixture');
  const env = loadEnv();
  const fixture = await clientNotesFixture();
  const { client } = fixture.context.trainerA;
  const session = (await client.auth.getSession()).data.session;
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

  const name = `Picker fixture ${randomUUID().slice(0, 8)}`;
  const saved = await client.rpc('create_nutrition_workspace_template', {
    p_workspace_id: fixture.workspaceId,
    p_display_name: name,
    p_document: {
      ...blankNutritionDocument(randomUUID()),
      meals: [
        {
          id: randomUUID(),
          name: { ar: 'الفطار', en: 'Breakfast from a template' },
          note: null,
          recipeUrl: null,
          items: [],
        },
      ],
    },
    p_schema_version: 1,
    p_operation_key: randomUUID(),
  });
  expect(saved.error).toBeNull();
  const draft = await client.rpc('create_plan_draft', {
    p_workspace_id: fixture.workspaceId,
    p_client_id: fixture.clientId,
    p_plan_kind: 'nutrition',
    p_content: {
      ...blankNutritionDocument(randomUUID()),
      title: { ar: 'خطة العميل', en: 'The client’s own plan' },
    },
    p_operation_key: randomUUID(),
  });
  expect(draft.error).toBeNull();
  const content = async () =>
    (
      await fixture.db`select content from public.plan_drafts where plan_id = ${draft.data as string}`
    )[0]!.content as {
      title: { en: string };
      meals: { name: { en: string } }[];
    };

  // Contrast is measured on what stands still, not on a plan that is still opening.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(
    `/clients/${fixture.clientId}?tab=nutrition&workspace=${fixture.workspaceId}`,
  );
  const opener = page.getByRole('button', {
    name: 'From a template or a client’s plan',
  });
  const picker = page.getByRole('dialog');
  // On a slow computer the button is drawn before it listens, and the first press is lost.
  await expect(async () => {
    if (!(await picker.isVisible())) await opener.click({ timeout: 1_000 });
    await expect(picker).toBeVisible({ timeout: 2_000 });
  }).toPass();
  await picker.getByRole('button', { name, exact: true }).click();
  await expect(picker.getByText('Breakfast from a template')).toBeVisible();
  expect(
    (
      await new AxeBuilder({ page })
        .include('.d3-picker')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze()
    ).violations,
  ).toEqual([]);
  await picker.getByRole('button', { name: 'Use this plan' }).click();
  await expect(picker).toBeHidden();
  await expect
    .poll(async () => (await content()).meals.map((meal) => meal.name.en))
    .toEqual(['Breakfast from a template']);
  expect((await content()).title.en).toBe('The client’s own plan');

  await page
    .getByLabel('Plan', { exact: true })
    .getByRole('button', { name: 'Undo', exact: true })
    .click();
  await expect.poll(async () => (await content()).meals.length).toBe(0);
  await fixture.close();
});
