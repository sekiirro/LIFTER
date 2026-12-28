/*
 * Priorities workspace (spec 033). Runs against a seeded local stack with the synthetic
 * "P9 Cairo Studio" (populated) and "P9 Alexandria Studio" (empty) workspaces.
 * The one write (read, then unread again) restores the row it touched.
 */
import AxeBuilder from '@axe-core/playwright';
import { createServerClient } from '@supabase/ssr';
import { expect, test, type Page } from '@playwright/test';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import type { Context } from '../integration/registration-approval-operations-fixture';

const origin = process.env.PLAYWRIGHT_BASE_URL!;
const populatedName = 'Fixture priority populated';
const emptyName = 'Fixture priority empty';
let fixture: Context;

test.beforeAll(async () => {
  const { clientContext, signup, signupFixture, sql } =
    await import('../integration/client-accounts-fixture');
  fixture = await clientContext();
  const membership = await fixture.po.client
    .from('workspace_memberships')
    .insert({
      user_id: fixture.woA.userId,
      workspace_id: fixture.wsB.id,
      granted_by: fixture.po.userId,
    });
  expect(membership.error).toBeNull();
  for (let index = 0; index < 2; index += 1) {
    const client = await signupFixture(fixture);
    const db = sql();
    try {
      const result = (await signup(db, client)) as { status: string };
      expect(result.status).toBe('complete');
    } finally {
      await db.end();
    }
  }
});

test.describe.configure({ mode: 'serial', timeout: 120_000 });
test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ context }) => {
  await context.addCookies([
    { name: LOCALE_COOKIE, value: 'en', url: origin },
    { name: THEME_COOKIE, value: 'light', url: origin },
  ]);
  const {
    data: { session },
    error,
  } = await fixture.woA.client.auth.getSession();
  expect(error).toBeNull();
  expect(session).not.toBeNull();
  const { loadEnv } = await import('../integration/harness');
  const env = loadEnv();
  const collected: { name: string; value: string }[] = [];
  const client = createServerClient(env.apiUrl, env.anonKey, {
    cookies: {
      getAll: () => [],
      setAll: (values) => {
        collected.push(...values);
      },
    },
  });
  const signed = await client.auth.setSession({
    access_token: session!.access_token,
    refresh_token: session!.refresh_token,
  });
  expect(signed.error).toBeNull();
  await context.addCookies(
    collected.map(({ name, value }) => ({ name, value, url: origin })),
  );
});

const main = (page: Page) => page.locator('main.pr.prio');
const rows = (page: Page) => main(page).locator('.list .row');
/** Desktop and phone header are both in the page; one is seen. A dot says there is news, the name says how much. */
const bell = (page: Page) =>
  page.locator('.dk-bell button').filter({ visible: true });
const unread = async (page: Page) =>
  Number(
    /\d+/.exec((await bell(page).getAttribute('aria-label')) ?? '')?.[0] ?? 0,
  );

async function open(page: Page, workspace: string, extra = '') {
  const id = workspace === populatedName ? fixture.wsA.id : fixture.wsB.id;
  await page.goto(`/priority?workspace=${id}${extra}`);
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
  await open(page, populatedName);
  const name = await rows(page).first().locator('.nm').innerText();
  await open(page, emptyName);
  await expect(main(page).locator('.lstate h2')).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText(name, { exact: true })).toHaveCount(0);
  await expect(bell(page).locator('.dk-dot')).toHaveCount(0);
  await bell(page).click();
  await expect(page.locator('.bpanel .brow')).toHaveCount(0);
});

test('read state persists and stays in step with the bell', async ({
  page,
}) => {
  await open(page, populatedName);
  await expect.poll(() => unread(page)).toBeGreaterThan(0);
  const before = await unread(page);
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
    await expect.poll(() => unread(page)).toBe(before - 1);
    // The row flips optimistically; reload only after the write has landed.
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1500);
    await page.reload();
    await expect(row).toHaveClass(/\bread\b/, { timeout: 60_000 });
    await expect.poll(() => unread(page)).toBe(before - 1);
  } finally {
    // Restore only what this test actually changed.
    if (await row.evaluate((e) => e.classList.contains('read'))) {
      await row.locator('.hit').click();
      await page
        .locator('.insp')
        .getByRole('button', { name: 'Mark as unread' })
        .click();
      await expect(row).not.toHaveClass(/\bread\b/);
      await expect.poll(() => unread(page)).toBe(before);
      // Optimistic again: prove the restore reached the server.
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(1500);
      await page.reload();
      await expect(row).not.toHaveClass(/\bread\b/, { timeout: 60_000 });
    }
  }
});

test('filters, search, keyboard and deep links', async ({ page }) => {
  await open(page, populatedName);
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
  await open(page, populatedName, `&item=${encodeURIComponent(key!)}`);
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
      await open(page, populatedName);
      const tags = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];
      const list = await new AxeBuilder({ page })
        .include('main.pr')
        .withTags(tags)
        .analyze();
      expect(list.passes.length).toBeGreaterThan(0);
      expect(list.violations).toEqual([]);
      await bell(page).click();
      await expect(page.locator('.bpanel .brow').first()).toBeVisible();
      const panel = await new AxeBuilder({ page })
        .include('.bpanel')
        .withTags(tags)
        .analyze();
      expect(panel.violations).toEqual([]);
    });
