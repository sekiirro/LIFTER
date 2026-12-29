import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { createServerClient } from '@supabase/ssr';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from '../integration/harness';
import { getMessages } from '../../lib/i18n';
import { cpCopy } from '../../lib/client-portal/copy';
import { LOCALE_COOKIE } from '../../lib/design/preferences';
import { createPendingClient } from './registration-approval-fixture';
import { settleAnimations } from './registration-hero-evidence';

const origin = process.env.PLAYWRIGHT_BASE_URL!;

async function signIn(
  context: BrowserContext,
  identity: {
    auth: {
      getSession: () => Promise<{
        data: {
          session: { access_token: string; refresh_token: string } | null;
        };
      }>;
    };
  },
) {
  const { data } = await identity.auth.getSession();
  if (!data.session) throw new Error('synthetic UI session missing');
  const cookies: Array<{
    name: string;
    value: string;
    options?: Record<string, unknown>;
  }> = [];
  const client = createServerClient(
    process.env.API_URL || process.env.SUPABASE_URL || '',
    process.env.ANON_KEY || process.env.SUPABASE_ANON_KEY || '',
    {
      cookies: {
        getAll: () => [],
        setAll: (values) => {
          cookies.push(...values);
        },
      },
    },
  );
  const installed = await client.auth.setSession(data.session);
  if (installed.error) throw new Error('could not install synthetic session');
  const now = Math.floor(Date.now() / 1000);
  await context.clearCookies({ name: /^sb-/ });
  await context.addCookies(
    cookies.map((cookie) => ({
      name: cookie.name,
      value: cookie.value,
      url: origin,
      expires:
        typeof cookie.options?.maxAge === 'number'
          ? now + Math.floor(cookie.options.maxAge)
          : now + 3600,
      httpOnly: cookie.options?.httpOnly === true,
      sameSite:
        cookie.options?.sameSite === 'strict'
          ? ('Strict' as const)
          : cookie.options?.sameSite === 'none'
            ? ('None' as const)
            : ('Lax' as const),
    })),
  );
}

/** Whoever decides holds the button until it fills. */
async function holdToDecide(page: Page) {
  const button = page.locator('.rv-acts .hd');
  await button.scrollIntoViewIfNeeded();
  const box = (await button.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1800);
  await page.mouse.up();
}

test('platform owner approves, observes the pre-activation collection guard, and corrects the recorded payment', async ({
  browser,
  page,
  context: browserContext,
}) => {
  test.setTimeout(120_000);
  test.skip(
    !process.env.DB_URL && !process.env.SUPABASE_DB_URL,
    'Requires the disposable Stack A fixture.',
  );
  const fixture = await createPendingClient([
    { seq: 1, amount_minor: '400', due_offset_days: 0 },
    { seq: 2, amount_minor: '800', due_offset_days: 30 },
  ]);
  const screenshots = join(tmpdir(), 'lifter-f12-u9');
  await mkdir(screenshots, { recursive: true });
  const messages = getMessages('en');
  await signIn(browserContext, fixture.context.actors.po.client);
  await browserContext.addCookies([
    { name: LOCALE_COOKIE, value: 'en', url: origin },
  ]);

  const reviewUrl = `/registration-approvals/${fixture.target.id}?workspace=${encodeURIComponent(fixture.context.wsA.id)}`;
  await page.goto(reviewUrl);
  await settleAnimations(page);
  await expect(page.locator('.rv-days button').first()).toBeEnabled();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await settleAnimations(page);
  const reviewViolations = (
    await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze()
  ).violations;
  expect(
    reviewViolations.filter((violation) =>
      ['serious', 'critical'].includes(violation.impact ?? ''),
    ),
  ).toEqual([]);
  await page.screenshot({
    path: join(screenshots, 'registration-review-en-light-desktop1440.png'),
    fullPage: true,
  });
  await page.locator('.rv-days button').first().click();
  await holdToDecide(page);
  await expect(page.locator('.rv-sheet[data-face="yes"]')).toBeVisible();

  const approvedClientContext = await browser.newContext();
  try {
    await signIn(approvedClientContext, fixture.client);
    await approvedClientContext.addCookies([
      { name: LOCALE_COOKIE, value: 'en', url: origin },
    ]);
    const approvedClientPage = await approvedClientContext.newPage();
    await approvedClientPage.goto('/account/status');
    await settleAnimations(approvedClientPage);
    await expect(
      approvedClientPage.getByRole('heading', {
        name: messages['registrationApproval.statusApproved'],
      }),
    ).toBeVisible();
    await expect(
      approvedClientPage.getByRole('link', {
        name: cpCopy('en')('pending.continue'),
      }),
    ).toHaveAttribute('href', '/');
    await settleAnimations(approvedClientPage);
    const approvedViolations = (
      await new AxeBuilder({ page: approvedClientPage })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze()
    ).violations;
    expect(
      approvedViolations.filter((violation) =>
        ['serious', 'critical'].includes(violation.impact ?? ''),
      ),
    ).toEqual([]);
  } finally {
    await approvedClientContext.close();
  }

  const db = sql();
  let subscriptionId: string;
  try {
    const [row] =
      await db`select id from public.subscriptions where workspace_id=${fixture.context.wsA.id} and client_id=${fixture.target.id}`;
    if (!row) throw new Error('approved subscription fixture missing');
    subscriptionId = row.id as string;
  } finally {
    await db.end();
  }
  await page.goto(
    `/payments/${subscriptionId}?workspace=${encodeURIComponent(fixture.context.wsA.id)}&client=${encodeURIComponent(fixture.target.id)}`,
  );
  await settleAnimations(page);
  await expect(
    page.getByRole('list', {
      name: messages['registrationApproval.history'],
    }),
  ).toBeVisible();
  await expect(page.getByTestId('correction-action').first()).toBeVisible();
  const paymentViolations = (
    await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze()
  ).violations;
  expect(
    paymentViolations.filter((violation) =>
      ['serious', 'critical'].includes(violation.impact ?? ''),
    ),
  ).toEqual([]);
  await page.screenshot({
    path: join(
      screenshots,
      'registration-payment-correction-en-light-desktop1440.png',
    ),
    fullPage: true,
  });
  const browserHandle = browserContext.browser();
  if (!browserHandle) throw new Error('browser fixture unavailable');
  const concurrentCorrectionContext = await browserHandle.newContext();
  try {
    await signIn(concurrentCorrectionContext, fixture.context.actors.po.client);
    await concurrentCorrectionContext.addCookies([
      { name: LOCALE_COOKIE, value: 'en', url: origin },
    ]);
    const concurrentCorrectionPage =
      await concurrentCorrectionContext.newPage();
    await concurrentCorrectionPage.goto(
      `/payments/${subscriptionId}?workspace=${encodeURIComponent(fixture.context.wsA.id)}&client=${encodeURIComponent(fixture.target.id)}`,
    );
    await concurrentCorrectionPage
      .getByTestId('correction-action')
      .first()
      .click();
    await concurrentCorrectionPage.getByTestId('dialog-confirm').click();
    await expect(
      concurrentCorrectionPage.getByText(
        messages['registrationApproval.success'],
      ),
    ).toBeVisible();

    await page.getByTestId('correction-action').first().click();
    await page.getByTestId('dialog-confirm').click();
    await expect(
      page.getByText(messages['registrationApproval.stale']),
    ).toBeVisible();
  } finally {
    await concurrentCorrectionContext.close();
  }

  const workspaceOwnerContext = await browserHandle.newContext();
  try {
    await signIn(workspaceOwnerContext, fixture.context.actors.woA.client);
    const ownerPage = await workspaceOwnerContext.newPage();
    await ownerPage.goto(
      `/payments/${subscriptionId}?workspace=${encodeURIComponent(fixture.context.wsA.id)}&client=${encodeURIComponent(fixture.target.id)}`,
    );
    await expect(ownerPage.getByTestId('correction-action')).toHaveCount(0);
  } finally {
    await workspaceOwnerContext.close();
  }
});

test('gym owner decides on the same page; an answer that got lost, a reload and a second press still record one payment', async ({
  page,
  context: browserContext,
}) => {
  test.setTimeout(120_000);
  test.skip(
    !process.env.DB_URL && !process.env.SUPABASE_DB_URL,
    'Requires the disposable Stack A fixture.',
  );
  const fixture = await createPendingClient([
    { seq: 1, amount_minor: '400', due_offset_days: 0 },
    { seq: 2, amount_minor: '800', due_offset_days: 30 },
  ]);
  const ws = encodeURIComponent(fixture.context.wsA.id);
  await signIn(browserContext, fixture.context.woA.client);
  await browserContext.addCookies([
    { name: LOCALE_COOKIE, value: 'en', url: origin },
  ]);
  const keys: string[] = [];
  let lose = true;
  await page.route('**/registration-approvals/**', async (route) => {
    const body = route.request().postData() ?? '';
    const key = /"key":"([^"]+)"/.exec(body)?.[1];
    if (key && body.includes('"day"')) {
      keys.push(key);
      if (lose) {
        lose = false;
        /* The server hears it. Its answer never comes back. */
        await route.fetch();
        return route.abort('connectionreset');
      }
    }
    return route.continue();
  });
  await page.goto(
    `/registration-approvals/${fixture.target.id}?workspace=${ws}`,
  );
  await expect(page.locator('.rv-days button').first()).toBeEnabled();
  await page.locator('.rv-days button').first().click();
  await holdToDecide(page);
  const check = page.getByRole('button', { name: 'Check if it was recorded' });
  await expect(check).toBeVisible();
  await check.click();
  await expect(page.locator('.rv-sheet[data-face="yes"]')).toBeVisible();
  expect(new Set(keys).size).toBe(1);
  expect(keys).toHaveLength(2);
  /* Only LIFTER corrects a payment, so nothing here offers it. */
  await page.reload();
  await expect(page.locator('.rv-sheet[data-face="yes"]')).toBeVisible();
  await expect(page.getByText(/correct/i)).toHaveCount(0);
  const db = sql();
  try {
    const [n] = await db`select count(*)::int as n from public.payment_events e
      join public.subscriptions s on s.id = e.subscription_id where s.client_id = ${fixture.target.id}`;
    expect(n!.n).toBe(1);
  } finally {
    await db.end();
  }
  /* Somebody who owns another gym finds nothing here. */
  await signIn(browserContext, fixture.context.actors.woB.client);
  const denied = await page.goto(
    `/registration-approvals/${fixture.target.id}?workspace=${ws}`,
  );
  expect(denied?.status()).toBe(404);
});

test('client status updates after PO rejection and reconsideration without signing in again', async ({
  browser,
  context: staffContext,
}) => {
  test.setTimeout(120_000);
  test.skip(
    !process.env.DB_URL && !process.env.SUPABASE_DB_URL,
    'Requires the disposable Stack A fixture.',
  );
  const fixture = await createPendingClient();
  const messages = getMessages('en');
  const clientContext = await browser.newContext();
  try {
    await signIn(clientContext, fixture.client);
    await clientContext.addCookies([
      { name: LOCALE_COOKIE, value: 'en', url: origin },
    ]);
    const clientPage = await clientContext.newPage();
    await clientPage.goto('/account/status');
    await expect(
      clientPage.getByRole('heading', {
        name: messages['registrationApproval.statusPending'],
      }),
    ).toBeVisible();

    await signIn(staffContext, fixture.context.actors.po.client);
    await staffContext.addCookies([
      { name: LOCALE_COOKIE, value: 'en', url: origin },
    ]);
    const staffPage = await staffContext.newPage();
    const reviewUrl = `/registration-approvals/${fixture.target.id}?workspace=${encodeURIComponent(fixture.context.wsA.id)}`;
    await staffPage.goto(reviewUrl);
    await staffPage.locator('.rv-answer button').last().click();
    await holdToDecide(staffPage);
    await expect(staffPage.locator('.rv-sheet[data-face="no"]')).toBeVisible();

    await clientPage.reload();
    await expect(
      clientPage.getByRole('heading', {
        name: messages['registrationApproval.statusRejected'],
      }),
    ).toBeVisible();
    await expect(
      clientPage.getByLabel(messages['clientSignup.password'], { exact: true }),
    ).toHaveCount(0);

    await staffPage.goto(reviewUrl);
    await staffPage.locator('.rv-then .ap-go').click();
    await staffPage.locator('.rv-days button').first().click();
    await holdToDecide(staffPage);
    await expect(staffPage.locator('.rv-sheet[data-face="yes"]')).toBeVisible();

    await clientPage.reload();
    await expect(
      clientPage.getByRole('heading', {
        name: messages['registrationApproval.statusApproved'],
      }),
    ).toBeVisible();
    await expect(
      clientPage.getByRole('link', {
        name: cpCopy('en')('pending.continue'),
      }),
    ).toHaveAttribute('href', '/');
  } finally {
    await clientContext.close();
  }
});
