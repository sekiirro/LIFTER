import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import { cpCopy } from '../../lib/client-portal/copy';
import AxeBuilder from '@axe-core/playwright';
import { settleAnimations } from './settle-animations';
import {
  captureHeroScreenshot,
  heroEvidenceDirectory,
} from './registration-hero-evidence';

/**
 * Registration design-gate screenshots for the redesigned client form.
 *
 * Matrix: {AR,EN} x {Light, Dark, Follow OS light, Follow OS dark} x {390,1440}
 * plus reduced-transparency per explicit theme and print Light/Dark. Every capture
 * checks the public form structure and axe results. Screenshots
 * and `INDEX.md` are written to the OS temp directory, never into the repo.
 */
const registrationPath = '/showcase/client/register?state=form-complete';
const origin = process.env.PLAYWRIGHT_BASE_URL!;

type ThemeName = 'Light' | 'Dark' | 'Follow OS light' | 'Follow OS dark';

type Scenario = {
  id: string;
  theme: ThemeName;
  cookie: 'light' | 'dark' | null;
  os: 'light' | 'dark';
  locale: 'ar' | 'en';
  width: 390 | 1440;
  media: 'screen' | 'print';
  reducedTransparency: boolean;
};

const scenarios: Scenario[] = [];

for (const theme of [
  { name: 'Light' as const, cookie: 'light' as const, os: 'light' as const },
  { name: 'Dark' as const, cookie: 'dark' as const, os: 'dark' as const },
  {
    name: 'Follow OS light' as const,
    cookie: null,
    os: 'light' as const,
  },
  {
    name: 'Follow OS dark' as const,
    cookie: null,
    os: 'dark' as const,
  },
]) {
  for (const locale of ['ar', 'en'] as const) {
    for (const width of [390, 1440] as const) {
      scenarios.push({
        id: `hero-screen-${theme.name.replaceAll(' ', '-').toLowerCase()}-${locale}-${width}`,
        theme: theme.name,
        cookie: theme.cookie,
        os: theme.os,
        locale,
        width,
        media: 'screen',
        reducedTransparency: false,
      });
    }
  }
}

for (const theme of [
  { name: 'Light' as const, cookie: 'light' as const, os: 'light' as const },
  { name: 'Dark' as const, cookie: 'dark' as const, os: 'dark' as const },
]) {
  for (const locale of ['ar', 'en'] as const) {
    for (const width of [390, 1440] as const) {
      scenarios.push({
        id: `hero-reduced-transparency-${theme.name.toLowerCase()}-${locale}-${width}`,
        theme: theme.name,
        cookie: theme.cookie,
        os: theme.os,
        locale,
        width,
        media: 'screen',
        reducedTransparency: true,
      });
    }
  }
}

for (const theme of [
  { name: 'Light' as const, cookie: 'light' as const, os: 'light' as const },
  { name: 'Dark' as const, cookie: 'dark' as const, os: 'dark' as const },
]) {
  for (const locale of ['ar', 'en'] as const) {
    for (const width of [390, 1440] as const) {
      scenarios.push({
        id: `hero-print-${theme.name.toLowerCase()}-${locale}-${width}`,
        theme: theme.name,
        cookie: theme.cookie,
        os: theme.os,
        locale,
        width,
        media: 'print',
        reducedTransparency: false,
      });
    }
  }
}

const captured: (Scenario & { file: string; axeViolations: number })[] = [];

async function applyPreferences(context: BrowserContext, scenario: Scenario) {
  await context.clearCookies();
  const cookies: { name: string; value: string; url: string }[] = [
    { name: LOCALE_COOKIE, value: scenario.locale, url: origin },
  ];
  if (scenario.cookie) {
    cookies.push({ name: THEME_COOKIE, value: scenario.cookie, url: origin });
  }
  await context.addCookies(cookies);
}

async function captureScenario(
  page: Page,
  context: BrowserContext,
  scenario: Scenario,
) {
  await page.setViewportSize({
    width: scenario.width,
    height: scenario.width === 390 ? 844 : 900,
  });
  await page.emulateMedia({
    colorScheme: scenario.os,
    media: scenario.media,
  });
  if (scenario.reducedTransparency) {
    const session = await context.newCDPSession(page);
    await session.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
    });
  }
  await applyPreferences(context, scenario);
  await page.goto(registrationPath);
  await expect(page.locator('[data-registration-card]')).toBeVisible();
  await expect(
    page.getByRole('heading', {
      name: cpCopy(scenario.locale)('register.title'),
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute(
    'dir',
    scenario.locale === 'ar' ? 'rtl' : 'ltr',
  );
  await expect(page.locator('main form')).toHaveCount(1);
  await settleAnimations(page);
  const axe = await new AxeBuilder({ page })
    .include('main')
    .include('aside')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(axe.violations).toEqual([]);

  const file = await captureHeroScreenshot(page, scenario.id);
  captured.push({ ...scenario, file, axeViolations: axe.violations.length });
}

for (const scenario of scenarios) {
  test(`screenshot: ${scenario.id}`, async ({ page, context }) => {
    test.fixme(
      true,
      'S96-PO-7 temporary skip: requires the Client Portal, which lands in PR #523 (layer 4); removed there.',
    );
    await captureScenario(page, context, scenario);
  });
}

test.afterAll(async () => {
  if (captured.length === 0) return;
  const rows = captured
    .map(
      (entry) =>
        `| \`${entry.id}.png\` | ${entry.theme} | ${entry.locale} | ${entry.width} | ${
          entry.media === 'print' ? 'print' : 'screen'
        } | ${entry.reducedTransparency ? 'reduce' : 'no-preference'} | ${
          entry.axeViolations
        } |`,
    )
    .join('\n');
  const index = `# Registration experience screenshot evidence

- Generated: ${new Date().toISOString()}
- Source: redesigned client registration form showcase (\`/showcase/client/register?state=form-complete\`).
- Matrix: {AR, EN} x {Light, Dark, Follow OS light, Follow OS dark} x {390, 1440}, plus \`prefers-reduced-transparency: reduce\` per explicit theme and print media for Light/Dark.
- Accessibility: each capture runs axe with wcag2a, wcag2aa, wcag21a, wcag21aa, and wcag22aa tags.

| File | Theme | Locale | Width | Media | prefers-reduced-transparency | axe violations |
| --- | --- | --- | --- | --- | --- | --- |
${rows}
`;
  await mkdir(heroEvidenceDirectory, { recursive: true });
  await writeFile(join(heroEvidenceDirectory, 'INDEX.md'), index, 'utf8');
});
