import AxeBuilder from '@axe-core/playwright';
import { createServerClient } from '@supabase/ssr';
import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { blankNutritionDocument } from '../../lib/plans/nutrition/blank';
import { omitApiKeyBearer } from '../../lib/supabase/api-key-fetch';

test('workspace owner browses shared food and opens a saved nutrition template in the Lab', async ({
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

  const { loadEnv, twoWorkspaceFixture } =
    await import('../integration/harness');
  const env = loadEnv();
  const { wsA, woA } = await twoWorkspaceFixture();
  const auth = await woA.client.auth.getSession();
  const session = auth.data.session;
  if (!session) throw new Error('Missing workspace owner session.');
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
  const browserSession = await cookieClient.auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  });
  expect(browserSession.error).toBeNull();
  await context.addCookies([
    ...cookies,
    { name: 'lifter_locale', value: 'en', url: baseURL },
  ]);

  const name = `Nutrition Library fixture ${randomUUID()}`;
  const created = await woA.client.rpc('create_nutrition_workspace_template', {
    p_workspace_id: wsA.id,
    p_display_name: name,
    p_document: blankNutritionDocument(randomUUID()),
    p_schema_version: 1,
    p_operation_key: randomUUID(),
  });
  expect(created.error).toBeNull();
  const workspace = `workspace=${wsA.id}`;

  await page.goto(`/food-library?${workspace}`);
  await expect(
    page.getByRole('heading', { name: 'Food library' }),
  ).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Search foods' });
  await search.fill('nutrition-library-fixture-no-food-match');
  await search.press('Enter');
  await expect(
    page.locator('main.nutrition-library').getByRole('status'),
  ).toContainText('No results');

  await page.goto(`/nutrition-templates?${workspace}`);
  await expect(
    page.getByRole('heading', { name: 'Nutrition templates' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  expect(
    (
      await new AxeBuilder({ page })
        .include('main.nutrition-library')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.getByRole('link', { name: 'Edit in Lab' }).click();
  await expect(page.getByTestId('nutrition-lab')).toBeVisible();
  await expect(
    page.getByRole('textbox', { name: 'Template name' }),
  ).toHaveValue(name);
  await expect(
    page.getByRole('button', { name: 'Save template', exact: true }),
  ).toBeVisible();
});
