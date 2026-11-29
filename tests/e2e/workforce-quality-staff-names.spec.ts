import { mkdirSync, writeFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { createServerClient } from '@supabase/ssr';
import { expect, test, type BrowserContext } from '@playwright/test';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { clientContext } from '../integration/client-accounts-fixture';

const origin = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000';
const locales = ['en', 'ar'] as const;
const themes = ['light', 'dark'] as const;
const viewports = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
} as const;

function screenshotsDir() {
  const directory =
    process.env.SCREENSHOTS_DIR ||
    'C:\\Users\\NEW LAP\\.lifter\\runs\\s78-luna-ext475\\screenshots';
  mkdirSync(directory, { recursive: true });
  return directory;
}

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

test('quality staff names render without user UUIDs across locales, themes, and viewports', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const fixture = await clientContext();
  await signIn(context, fixture.po.client);
  const directory = screenshotsDir();

  for (const locale of locales) {
    for (const theme of themes) {
      for (const [viewportName, viewport] of Object.entries(viewports) as [
        keyof typeof viewports,
        (typeof viewports)[keyof typeof viewports],
      ][]) {
        await page.setViewportSize(viewport);
        await context.addCookies([
          { name: LOCALE_COOKIE, value: locale, url: origin },
          { name: THEME_COOKIE, value: theme, url: origin },
        ]);
        await page.goto(
          `/workforce/quality?workspace=${encodeURIComponent(fixture.wsA.id)}`,
        );

        const messages = getMessages(locale);
        await expect(
          page.getByRole('heading', {
            name: messages['workforce.quality.title'],
            exact: true,
          }),
        ).toBeVisible();
        const trainerSelect = page.getByLabel(
          messages['staff.clientDirectory.assignment'],
        );
        await expect(trainerSelect).toBeVisible();
        await expect(trainerSelect).toContainText('Test Staff Fixture');
        await expect(page.locator('body')).not.toContainText(
          fixture.trainerA.userId,
        );

        const axe = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze();
        expect(axe.violations).toEqual([]);
        writeFileSync(
          `${directory}/quality-${locale}-${theme}-${viewportName}-axe.json`,
          JSON.stringify(
            { violations: axe.violations.length, passes: axe.passes.length },
            null,
            2,
          ),
        );
        await page.screenshot({
          path: `${directory}/quality-${locale}-${theme}-${viewportName}.png`,
          fullPage: true,
        });
      }
    }
  }

  for (const locale of locales) {
    for (const theme of themes) {
      for (const [viewportName, viewport] of Object.entries(viewports) as [
        keyof typeof viewports,
        (typeof viewports)[keyof typeof viewports],
      ][]) {
        await page.setViewportSize(viewport);
        await context.addCookies([
          { name: LOCALE_COOKIE, value: locale, url: origin },
          { name: THEME_COOKIE, value: theme, url: origin },
        ]);
        await page.goto('/payroll');
        const messages = getMessages(locale);
        await expect(
          page.getByRole('heading', {
            name: messages['workforce.payroll.review.title'],
            level: 1,
            exact: true,
          }),
        ).toBeVisible();
        const employeeSelect = page.getByLabel(
          messages['workforce.payroll.employee'],
        );
        await expect(employeeSelect).toContainText('Test Staff Fixture');
        await expect(page.locator('body')).not.toContainText(
          fixture.trainerA.userId,
        );

        const axe = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze();
        expect(axe.violations).toEqual([]);
        writeFileSync(
          `${directory}/payroll-${locale}-${theme}-${viewportName}-axe.json`,
          JSON.stringify(
            { violations: axe.violations.length, passes: axe.passes.length },
            null,
            2,
          ),
        );
        await page.screenshot({
          path: `${directory}/payroll-${locale}-${theme}-${viewportName}.png`,
          fullPage: true,
        });
      }
    }
  }
});
