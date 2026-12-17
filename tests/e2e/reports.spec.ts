import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { formatMinorUnits } from '../../lib/packages/money';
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
import { ar } from '../../lib/i18n/messages/ar';
import { en } from '../../lib/i18n/messages/en';
import { settleAnimations } from './settle-animations';

const screenshotDir =
  process.env.LIFTER_SCREENSHOT_DIR ??
  join(tmpdir(), 'lifter-reports-screenshots');
const leakedMoneyPattern = new RegExp(
  [
    ...['400', '800']
      .map((minor) => formatMinorUnits(minor, 'USD', 'en'))
      .map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
    // Any decimal USD amount, with optional thousand separators
    // ('4.00 USD', '1,000.00 USD'): a leak of an amount other than the
    // fixture's 400/800 minor units must fail the denied-role check too.
    String.raw`\d[\d,]*\.\d{2}\s+USD`,
  ].join('|'),
);
const baseURL = process.env.PLAYWRIGHT_BASE_URL!;
const db = sql();
let fixture: Awaited<ReturnType<typeof clientContext>>;
let purchase: Awaited<ReturnType<typeof bought>>;
let clientName = '';
let collectionCount = 0;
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
    const email = `reports-${label}-${randomUUID()}@example.test`;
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
  const report = await fixture.actors.po.client.rpc(
    'package_monthly_collections',
    {
      workspace_id: fixture.wsA.id,
      month_start: `${currentCairoMonth()}-01`,
    },
  );
  collectionCount = report.data?.collections?.length ?? 0;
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

test('anonymous reports route redirects to login with a safe next parameter', async ({
  page,
}) => {
  await page.goto('/reports');
  await expect(page).toHaveURL(/\/login\?next=%2Freports$/);
});

for (const role of ['salesA', 'trainerA', 'client', 'woB'] as const) {
  test(`${role} sees the denied state without report payloads`, async ({
    page,
  }) => {
    const actor = actorFor(role);
    await page
      .context()
      .addCookies([{ name: LOCALE_COOKIE, value: 'en', url: baseURL }]);
    const rscPayloads: string[] = [];
    page.on('response', async (response) => {
      if (
        response.url().includes('_rsc') ||
        response.request().headers().rsc === '1'
      ) {
        rscPayloads.push(await response.text().catch(() => ''));
      }
    });
    await signIn(page, actor, role === 'client' ? /\/home$/ : /\/$/);
    await page.goto(`/reports?workspace=${fixture.wsA.id}`);
    await expect(
      page.getByRole('heading', {
        name: role === 'woB' ? 'Page not found' : en['reports.denied'],
        exact: true,
      }),
    ).toBeVisible();
    const dom = await page.locator('body').innerText();
    expect(dom).not.toContain(clientName);
    expect(dom).not.toMatch(leakedMoneyPattern);
    expect(rscPayloads.join('\n')).not.toContain(clientName);
    expect(rscPayloads.join('\n')).not.toMatch(leakedMoneyPattern);
  });
}

test('PO and own workspace owner see scoped monthly reporting values and can switch periods', async ({
  page,
}) => {
  await page
    .context()
    .addCookies([{ name: LOCALE_COOKIE, value: 'en', url: baseURL }]);
  await signIn(page, actorFor('po'));
  await page.goto(`/reports?workspace=${fixture.wsA.id}`);
  // The current owner view presents one report tab at a time.
  const collections = page.getByRole('tab', {
    name: new RegExp(en['s96.fr.collections']),
  });
  await expect(collections).toBeVisible();
  await expect(collections).toHaveAttribute('aria-selected', 'true');
  const panel = page.getByRole('tabpanel');
  await expect(panel).toBeVisible();
  await expect(
    panel.getByText(clientName, { exact: true }).first(),
  ).toBeVisible();
  await expect(
    panel.getByText('4.00 USD', { exact: true }).first(),
  ).toBeVisible();
  await expect(panel.getByText(en['s96.fr.noRateShort']).first()).toBeVisible();

  const commissions = page.getByRole('tab', {
    name: new RegExp(en['s96.fr.commissions']),
  });
  await commissions.click();
  await expect(commissions).toHaveAttribute('aria-selected', 'true');
  await expect(panel).toContainText('International');
  const installments = page.getByRole('tab', {
    name: new RegExp(en['s96.fr.installments']),
  });
  await installments.click();
  await expect(installments).toHaveAttribute('aria-selected', 'true');
  await expect(panel).toContainText(clientName);
  await expect(panel).toContainText(en['s96.fr.planClient']);

  const currentMonth = currentCairoMonth();
  const previousMonth = shiftMonth(currentMonth, -1);
  await page
    .getByRole('button', { name: en['s96.fr.month.previous'], exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`month=${previousMonth}`));
  await page
    .getByRole('button', { name: en['s96.fr.month.next'], exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`month=${currentMonth}`));

  // PO scope changes through the route workspace parameter in the current view.
  await page.goto(`/reports?workspace=${fixture.wsB.id}`);
  await expect(
    page.getByRole('button', {
      name: new RegExp(`${fixture.wsB.name}.*Workspace.*Switch`),
    }),
  ).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`workspace=${fixture.wsB.id}`));
  await expect(page.locator('body')).not.toContainText(clientName);
  await expect(page.locator('body')).not.toContainText('4.00 USD');

  // The workspace owner has their own board (one report at a time).
  await signIn(page, actorFor('woA'));
  await page.goto(`/reports?workspace=${fixture.wsA.id}`);
  await expect(
    page.getByRole('heading', { level: 1, name: en['s96.fr.title'] }),
  ).toBeVisible();
  // One authorized workspace: it is named, and there is nothing to pick.
  await expect(
    page.getByRole('combobox', {
      name: new RegExp(`^${en['s96.fr.workspace']}`),
    }),
  ).toHaveCount(0);
  const row = page.getByRole('row').filter({ hasText: clientName }).first();
  await expect(row).toContainText('4.00');
  await expect(row).toContainText('USD');
  await expect(row).toContainText(en['s96.fr.noRateShort']);
  await page
    .getByRole('tab', { name: new RegExp(en['s96.fr.installments']) })
    .click();
  await expect(
    page.getByText(en['s96.fr.planClient'], { exact: true }).first(),
  ).toBeVisible();
  const foreign = await page.goto(`/reports?workspace=${fixture.wsB.id}`);
  expect(foreign?.status()).toBe(404);
});

const matrix = [
  { locale: 'ar', theme: 'light', width: 390, height: 844 },
  { locale: 'ar', theme: 'light', width: 1440, height: 900 },
  { locale: 'ar', theme: 'dark', width: 390, height: 844 },
  { locale: 'ar', theme: 'dark', width: 1440, height: 900 },
  { locale: 'en', theme: 'light', width: 390, height: 844 },
  { locale: 'en', theme: 'light', width: 1440, height: 900 },
  { locale: 'en', theme: 'dark', width: 390, height: 844 },
  { locale: 'en', theme: 'dark', width: 1440, height: 900 },
] as const;

test('Design Gate: all locale, theme, and viewport cells render without overflow or axe violations', async ({
  page,
  context,
}) => {
  await context.addCookies([
    { name: LOCALE_COOKIE, value: 'en', url: baseURL },
  ]);
  await signIn(page, actorFor('po'));
  for (const cell of matrix) {
    await context.addCookies([
      { name: LOCALE_COOKIE, value: cell.locale, url: baseURL },
      { name: THEME_COOKIE, value: cell.theme, url: baseURL },
    ]);
    await page.setViewportSize({ width: cell.width, height: cell.height });
    await page.goto(`/reports?workspace=${fixture.wsA.id}`);
    await settleAnimations(page);
    const messages = cell.locale === 'ar' ? ar : en;
    await expect(page.locator('html')).toHaveAttribute(
      'dir',
      cell.locale === 'ar' ? 'rtl' : 'ltr',
    );
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: messages['s96.fr.title'],
        exact: true,
      }),
    ).toBeVisible();
    const dimensions = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
    }));
    expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.viewport);
    await page.keyboard.press('Tab');
    await expect(page.locator(':focus')).toBeVisible();
    await settleAnimations(page);
    if (cell.locale === 'ar' && cell.theme === 'light' && cell.width === 390) {
      const focusGeometry = await page.evaluate(() => {
        const rect = (selector: string) => {
          const element = document.querySelector(selector);
          if (!(element instanceof HTMLElement)) return null;
          const box = element.getBoundingClientRect();
          return {
            x: box.x,
            y: box.y,
            width: box.width,
            height: box.height,
            right: box.right,
            bottom: box.bottom,
          };
        };
        return {
          focused: document.activeElement?.className,
          skipLink: rect('.po-skip'),
          sidebarTrigger: rect('[data-slot="sidebar-trigger"]'),
        };
      });
      console.log(
        `Focused reports target geometry: ${JSON.stringify(focusGeometry)}`,
      );
    }
    await page.screenshot({
      path: join(
        screenshotDir,
        `reports-${cell.locale}-${cell.theme}-${cell.width}x${cell.height}.png`,
      ),
      fullPage: true,
    });
    const violations = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      violations.violations,
      JSON.stringify(violations.violations, null, 2),
    ).toEqual([]);
  }
  expect(collectionCount).toBeGreaterThan(0);
});
