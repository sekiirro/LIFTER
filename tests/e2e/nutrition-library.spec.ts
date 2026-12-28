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
  // Contrast is measured on what stands still, not on a plan that is still opening.
  await page.emulateMedia({ reducedMotion: 'reduce' });

  await page.goto(`/food-library?${workspace}`);
  await expect(
    page.getByRole('heading', { name: 'Food library' }),
  ).toBeVisible();
  const search = page.getByRole('combobox', { name: /^Find a food/ });
  // Typed before the page has come alive, the first letters would be lost.
  await expect(async () => {
    await search.fill('zzqxvw');
    await expect(page.getByText('No “zzqxvw”.')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });

  await page.goto(`/nutrition-templates?${workspace}`);
  await expect(
    page.getByRole('heading', { name: 'Nutrition templates' }),
  ).toBeVisible();
  const template = page.getByRole('button', { name, exact: true });
  await expect(template).toBeVisible();
  await template.click();
  expect(
    (
      await new AxeBuilder({ page })
        .include('main.d3')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByTestId('nutrition-lab')).toBeVisible();
  await expect(
    page.getByRole('textbox', { name: 'Template name' }),
  ).toHaveValue(name);
  await expect(page.getByTestId('save-template')).toBeVisible();
});
