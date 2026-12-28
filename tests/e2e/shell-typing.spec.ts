import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { admin, checked, sql } from '../integration/harness';
import { seedTrainingExercise } from '../integration/support/training-day';
import { testStaffDisplayName } from '../helpers/staff-display-name';

/**
 * A browser drops key presses while a view transition runs, and one used to run on every update inside a page of the
 * workspace owner's shell. Typing must start none and lose nothing; going to another page still starts one.
 */
const db = sql();
const tag = `typing-${randomUUID()}`;
const password = `Typing-${randomUUID()}-aA1!`;
let workspaceId = '';

test.beforeAll(async () => {
  const people: string[] = [];
  for (const [i, role] of (
    ['workspace_owner', 'trainer', 'trainer', 'sales'] as const
  ).entries()) {
    const created = await admin().auth.admin.createUser({
      email: `${tag}-${i}@example.test`,
      password,
      email_confirm: true,
    });
    if (created.error || !created.data.user)
      throw new Error('Could not create a synthetic staff member');
    const userId = created.data.user.id;
    people.push(userId);
    checked(
      await admin().from('staff_profiles').insert({
        user_id: userId,
        role,
        display_name: testStaffDisplayName(),
      }),
    );
    if (!i)
      workspaceId = checked(
        await admin()
          .from('workspaces')
          .insert({ name: 'Typing e2e', slug: tag, created_by: userId })
          .select('id')
          .single(),
      )!.id as string;
    checked(
      await admin().from('workspace_memberships').insert({
        workspace_id: workspaceId,
        user_id: userId,
        granted_by: people[0],
      }),
    );
  }
  // An empty library has no search field.
  await seedTrainingExercise(db, people[0]!);
});
test.afterAll(() => db.end());

const started = (page: Page) =>
  page.evaluate(() => (window as unknown as { __moves: number }).__moves);

test('keeps every letter typed fast, and still animates from page to page', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const url = test.info().project.use.baseURL!;
  await page
    .context()
    .addCookies([{ name: 'lifter_locale', value: 'en', url }]);
  await page.addInitScript(() => {
    const w = window as unknown as { __moves: number };
    w.__moves = 0;
    const real = Document.prototype.startViewTransition;
    if (real)
      Document.prototype.startViewTransition = function (
        this: Document,
        ...args
      ) {
        w.__moves += 1;
        return real.apply(this, args);
      };
  });
  await page.goto('/login');
  const form = page
    .locator('form')
    .filter({ has: page.getByLabel('Password', { exact: true }) });
  await form.getByLabel('Email', { exact: true }).fill(`${tag}-0@example.test`);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/$/u);

  const text = 'nour hassan el sayed '.repeat(3);
  for (const path of ['/team', '/food-library', '/exercise-library']) {
    await page.goto(`${path}?workspace=${workspaceId}`);
    const box = page
      .locator('[data-slot=page-transition]')
      .locator('input[type=search], input[type=text], input:not([type])')
      .first();
    await expect(box).toBeVisible();
    await page.waitForLoadState('networkidle');
    await box.click();
    const before = await started(page);
    await page.keyboard.type(text, { delay: 25 });
    await expect(box, path).toHaveValue(text);
    expect((await started(page)) - before, path).toBe(0);
  }

  const before = await started(page);
  await page.locator('a[href*="/packages"]:visible').first().click();
  await expect(page).toHaveURL(/\/packages/u);
  await expect.poll(() => started(page)).toBeGreaterThan(before);
});
