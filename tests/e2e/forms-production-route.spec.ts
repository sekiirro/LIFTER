import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { admin, checked } from '../integration/harness';
import { testStaffDisplayName } from '../helpers/staff-display-name';

// The studio itself is covered by forms-studio.spec.ts.
const runTag = `f15-route-${randomUUID()}`;

test('anonymous and Sales users receive no production Forms content', async ({
  page,
}) => {
  await page.goto('/forms');
  await expect(page).toHaveURL(/\/login(?:\?|$)/u);

  const salesEmail = `${runTag}-sales@example.test`;
  const salesPassword = `F15-${randomUUID()}-aA1!`;
  const created = await admin().auth.admin.createUser({
    email: salesEmail,
    password: salesPassword,
    email_confirm: true,
  });
  if (created.error || !created.data.user)
    throw new Error('Could not create synthetic Sales fixture');
  checked(
    await admin().from('staff_profiles').insert({
      user_id: created.data.user.id,
      role: 'sales',
      display_name: testStaffDisplayName(),
    }),
  );
  const origin = test.info().project.use.baseURL;
  if (typeof origin !== 'string')
    throw new Error('Playwright baseURL is required');
  await page.context().addCookies([
    { name: 'lifter_locale', value: 'en', url: origin },
    { name: 'lifter_theme', value: 'light', url: origin },
  ]);
  await page.goto('/login');
  const signInForm = page.locator('form').filter({
    has: page.getByLabel('Password', { exact: true }),
  });
  await signInForm.getByLabel('Email', { exact: true }).fill(salesEmail);
  await signInForm.getByLabel('Password', { exact: true }).fill(salesPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/$/u);
  await page.goto('/forms');
  await expect(
    page.getByRole('heading', { name: 'Forms', exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText(
    /form templates|builder/u,
  );
});
