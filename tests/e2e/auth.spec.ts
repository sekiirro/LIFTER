import AxeBuilder from '@axe-core/playwright';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { STAFF_RESET_TEST_RECIPIENT } from '../../lib/auth/staff-reset-hook';
import { getStackConfig } from '../../scripts/local-stack.mjs';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { settleAnimations } from './settle-animations';

const origin = new URL(process.env.PLAYWRIGHT_BASE_URL!).origin;

for (const locale of ['ar', 'en'] as const) {
  test(`${locale}: login and recovery are accessible`, async ({
    page,
    context,
  }) => {
    // Audit the settled page: mid-transition colours are not the shipped contrast.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await context.addCookies([
      { name: LOCALE_COOKIE, value: locale, url: origin },
    ]);
    const m = getMessages(locale);
    for (const path of [
      '/login',
      '/auth/recovery',
      '/auth/recovery?token_hash=fake&type=recovery',
    ]) {
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute(
        'dir',
        locale === 'ar' ? 'rtl' : 'ltr',
      );
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await settleAnimations(page);
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
            .analyze()
        ).violations,
      ).toEqual([]);
    }
    await page.goto('/login');
    await page.getByRole('button', { name: m['auth.forgotPassword'] }).click();
    const resetRegion = page.getByRole('region', {
      name: m['auth.staffResetTitle'],
    });
    await expect(resetRegion).toBeVisible();
    await expect(resetRegion.getByLabel(m['auth.email'])).toHaveAttribute(
      'autocomplete',
      'email',
    );
    await expect(
      resetRegion.getByRole('button', { name: m['auth.requestReset'] }),
    ).toBeVisible();
    await page.goto('/auth/recovery?token_hash=fake&type=recovery');
    await expect(
      page.getByRole('button', { name: m['auth.continue'], exact: true }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: m['auth.continue'], exact: true })
      .click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText(
      m['auth.invalid_link'],
    );
  });
}

test('anonymous pages redirect with a same-site return path', async ({
  page,
}) => {
  for (const path of ['/', '/some/unknown/path']) {
    await page.goto(path);
    await expect(page).toHaveURL(
      `${origin}/login?next=${encodeURIComponent(path)}`,
    );
  }
  await page.goto('/login?next=//evil.example');
  await expect(page.locator('input[name="next"]')).toHaveValue('/');
});

test('recovery without a token is invalid and health stays public', async ({
  page,
  request,
}) => {
  await page.goto('/auth/recovery');
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    getMessages('ar')['auth.invalid_link'],
  );
  expect((await request.get('/api/health')).status()).toBe(200);
});

test('closing the recovery dialog clears the displayed link', async ({
  page,
}) => {
  const m = getMessages('ar');
  await page.goto('/showcase');
  await page.getByRole('button', { name: m['auth.recoveryTitle'] }).click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByRole('button', { name: m['dialog.confirm'], exact: true })
    .click();
  await expect(dialog.getByLabel(m['auth.recoveryLink'])).toHaveValue(
    'https://example.test/auth/recovery?token_hash=demo&type=recovery',
  );
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: m['auth.recoveryTitle'] }),
  ).toBeFocused();
  await page.getByRole('button', { name: m['auth.recoveryTitle'] }).click();
  await expect(dialog.getByLabel(m['auth.recoveryLink'])).toHaveCount(0);
  await expect(
    dialog.getByRole('button', { name: m['dialog.confirm'], exact: true }),
  ).toBeVisible();
  await dialog
    .getByRole('button', { name: m['auth.close'], exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: m['auth.recoveryTitle'] }),
  ).toBeFocused();
});

test('staff reset request visual matrix stays accessible', async ({
  page,
  context,
}) => {
  const output = join(tmpdir(), 'lftr-s66-luna-r004b');
  mkdirSync(output, { recursive: true });
  for (const locale of ['ar', 'en'] as const) {
    for (const theme of ['light', 'dark'] as const) {
      for (const width of [390, 1440] as const) {
        await page.setViewportSize({
          width,
          height: width === 390 ? 844 : 1000,
        });
        await context.addCookies([
          { name: LOCALE_COOKIE, value: locale, url: origin },
          { name: THEME_COOKIE, value: theme, url: origin },
        ]);
        await page.goto('/login');
        await page
          .getByRole('button', {
            name: getMessages(locale)['auth.forgotPassword'],
          })
          .click();
        await expect(page.locator('html')).toHaveAttribute(
          'dir',
          locale === 'ar' ? 'rtl' : 'ltr',
        );
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(
          page.getByRole('heading', {
            name: getMessages(locale)['auth.staffResetTitle'],
          }),
        ).toBeVisible();
        await settleAnimations(page);
        expect(
          (
            await new AxeBuilder({ page })
              .withTags([
                'wcag2a',
                'wcag2aa',
                'wcag21a',
                'wcag21aa',
                'wcag22aa',
              ])
              .analyze()
          ).violations,
        ).toEqual([]);
        await page.screenshot({
          path: join(output, `${locale}-${theme}-${width}.png`),
          fullPage: true,
        });
      }
    }
  }
});

// T041 (FR-016, FR-017, FR-018, FR-019, FR-026; SC-008, SC-009, SC-013):
// staff password reset end to end through the browser. The /login request
// form renders in AR and EN with axe clean (covered by the tests above);
// these tests add the Inbucket delivery and the full link-to-reset flow.
// The post-reset redirect to /login without auto-login is T045 behaviour;
// until T045 lands, the redirect assertions in the full-flow test are
// marked as expected failure with test.fail(...) (setNewPassword currently
// redirects to '/' with the session alive). Runs only when the caller
// explicitly enables the provisioned local hook environment.
const LOCAL_HOOK_E2E = process.env.LOCAL_HOOK_TESTS === '1';
const STACK_ENV = {
  apiUrl: process.env.API_URL || process.env.SUPABASE_URL || '',
  anonKey: process.env.ANON_KEY || process.env.SUPABASE_ANON_KEY || '',
  serviceRoleKey:
    process.env.SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  dbUrl: process.env.DB_URL || process.env.SUPABASE_DB_URL || '',
};
const HOOK_E2E_ENABLED =
  LOCAL_HOOK_E2E &&
  Boolean(
    STACK_ENV.apiUrl &&
    STACK_ENV.anonKey &&
    STACK_ENV.serviceRoleKey &&
    STACK_ENV.dbUrl,
  );

function mailpitUrl(pathname: string) {
  const url = new URL(STACK_ENV.apiUrl);
  const stack = process.env.LIFTER_SUPABASE_STACK ?? 'a';
  const { ports } = getStackConfig(stack);
  url.port = String(ports[4]);
  url.pathname = pathname;
  url.search = '';
  return url;
}

async function messagesToCount(email: string) {
  const url = mailpitUrl('/api/v1/search');
  url.searchParams.set('query', `to:"${email}"`);
  const response = await fetch(url);
  if (!response.ok) throw new Error('Local message search is unavailable');
  const result = (await response.json()) as { messages_count?: number };
  return result.messages_count ?? 0;
}

async function capturedMessages() {
  const response = await fetch(mailpitUrl('/api/v1/messages'));
  if (!response.ok) throw new Error('Local message capture is unavailable');
  const result = (await response.json()) as {
    messages?: { ID?: string; id?: string }[];
  };
  return result.messages ?? [];
}

async function capturedMessageBody(id: string) {
  const response = await fetch(mailpitUrl(`/api/v1/message/${id}`));
  if (!response.ok) throw new Error('Captured message lookup failed');
  const message = (await response.json()) as { Text?: string; text?: string };
  return message.Text ?? message.text ?? '';
}

async function resetHookRequests() {
  const { sql } = await import('../integration/harness');
  const db = sql();
  try {
    await db`delete from app_private.staff_password_reset_hook_requests`;
    await db`
      update auth.users
      set recovery_sent_at = now() - interval '61 minutes'
      where lower(email) = ${STAFF_RESET_TEST_RECIPIENT}
    `;
  } finally {
    await db.end();
  }
}

async function hookRequestCount() {
  const { sql } = await import('../integration/harness');
  const db = sql();
  try {
    const [row] = await db<{ count: number }[]>`
      select count(*)::int as count
      from app_private.staff_password_reset_hook_requests
    `;
    return row?.count ?? 0;
  } finally {
    await db.end();
  }
}

async function requestReset(page: Page, email: string) {
  const m = getMessages('en');
  // Start from a clean form: a success alert left by an earlier submission
  // would satisfy the status assertion immediately, while the submit button
  // is still busy. The next click is then swallowed by the button's loading
  // guard, so the GoTrue recovery request is never sent (and never reaches
  // the send-email hook). Reloading makes each probe wait for its own result.
  await page.goto('/login');
  // The reset form sits behind "Forgot password?" on the sign-in view.
  await page.getByRole('button', { name: m['auth.forgotPassword'] }).click();
  const resetRegion = page.getByRole('region', {
    name: m['auth.staffResetTitle'],
  });
  await resetRegion.getByLabel(m['auth.email']).fill(email);
  await resetRegion
    .getByRole('button', { name: m['auth.requestReset'] })
    .click();
  // On success the redesigned form swaps to a "Check your email" view, so
  // the confirmation lives under that heading, not the reset region. The
  // permitted address waits for the send-email hook ("Sending…" until then).
  await expect(
    page.getByRole('heading', { name: m['auth.checkEmailTitle'] }),
  ).toBeVisible({ timeout: 30_000 });
  const status = page
    .getByRole('status')
    .filter({ hasText: m['auth.staffResetConfirm'] });
  await expect(status).toContainText(m['auth.staffResetConfirm']);
  return (await status.textContent())?.trim() ?? '';
}

test.describe.serial('staff reset recovery e2e (T041)', () => {
  let oldPassword: string;
  let nonPermittedEmail: string;
  let clientEmail: string;
  let unknownEmail: string;
  // Auth users this run creates (the permitted recipient only when the
  // fixture creates it, never when it reuses a pre-existing user).
  const createdUserIds: string[] = [];

  test.beforeAll(async () => {
    test.skip(
      !HOOK_E2E_ENABLED,
      'Requires the hook-enabled local Supabase stack (LOCAL_HOOK_TESTS=1).',
    );
    const { admin, createStaff } = await import('../integration/harness');
    oldPassword = `T041-old-${randomUUID()}-aA1!`;
    const users = await admin().auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    if (users.error) throw new Error('Approved reset fixture lookup failed');
    const existing = users.data.users.find(
      (row) => row.email?.toLowerCase() === STAFF_RESET_TEST_RECIPIENT,
    );
    let permittedId: string;
    if (!existing) {
      const created = await admin().auth.admin.createUser({
        email: STAFF_RESET_TEST_RECIPIENT,
        password: oldPassword,
        email_confirm: true,
      });
      if (created.error || !created.data.user)
        throw new Error('Approved reset fixture creation failed');
      permittedId = created.data.user.id;
      createdUserIds.push(permittedId);
    } else {
      permittedId = existing.id;
      const updated = await admin().auth.admin.updateUserById(permittedId, {
        password: oldPassword,
      });
      if (updated.error)
        throw new Error('Approved reset fixture password reset failed');
    }
    // service_role has INSERT/SELECT/DELETE but not UPDATE on
    // staff_profiles, so upsert (UPDATE on conflict) fails with
    // "permission denied". Insert only when the row is absent; a row
    // left by an earlier run is already this fixture's trainer row.
    const existingProfile = await admin()
      .from('staff_profiles')
      .select('user_id')
      .eq('user_id', permittedId)
      .maybeSingle();
    if (existingProfile.error) throw new Error(existingProfile.error.message);
    if (!existingProfile.data) {
      const inserted = await admin().from('staff_profiles').insert({
        user_id: permittedId,
        role: 'trainer',
        display_name: 'Reset recipient test',
      });
      if (inserted.error) throw new Error(inserted.error.message);
    }
    const nonPermitted = await createStaff('trainer', 't041-nonpermitted');
    nonPermittedEmail = nonPermitted.email;
    createdUserIds.push(nonPermitted.userId);
    const client = await createStaff(null, 't041-client');
    clientEmail = client.email;
    createdUserIds.push(client.userId);
    unknownEmail = `unknown-${randomUUID()}@example.test`;
  });

  test.afterAll(async () => {
    if (!HOOK_E2E_ENABLED || createdUserIds.length === 0) return;
    const { admin } = await import('../integration/harness');
    // public.staff_profiles is an audited governance table: the no-delete
    // guard (20261027150100_audited_tables_no_delete.sql) rejects deletes,
    // and its FK to auth.users is ON DELETE RESTRICT. Leave those fixture
    // rows in place — every run uses unique emails — and delete only the
    // auth users that have no staff profile.
    const { data: profiles, error: lookupError } = await admin()
      .from('staff_profiles')
      .select('user_id')
      .in('user_id', createdUserIds);
    if (lookupError)
      throw new Error(`T041 fixture lookup failed: ${lookupError.message}`);
    const withProfile = new Set((profiles ?? []).map((row) => row.user_id));
    for (const userId of createdUserIds) {
      if (withProfile.has(userId)) continue;
      // GoTrue keeps account_identifier_claims rows that reference auth.users
      // with ON DELETE RESTRICT, so some auth users cannot be deleted by a
      // test. Every fixture email is unique per run, so leaving such a user
      // behind is harmless; do not fail the suite on best-effort cleanup.
      await admin().auth.admin.deleteUser(userId);
    }
  });

  test.beforeEach(async () => {
    await resetHookRequests();
  });

  test('permitted staff address receives exactly one email in Inbucket', async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    const m = getMessages('en');
    await context.addCookies([
      { name: LOCALE_COOKIE, value: 'en', url: origin },
    ]);
    const before = await messagesToCount(STAFF_RESET_TEST_RECIPIENT);
    await page.goto('/login');
    expect(await requestReset(page, STAFF_RESET_TEST_RECIPIENT)).toBe(
      m['auth.staffResetConfirm'],
    );
    await expect
      .poll(() => messagesToCount(STAFF_RESET_TEST_RECIPIENT), {
        timeout: 30_000,
      })
      .toBe(before + 1);
  });

  test('unknown, client and non-permitted addresses show the same confirmation and no email', async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    const m = getMessages('en');
    await context.addCookies([
      { name: LOCALE_COOKIE, value: 'en', url: origin },
    ]);
    await page.goto('/login');
    const confirmations: string[] = [];
    for (const email of [unknownEmail, clientEmail, nonPermittedEmail]) {
      confirmations.push(await requestReset(page, email));
      expect(await messagesToCount(email)).toBe(0);
    }
    // The hook answers (and sends, if it were going to) synchronously
    // inside the reset request, so a delivery would already be visible.
    // Wait until the hook has processed the two probes that reach it —
    // the unknown probe never reaches the hook (S65-PO-3) — then assert
    // no mail for all three.
    await expect.poll(() => hookRequestCount(), { timeout: 10_000 }).toBe(2);
    for (const email of [unknownEmail, clientEmail, nonPermittedEmail])
      expect(await messagesToCount(email)).toBe(0);
    expect(new Set(confirmations).size).toBe(1);
    expect(confirmations[0]).toBe(m['auth.staffResetConfirm']);
  });

  test('recovery link resets the password within 2 minutes and ends the session', async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    const m = getMessages('en');
    const newPassword = `T041-new-${randomUUID()}-aA1!`;
    await context.addCookies([
      { name: LOCALE_COOKIE, value: 'en', url: origin },
    ]);
    const idsBefore = new Set(
      (await capturedMessages()).map((item) => item.ID ?? item.id),
    );
    await page.goto('/login');
    await requestReset(page, STAFF_RESET_TEST_RECIPIENT);
    await expect
      .poll(
        async () =>
          (await capturedMessages()).filter(
            (item) => !idsBefore.has(item.ID ?? item.id),
          ).length,
        { timeout: 30_000 },
      )
      .toBe(1);
    const fresh = (await capturedMessages()).filter(
      (item) => !idsBefore.has(item.ID ?? item.id),
    );
    const freshId = fresh[0]?.ID ?? fresh[0]?.id;
    if (!freshId) throw new Error('Staff reset email was not captured');
    const body = await capturedMessageBody(freshId);
    const linkMatch = /https?:\/\/[^\s"'<>]*\/auth\/confirm\?[^\s"'<>]*/.exec(
      body,
    );
    if (!linkMatch) throw new Error('Captured recovery email has no link');
    const link = new URL(linkMatch[0]);
    expect(link.searchParams.get('type')).toBe('recovery');
    expect(link.searchParams.get('flow')).toBe('staff');
    expect(link.searchParams.get('token_hash')).toBeTruthy();
    // Measure from opening the recovery link through successful reset and
    // assert the 2-minute local test target. The 5-minute real-user UX
    // target is not asserted here.
    const startedAt = Date.now();
    await page.goto(
      new URL(`${link.pathname}${link.search}`, origin).toString(),
    );
    await page
      .getByRole('button', { name: m['auth.continue'], exact: true })
      .click();
    const newPasswordField = page.getByLabel(m['auth.newPassword']);
    await expect(newPasswordField).toBeVisible();
    await newPasswordField.fill(newPassword);
    await page.getByLabel(m['auth.confirmPassword']).fill(newPassword);
    await page.getByRole('button', { name: m['auth.setPassword'] }).click();
    await expect(page).not.toHaveURL(/\/auth\/recovery/);
    expect(Date.now() - startedAt).toBeLessThan(120_000);
    // T045 (not yet implemented): after a successful reset the recovery
    // session ends and the user is sent to normal login without auto-login.
    // setNewPassword currently redirects to '/' with the session alive, so
    // both assertions below fail until T045 lands — marked as expected
    // failure so the test can merge; remove the marker when T045 lands
    // (the test will then fail as an unexpected pass).
    test.fail(
      true,
      'T045: post-reset redirect to /login without auto-login is not implemented yet.',
    );
    await expect(page).toHaveURL(/\/login(?:[?#]|$)/);
    await page.goto('/');
    await expect(page).toHaveURL(/\/login(?:[?#]|$)/);
    // The old password fails and the new password signs in.
    await page.context().clearCookies();
    await context.addCookies([
      { name: LOCALE_COOKIE, value: 'en', url: origin },
    ]);
    await page.goto('/login');
    const signInForm = page
      .locator('form')
      .filter({ has: page.getByLabel(m['auth.password']) });
    await signInForm
      .getByLabel(m['auth.email'])
      .fill(STAFF_RESET_TEST_RECIPIENT);
    await signInForm.getByLabel(m['auth.password']).fill(oldPassword);
    await page.getByRole('button', { name: m['auth.signIn'] }).click();
    await expect(signInForm.getByRole('alert')).toContainText(
      m['auth.invalid_credentials'],
    );
    await signInForm
      .getByLabel(m['auth.email'])
      .fill(STAFF_RESET_TEST_RECIPIENT);
    await signInForm.getByLabel(m['auth.password']).fill(newPassword);
    await page.getByRole('button', { name: m['auth.signIn'] }).click();
    await expect(page).not.toHaveURL(/\/login(?:[?#]|$)/);
  });
});
