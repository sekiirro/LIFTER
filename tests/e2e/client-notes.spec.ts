import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { settleAnimations } from './registration-hero-evidence';
import {
  clientNotesFixture,
  type ClientNotesFixture,
} from '../integration/client-notes-fixture';

const origin = new URL(process.env.PLAYWRIGHT_BASE_URL!).origin;
const screenshotDir =
  process.env.F20_SCREENSHOT_DIR ??
  join(tmpdir(), 'lifter', 's49-luna-f20-page', 'client-notes');
let fixture: ClientNotesFixture;

async function installSession(
  context: BrowserContext,
  identity: ClientNotesFixture['context']['trainerA'],
) {
  const { loadEnv } = await import('../integration/harness');
  const env = loadEnv();
  const { data } = await identity.client.auth.getSession();
  if (!data.session) throw new Error('fixture session missing');
  const { createServerClient } = await import('@supabase/ssr');
  const collected: Array<{
    name: string;
    value: string;
    options?: {
      expires?: number | string | Date;
      maxAge?: number;
      httpOnly?: boolean;
      sameSite?: boolean | 'lax' | 'strict' | 'none';
    };
  }> = [];
  const client = createServerClient(env.apiUrl, env.anonKey, {
    cookies: {
      getAll: () => [],
      setAll: (values) => {
        collected.push(...values);
      },
    },
  });
  const result = await client.auth.setSession({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
  if (result.error) throw new Error('could not install fixture session');
  if (collected.length === 0)
    throw new Error('fixture session cookies missing');
  await context.clearCookies({ name: /^sb-/ });
  const now = Math.floor(Date.now() / 1000);
  await context.addCookies(
    collected.map((cookie) => {
      const expiresOption = cookie.options?.expires;
      const parsedExpiry =
        expiresOption instanceof Date
          ? Math.floor(expiresOption.getTime() / 1000)
          : typeof expiresOption === 'number'
            ? Math.floor(expiresOption)
            : typeof expiresOption === 'string'
              ? Math.floor(Date.parse(expiresOption) / 1000)
              : undefined;
      const expires =
        parsedExpiry !== undefined && Number.isFinite(parsedExpiry)
          ? parsedExpiry
          : typeof cookie.options?.maxAge === 'number'
            ? now + Math.floor(cookie.options.maxAge)
            : now + 3600;
      const sameSiteOption = cookie.options?.sameSite;
      const sameSite =
        sameSiteOption === 'strict'
          ? ('Strict' as const)
          : sameSiteOption === 'none'
            ? ('None' as const)
            : sameSiteOption === 'lax'
              ? ('Lax' as const)
              : undefined;
      return {
        name: cookie.name,
        value: cookie.value,
        url: origin,
        ...(cookie.options?.httpOnly !== undefined
          ? { httpOnly: cookie.options.httpOnly }
          : {}),
        ...(sameSite ? { sameSite } : {}),
        expires,
      };
    }),
  );
  const installedCookieMetadata = await context.cookies(origin);
  console.log(
    'Installed cookie metadata:',
    installedCookieMetadata.map(({ name, domain, path, expires, value }) => ({
      name,
      domain,
      path,
      expires,
      valueLength: value.length,
    })),
  );
}

test.describe('staff Client Details Notes tab on Stack D', () => {
  test.beforeAll(async () => {
    fixture = await clientNotesFixture();
    await mkdir(screenshotDir, { recursive: true });
  });

  test.afterAll(async () => {
    await fixture?.close();
  });

  test('renders the one functional tab across locale, theme, and viewport matrix', async ({
    page,
    context,
  }) => {
    await installSession(context, fixture.context.trainerA);
    const cases = [
      {
        locale: 'en',
        direction: 'ltr',
        theme: 'light',
        width: 390,
        height: 844,
      },
      {
        locale: 'en',
        direction: 'ltr',
        theme: 'light',
        width: 1440,
        height: 900,
      },
      {
        locale: 'en',
        direction: 'ltr',
        theme: 'dark',
        width: 390,
        height: 844,
      },
      {
        locale: 'en',
        direction: 'ltr',
        theme: 'dark',
        width: 1440,
        height: 900,
      },
      {
        locale: 'ar',
        direction: 'rtl',
        theme: 'light',
        width: 390,
        height: 844,
      },
      {
        locale: 'ar',
        direction: 'rtl',
        theme: 'light',
        width: 1440,
        height: 900,
      },
      {
        locale: 'ar',
        direction: 'rtl',
        theme: 'dark',
        width: 390,
        height: 844,
      },
      {
        locale: 'ar',
        direction: 'rtl',
        theme: 'dark',
        width: 1440,
        height: 900,
      },
    ] as const;

    for (const variant of cases) {
      await context.addCookies([
        { name: LOCALE_COOKIE, value: variant.locale, url: origin },
        { name: THEME_COOKIE, value: variant.theme, url: origin },
      ]);
      await page.setViewportSize({
        width: variant.width,
        height: variant.height,
      });
      await page.goto(
        `/clients/${fixture.clientId}?tab=notes&workspace=${fixture.workspaceId}`,
      );
      const recordNavigation = page
        .locator('nav.cx-tabs')
        .filter({ visible: true });
      const notesTab = recordNavigation.locator(
        '[data-tour="client-tab-notes"]',
      );
      await expect(recordNavigation).toHaveCount(1);
      await expect(recordNavigation).toBeVisible();
      await settleAnimations(page);
      await expect(page.locator('html')).toHaveAttribute(
        'dir',
        variant.direction,
      );
      await expect(notesTab).toHaveAttribute('aria-current', 'page');
      const notesMain = page
        .locator('main.cx[data-tab="notes"]')
        .filter({ visible: true });
      await expect(notesMain).toHaveCount(1);
      await expect(notesMain).toBeVisible();
      await expect(
        page.locator('.nw-sheet textarea').filter({ visible: true }),
      ).toBeVisible();
      await expect(
        page.getByRole('button', {
          name: variant.locale === 'ar' ? 'احفظ الملاحظة' : 'Save note',
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        page.getByRole('heading', {
          name:
            variant.locale === 'ar'
              ? 'لسه محدش كتب حاجة'
              : 'Nobody has written anything yet',
          exact: true,
        }),
      ).toBeVisible();

      await settleAnimations(page);
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        axe.violations.filter((violation) =>
          ['critical', 'serious'].includes(violation.impact ?? ''),
        ),
      ).toEqual([]);

      const name = `${variant.locale}-${variant.theme}-${variant.width}`;
      await page.screenshot({
        path: join(screenshotDir, `${name}.png`),
        fullPage: true,
      });
    }

    const notesTab = page.locator('nav.cx-tabs [data-tour="client-tab-notes"]');
    await notesTab.focus();
    await settleAnimations(page);
    await expect(notesTab).toBeFocused();
    expect(
      await notesTab.evaluate(
        (element) => getComputedStyle(element).outlineStyle,
      ),
    ).toBe('solid');
    await page.keyboard.press('Enter');
    await expect(notesTab).toHaveAttribute('aria-current', 'page');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(
      await page
        .locator('.nw')
        .evaluate(
          (element) =>
            element
              .getAnimations({ subtree: true })
              .filter((animation) => animation.playState === 'running').length,
        ),
    ).toBe(0);
  });

  test('creates a note through the UI and reloads its persisted body', async ({
    page,
    context,
  }) => {
    await installSession(context, fixture.context.trainerA);
    await context.addCookies([
      { name: LOCALE_COOKIE, value: 'en', url: origin },
      { name: THEME_COOKIE, value: 'light', url: origin },
    ]);
    await page.goto(
      `/clients/${fixture.clientId}?tab=notes&workspace=${fixture.workspaceId}`,
    );
    const noteBox = page
      .locator('.nw-sheet textarea')
      .filter({ visible: true });
    await expect(noteBox).toBeVisible();
    await settleAnimations(page);
    const body = `F20 persisted note ${Date.now()}`;
    await noteBox.fill(body);
    const createResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().startsWith(`${origin}/clients/${fixture.clientId}`),
    );
    await page.getByRole('button', { name: 'Save note', exact: true }).click();
    expect((await createResponse).status()).toBe(200);
    await expect(
      page.locator('.nw-cols').getByText(body, { exact: true }),
    ).toBeVisible();
    await expect.poll(() => fixture.countNotes()).toBe(1);
    await page.reload();
    await expect(
      page.locator('.nw-cols').getByText(body, { exact: true }),
    ).toBeVisible();
  });

  test('preserves an unsaved note draft across in-app navigation without saving it', async ({
    page,
    context,
  }) => {
    await installSession(context, fixture.context.trainerA);
    await context.addCookies([
      { name: LOCALE_COOKIE, value: 'en', url: origin },
      { name: THEME_COOKIE, value: 'light', url: origin },
    ]);
    await page.goto(
      `/clients/${fixture.clientId}?tab=notes&workspace=${fixture.workspaceId}`,
    );
    const noteBox = page
      .locator('.nw-sheet textarea')
      .filter({ visible: true });
    await expect(noteBox).toBeVisible();
    const notesBeforeNavigation = await fixture.countNotes();
    const messages = getMessages('en');
    const clientPostResponses: { path: string; status: number }[] = [];
    page.on('response', (response) => {
      const request = response.request();
      const pathname = new URL(response.url()).pathname;
      if (
        request.method() !== 'GET' &&
        pathname.startsWith(`/clients/${fixture.clientId}`)
      )
        clientPostResponses.push({ path: pathname, status: response.status() });
    });
    const clientsLink = page
      .getByRole('link', {
        name: messages['wo.clients'],
        exact: true,
        includeHidden: true,
      })
      .first();
    const clientsHref = await clientsLink.getAttribute('href');
    expect(clientsHref).toMatch(/^\/clients(?:\?|$)/u);
    const draft = 'unsaved navigation draft';
    await noteBox.fill(draft);
    await expect(page.locator('nav.cx-tabs .tab-kept')).toBeVisible();

    await clientsLink.evaluate((link) =>
      link.dispatchEvent(
        new MouseEvent('click', {
          bubbles: true,
          cancelable: true,
          view: window,
        }),
      ),
    );
    await expect(page).toHaveURL(/\/clients(?:\?|$)/u);
    await expect.poll(() => fixture.countNotes()).toBe(notesBeforeNavigation);
    expect(clientPostResponses).toEqual([]);

    await page.goto(
      `/clients/${fixture.clientId}?tab=notes&workspace=${fixture.workspaceId}`,
    );
    await expect(noteBox).toHaveValue(draft);
    await noteBox.fill('');
  });

  test('renders the signed-in sign-out control accessibly across locale and theme variants', async ({
    page,
    context,
  }) => {
    await installSession(context, fixture.context.trainerA);
    const cases = [
      {
        locale: 'en',
        direction: 'ltr',
        theme: 'light',
        width: 390,
        height: 844,
      },
      {
        locale: 'en',
        direction: 'ltr',
        theme: 'light',
        width: 1440,
        height: 900,
      },
      {
        locale: 'en',
        direction: 'ltr',
        theme: 'dark',
        width: 390,
        height: 844,
      },
      {
        locale: 'en',
        direction: 'ltr',
        theme: 'dark',
        width: 1440,
        height: 900,
      },
      {
        locale: 'ar',
        direction: 'rtl',
        theme: 'light',
        width: 390,
        height: 844,
      },
      {
        locale: 'ar',
        direction: 'rtl',
        theme: 'light',
        width: 1440,
        height: 900,
      },
      {
        locale: 'ar',
        direction: 'rtl',
        theme: 'dark',
        width: 390,
        height: 844,
      },
      {
        locale: 'ar',
        direction: 'rtl',
        theme: 'dark',
        width: 1440,
        height: 900,
      },
    ] as const;

    for (const variant of cases) {
      await context.addCookies([
        { name: LOCALE_COOKIE, value: variant.locale, url: origin },
        { name: THEME_COOKIE, value: variant.theme, url: origin },
      ]);
      await page.setViewportSize({
        width: variant.width,
        height: variant.height,
      });
      await page.goto(
        `/clients/${fixture.clientId}?tab=notes&workspace=${fixture.workspaceId}`,
      );
      const messages = getMessages(variant.locale);
      // The coach wears the shared Deck (T02-C-frame): its account button sits in the bar, on phones too.
      const profile = page
        .getByRole('button', { name: messages['wo.profile'] })
        .locator('visible=true')
        .first();
      await expect(profile).toBeVisible();
      await settleAnimations(page);
      await expect(page.locator('html')).toHaveAttribute(
        'dir',
        variant.direction,
      );
      await expect(page.locator('html')).toHaveAttribute(
        'lang',
        variant.locale,
      );
      await profile.click();
      await expect(
        page.getByRole('button', { name: messages['auth.signOut'] }),
      ).toBeVisible();
      await settleAnimations(page);
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        axe.violations.filter((violation) =>
          ['critical', 'serious'].includes(violation.impact ?? ''),
        ),
      ).toEqual([]);
      await page.screenshot({
        path: join(
          screenshotDir,
          `signout-${variant.locale}-${variant.theme}-${variant.width}.png`,
        ),
        fullPage: true,
      });
    }
  });
});
