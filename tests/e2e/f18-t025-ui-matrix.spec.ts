// F18 T025 browser gates (F18-FR-002/006/021/023; SC-011/012).
// S83-PO-10: “Western digits” in Arabic UI, the same digits as English.
// Scoped to the template manager only: the AR-RTL/EN-LTR x light/dark x
// mobile/desktop matrix with an axe scan and screenshot per cell, plus role and
// status checks. The plan editor is the Nutrition Lab: nutrition-lab-shells.spec.ts.
// Run only this spec locally; do not run the whole e2e suite.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import { en } from '../../lib/i18n/messages/en';

const MANAGER_PATH = '/showcase/f18-template-manager';
const locales = ['ar', 'en'] as const;
const themes = ['dark', 'light'] as const;
const viewports = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
} as const;

type Locale = (typeof locales)[number];
type Theme = (typeof themes)[number];
type Viewport = keyof typeof viewports;

function gateDir(): string {
  return process.env.F18_GATE_DIR ?? test.info().outputPath('screenshots');
}

async function open(
  page: Page,
  context: BrowserContext,
  path: string,
  locale: Locale,
  theme: Theme,
  viewport: Viewport,
): Promise<void> {
  await page.setViewportSize(viewports[viewport]);
  await context.addCookies([
    {
      name: LOCALE_COOKIE,
      value: locale,
      url: process.env.PLAYWRIGHT_BASE_URL!,
    },
    {
      name: THEME_COOKIE,
      value: theme,
      url: process.env.PLAYWRIGHT_BASE_URL!,
    },
  ]);
  await page.goto(path);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

async function axeClean(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    results.violations.filter(
      (item) => item.impact === 'serious' || item.impact === 'critical',
    ),
  ).toEqual([]);
}

async function shoot(
  page: Page,
  name: string,
  locale: Locale,
  theme: Theme,
  viewport: Viewport,
): Promise<void> {
  const dir = gateDir();
  mkdirSync(dir, { recursive: true });
  await page.screenshot({
    path: join(dir, `f18-t025-${name}-${locale}-${theme}-${viewport}.png`),
    fullPage: true,
  });
}

for (const locale of locales) {
  for (const theme of themes) {
    for (const viewport of Object.keys(viewports) as Viewport[]) {
      test(`template manager ${locale}/${theme}/${viewport}: axe clean + screenshot`, async ({
        page,
        context,
      }) => {
        await open(page, context, MANAGER_PATH, locale, theme, viewport);
        await expect(
          page.getByTestId('f18-template-manager-showcase'),
        ).toBeVisible();
        await expect(
          page.getByTestId('nutrition-template-manager'),
        ).toBeVisible();
        await axeClean(page);
        await shoot(page, 'manager', locale, theme, viewport);
      });
    }
  }
}

test('template manager: role gating, load entry points and status states', async ({
  page,
  context,
}) => {
  await open(
    page,
    context,
    `${MANAGER_PATH}?role=PO&status=ready`,
    'en',
    'light',
    'desktop',
  );
  const manager = page.getByTestId('nutrition-template-manager');
  await expect(manager).toBeVisible();
  await expect(
    page.getByTestId('nutrition-template-scope-global'),
  ).toBeVisible();
  await expect(
    page.getByTestId('nutrition-template-scope-workspace'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: en['nutritionTemplates.loadVersion'] }),
  ).toHaveCount(3);
  await expect(page.getByText('Kendo Cut Plan').first()).toBeVisible();

  await page.goto(`${MANAGER_PATH}?role=Trainer&status=ready`);
  await expect(page.getByTestId('nutrition-template-scope-global')).toHaveCount(
    0,
  );
  await expect(
    page.getByTestId('nutrition-template-scope-workspace'),
  ).toBeVisible();

  await page.goto(`${MANAGER_PATH}?role=Trainer&status=loading`);
  await expect(page.getByText(en['nutritionTemplates.loading'])).toBeVisible();
  await expect(page.getByText('Kendo Cut Plan')).toHaveCount(0);

  await page.goto(`${MANAGER_PATH}?role=Trainer&status=error`);
  await expect(
    page.getByText(en['nutritionTemplates.errorTitle']),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: en['nutritionTemplates.retry'] }),
  ).toBeVisible();
});
