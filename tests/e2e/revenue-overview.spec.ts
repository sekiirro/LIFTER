import { expect, test, type Page } from '@playwright/test';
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

test('anonymous revenue route redirects to login', async ({ page }) => {
  await page.goto('/revenue');
  await expect(page).toHaveURL(/\/login/);
});

for (const role of ['salesA', 'trainerA', 'client', 'woB'] as const) {
  test(`${role} is denied revenue without payloads`, async ({ page }) => {
    await prefs(page, 'en', 'light');
    await signIn(page, actorFor(role), role === 'client' ? /\/home$/ : /\/$/);
    const response = await page.goto(url());
    const dom = await page.locator('body').innerText();
    expect(dom).not.toContain(clientName);
    expect(dom).not.toMatch(money);
    expect(await response!.text()).not.toContain(clientName);
  });
}

test('Revenue became part of Money: the old address keeps the gym and the month', async ({
  page,
}) => {
  await prefs(page, 'en', 'light');
  await signIn(page, actorFor('woA'));
  const month = shiftMonth(currentCairoMonth(), -1);
  await page.goto(`${url()}&month=${month}`);
  await expect(page).toHaveURL(
    new RegExp(`/reports\\?workspace=${fixture.wsA.id}&month=${month}$`),
  );
  await expect(page.locator('main').first()).toBeVisible();
  // LIFTER's share by package was a tab of the old page.
  await page.goto(`${url()}&tab=reports`);
  await expect(page).toHaveURL(
    new RegExp(`/reports\\?workspace=${fixture.wsA.id}&cut=packs$`),
  );
});
