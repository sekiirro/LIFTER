import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { createServerClient } from '@supabase/ssr';
import { expect, test, type BrowserContext } from '@playwright/test';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { clientContext } from '../integration/client-accounts-fixture';
import { sql } from '../integration/harness';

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

test('strike staff names render without user UUIDs across locales, themes, and viewports', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const fixture = await clientContext();
  const sourceKey = randomUUID();
  const database = sql();
  const [strike] = await database`
    insert into public.workforce_strike_events (
      workspace_id, trainer_user_id, source_key, breach_at
    ) values (
      ${fixture.wsA.id}, ${fixture.trainerA.userId}, ${sourceKey}, now() - interval '1 day'
    ) returning id
  `;
  if (!strike) throw new Error('synthetic strike seed failed');

  try {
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
            `/workforce/strikes?workspace=${encodeURIComponent(fixture.wsA.id)}`,
          );
          const messages = getMessages(locale);
          await expect(
            page.getByRole('heading', {
              name: messages['workforce.report.strikes.title'],
              exact: true,
            }),
          ).toBeVisible();
          await expect(page.locator('body')).toContainText(
            'Test Staff Fixture',
          );
          await expect(page.locator('body')).not.toContainText(
            fixture.trainerA.userId,
          );

          const axe = await new AxeBuilder({ page }).analyze();
          writeFileSync(
            join(
              directory,
              `strikes-${locale}-${theme}-${viewportName}-axe.json`,
            ),
            JSON.stringify(
              { violations: axe.violations.length, passes: axe.passes.length },
              null,
              2,
            ),
          );
          expect(
            axe.violations,
            `${locale}/${theme}/${viewportName} axe violations`,
          ).toEqual([]);
          await page.screenshot({
            path: join(
              directory,
              `strikes-${locale}-${theme}-${viewportName}.png`,
            ),
            fullPage: true,
          });
        }
      }
    }
  } finally {
    await database.end();
  }
});
