import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clientContext } from '../integration/registration-approval-fixture';
import {
  activate,
  bought,
  pay,
  paymentRequest,
} from '../integration/registration-approval-payment-fixture';
import { admin, sql } from '../integration/harness';
import { testStaffDisplayName } from '../helpers/staff-display-name';
import { randomUUID } from 'node:crypto';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import { en } from '../../lib/i18n/messages/en';

const screenshotDir =
  process.env.LIFTER_SCREENSHOT_DIR ??
  join(tmpdir(), 'lifter-revenue-screenshots');
const money = /\d[\d,]*\.\d{2}/;
const baseURL = process.env.PLAYWRIGHT_BASE_URL!;
const db = sql();
let fixture: Awaited<ReturnType<typeof clientContext>>;
let purchase: Awaited<ReturnType<typeof bought>>;
let clientName = '';
let testActors: Record<
  'po' | 'woA' | 'salesA' | 'trainerA' | 'woB' | 'client',
  { email: string; password: string }
>;

function currentCairoMonth() {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  return `${parts.find((part) => part.type === 'year')?.value}-${parts.find((part) => part.type === 'month')?.value}`;
}

function shiftMonth(value: string, amount: number) {
  const [year, month] = value.split('-').map(Number);
  const shifted = new Date(Date.UTC(year!, month! - 1 + amount, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}`;
}

// Sign-in alone may take up to 30 s on a cold CI server; leave room for the assertions after it.
test.describe.configure({ mode: 'serial', timeout: 90_000 });

test.beforeAll(async () => {
  mkdirSync(screenshotDir, { recursive: true });
  fixture = await clientContext();
  const createActor = async (
    role: 'platform_owner' | 'workspace_owner' | 'sales' | 'trainer' | null,
    label: string,
    workspaceId?: string,
  ) => {
    const email = `revenue-${label}-${randomUUID()}@example.test`;
    const password = `Reports-${randomUUID()}-aA1!`;
    const created = await admin().auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (created.error || !created.data.user)
      throw new Error('Synthetic reports actor creation failed');
    if (role) {
      const profile = await admin().from('staff_profiles').insert({
        user_id: created.data.user.id,
        role,
        display_name: testStaffDisplayName(),
      });
      if (profile.error)
        throw new Error('Synthetic reports role creation failed');
      if (workspaceId) {
        const membership = await admin().from('workspace_memberships').insert({
          workspace_id: workspaceId,
          user_id: created.data.user.id,
          granted_by: fixture.po.userId,
        });
        if (membership.error)
          throw new Error('Synthetic reports membership creation failed');
      }
    }
    return { email, password };
  };
  testActors = {
    po: await createActor('platform_owner', 'po'),
    woA: await createActor('workspace_owner', 'wo-a', fixture.wsA.id),
    salesA: await createActor('sales', 'sales-a', fixture.wsA.id),
    trainerA: await createActor('trainer', 'trainer-a', fixture.wsA.id),
    woB: await createActor('workspace_owner', 'wo-b', fixture.wsB.id),
    client: await createActor(null, 'client'),
  };
  purchase = await bought(fixture);
  await db.begin((tx) => activate(tx, fixture, purchase));
  const paid = await pay(
    fixture.actors.po.client,
    'collect',
    paymentRequest(fixture, purchase),
  );
  if (paid.status !== 'ok')
    throw new Error('Synthetic report collection failed');
  const [client] =
    await db`select name from public.clients where id=${purchase.t.id}`;
  clientName = String(client?.name ?? '');
  if (!clientName) throw new Error('Synthetic report client name is missing');
});

test.afterAll(async () => {
  await db.end();
});

async function signIn(
  page: Page,
  actor: { email: string; password: string },
  // Staff land on the root; a client's root redirects to its /home.
  landing: RegExp = /\/$/,
) {
  await page.goto('/login');
  const signInForm = page.locator('form').first();
  await signInForm.locator('input[name="email"]').fill(actor.email);
  await signInForm.locator('input[name="password"]').fill(actor.password);
  await signInForm.locator('button[type="submit"]').click();
  try {
    // Sign-in and the landing render can exceed 5 s on CI runners.
    await expect(page).toHaveURL(landing, { timeout: 30_000 });
  } catch {
    const alerts = await page.getByRole('alert').allTextContents();
    throw new Error(
      `Synthetic reports actor sign-in failed: ${alerts.join(' ') || 'no sign-in alert'}`,
    );
  }
}

function actorFor(
  role: 'po' | 'woA' | 'salesA' | 'trainerA' | 'woB' | 'client',
) {
  return testActors[role];
}

const url = () => `/revenue?workspace=${fixture.wsA.id}`;
const prefs = (page: Page, locale: 'en' | 'ar', theme: 'light' | 'dark') =>
  page.context().addCookies([
    { name: LOCALE_COOKIE, value: locale, url: baseURL },
    { name: THEME_COOKIE, value: theme, url: baseURL },
  ]);

async function open(page: Page, extra = '') {
  await signIn(page, actorFor('woA'));
  await page.goto(url() + extra);
  await expect(
    page.locator('.rvx .chart-wrap svg, .rvx .comm').first(),
  ).toBeVisible();
}

test('anonymous revenue route redirects to login', async ({ page }) => {
  await page.goto('/revenue');
  await expect(page).toHaveURL(/\/login/);
});

for (const role of ['salesA', 'trainerA', 'client', 'woB'] as const) {
  test(`${role} is denied revenue without payloads`, async ({ page }) => {
    await prefs(page, 'en', 'light');
    await signIn(page, actorFor(role), role === 'client' ? /\/home$/ : /\/$/);
    const response = await page.goto(url());
    await expect(page.locator('.rvx')).toHaveCount(0);
    const dom = await page.locator('body').innerText();
    expect(dom).not.toContain(clientName);
    expect(dom).not.toMatch(money);
    expect(await response!.text()).not.toContain(clientName);
  });
}

for (const locale of ['en', 'ar'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`axe and no horizontal scroll: ${locale} ${theme}`, async ({
      page,
    }) => {
      await prefs(page, locale, theme);
      await page.setViewportSize({ width: 1920, height: 951 });
      await open(page);
      await expect(page.locator('html')).toHaveAttribute(
        'dir',
        locale === 'ar' ? 'rtl' : 'ltr',
      );
      await page.waitForTimeout(1500);
      const result = await new AxeBuilder({ page })
        .include('.rvx')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        result.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`),
      ).toEqual([]);
      for (const width of [1800, 1600, 1360, 1180, 1024, 720, 390]) {
        await page.setViewportSize({ width, height: 900 });
        expect(
          await page.evaluate(
            () =>
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          ),
          `width ${width}`,
        ).toBeLessThanOrEqual(0);
      }
      await page.screenshot({
        path: join(screenshotDir, `${locale}-${theme}-390.png`),
        fullPage: true,
      });
    });
  }
}

test('interactions: tabs, period, rail filters, rows, chart keys, table', async ({
  page,
}) => {
  await prefs(page, 'en', 'dark');
  await page.setViewportSize({ width: 1920, height: 951 });
  await open(page);
  const rail = page.locator('.rvx .rail');
  const railBefore = await rail.innerText();

  // period: stepping back changes the URL and never changes the rail
  await page.locator('.rvx .per-pick .ib').first().click();
  await expect(page).toHaveURL(
    new RegExp(`month=${shiftMonth(currentCairoMonth(), -1)}`),
  );
  await expect.poll(() => rail.innerText()).toBe(railBefore);
  await page.goto(url());

  // popover: open, Escape closes and returns focus
  const periodButton = page.locator('.rvx .per-btn');
  await periodButton.click();
  await expect(page.locator('#perPop')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#perPop')).toHaveCount(0);
  await expect(periodButton).toBeFocused();

  // rail: status filter and row disclosure
  const rows = rail.locator('.ibtn');
  const all = await rows.count();
  if (all > 0) {
    await rows.first().click();
    await expect(rows.first()).toHaveAttribute('aria-expanded', 'true');
    await rows.first().click();
    await expect(rows.first()).toHaveAttribute('aria-expanded', 'false');
    await rail.locator('.seg > button').nth(1).click();
    expect(await rows.count()).toBeLessThanOrEqual(all);
  }

  // chart: keyboard and table alternative
  await page.locator('.rvx [role="application"]').focus();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  const toggle = page.locator('.rvx .tbl-tg');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.rvx .dtable table')).toBeVisible();

  // commissions tab
  await page.getByRole('tab', { name: en['s100.rv.tab_cm'] }).click();
  await expect(page.locator('.rvx .comm')).toBeVisible();
});

test('reduced motion: final values at once, no running animations', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prefs(page, 'en', 'light');
  await open(page);
  await page.waitForTimeout(150);
  const running = await page.evaluate(
    () =>
      document
        .getAnimations()
        .filter(
          (a) =>
            a.playState === 'running' &&
            Number(a.effect?.getTiming().duration) > 50 &&
            (a.effect as KeyframeEffect).target?.closest('.rvx'),
        ).length,
  );
  expect(running).toBe(0);
  const big = page.locator('.rvx .acct .big').first();
  const first = await big.innerText();
  await page.waitForTimeout(900);
  expect(await big.innerText()).toBe(first);
});

test('sliding indicators use the 380ms prototype timing after first paint', async ({
  page,
}) => {
  await prefs(page, 'en', 'dark');
  await page.setViewportSize({ width: 1920, height: 951 });
  await open(page);
  const duration = (s: string) =>
    page.locator(s).evaluate((e) => getComputedStyle(e).transitionDuration);
  await page.locator('.rvx .rail .seg > button').nth(1).click();
  expect(await duration('.rvx .rail .seg-pill')).toBe('0.38s, 0.38s');
  await page.locator('.rvx .tabs [role="tab"]').nth(1).click();
  expect(await duration('.rvx .tabs .ink')).toBe('0.38s, 0.38s');
});

test('collapsed sidebar keeps the rail and gives the canvas the width', async ({
  page,
}) => {
  await prefs(page, 'en', 'light');
  await page.setViewportSize({ width: 1920, height: 951 });
  await open(page);
  const width = (s: string) =>
    page.locator(s).evaluate((e) => e.getBoundingClientRect().width);
  const before = await width('.rvx .canvas');
  const big = page.locator('.rvx .acct .big').first();
  await page.waitForTimeout(1500);
  const settled = await big.innerText();
  expect(settled).toContain('8.00');
  await page.locator('.dk-bar button[aria-expanded]').first().click();
  await expect.poll(() => width('.rvx .canvas')).toBeGreaterThan(before + 100);
  expect(await width('.rvx .rail')).toBe(420);
  await expect
    .poll(async () =>
      Math.abs(
        (await width('.rvx .chart-wrap')) -
          Number(
            (await page
              .locator('.rvx .chart-wrap svg')
              .getAttribute('viewBox'))!.split(' ')[2],
          ),
      ),
    )
    .toBeLessThanOrEqual(1);
  // no count-up replay on resize
  expect(await big.innerText()).toBe(settled);
  await page.screenshot({ path: join(screenshotDir, 'sidebar-collapsed.png') });
});

test('a workspace with no money shows the empty state', async ({ page }) => {
  await prefs(page, 'en', 'light');
  await page.setViewportSize({ width: 1920, height: 951 });
  await signIn(page, actorFor('woB'));
  await page.goto(`/revenue?workspace=${fixture.wsB.id}`);
  await expect(page.locator('.rvx')).toBeVisible();
  await expect(page.locator('.rvx .chart-wrap')).toHaveCount(0);
  await expect(page.locator('.rvx')).not.toContainText(clientName);
  await page.screenshot({ path: join(screenshotDir, 'empty-workspace.png') });
});
