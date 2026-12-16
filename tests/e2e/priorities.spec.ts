/*
 * Priorities workspace (spec 033). Runs against a seeded local stack with the synthetic
 * "P9 Cairo Studio" (populated) and "P9 Alexandria Studio" (empty) workspaces.
 * The one write (read, then unread again) restores the row it touched.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';

const origin = process.env.PLAYWRIGHT_BASE_URL!;
const stack = (process.env.LIFTER_SUPABASE_STACK ?? 'c').toUpperCase();

function owner() {
  const row = readFileSync(
    `C:/Users/NEW LAP/.lifter/p9/datasets/credentials-stack${stack}.md`,
    'utf8',
  )
    .split(/\r?\n/)
    .find((line) => line.startsWith('| workspace_owner |'));
  const [, email, password] = (row ?? '')
    .split('|')
    .slice(1, -1)
    .map((cell) => cell.trim());
  if (!email || !password) throw new Error('Missing owner credentials row.');
  return { email, password };
}

const ids: Record<string, string> = {};

test.beforeAll(async () => {
  const sql = postgres(process.env.SUPABASE_DB_URL!, { max: 1 });
  try {
    const rows = await sql<{ id: string; name: string }[]>`
      select w.id, w.name from public.workspaces w
      join public.workspace_memberships wm on wm.workspace_id = w.id
      join auth.users u on u.id = wm.user_id
      where u.email = ${owner().email} and w.name like 'P9 %'`;
    for (const row of rows) ids[row.name] = row.id;
  } finally {
    await sql.end();
  }
  expect(ids['P9 Cairo Studio']).toBeTruthy();
  expect(ids['P9 Alexandria Studio']).toBeTruthy();
});

test.describe.configure({ mode: 'serial', timeout: 120_000 });
test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ context, page }) => {
  await context.addCookies([
    { name: LOCALE_COOKIE, value: 'en', url: origin },
    { name: THEME_COOKIE, value: 'light', url: origin },
  ]);
  const credential = owner();
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.locator('input[type="email"]').fill(credential.email);
  await page.locator('input[type="password"]').fill(credential.password);
  await page.locator('button[type="submit"]').first().click();
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/u, { timeout: 30_000 });
});

const main = (page: Page) => page.locator('main.pr.prio');
const rows = (page: Page) => main(page).locator('.list .row');
const badge = (page: Page) => page.getByTestId('staff-notifications-badge');

async function open(page: Page, workspace: string, extra = '') {
  await page.goto(`/priority?workspace=${ids[workspace]}${extra}`);
  await expect(
    main(page).locator('.list .row, .lstate h2').first(),
  ).toBeVisible({ timeout: 60_000 });
}

test('a foreign workspace id reveals nothing', async ({ page }) => {
  await page.goto('/priority?workspace=00000000-0000-4000-8000-000000000000');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('.list .row')).toHaveCount(0);
});

test('switching workspace never shows the previous one', async ({ page }) => {
  await open(page, 'P9 Cairo Studio');
  const name = await rows(page).first().locator('.nm').innerText();
  await open(page, 'P9 Alexandria Studio');
  await expect(main(page).locator('.lstate h2')).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText(name, { exact: true })).toHaveCount(0);
  await expect(badge(page)).toHaveCount(0);
  await page.getByTestId('staff-notifications-bell').click();
  await expect(page.locator('.bpanel .brow')).toHaveCount(0);
});

test('read state persists and stays in step with the bell', async ({
  page,
}) => {
  await open(page, 'P9 Cairo Studio');
  const before = Number(await badge(page).innerText());
  expect(before).toBeGreaterThan(0);
  const key = await main(page)
    .locator('.list .it:has(.row:not(.read)) .hit')
    .first()
    .getAttribute('data-hit');
  const row = main(page).locator(`.list .it:has([data-hit="${key}"]) .row`);
  try {
    await row.hover();
    await row.locator('button.mr').click();
    await expect(row).toHaveClass(/\bread\b/);
    await expect(badge(page)).toHaveText(String(before - 1));
    // The row flips optimistically; reload only after the write has landed.
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1500);
    await page.reload();
    await expect(row).toHaveClass(/\bread\b/, { timeout: 60_000 });
    await expect(badge(page)).toHaveText(String(before - 1));
  } finally {
    // Restore only what this test actually changed.
    if (await row.evaluate((e) => e.classList.contains('read'))) {
      await row.locator('.hit').click();
      await page
        .locator('.insp')
        .getByRole('button', { name: 'Mark as unread' })
        .click();
      await expect(row).not.toHaveClass(/\bread\b/);
      await expect(badge(page)).toHaveText(String(before));
      // Optimistic again: prove the restore reached the server.
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(1500);
      await page.reload();
      await expect(row).not.toHaveClass(/\bread\b/, { timeout: 60_000 });
    }
  }
});

test('filters, search, keyboard and deep links', async ({ page }) => {
  await open(page, 'P9 Cairo Studio');
  const all = await rows(page).count();
  const chip = main(page).locator('.chips .chip:not(.all):not([disabled])');
  await chip.first().click();
  await expect(chip.first()).toHaveAttribute('aria-pressed', 'true');
  await chip.first().click();

  await page.keyboard.press('/');
  await expect(
    main(page).locator('input[type="search"], .search input'),
  ).toBeFocused();
  await page.keyboard.type('zzzz-no-match');
  await expect(rows(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(rows(page)).toHaveCount(all);

  const first = rows(page).first().locator('.hit');
  await first.click();
  await first.focus();
  await page.keyboard.press('ArrowDown');
  await expect(rows(page).nth(1).locator('.hit')).toBeFocused();
  await page.keyboard.press('k');
  await expect(first).toBeFocused();

  const key = await rows(page).nth(1).locator('.hit').getAttribute('data-hit');
  await open(page, 'P9 Cairo Studio', `&item=${encodeURIComponent(key!)}`);
  await expect(main(page).locator(`[data-hit="${key}"]`)).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(page).not.toHaveURL(/item=/);
});

for (const theme of ['light', 'dark'] as const)
  for (const lang of ['en', 'ar'] as const)
    test(`no axe violations (${lang}, ${theme})`, async ({ context, page }) => {
      await context.addCookies([
        { name: LOCALE_COOKIE, value: lang, url: origin },
        { name: THEME_COOKIE, value: theme, url: origin },
      ]);
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
      await open(page, 'P9 Cairo Studio');
      const tags = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];
      const list = await new AxeBuilder({ page })
        .include('main.pr')
        .withTags(tags)
        .analyze();
      expect(list.passes.length).toBeGreaterThan(0);
      expect(list.violations).toEqual([]);
      await page.getByTestId('staff-notifications-bell').click();
      await expect(page.locator('.bpanel .brow').first()).toBeVisible();
      const bell = await new AxeBuilder({ page })
        .include('.bpanel')
        .withTags(tags)
        .analyze();
      expect(bell.violations).toEqual([]);
    });
