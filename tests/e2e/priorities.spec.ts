/*
 * Priorities of a gym's owner on The Line. Runs against a local stack with two synthetic workspaces, one with
 * registrations that wait and an empty one, both of the same owner. The only writes are read marks.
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

/** While the page streams in, the server's copy can wait hidden beside the one on screen for a moment. */
const line = (page: Page) => page.locator('main.ln').filter({ visible: true });
const rows = (page: Page) => line(page).locator('.ln-row [data-key]');
const card = (page: Page) => page.locator('.ln-dialog[open]');
const people = (page: Page) => card(page).locator('.ln-go-line');
/** Desktop and phone header are both in the page; one is seen. The name says how much is unread. */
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
    line(page).locator('.ln-row, .ln-calm, .ln-empty, h2').first(),
  ).toBeVisible({ timeout: 60_000 });
}

test('a foreign workspace id reveals nothing', async ({ page }) => {
  await page.goto('/priority?workspace=00000000-0000-4000-8000-000000000000');
  await page.waitForLoadState('networkidle');
  await expect(rows(page)).toHaveCount(0);
  await expect(line(page)).toHaveCount(0);
});

test('switching workspace never shows the previous one', async ({ page }) => {
  await open(page, populatedName);
  await expect(rows(page).first()).toBeVisible();
  await rows(page).first().click();
  const name = await people(page).first().locator('bdi').nth(1).innerText();
  await page.keyboard.press('Escape');
  await open(page, emptyName);
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText(name, { exact: true })).toHaveCount(0);
  await expect(bell(page).locator('.dk-dot')).toHaveCount(0);
});

test('opening a card reads it, settles nothing, and the bell agrees', async ({
  page,
}) => {
  await open(page, populatedName);
  await expect.poll(() => unread(page)).toBeGreaterThan(0);
  const before = await unread(page);
  const needs = await line(page).locator('.ln-fact').first().innerText();
  const row = line(page).locator('[data-key="registration:you"]');
  await row.click();
  const shown = await people(page).count();
  expect(shown).toBeGreaterThan(0);
  /* One spelling of an amount and one of a person, here and in the frame. */
  expect(await card(page).innerText()).not.toMatch(/\d\.00\b/);
  expect(await line(page).locator('[data-you]').first().textContent()).toBe(
    await page.locator('.dk-avatar').first().textContent(),
  );
  await expect.poll(() => unread(page)).toBeLessThan(before);
  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
  await expect(row).toBeFocused();
  const after = await unread(page);
  await page.reload();
  await expect(row).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => unread(page)).toBe(after);
  expect(await line(page).locator('.ln-fact').first().innerText()).toBe(needs);
});

test('search, keys, deep links and the way back', async ({ page }) => {
  await open(page, populatedName);
  await expect(rows(page).first()).toBeVisible();
  const all = await rows(page).count();
  await page.keyboard.press('/');
  const field = line(page).locator('input[type="search"]');
  await expect(field).toBeFocused();
  await page.keyboard.type('zzzz-no-match');
  await expect(rows(page)).toHaveCount(0);
  await expect(line(page).locator('.ln-nobody')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(rows(page)).toHaveCount(all);
  await field.blur();
  await page.keyboard.press('j');
  await expect(rows(page).first()).toBeFocused();

  /* The exact record, and back on the same person. */
  await line(page).locator('[data-key="registration:you"]').click();
  const last = people(page).last();
  const href = (await last.getAttribute('href'))!;
  expect(href).toMatch(/^\/registration-approvals\/[0-9a-f-]{36}\?/);
  await last.click();
  await page.waitForURL(/registration-approvals/);
  await page.goBack();
  await expect(card(page).locator(`a[href="${href}"]`)).toBeFocused();

  /* An address names a person; one that is gone is said. */
  const id = /approvals\/([0-9a-f-]{36})/.exec(href)![1]!;
  await open(page, populatedName, `&item=approval:${id}`);
  await expect(card(page).locator(`a[href*="${id}"]`)).toBeFocused();
  await open(
    page,
    populatedName,
    '&item=approval:00000000-0000-4000-8000-000000000000',
  );
  await expect(page.locator('.ln-snack')).toBeVisible();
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
      await expect(rows(page).first()).toBeVisible();
      const tags = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];
      const board = await new AxeBuilder({ page })
        .include('main.ln')
        .withTags(tags)
        .analyze();
      expect(board.passes.length).toBeGreaterThan(0);
      expect(board.violations).toEqual([]);
      await rows(page).first().click();
      const inside = await new AxeBuilder({ page })
        .include('.ln-dialog')
        .withTags(tags)
        .analyze();
      expect(inside.violations).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(card(page)).toHaveCount(0);
      await bell(page).click();
      await expect(page.locator('.bpanel .brow').first()).toBeVisible();
      const panel = await new AxeBuilder({ page })
        .include('.bpanel')
        .withTags(tags)
        .analyze();
      expect(panel.violations).toEqual([]);
    });
