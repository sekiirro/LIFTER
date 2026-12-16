import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';

const origin = process.env.PLAYWRIGHT_BASE_URL!;
const credentialPath =
  'C:/Users/NEW LAP/.lifter/p9/datasets/credentials-stackD.md';
type LoginRole = 'workspace_owner' | 'trainer' | 'sales';

function credentialsFor(role: LoginRole) {
  const row = readFileSync(credentialPath, 'utf8')
    .split(/\r?\n/)
    .find((line) => {
      if (!line.startsWith('|')) return false;
      const cells = line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim());
      return cells[0] === role;
    });
  if (!row) throw new Error(`Missing Stack D ${role} credentials row.`);
  const [, email, password] = row
    .split('|')
    .slice(1, -1)
    .map((cell) => cell.trim());
  if (!email || !password)
    throw new Error(`Stack D ${role} credentials row is incomplete.`);
  return { email, password };
}

async function signIn(page: Page, role: LoginRole) {
  const m = getMessages('en');
  const credential = credentialsFor(role);
  await page.goto('/login');
  await page.getByLabel(m['auth.email']).fill(credential.email);
  await page
    .getByRole('textbox', { name: m['auth.password'] })
    .fill(credential.password);
  await page.getByRole('button', { name: m['auth.signIn'] }).click();
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/u, { timeout: 20_000 });
}

test.describe('T-SHELL-01 authenticated shell', () => {
  test.beforeEach(async ({ context }) => {
    await context.addCookies([
      { name: LOCALE_COOKIE, value: 'en', url: origin },
      { name: THEME_COOKIE, value: 'light', url: origin },
    ]);
  });

  test('owner sees the new sidebar and preserved desktop actions', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, 'workspace_owner');
    const m = getMessages('en');
    const nav = page.getByRole('navigation', { name: m['wo.navigation'] });
    await expect(nav).toBeVisible();
    await expect(nav.getByRole('link', { name: m['wo.settings'] })).toHaveCount(
      0,
    );
    await expect(
      nav.getByRole('link', { name: m['registration.title'] }),
    ).toBeVisible();
    await expect(page.getByTestId('staff-notifications-bell')).toBeVisible();
    await expect(
      page.getByRole('group', { name: m['language.label'] }),
    ).toBeVisible();
    await expect(page.locator('[data-theme-switcher]')).toBeVisible();
    await expect(page.getByRole('link', { name: /add client/i })).toHaveCount(
      0,
    );
    await expect(page.locator('[data-owner-shell] > header')).toHaveCount(0);

    await page.getByRole('button', { name: 'Exercise' }).click();
    const workoutTemplates = nav.getByRole('link', {
      name: m['staff.clientDetails.workoutTemplates'],
    });
    await expect(workoutTemplates).toBeVisible();
    await workoutTemplates.click();
    await expect(page).toHaveURL(/\/exercise-library\?.*tab=templates/u);
    await expect(
      nav.getByRole('link', {
        name: m['staff.clientDetails.workoutTemplates'],
      }),
    ).toHaveAttribute('aria-current', 'page');

    await page.goto('/food-library');
    await expect(nav.getByRole('button', { name: m['wo.food'] })).toBeVisible();
    await expect(nav.getByRole('link', { name: m['wo.food'] })).toBeVisible();
    await expect(page.getByRole('tab', { name: m['wo.food'] })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Food Database' })).toHaveCount(
      0,
    );

    const search = page.getByRole('searchbox', { name: 'Search destinations' });
    await search.fill('Workout Templates');
    await expect(
      nav.getByRole('link', {
        name: m['staff.clientDetails.workoutTemplates'],
      }),
    ).toBeVisible();
    await search.fill('');

    const profile = page.locator('[data-profile-trigger]');
    await expect(profile.locator('bdi')).toHaveCount(2);
    await expect(profile).toContainText(
      credentialsFor('workspace_owner').email,
    );
    await profile.click();
    await expect(
      page.getByRole('link', { name: m['settings.title'] }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: m['auth.signOut'] }),
    ).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: m['wo.collapseSidebar'] }).click();
    await expect(
      page.locator('[data-sidebar-state="collapsed"]'),
    ).toBeVisible();
    await page.keyboard.press('Control+b');
    await expect(page.locator('[data-sidebar-state="expanded"]')).toBeVisible();
    await page.locator('[data-profile-trigger]').click();
    await page.getByRole('button', { name: m['auth.signOut'] }).click();
    await expect(page).toHaveURL(/\/login(?:\?|$)/u);
  });

  test('owner, trainer and sales can open their permitted registration route directly', async ({
    browser,
  }) => {
    const roles = ['workspace_owner', 'trainer', 'sales'] as const;
    for (const role of roles) {
      const context = await browser.newContext({ baseURL: origin });
      try {
        await context.addCookies([
          { name: LOCALE_COOKIE, value: 'en', url: origin },
          { name: THEME_COOKIE, value: 'light', url: origin },
        ]);
        const rolePage = await context.newPage();
        await signIn(rolePage, role);
        const response = await rolePage.goto('/registration-links');
        expect(response?.status()).toBe(200);
        await expect(
          rolePage.getByRole('heading', {
            name: getMessages('en')['registration.title'],
          }),
        ).toBeVisible();
      } finally {
        await context.close();
      }
    }
  });

  test('workspace owner rejects a foreign workspace id on a direct registration URL', async ({
    page,
  }) => {
    await signIn(page, 'workspace_owner');
    const apiUrl = process.env.SUPABASE_URL ?? process.env.API_URL;
    const serviceKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SERVICE_ROLE_KEY;
    if (!apiUrl || !serviceKey)
      throw new Error('Stack D read-only test credentials are unavailable.');
    const serviceClient = createClient(apiUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const ownerCredentials = credentialsFor('workspace_owner');
    const anonKey = process.env.SUPABASE_ANON_KEY ?? process.env.ANON_KEY;
    if (!anonKey) throw new Error('Stack D public test key is unavailable.');
    const ownerAuth = createClient(apiUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: ownerSession, error: ownerAuthError } =
      await ownerAuth.auth.signInWithPassword(ownerCredentials);
    if (ownerAuthError || !ownerSession.user)
      throw new Error('Unable to resolve the authenticated Stack D owner.');
    const [
      { data: memberships, error: membershipsError },
      { data: workspaces, error: workspacesError },
    ] = await Promise.all([
      serviceClient
        .from('workspace_memberships')
        .select('workspace_id, revoked_at')
        .eq('user_id', ownerSession.user.id),
      serviceClient.from('workspaces').select('id'),
    ]);
    if (membershipsError || workspacesError)
      throw new Error('Unable to read Stack D workspace membership metadata.');
    const activeIds = new Set(
      (memberships ?? [])
        .filter((membership) => !membership.revoked_at)
        .map((membership) => membership.workspace_id),
    );
    const foreignId = (workspaces ?? []).find(
      (workspace) => !activeIds.has(workspace.id),
    )?.id;
    const revokedId = (memberships ?? []).find(
      (membership) =>
        membership.revoked_at && !activeIds.has(membership.workspace_id),
    )?.workspace_id;
    if (!foreignId)
      throw new Error('Stack D fixture has no foreign workspace to exercise.');
    for (const workspaceId of [foreignId, revokedId].filter(
      (id): id is string => Boolean(id),
    )) {
      const response = await page.goto(
        `/registration-links?workspace=${encodeURIComponent(workspaceId)}`,
      );
      expect(response?.status()).toBe(200);
      await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
    }
    if (!revokedId)
      test.info().annotations.push({
        type: 'blocked',
        description:
          'Stack D has no revoked membership row for this owner; no fixture was seeded or reset.',
      });
  });

  test('the mounted upstream fidelity route exposes real sidebar controls', async ({
    page,
  }) => {
    await signIn(page, 'workspace_owner');
    await page.goto('/dev/vendor/animate-ui-base-ui-sidebar');
    await expect(
      page.getByRole('button', { name: 'Playground' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'History' })).toBeVisible();
    await page.getByRole('button', { name: 'Playground' }).click();
    await expect(page.getByRole('link', { name: 'History' })).toBeHidden();
    await page.getByRole('button', { name: 'Playground' }).click();
    await expect(page.getByRole('link', { name: 'History' })).toBeVisible();
    await page.keyboard.press('Control+b');
    await expect(page.locator('[data-state="collapsed"]')).toBeVisible();
    await page
      .context()
      .addCookies([{ name: LOCALE_COOKIE, value: 'ar', url: origin }]);
    await page.goto('/dev/vendor/animate-ui-base-ui-sidebar');
    await expect(page.locator('[data-slot="sidebar"]')).toHaveAttribute(
      'data-side',
      'right',
    );
  });
});
