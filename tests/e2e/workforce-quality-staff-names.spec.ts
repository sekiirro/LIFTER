import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { createServerClient } from '@supabase/ssr';
import { expect, test, type BrowserContext } from '@playwright/test';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { poCopy } from '../../lib/platform-owner/copy';
import { cairoCurrentMonth } from '../../lib/workforce/report';
import { clientContext } from '../integration/client-accounts-fixture';
import { settleAnimations } from './settle-animations';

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
    join(process.cwd(), 'test-results', 'workforce-quality-staff-names');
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
  const visibleWorkspace = await fixture.po.client
    .from('workspaces')
    .select('id')
    .eq('id', fixture.wsA.id)
    .maybeSingle();
  expect(visibleWorkspace.error?.code ?? null).toBeNull();
  expect(visibleWorkspace.data?.id).toBe(fixture.wsA.id);
  const qualityParams = {
    p_workspace_id: fixture.wsA.id,
    p_month: cairoCurrentMonth(),
    p_trainer_id: null,
    p_category: null,
  };
  const [reportAccess, effectiveAccess, revisionsAccess] = await Promise.all([
    fixture.po.client.rpc('p7_workforce_report', {
      p_workspace_id: fixture.wsA.id,
      p_month: `${qualityParams.p_month}-01`,
    }),
    fixture.po.client.rpc('get_monthly_quality_effective', qualityParams),
    fixture.po.client.rpc('get_monthly_quality_revisions', qualityParams),
  ]);
  expect(reportAccess.error?.code ?? null).toBeNull();
  expect(effectiveAccess.error?.code ?? null).toBeNull();
  expect(revisionsAccess.error?.code ?? null).toBeNull();
  const seededQuality = await fixture.po.client.rpc('record_monthly_quality', {
    p_workspace_id: fixture.wsA.id,
    p_trainer_id: fixture.trainerA.userId,
    p_month: qualityParams.p_month,
    p_category: 'transformation',
    p_positive_count: 1,
    p_negative_count: 0,
    p_positive_weight: null,
    p_negative_weight: null,
    p_idempotency_key: `w21c-quality-staff-${randomUUID()}`,
    p_expected_revision: 0,
  });
  expect(seededQuality.error?.code ?? null).toBeNull();
  const directory = screenshotsDir();

  for (const locale of locales) {
    for (const theme of themes) {
      for (const [viewportName, viewport] of Object.entries(viewports) as [
        keyof typeof viewports,
        (typeof viewports)[keyof typeof viewports],
      ][]) {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.setViewportSize(viewport);
        await context.addCookies([
          { name: LOCALE_COOKIE, value: locale, url: origin },
          { name: THEME_COOKIE, value: theme, url: origin },
        ]);
        await page.goto(
          `/workforce/quality?workspace=${encodeURIComponent(fixture.wsA.id)}`,
        );
        await settleAnimations(page);

        const messages = getMessages(locale);
        await expect(
          page.getByRole('heading', {
            name: messages['workforce.quality.title'],
            exact: true,
          }),
        ).toBeVisible();
        const trainerSelect = page
          .locator('#po-content')
          .getByTestId('quality-trainer');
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
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.setViewportSize(viewport);
        await context.addCookies([
          { name: LOCALE_COOKIE, value: locale, url: origin },
          { name: THEME_COOKIE, value: theme, url: origin },
        ]);
        await page.goto('/payroll');
        await settleAnimations(page);
        await expect(
          page.getByRole('heading', {
            name: poCopy(locale).payroll,
            level: 1,
            exact: true,
          }),
        ).toBeVisible();
        await expect(
          page.getByRole('button', { name: /Test Staff Fixture/ }).first(),
        ).toBeVisible();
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
