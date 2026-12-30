import AxeBuilder from '@axe-core/playwright';
import { createServerClient } from '@supabase/ssr';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { copyFor } from '../../components/po/links/copy';
import { wordsFor } from '../../components/po/links/words';
import { cpCopy } from '../../lib/client-portal/copy';
import { getMessages } from '../../lib/i18n';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import { omitApiKeyBearer } from '../../lib/supabase/api-key-fetch';
import { formatMinorUnits } from '../../lib/packages/money';
import { settleAnimations } from './registration-hero-evidence';

const origin = process.env.PLAYWRIGHT_BASE_URL!;
const screenshotDir =
  process.env.LIFTER_SCREENSHOT_DIR ??
  join(tmpdir(), 'lifter-s78-newkeys-screenshots');
const local = Boolean(process.env.DB_URL || process.env.SUPABASE_DB_URL);
const axeTags = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

async function violations(page: Page) {
  await settleAnimations(page);
  return (await new AxeBuilder({ page }).withTags(axeTags).analyze())
    .violations;
}

type SessionCookie = {
  name: string;
  value: string;
  options?: {
    maxAge?: number;
    expires?: number | string | Date;
    httpOnly?: boolean;
    sameSite?: boolean | 'lax' | 'strict' | 'none';
  };
};

/**
 * Playwright only understands `expires` (seconds since the epoch); Supabase's
 * `maxAge` was previously passed through unchanged and silently ignored, so a
 * session could degrade to a context-lifetime cookie. Convert explicitly and
 * always give browser cookies a concrete future expiry.
 */
function sessionCookie(cookie: SessionCookie, now: number) {
  const options = cookie.options;
  const parsedExpiry =
    options?.expires instanceof Date
      ? Math.floor(options.expires.getTime() / 1000)
      : typeof options?.expires === 'number'
        ? Math.floor(options.expires)
        : typeof options?.expires === 'string'
          ? Math.floor(Date.parse(options.expires) / 1000)
          : undefined;
  const expires =
    parsedExpiry !== undefined && Number.isFinite(parsedExpiry)
      ? parsedExpiry
      : typeof options?.maxAge === 'number'
        ? now + Math.floor(options.maxAge)
        : now + 3600;
  const sameSite =
    options?.sameSite === 'strict'
      ? ('Strict' as const)
      : options?.sameSite === 'none'
        ? ('None' as const)
        : options?.sameSite === 'lax'
          ? ('Lax' as const)
          : undefined;
  return {
    name: cookie.name,
    value: cookie.value,
    url: origin,
    expires,
    ...(options?.httpOnly !== undefined ? { httpOnly: options.httpOnly } : {}),
    ...(sameSite ? { sameSite } : {}),
  };
}

async function signIn(
  context: BrowserContext,
  identity: { client: import('@supabase/supabase-js').SupabaseClient },
) {
  const { loadEnv } = await import('../integration/harness');
  const env = loadEnv();
  const {
    data: { session },
  } = await identity.client.auth.getSession();
  if (!session) throw new Error('fixture session missing');
  const collected: SessionCookie[] = [];
  const client = createServerClient(env.apiUrl, env.anonKey, {
    global: { fetch: omitApiKeyBearer(env.anonKey) },
    cookies: {
      getAll: () => [],
      setAll: (values) => {
        collected.push(...(values as SessionCookie[]));
      },
    },
  });
  expect(
    (
      await client.auth.setSession({
        access_token: session.access_token,
        refresh_token: session.refresh_token,
      })
    ).error,
  ).toBeNull();
  const now = Math.floor(Date.now() / 1000);
  const cookies = collected.map((cookie) => sessionCookie(cookie, now));
  expect(cookies.length).toBeGreaterThan(0);
  for (const cookie of cookies) expect(cookie.expires).toBeGreaterThan(now);
  await context.clearCookies({ name: /^sb-/ });
  await context.addCookies(cookies);
}

for (const locale of ['ar', 'en'] as const)
  test(`${locale}: public invalid runs without backend env, is generic, accessible and exact-route-only`, async ({
    page,
    context,
  }) => {
    const m = getMessages(locale);
    await context.addCookies([
      { name: LOCALE_COOKIE, value: locale, url: origin },
    ]);
    for (const token of ['bogus', 'malformed-token', 'a'.repeat(41)]) {
      const response = await page.goto(`/register/${token}`);
      expect(response!.status()).toBe(200);
      expect(response!.headers()['referrer-policy']).toBe('no-referrer');
      expect(response!.headers()['cache-control']).toContain('private');
      expect(response!.headers()['cache-control']).toContain('no-store');
      await expect(
        page.getByRole('heading', {
          name: cpCopy(locale)('register.invalidTitle'),
        }),
      ).toBeVisible();
      await expect(
        page.getByText(m['registration.publicInvalid']),
      ).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute(
        'dir',
        locale === 'ar' ? 'rtl' : 'ltr',
      );
      expect(await violations(page)).toEqual([]);
      expect(page.url()).not.toContain('/login');
      expect(page.url()).not.toContain('next=');
    }
    for (const path of [
      '/register',
      '/register/a/b',
      `/register/${'a'.repeat(43)}/extra`,
    ]) {
      const redirect = await page.request.get(`${origin}${path}`, {
        maxRedirects: 0,
      });
      expect(redirect.headers()['cache-control']).toContain('private');
      expect(redirect.headers()['cache-control']).toContain('no-store');
      await page.goto(path);
      await expect(page).toHaveURL(/\/login\/?$/);
      expect(page.url()).not.toContain(
        'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      );
      expect(page.url()).not.toContain('next=');
    }
    await page.goto('/register-prefix/a');
    await expect(page).toHaveURL(/\/login(?:\?|$)/);
    await page.goto('/registration-links?workspace=fixture');
    await expect(page).toHaveURL(
      `/login?next=${encodeURIComponent('/registration-links?workspace=fixture')}`,
    );
  });

test('trailing slash on /register/<token> is canonicalized before any login redirect', async ({
  page,
  context,
}) => {
  await context.addCookies([{ name: LOCALE_COOKIE, value: 'en', url: origin }]);
  const token = 'a'.repeat(43);
  const raw = await page.request.get(`${origin}/register/${token}/`, {
    maxRedirects: 0,
  });
  expect(raw.status()).toBe(308);
  const location = new URL(raw.headers()['location']!, origin);
  expect(location.pathname).toBe(`/register/${token}`);
  expect(location.search).toBe('');
  expect(location.toString()).not.toContain('/login');
  const followed = await page.goto(`/register/${token}/`);
  expect(followed!.status()).toBe(200);
  expect(followed!.headers()['referrer-policy']).toBe('no-referrer');
  expect(page.url()).toBe(`${origin}/register/${token}`);
  await expect(
    page.getByRole('heading', {
      name: cpCopy('en')('register.invalidTitle'),
    }),
  ).toBeVisible();
  await expect(
    page.getByText(getMessages('en')['registration.publicInvalid']),
  ).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test.describe('local public registration states (required for review)', () => {
  test.skip(
    !local,
    'Requires disposable local API_URL/ANON_KEY/SERVICE_ROLE_KEY/DB_URL; reviewer must run authenticated mode.',
  );
  let f: Awaited<
    ReturnType<
      typeof import('../integration/registration-links-fixture').registrationFixture
    >
  >;
  let validToken: string;
  let states: Record<string, string>;
  test.beforeAll(async () => {
    const { registrationFixture, secret, issue, checked, backdated } =
      await import('../integration/registration-links-fixture');
    f = await registrationFixture();
    const valid = secret();
    checked(await issue(f, f.po.client, { token_hash: valid.hash }));
    validToken = valid.token;
    const expired = await backdated(
      f,
      new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    );
    const pastGrace = await backdated(
      f,
      new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      new Date(Date.now() - 70 * 60 * 1000).toISOString(),
    );
    const consumed = await backdated(
      f,
      new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      null,
      new Date().toISOString(),
    );
    states = {
      unknown: secret().token,
      malformed: 'malformed-token',
      'expired-never-opened': expired.token,
      'past-grace': pastGrace.token,
      consumed: consumed.token,
    };
  });
  for (const locale of ['ar', 'en'] as const)
    test(`${locale}: unknown, malformed, expired, past-grace and consumed render the identical generic invalid page`, async ({
      page,
      context,
    }) => {
      const m = getMessages(locale);
      await context.addCookies([
        { name: LOCALE_COOKIE, value: locale, url: origin },
      ]);
      let reference: string | undefined;
      for (const [cause, token] of Object.entries(states)) {
        const response = await page.goto(`/register/${token}`);
        expect(response!.status(), cause).toBe(200);
        expect(response!.headers()['referrer-policy'], cause).toBe(
          'no-referrer',
        );
        expect(response!.headers()['cache-control'], cause).toContain(
          'private',
        );
        expect(response!.headers()['cache-control'], cause).toContain(
          'no-store',
        );
        await expect(
          page.getByRole('heading', {
            name: cpCopy(locale)('register.invalidTitle'),
          }),
        ).toBeVisible();
        await expect(
          page.getByText(m['registration.publicInvalid']),
        ).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute(
          'dir',
          locale === 'ar' ? 'rtl' : 'ltr',
        );
        const text = await page.locator('main').innerText();
        expect(text, cause).not.toContain(f.wsA.name);
        if (reference === undefined) reference = text;
        else expect(text, cause).toBe(reference);
        expect(await violations(page), cause).toEqual([]);
        expect(page.url()).not.toContain('/login');
        expect(page.url()).not.toContain('next=');
      }
    });
  test('valid fixture shows the workspace name and bilingual signup form', async ({
    page,
    context,
  }) => {
    await context.addCookies([
      { name: LOCALE_COOKIE, value: 'en', url: origin },
    ]);
    const m = getMessages('en');
    const link = `${origin}/register/${validToken}`;
    const response = await page.goto(link);
    expect(response!.status()).toBe(200);
    expect(response!.headers()['referrer-policy']).toBe('no-referrer');
    await expect(
      page.getByRole('heading', { name: cpCopy('en')('register.title') }),
    ).toBeVisible();
    await expect(page.getByText(m['registration.publicValid'])).toBeAttached();
    await expect(page.getByText(f.wsA.name, { exact: true })).toBeVisible();
    const text = await page.locator('main').innerText();
    expect(text).not.toMatch(
      /1200|USD|test-authored|Continue|invalid|expired|consumed/i,
    );
    await expect(page.locator('main form')).toHaveCount(1);
    await expect(
      page.locator('main [name="email"], main [name="password"]'),
    ).toHaveCount(2);
    await expect(
      page.getByLabel(m['clientSignup.name'], { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByLabel(m['clientSignup.dateOfBirth'], { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByLabel(m['clientSignup.username'], { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByLabel(
        `${m['clientSignup.telegramUsername']} (${m['clientSignup.optional']})`,
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      page.getByLabel(m['clientSignup.email'], { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByLabel(m['clientSignup.password'], { exact: true }),
    ).toBeVisible();
    expect(await violations(page)).toEqual([]);
    const raw = await page.request.get(`${link}/`, { maxRedirects: 0 });
    expect(raw.status()).toBe(308);
    const location = new URL(raw.headers()['location']!, origin);
    expect(location.pathname).toBe(`/register/${validToken}`);
    expect(location.search).toBe('');
    expect(location.toString()).not.toContain('/login');
    const followed = await page.goto(`${link}/`);
    expect(followed!.status()).toBe(200);
    await expect(
      page.getByRole('heading', { name: cpCopy('en')('register.title') }),
    ).toBeVisible();
    await expect(page.getByText(f.wsA.name, { exact: true })).toBeVisible();
  });
});

test.describe('required local authenticated registration acceptance', () => {
  test.skip(
    !local,
    'Local harness credentials required for authenticated acceptance',
  );
  let f: Awaited<
    ReturnType<
      typeof import('../integration/registration-links-fixture').registrationFixture
    >
  >;
  test.beforeEach(async () => {
    const { registrationFixture } =
      await import('../integration/registration-links-fixture');
    f = await registrationFixture();
  });
  test('Trainer cannot open registration-link creation', async ({
    page,
    context,
  }) => {
    await signIn(context, f.trainerA);
    const response = await page.goto(
      `/registration-links?workspace=${f.wsA.id}`,
    );
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('main')).toHaveCount(1);
    await expect(page.locator('[data-tour="sales-links-list"]')).toHaveCount(0);
  });
  for (const locale of ['ar', 'en'] as const)
    for (const role of ['salesA'] as const)
      test(`${locale} ${role}: exact terms, keyboard, schedule, copy-only, scope and themes`, async ({
        page,
        context,
      }) => {
        await signIn(context, f[role]);
        const m = getMessages(locale);
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
        await context.addCookies([
          { name: LOCALE_COOKIE, value: locale, url: origin },
          { name: THEME_COOKIE, value: 'dark', url: origin },
        ]);
        await page.goto('/');
        const registrationResponse = await page.goto(
          `/registration-links?workspace=${f.wsA.id}`,
        );
        await expect(page.locator('html')).toHaveAttribute(
          'dir',
          locale === 'ar' ? 'rtl' : 'ltr',
        );
        await expect(
          page.getByRole('heading', {
            name: m['registration.title'],
            exact: true,
          }),
          `registration route status=${registrationResponse?.status()} url=${page.url()} body=${(
            await page
              .locator('body')
              .innerText()
              .catch(() => '')
          )
            .replace(/\s+/g, ' ')
            .slice(0, 300)}`,
        ).toBeVisible();
        if (role === 'salesA') {
          await mkdir(screenshotDir, { recursive: true });
          await page.screenshot({
            path: join(screenshotDir, `${locale}-dark.png`),
            fullPage: true,
          });
        }
        const create = page.locator('main header').getByRole('button', {
          name: m['s93.rl.new'],
          exact: true,
        });
        await create.click();
        const dialog = page.getByRole('dialog');
        await expect(dialog).toBeVisible();
        await expect(
          dialog
            .locator('bdi')
            .filter({
              hasText: formatMinorUnits('1200', 'USD', 'en', true),
            })
            .first(),
        ).toBeVisible();

        await expect(dialog.locator(':focus')).toHaveCount(1);
        if (role === 'salesA') expect(await violations(page)).toEqual([]);
        const confirm = dialog.getByRole('button', {
          name: m['s93.rl.confirm'],
          exact: true,
        });
        await dialog
          .getByRole('button', { name: m['s93.rl.payCustom'], exact: true })
          .click();
        const amount = dialog.getByLabel(new RegExp(m['s93.rl.upfront']));
        await amount.fill('4');
        await dialog
          .getByLabel(new RegExp(m['s93.rl.amount'] + ' 2'))
          .fill('7.99');
        await dialog.getByLabel(m['s93.rl.offsetDays']).fill('30');
        await confirm.click();
        await expect(dialog.getByRole('alert')).toContainText(
          m['s93.rl.errSum'],
        );
        await dialog
          .getByLabel(new RegExp(m['s93.rl.amount'] + ' 2'))
          .fill('8');
        await confirm.click();
        await expect(dialog).toBeVisible();
        const urlField = page.getByRole('textbox', {
          name: m['s93.rl.urlField'],
          exact: true,
        });
        await expect(urlField).toBeVisible({ timeout: 15_000 });
        const link = await urlField.inputValue();
        expect(new URL(link).pathname.startsWith('/register/')).toBe(true);
        if (role === 'salesA') {
          await page.getByRole('dialog').screenshot({
            path: join(screenshotDir, `${locale}-receipt-masked.png`),
            mask: [urlField],
            maskColor: '#a0a9b8',
          });
        }
        await page
          .getByRole('button', { name: m['registration.copy'], exact: true })
          .first()
          .click();
        await expect(page.getByText(m['s93.rl.copied']).first()).toBeVisible();
        const row = page.locator('button[data-link-id]').first();
        await expect(row).toHaveAttribute('data-status', 'valid');
        await page
          .getByRole('button', { name: m['s93.rl.done'], exact: true })
          .click();
        await expect(urlField).toHaveCount(0);
        await expect(create).toBeFocused();
        expect(await violations(page)).toEqual([]);
        await context.addCookies([
          { name: THEME_COOKIE, value: 'light', url: origin },
        ]);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.reload();
        if (role === 'salesA')
          await page.screenshot({
            path: join(screenshotDir, `${locale}-light-mobile.png`),
            fullPage: true,
          });
        expect(await violations(page)).toEqual([]);
        if (role === 'salesA')
          expect(await page.content()).not.toMatch(
            /commission_rate_bp|token_hash/,
          );
        await create.click();
        await expect(
          page.getByRole('textbox', {
            name: m['s93.rl.urlField'],
            exact: true,
          }),
        ).toHaveCount(0);
        await page.keyboard.press('Escape');
        const publicContext = await context.browser()!.newContext();
        const publicPage = await publicContext.newPage();
        try {
          const response = await publicPage.goto(link);
          expect(response!.status()).toBe(200);
          expect(response!.headers()['referrer-policy']).toBe('no-referrer');
          await expect(
            publicPage.getByText(f.wsA.name, { exact: true }),
          ).toBeVisible();
          expect(await publicPage.locator('main').innerText()).not.toMatch(
            /1200|USD|test-authored|Continue/,
          );
        } finally {
          await publicContext.close();
        }
        await page.reload();
        await expect(row).toHaveAttribute('data-status', 'opened');
        await row.click();
        await expect(
          dialog.locator('ol li', { hasText: m['s93.rl.firstOpened'] }).first(),
        ).toBeVisible();
      });
  test('foreign workspace actors see only their scope and cannot issue in A', async ({
    browser,
  }) => {
    const { crossWorkspaceOffer, secret, sql } =
      await import('../integration/registration-links-fixture');
    await crossWorkspaceOffer(f);
    for (const name of ['woB', 'salesB', 'trainerB'] as const) {
      const context = await browser.newContext();
      try {
        await signIn(context, f.actors[name]);
        const page = await context.newPage();
        await context.addCookies([
          { name: LOCALE_COOKIE, value: 'en', url: origin },
        ]);
        const denied = await page.goto(
          `/registration-links?workspace=${f.wsA.id}`,
        );
        expect([200, 404]).toContain(denied?.status());
        await expect(
          page.getByRole('heading', { name: 'There’s no page at this link' }),
        ).toBeVisible();
        expect(await page.content()).not.toContain(f.wsA.name);
        if (name === 'trainerB') {
          const ownWorkspace = await page.goto(
            `/registration-links?workspace=${f.wsB.id}`,
          );
          expect(ownWorkspace?.status()).toBe(404);
          await expect(
            page.locator('[data-tour="sales-links-list"]'),
          ).toHaveCount(0);
          for (const installments of [
            null,
            [{ seq: 1, amount_minor: '1200', due_offset_days: 2 }],
          ])
            expect(
              (
                await f.actors[name].client.rpc('issue_registration_link', {
                  workspace_id: f.wsB.id,
                  package_version_id: f.p.versionId,
                  token_hash: secret().hash,
                  installments,
                })
              ).error?.code,
            ).toBe('42501');
          continue;
        }
        await page.goto('/registration-links');
        await expect(
          page.getByRole('heading', {
            name: 'Registration links',
            exact: true,
          }),
        ).toBeVisible();
        await expect(
          page.getByRole('combobox', { name: 'Workspace' }),
        ).toHaveCount(0);
        expect(await page.content()).not.toContain(f.wsA.name);
        expect(await page.content()).not.toContain('token_hash');
        // PO/WO may read scoped commission rates; Sales payloads may not.
        if (name !== 'woB')
          expect(await page.content()).not.toContain('commission_rate_bp');
        for (const installments of [
          null,
          [{ seq: 1, amount_minor: '1200', due_offset_days: 2 }],
        ])
          expect(
            (
              await f.actors[name].client.rpc('issue_registration_link', {
                workspace_id: f.wsA.id,
                package_version_id: f.p.versionId,
                token_hash: secret().hash,
                installments,
              })
            ).error?.code,
          ).toBe('42501');
      } finally {
        await context.close();
      }
    }
    const db = sql();
    try {
      const [count] =
        await db`select count(*)::int as n from public.registration_links where workspace_id=${f.wsA.id}`;
      expect(count!.n).toBe(0);
    } finally {
      await db.end();
    }
  });
  test('Trainer registration-link creation is denied server-side for every schedule shape', async () => {
    const token = () => randomBytes(32).toString('hex');
    for (const installments of [
      [],
      {},
      [{ seq: 1, amount_minor: '1200', due_offset_days: 2 }],
    ])
      expect(
        (
          await f.trainerA.client.rpc('issue_registration_link', {
            workspace_id: f.wsA.id,
            package_version_id: f.p.versionId,
            token_hash: token(),
            installments,
          })
        ).error?.code,
      ).toBe('42501');
    const nullSchedule = await f.trainerA.client.rpc(
      'issue_registration_link',
      {
        workspace_id: f.wsA.id,
        package_version_id: f.p.versionId,
        token_hash: token(),
        installments: null,
      },
    );
    expect(nullSchedule.error?.code).toBe('42501');
  });
  test('revoked and no-profile identities are denied with no workspace or 404', async ({
    browser,
  }) => {
    for (const [name, expected] of [
      ['revoked', 'No workspaces are available.'],
      ['noProfile', '404'],
    ] as const) {
      const context = await browser.newContext();
      try {
        await signIn(context, f.actors[name]);
        const page = await context.newPage();
        await context.addCookies([
          { name: LOCALE_COOKIE, value: 'en', url: origin },
        ]);
        const response = await page.goto('/registration-links');
        if (name === 'noProfile') {
          expect([200, 404]).toContain(response?.status());
          await expect(
            page.getByRole('heading', { name: 'There’s no page at this link' }),
          ).toBeVisible();
        } else {
          await expect(page.getByText(expected, { exact: true })).toBeVisible();
        }
        await expect(
          page.getByRole('button', { name: 'Issue link', exact: true }),
        ).toHaveCount(0);
        expect(await page.content()).not.toContain(f.wsA.name);
        for (const installments of [
          null,
          [{ seq: 1, amount_minor: '1200', due_offset_days: 2 }],
        ])
          expect(
            (
              await f.actors[name].client.rpc('issue_registration_link', {
                workspace_id: f.wsA.id,
                package_version_id: f.p.versionId,
                token_hash: randomBytes(32).toString('hex'),
                installments,
              })
            ).error?.code,
          ).toBe('42501');
      } finally {
        await context.close();
      }
    }
  });
  test('R10-1 stale terms provides translated reload, clears stale selection', async ({
    page,
    context,
  }) => {
    await signIn(context, f.salesA);
    await context.addCookies([
      { name: LOCALE_COOKIE, value: 'en', url: origin },
    ]);
    await page.goto(`/registration-links?workspace=${f.wsA.id}`);
    await page
      .locator('main header')
      .getByRole('button', { name: 'New link', exact: true })
      .click();
    const { publish, checked } =
      await import('../integration/registration-links-fixture');
    checked(await publish(f, f.p.id, { tier_rank: 1, price_minor: '1300' }));
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Confirm & create link', exact: true })
      .click();
    await expect(
      page.getByText('These package terms changed. Refresh and try again.'),
    ).toBeVisible();
    await expect(
      page.getByLabel('Registration URL', { exact: true }),
    ).toHaveCount(0);
    await page
      .getByRole('dialog')
      .getByRole('button', {
        name: getMessages('en')['registration.close'],
        exact: true,
      })
      .click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page
      .locator('main header')
      .getByRole('button', { name: 'New link', exact: true })
      .click();
    await expect(
      page.getByRole('dialog').getByText('13.00', { exact: false }).first(),
    ).toBeVisible();
  });
  test('studio motion evidence uses a fictional receipt URL', async ({
    browser,
  }) => {
    // Runs on every CI shard (CI forbids new skips); evidence falls back to
    // the temp screenshot directory when none is requested.
    await mkdir(screenshotDir, { recursive: true });
    const context = await browser.newContext({
      viewport: { width: 1920, height: 951 },
      recordVideo: { dir: screenshotDir, size: { width: 1920, height: 951 } },
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    const page = await context.newPage();
    try {
      await signIn(context, f.salesA);
      await context.addCookies([
        { name: LOCALE_COOKIE, value: 'en', url: origin },
        { name: THEME_COOKIE, value: 'dark', url: origin },
      ]);
      const demo =
        'https://example.com/register/demo-only-LifterSample_Example-00000000';
      let issued = false;
      await page.route('**/registration-links?workspace=*', async (route) => {
        if (route.request().method() !== 'POST' || issued)
          return route.continue();
        const response = await route.fetch();
        const payload = await response.text();
        const body = payload.replace(
          /https?:\/\/[^/"\s]+\/register\/[A-Za-z0-9_-]{43}\b/g,
          demo,
        );
        if (body === payload) return route.abort();
        issued = true;
        return route.fulfill({ response, body });
      });
      await page.goto(`/registration-links?workspace=${f.wsA.id}`);
      await page
        .locator('main header')
        .getByRole('button', { name: 'New link', exact: true })
        .click();
      const modal = page.getByRole('dialog');
      const dialogNode = await modal.elementHandle();
      await modal.evaluate((node) => {
        const observer = new MutationObserver(() => {
          if (!node.querySelector('textarea')) return;
          observer.disconnect();
          node.setAttribute(
            'data-receipt-motion-sample',
            JSON.stringify(
              node.getAnimations({ subtree: true }).map((animation) => ({
                name:
                  animation instanceof CSSAnimation
                    ? animation.animationName
                    : 'dialog height',
                delay: animation.effect?.getTiming().delay,
                duration: animation.effect?.getTiming().duration,
              })),
            ),
          );
        });
        observer.observe(node, { childList: true, subtree: true });
      });
      await modal
        .getByRole('button', { name: 'Confirm & create link' })
        .click();
      const url = modal.getByRole('textbox', { name: 'Registration URL' });
      await expect(url).toBeVisible();
      expect(
        await url.evaluate(
          (element, value) => (element as HTMLTextAreaElement).value === value,
          demo,
        ),
      ).toBe(true);
      expect(
        await dialogNode?.evaluate(
          (node) => node === document.querySelector('dialog[open]'),
        ),
      ).toBe(true);
      const timing = JSON.parse(
        (await modal.getAttribute('data-receipt-motion-sample')) ?? '[]',
      );
      expect(timing).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: 'dialog height', duration: 280 }),
          expect.objectContaining({ delay: 120, duration: 360 }),
        ]),
      );
      await writeFile(
        join(screenshotDir, 'app-receipt-timing.json'),
        JSON.stringify(timing, null, 2),
      );
      await modal.screenshot({
        path: join(screenshotDir, 'app-demo-receipt.png'),
      });
      await modal.getByRole('button', { name: 'Copy link' }).click();
      await expect(
        modal.getByRole('button', { name: 'Copied', exact: true }),
      ).toBeVisible();
      await modal.screenshot({
        path: join(screenshotDir, 'app-demo-copied.png'),
      });
      await modal.getByRole('button', { name: 'Done' }).click();
      await expect(modal).toHaveCount(0);
    } finally {
      await context.close();
      await page.video()?.saveAs(join(screenshotDir, 'app-studio-motion.webm'));
      await page.video()?.delete();
    }
  });
  test('copy failure preserves manual selection; late clipboard completion cannot affect a reopened dialog', async ({
    page,
    context,
  }) => {
    await signIn(context, f.salesA);
    await context.addCookies([
      { name: LOCALE_COOKIE, value: 'en', url: origin },
    ]);
    await page.goto(`/registration-links?workspace=${f.wsA.id}`);
    await page
      .locator('main header')
      .getByRole('button', { name: 'New link', exact: true })
      .click();
    await settleAnimations(page);
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Confirm & create link', exact: true })
      .click();
    await expect(
      page.getByLabel('Registration URL', { exact: true }),
    ).toBeVisible();
    await page.evaluate(() =>
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: () => Promise.reject(new Error('fixture')) },
      }),
    );
    await page
      .getByRole('button', { name: 'Copy link', exact: true })
      .first()
      .click();
    await expect(
      page.getByText(getMessages('en')['s93.rl.copyFailed']),
    ).toBeVisible();
    await expect(
      page.getByLabel('Registration URL', { exact: true }),
    ).toBeVisible();
    await page.evaluate(() =>
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: () =>
            new Promise<void>((resolve) =>
              Object.defineProperty(window, 'releaseF10Copy', {
                configurable: true,
                value: resolve,
              }),
            ),
        },
      }),
    );
    await page
      .getByRole('button', { name: 'Copy link', exact: true })
      .first()
      .click();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Close without copying?' }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Close without copying', exact: true })
      .click();
    await page.evaluate(() => {
      (window as unknown as { releaseF10Copy: () => void }).releaseF10Copy();
    });
    await expect(page.getByText('Link copied.')).toHaveCount(0);
    await expect(
      page.getByLabel('Registration URL', { exact: true }),
    ).toHaveCount(0);
  });
  for (const [locale, who] of [
    ['ar', 'po'],
    ['en', 'po'],
    ['ar', 'woA'],
    ['en', 'woA'],
  ] as const)
    test(`${locale} ${who}: the owners' page makes a link, shows it once and keeps to one workspace`, async ({
      page,
      context,
    }) => {
      test.setTimeout(90_000);
      await signIn(context, f[who]);
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      await context.addCookies([
        { name: LOCALE_COOKIE, value: locale, url: origin },
        { name: THEME_COOKIE, value: 'dark', url: origin },
      ]);
      const c = copyFor(locale),
        t = wordsFor(locale);
      await page.goto(`/registration-links?workspace=${f.wsA.id}`);
      await expect(
        page.getByRole('heading', { level: 1, name: t.title, exact: true }),
      ).toBeVisible();
      await page.getByRole('button', { name: c.create }).first().click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText('USD');
      await dialog.getByRole('radio', { name: t.plan.custom }).click();
      await expect(dialog.getByLabel(t.amountOf(2))).toBeVisible();
      await dialog.getByRole('radio', { name: t.plan.full }).click();
      expect(await violations(page)).toEqual([]);
      await dialog.getByRole('button', { name: t.makeLink }).click();
      const address = page.getByRole('region', { name: t.address });
      await expect(address).toBeVisible({ timeout: 15_000 });
      await page.getByRole('button', { name: t.copy, exact: true }).click();
      const link = await page.evaluate(() => navigator.clipboard.readText());
      expect(new URL(link).pathname.startsWith('/register/')).toBe(true);
      expect(await violations(page)).toEqual([]);

      // Another workspace, and a fresh look at this one: the address is gone for good.
      for (const workspace of who === 'po'
        ? [f.wsB.id, f.wsA.id]
        : [f.wsA.id]) {
        await page.goto(`/registration-links?workspace=${workspace}`);
        await expect(
          page.getByRole('heading', { level: 1, name: t.title, exact: true }),
        ).toBeVisible();
        await expect(address).toHaveCount(0);
        expect(await page.content()).not.toContain(
          new URL(link).pathname.slice('/register/'.length),
        );
      }
      await expect(page.locator('main')).toContainText(t.status.valid);
      const outside = await context.browser()!.newContext();
      try {
        const visitor = await outside.newPage();
        const response = await visitor.goto(link);
        expect(response!.status()).toBe(200);
        expect(response!.headers()['referrer-policy']).toBe('no-referrer');
      } finally {
        await outside.close();
      }
    });

  test('late issuance is discarded after close and workspace switch; no-offer/no-workspace states', async ({
    page,
    context,
  }) => {
    await signIn(context, f.salesA);
    await context.addCookies([
      { name: LOCALE_COOKIE, value: 'en', url: origin },
    ]);
    await page.goto(`/registration-links?workspace=${f.wsA.id}`);
    let release!: () => void, received!: () => void;
    const gate = new Promise<void>((r) => {
        release = r;
      }),
      intercepted = new Promise<void>((r) => {
        received = r;
      });
    await page.route('**/registration-links?workspace=*', async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue();
        return;
      }
      const response = await route.fetch();
      received();
      await gate;
      try {
        await route.fulfill({ response });
      } catch (error) {
        if (!String(error).includes('Route is already handled')) throw error;
      }
    });
    await page
      .locator('main header')
      .getByRole('button', { name: 'New link', exact: true })
      .click();
    await settleAnimations(page);
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Confirm & create link', exact: true })
      .click();
    await intercepted;
    await page.keyboard.press('Escape');
    await settleAnimations(page);
    await expect(page.getByRole('dialog')).toBeVisible();
    // The owner of the other workspace signs in on the same browser.
    await signIn(context, f.actors.woB);
    const switchWorkspace = page.goto(
      '/registration-links?workspace=' + f.wsB.id,
    );
    release();
    await switchWorkspace;
    await page.unrouteAll({ behavior: 'wait' });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(
      page.getByLabel('Registration URL', { exact: true }),
    ).toHaveCount(0);
    await page
      .locator('main header')
      .getByRole('button', { name: 'New link', exact: true })
      .click();
    await settleAnimations(page);
    await expect(
      page.getByText(getMessages('en')['s93.rl.noPackages']),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await signIn(context, f.salesA);
    await page.goto('/registration-links?workspace=' + f.wsA.id);
    await page
      .locator('main header')
      .getByRole('button', { name: 'New link', exact: true })
      .click();
    await expect(
      page.getByLabel('Registration URL', { exact: true }),
    ).toHaveCount(0);
    await page.keyboard.press('Escape');
    await signIn(context, f.actors.revoked);
    await page.goto('/registration-links');
    await expect(page.getByText('No workspaces are available.')).toBeVisible();
  });
});
