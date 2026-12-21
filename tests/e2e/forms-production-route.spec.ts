import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { admin, checked, sql } from '../integration/harness';
import { testStaffDisplayName } from '../helpers/staff-display-name';

const screenshotDir = join(tmpdir(), 'lifter-s26-f15-forms-route-r3');
const runTag = `f15-route-${randomUUID()}`;
const db = sql();
let workspaceId = '';
let userId = '';
let email = '';
let password = '';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  mkdirSync(screenshotDir, { recursive: true });
  email = `${runTag}@example.test`;
  password = `F15-${randomUUID()}-aA1!`;
  const created = await admin().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (created.error || !created.data.user)
    throw new Error('Could not create synthetic Forms staff fixture');
  userId = created.data.user.id;
  checked(
    await admin().from('staff_profiles').insert({
      user_id: userId,
      role: 'workspace_owner',
      display_name: testStaffDisplayName(),
    }),
  );
  const workspace = checked(
    await admin()
      .from('workspaces')
      .insert({
        name: `${runTag} workspace`,
        slug: runTag,
        created_by: userId,
      })
      .select('id')
      .single(),
  );
  if (!workspace) throw new Error('Synthetic Forms workspace missing');
  workspaceId = workspace.id as string;
  checked(
    await admin().from('workspace_memberships').insert({
      workspace_id: workspaceId,
      user_id: userId,
      granted_by: userId,
    }),
  );
  const versions = await db`
    insert into app_private.branding_published_versions(workspace_id,sequence,fields,published_by,published_at)
    values(${workspaceId},1,${db.json({ name: `${runTag} brand`, color: '#365A78' })},${userId},now())
    returning id`;
  await db`
    insert into app_private.branding_current_publications(workspace_id,version_id)
    values(${workspaceId},${versions[0]!.id})`;
});

test.afterAll(async () => {
  if (workspaceId) {
    await db`delete from app_private.branding_current_publications where workspace_id=${workspaceId}`;
    await db`delete from app_private.branding_published_versions where workspace_id=${workspaceId}`;
  }
  // Keep the run-tagged workspace/owner because its immutable audit rows and
  // the workspace's created_by reference must remain attributable.
  await db.end();
});

async function signIn(page: Page) {
  const origin = test.info().project.use.baseURL;
  if (typeof origin !== 'string') {
    throw new Error(
      'Forms route E2E requires the configured Playwright baseURL',
    );
  }
  await page.context().addCookies([
    { name: 'lifter_locale', value: 'en', url: origin },
    { name: 'lifter_theme', value: 'light', url: origin },
  ]);
  await page.goto('/login');
  const signInForm = page.locator('form').filter({
    has: page.getByLabel('Password', { exact: true }),
  });
  await signInForm.getByLabel('Email', { exact: true }).fill(email);
  await signInForm.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/$/u);
  await expect(
    page.getByRole('link', { name: 'Forms', exact: true }),
  ).toBeVisible();
  await page.context().addCookies([
    { name: 'lifter_locale', value: 'en', url: origin },
    { name: 'lifter_theme', value: 'light', url: origin },
  ]);
}

test('production Forms is authenticated, workspace-scoped, bilingual, and accessible', async ({
  page,
}) => {
  test.setTimeout(600_000);
  await signIn(page);
  const origin = test.info().project.use.baseURL;
  if (typeof origin !== 'string') {
    throw new Error(
      'Forms route E2E requires the configured Playwright baseURL',
    );
  }
  for (const locale of ['ar', 'en'] as const) {
    for (const theme of ['light', 'dark'] as const) {
      for (const width of [390, 1440] as const) {
        await page.setViewportSize({
          width,
          height: width === 390 ? 844 : 1000,
        });
        await page.context().addCookies([
          { name: 'lifter_locale', value: locale, url: origin },
          { name: 'lifter_theme', value: theme, url: origin },
        ]);
        await page.goto(`/forms?workspace=${workspaceId}`);
        await expect(
          page.getByRole('heading', {
            level: 1,
            name: locale === 'en' ? 'Forms' : 'الاستمارات',
          }),
        ).toBeVisible();
        await expect(page.getByText(/mock preview/i)).toHaveCount(0);
        await expect(page.locator('html')).toHaveAttribute(
          'dir',
          locale === 'ar' ? 'rtl' : 'ltr',
        );
        // The starter form opens with both titles editable and its outline listed.
        await page.locator('[data-form-id]').first().click();
        await page
          .getByRole('button', { name: locale === 'en' ? 'Both' : /^الاتنين/u })
          .click();
        await expect(page.locator('.tfs-title-input[lang="en"]')).toBeVisible();
        await expect(page.locator('.tfs-title-input[lang="ar"]')).toHaveValue(
          'خطوتك الأولى',
        );
        await expect(page.locator('[data-qid]').first()).toBeVisible();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        ).toBe(true);
        const violations = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        expect(violations.violations).toEqual([]);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({
          path: join(screenshotDir, `${locale}-${theme}-${width}.png`),
          fullPage: true,
        });
      }
    }
  }

  await page.context().addCookies([
    { name: 'lifter_locale', value: 'en', url: origin },
    { name: 'lifter_theme', value: 'light', url: origin },
  ]);
  await page.goto(`/forms?workspace=${workspaceId}`);
  await page.getByRole('button', { name: 'New form' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  const card = page.locator('[data-form-id]').first();
  await card.focus();
  expect(
    await card.evaluate((element) => getComputedStyle(element).outlineStyle),
  ).not.toBe('none');
  await card.click();
  await page
    .getByRole('textbox', { name: 'Form title' })
    .fill(`Your First Step ${runTag}`);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
});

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

test('production Builder keeps its tools in view and supports keyboard reordering', async ({
  page,
}) => {
  await signIn(page);
  const origin = test.info().project.use.baseURL;
  if (typeof origin !== 'string')
    throw new Error('Playwright baseURL is required');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.context().addCookies([
    { name: 'lifter_locale', value: 'en', url: origin },
    { name: 'lifter_theme', value: 'light', url: origin },
  ]);
  await page.goto(`/forms?workspace=${workspaceId}`);
  await page.locator('[data-form-id]').first().click();

  // Save stays reachable after scrolling the document.
  await page.evaluate(() => window.scrollTo(0, 1200));
  await expect(
    page.getByRole('button', { name: 'Save', exact: true }),
  ).toBeInViewport();

  const outlineToggle = page.getByRole('button', { name: 'Outline' });
  if ((await outlineToggle.getAttribute('aria-pressed')) !== 'true')
    await outlineToggle.click();
  await expect(outlineToggle).toHaveAttribute('aria-pressed', 'true');
  const outlines = page.locator('.tfs-outline-list');
  const outlineCount = await outlines.count();
  const outlineVisibility = await outlines.evaluateAll((nodes) =>
    nodes.map((node) => node.getClientRects().length > 0),
  );
  console.log('Builder outlines:', {
    count: outlineCount,
    visible: outlineVisibility,
  });
  const outline = outlines.filter({ visible: true });
  await expect(outline).toHaveCount(1);
  const rows = outline.locator('[data-outline]');
  expect(await rows.count()).toBeGreaterThan(1);
  const currentRows = page.locator('.tfs-outline-list:visible [data-outline]');
  const allIds = await currentRows.evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute('data-outline')),
  );
  await expect(rows.first()).toHaveAttribute(
    'aria-keyshortcuts',
    /Alt\+ArrowDown/u,
  );
  const movingIndex = 2;
  const movedId = await rows.nth(movingIndex).getAttribute('data-outline');
  const displacedId = await rows
    .nth(movingIndex + 1)
    .getAttribute('data-outline');
  const globalIndex = allIds.indexOf(movedId);
  await rows.nth(movingIndex).focus();
  await expect(rows.nth(movingIndex)).toBeFocused();
  await page.keyboard.press('Alt+ArrowDown');
  await expect(currentRows.nth(globalIndex + 1)).toHaveAttribute(
    'data-outline',
    movedId ?? '',
  );
  await expect(currentRows.nth(globalIndex)).toHaveAttribute(
    'data-outline',
    displacedId ?? '',
  );
});
