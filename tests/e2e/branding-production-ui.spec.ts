import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { settleAnimations } from './settle-animations';

const origin = process.env.PLAYWRIGHT_BASE_URL!;
const local = Boolean(
  process.env.DB_URL || process.env.SUPABASE_DB_URL || process.env.API_URL,
);
const temporaryDir = join(tmpdir(), `lifter-f14-ui-${process.pid}`);
const viewports = [
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'desktop-1440', width: 1440, height: 900 },
];
let fixtures: Awaited<
  ReturnType<
    (typeof import('../integration/branding-dashboard-fixture'))['createBrandingDashboardFixtures']
  >
>;

async function axe(page: Page) {
  await settleAnimations(page);
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(result.violations).toEqual([]);
}

async function selectWorkspace(page: Page, workspaceName: string) {
  await page.locator('#branding-workspace').click();
  await page.getByRole('option', { name: workspaceName, exact: true }).click();
}

async function authenticate(
  page: Page,
  account: typeof fixtures.editor,
  locale: 'ar' | 'en',
  theme: 'light' | 'dark',
) {
  await page.context().addCookies([
    { name: LOCALE_COOKIE, value: locale, url: origin },
    { name: THEME_COOKIE, value: theme, url: origin },
    {
      name: 'sb-127-auth-token',
      value: `base64-${Buffer.from(JSON.stringify(account.session)).toString('base64url')}`,
      url: origin,
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);
}

test.beforeAll(async () => {
  test.skip(!local, 'Requires the selected disposable local database.');
  const { createBrandingDashboardFixtures } =
    await import('../integration/branding-dashboard-fixture');
  fixtures = await createBrandingDashboardFixtures();
});

test.afterAll(async () => {
  await fixtures?.close();
});

for (const locale of ['ar', 'en'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    for (const viewport of viewports) {
      test(`${locale}/${theme}/${viewport.name}: production workspace editor`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await authenticate(page, fixtures.editor, locale, theme);
        await page.goto(
          `/branding?workspace=${fixtures.editor.workspaces[0]!.id}`,
        );
        await settleAnimations(page);
        await expect(page.locator('html')).toHaveAttribute('lang', locale);
        await expect(page.locator('html')).toHaveAttribute(
          'dir',
          locale === 'ar' ? 'rtl' : 'ltr',
        );
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        const brandPreview = page.locator('[data-brand-preview]');
        await expect(brandPreview).toBeVisible();
        await expect(
          page.getByLabel(getMessages(locale)['branding.bannerAltArabic']),
        ).toBeVisible();
        await expect(
          page.getByLabel(getMessages(locale)['branding.bannerAltEnglish']),
        ).toBeVisible();
        await expect(
          page.getByRole('group', {
            name: getMessages(locale)['branding.bannerAltLegend'],
          }),
        ).toBeVisible();
        await expect(page.locator('[data-upload-card="logo"]')).toBeVisible();
        await expect(page.locator('[data-upload-card="banner"]')).toBeVisible();
        await expect(
          page.getByRole('button', { name: /history|restore/i }),
        ).toHaveCount(0);
        await expect(page.locator('[data-current-published]')).toBeVisible();
        const portalPreview = brandPreview.locator(
          '[data-preview-mode="light"]',
        );
        await expect(
          portalPreview.getByText(getMessages(locale)['s93.set.previewPortal']),
        ).toBeVisible();
        await expect(
          portalPreview.getByText(
            getMessages(locale)['s93.set.previewPortalNote'],
          ),
        ).toBeVisible();
        await expect(
          portalPreview.locator('button, a, form, input'),
        ).toHaveCount(0);
        await expect(portalPreview).toContainText(
          getMessages(locale)['s93.set.previewPortalNote'],
        );
        const noMotion = await brandPreview.evaluate((root) =>
          root
            .getAnimations({ subtree: true })
            .every((animation) => animation.playState !== 'running'),
        );
        expect(noMotion).toBe(true);
        const controls = await page
          .locator('button, input, select')
          .evaluateAll((items) =>
            items
              .filter((item) => (item as HTMLElement).offsetParent !== null)
              .map((item) => {
                const box = item.getBoundingClientRect();
                return {
                  name:
                    (item as HTMLElement).getAttribute('aria-label') ??
                    (item as HTMLInputElement).name ??
                    (item as HTMLElement).innerText,
                  width: box.width,
                  height: box.height,
                };
              }),
          );
        expect(controls.length).toBeGreaterThan(0);
        await mkdir(temporaryDir, { recursive: true });
        await writeFile(
          join(
            temporaryDir,
            `touch-targets-${locale}-${theme}-${viewport.name}.json`,
          ),
          JSON.stringify(
            {
              referenceCssPx: '44 × 44 (reporting reference only)',
              locale,
              theme,
              viewport: viewport.width,
              controls,
            },
            null,
            2,
          ),
        );
        const brand = await brandPreview
          .locator('[data-preview-mode="light"]')
          .evaluate((element) => ({
            fill: getComputedStyle(element)
              .getPropertyValue('--pv-fill')
              .trim(),
            text: getComputedStyle(element)
              .getPropertyValue('--pv-text')
              .trim(),
          }));
        expect(brand.fill).not.toBe('');
        expect(brand.text).not.toBe('');
        await page.keyboard.press('Tab');
        await expect(page.locator(':focus-visible')).toHaveCount(1);
        await axe(page);
        const name = `production-editor-${locale}-${theme}-${viewport.name}.png`;
        const temporary = join(temporaryDir, name);
        await mkdir(temporaryDir, { recursive: true });
        await page.screenshot({ path: temporary, fullPage: true });
      });

      test(`${locale}/${theme}/${viewport.name}: published staff brand scope`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await authenticate(page, fixtures.staff, locale, theme);
        const workspaceId = fixtures.staff.workspaces[0]!.id;
        await page.goto(`/registration-links?workspace=${workspaceId}`);
        await settleAnimations(page);
        await expect(page.locator('html')).toHaveAttribute('lang', locale);
        await expect(page.locator('html')).toHaveAttribute(
          'dir',
          locale === 'ar' ? 'rtl' : 'ltr',
        );
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        const scope = page.locator(
          `[data-staff-brand-workspace="${workspaceId}"]`,
        );
        await expect(scope).toBeVisible();
        const tokens = await scope.evaluate((element) => ({
          fill: getComputedStyle(element)
            .getPropertyValue('--brand-fill')
            .trim(),
          success: getComputedStyle(element)
            .getPropertyValue('--color-success-fg')
            .trim(),
          warning: getComputedStyle(element)
            .getPropertyValue('--color-warning-fg')
            .trim(),
          error: getComputedStyle(element)
            .getPropertyValue('--color-error-fg')
            .trim(),
        }));
        expect(tokens.fill).not.toBe('');
        expect(tokens.success).not.toBe('');
        expect(tokens.warning).not.toBe('');
        expect(tokens.error).not.toBe('');
        await axe(page);
        const name = `production-staff-${locale}-${theme}-${viewport.name}.png`;
        const temporary = join(temporaryDir, name);
        await mkdir(temporaryDir, { recursive: true });
        await page.screenshot({ path: temporary, fullPage: true });
      });
    }
  }
}

test('T034: a late first workspace read is discarded after a rapid switch', async ({
  page,
}) => {
  const first = fixtures.editor.workspaces[0]!;
  const second = fixtures.editor.workspaces[1]!;
  await page.setViewportSize({ width: 768, height: 1024 });
  await page
    .context()
    .addCookies([{ name: LOCALE_COOKIE, value: 'en', url: origin }]);
  await page.context().addCookies([
    {
      name: THEME_COOKIE,
      value: 'light',
      url: origin,
    },
  ]);
  await page.context().addCookies([
    {
      name: 'sb-127-auth-token',
      value: `base64-${Buffer.from(JSON.stringify(fixtures.editor.session)).toString('base64url')}`,
      url: origin,
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);
  await page.goto(`/branding?workspace=${first.id}`);

  let releaseFirst!: () => void;
  let resolveHeld!: () => void;
  const release = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  const held = new Promise<void>((resolve) => {
    resolveHeld = resolve;
  });
  await page.route('**/api/branding/draft?workspace=*', async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('workspace') !== second.id)
      return route.continue();
    const response = await route.fetch();
    resolveHeld();
    await release;
    await route.fulfill({ response });
  });
  await selectWorkspace(page, second.name);
  await held;
  await selectWorkspace(page, first.name);
  await expect(page).toHaveURL(new RegExp(`workspace=${first.id}`));
  releaseFirst();
  await expect(
    page.getByLabel(getMessages('en')['branding.nameEnglish']),
  ).toHaveValue('Draft 1');
  await expect(page.locator('#branding-workspace-error')).toHaveCount(0);
});

test('workspace retry stays hidden until failure and retries the failed target', async ({
  page,
}) => {
  const [current, target] = fixtures.editor.workspaces;
  await authenticate(page, fixtures.editor, 'en', 'light');
  await page.goto(`/branding?workspace=${current!.id}`);
  const retry = page.getByRole('button', {
    name: getMessages('en')['s93.set.retry'],
  });
  await expect(retry).toHaveCount(0);
  let attempts = 0;
  const requested: string[] = [];
  await page.route('**/api/branding/draft?workspace=*', async (route) => {
    requested.push(
      new URL(route.request().url()).searchParams.get('workspace')!,
    );
    attempts += 1;
    if (attempts === 1) {
      await route.fulfill({ status: 503, body: '{}' });
      return;
    }
    await route.continue();
  });
  await selectWorkspace(page, target!.name);
  const workspaceError = page.locator('#branding-workspace-error');
  await expect(workspaceError).toBeVisible();
  await expect(workspaceError).toHaveText(
    getMessages('en')['s93.set.unavailable'],
  );
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(page).toHaveURL(
    new RegExp(`/branding\\?workspace=${target!.id}`),
  );
  expect(requested).toEqual([target!.id, target!.id]);
});

test('branding editor accepts one locale name and explains when both are blank', async ({
  page,
}) => {
  const workspace = fixtures.editor.workspaces[2]!;
  await authenticate(page, fixtures.editor, 'en', 'light');
  await page.goto(`/branding?workspace=${workspace.id}`);
  const arabic = page.getByLabel(getMessages('en')['branding.nameArabic']);
  const english = page.getByLabel(getMessages('en')['branding.nameEnglish']);
  await expect(arabic).toHaveJSProperty('required', false);
  await expect(english).toHaveJSProperty('required', false);

  await arabic.fill('');
  await english.fill('English only brand');
  await page
    .getByRole('button', { name: getMessages('en')['settings.toastSave'] })
    .click();
  await expect(
    page.locator('[data-toast-save-bar] [role="status"]'),
  ).toContainText(getMessages('en')['settings.toastSuccess']);
  await expect(english).toHaveValue('English only brand');

  await arabic.fill('');
  await english.fill('');
  await page
    .getByRole('button', { name: getMessages('en')['settings.toastSave'] })
    .click();
  await expect(
    page.locator('main [data-alert-notification="true"]'),
  ).toContainText(getMessages('en')['s93.set.nameRequired']);
});

test('T033: caller-JWT editor saves by revision and publishes current draft only', async ({
  page,
}) => {
  const workspace = fixtures.editor.workspaces[3]!;
  await page.setViewportSize({ width: 768, height: 1024 });
  await authenticate(page, fixtures.editor, 'en', 'light');
  await page.goto(`/branding?workspace=${workspace.id}`);
  const english = page.getByLabel(getMessages('en')['branding.nameEnglish']);
  await english.fill('Saved Draft');
  await page
    .getByRole('button', { name: getMessages('en')['settings.toastSave'] })
    .click();
  await expect(
    page.locator('[data-toast-save-bar] [role="status"]'),
  ).toContainText(getMessages('en')['settings.toastSuccess']);
  await expect(english).toHaveValue('Saved Draft');
  await expect(page.locator('[data-current-published]')).toContainText(
    'Draft 4',
  );
  await page
    .getByRole('button', { name: getMessages('en')['s93.set.publish'] })
    .click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', {
      name: getMessages('en')['s93.set.publishConfirm'],
    })
    .click();
  await expect(page.locator('[data-current-published]')).toContainText(
    'Saved Draft',
  );

  const concurrentEditor = await page.context().newPage();
  await concurrentEditor.goto(`/branding?workspace=${workspace.id}`);
  const concurrentName = concurrentEditor.getByLabel(
    getMessages('en')['branding.nameEnglish'],
  );
  await concurrentName.fill('Concurrent revision wins');
  await concurrentEditor
    .getByRole('button', { name: getMessages('en')['settings.toastSave'] })
    .click();
  await expect(
    concurrentEditor.locator('[data-toast-save-bar] [role="status"]'),
  ).toContainText(getMessages('en')['settings.toastSuccess']);

  await english.fill('Stale revision must not overwrite');
  await page
    .getByRole('button', { name: getMessages('en')['settings.toastSave'] })
    .click();
  await expect(
    page.locator('main [data-alert-notification="true"]'),
  ).toContainText(getMessages('en')['branding.staleRevision']);
  await page.reload();
  await expect(english).toHaveValue('Concurrent revision wins');
  await concurrentEditor.close();
});

test('T-u1/T-u2/T-u4: owner uploads logo and banner, saves alt fallback, blocks publish without alt, and preserves prior asset on invalid upload', async ({
  page,
}) => {
  const workspace = fixtures.editor.workspaces[4]!;
  const pngBuffer = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  await authenticate(page, fixtures.editor, 'en', 'light');
  await page.goto(`/branding?workspace=${workspace.id}`);

  const logoCard = page.locator('[data-upload-card="logo"]');
  const logoChooser = page.waitForEvent('filechooser');
  await logoCard
    .getByRole('button', { name: getMessages('en')['branding.chooseImage'] })
    .click();
  await (
    await logoChooser
  ).setFiles({
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: pngBuffer,
  });
  await expect(logoCard).toHaveAttribute('data-upload-state', 'attached', {
    timeout: 15000,
  });
  await expect(
    logoCard.locator('[data-upload-thumbnail="logo"]'),
  ).toBeVisible();

  const bannerCard = page.locator('[data-upload-card="banner"]');
  await bannerCard.getByRole('checkbox').check();
  const bannerChooser = page.waitForEvent('filechooser');
  await bannerCard
    .getByRole('button', { name: getMessages('en')['branding.chooseImage'] })
    .click();
  await (
    await bannerChooser
  ).setFiles({
    name: 'banner.png',
    mimeType: 'image/png',
    buffer: pngBuffer,
  });
  await expect(bannerCard).toHaveAttribute('data-upload-state', 'attached', {
    timeout: 15000,
  });
  const bannerThumbnail = bannerCard.locator(
    '[data-upload-thumbnail="banner"]',
  );
  await expect(bannerThumbnail).toBeVisible();
  const initialBannerMarkup = await bannerThumbnail.evaluate(
    (element) => element.innerHTML,
  );

  // Invalid replacement preserves the currently attached banner thumbnail.
  const invalidBannerChooser = page.waitForEvent('filechooser');
  await bannerCard
    .getByRole('button', { name: getMessages('en')['branding.replaceImage'] })
    .click();
  await (
    await invalidBannerChooser
  ).setFiles({
    name: 'bad.png',
    mimeType: 'image/png',
    buffer: Buffer.from('not-a-valid-png'),
  });
  await expect(bannerCard).toHaveAttribute('data-upload-state', 'error', {
    timeout: 15000,
  });
  await expect(bannerThumbnail).toHaveJSProperty(
    'innerHTML',
    initialBannerMarkup,
  );

  // Publishing with an attached banner and empty alt text in both locales fails.
  await page
    .getByRole('button', { name: getMessages('en')['s93.set.publish'] })
    .click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', {
      name: getMessages('en')['s93.set.publishConfirm'],
    })
    .click();
  await expect(
    page.locator('main [data-alert-notification="true"]'),
  ).toContainText(getMessages('en')['branding.invalidFields']);

  // Saving single-locale Arabic alt text persists and falls back on reload.
  await page
    .getByLabel(getMessages('en')['branding.bannerAltArabic'])
    .fill('وصف الغلاف');
  await page
    .getByLabel(getMessages('en')['branding.bannerAltEnglish'])
    .fill('');
  await page
    .getByRole('button', { name: getMessages('en')['settings.toastSave'] })
    .click();
  await expect(
    page.locator('[data-toast-save-bar] [role="status"]'),
  ).toContainText(getMessages('en')['settings.toastSuccess']);
  await page.reload();
  await expect(
    page.getByLabel(getMessages('en')['branding.bannerAltArabic']),
  ).toHaveValue('وصف الغلاف');
  await expect(
    page.getByLabel(getMessages('en')['branding.bannerAltEnglish']),
  ).toHaveValue('وصف الغلاف');
  await expect(
    page.locator('[data-upload-card="logo"] [data-upload-thumbnail="logo"]'),
  ).toBeVisible();
  await expect(
    page.locator(
      '[data-upload-card="banner"] [data-upload-thumbnail="banner"]',
    ),
  ).toBeVisible();

  // Publishing succeeds once required alt text is present.
  await page
    .getByRole('button', { name: getMessages('en')['s93.set.publish'] })
    .click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', {
      name: getMessages('en')['s93.set.publishConfirm'],
    })
    .click();

  // Removing logo detaches it from the draft.
  await page
    .locator('[data-upload-card="logo"]')
    .getByRole('button', { name: getMessages('en')['branding.removeImage'] })
    .click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: getMessages('en')['branding.removeImage'] })
    .click();
  await expect(page.locator('[data-upload-card="logo"]')).toHaveAttribute(
    'data-upload-state',
    'idle',
    { timeout: 15000 },
  );
});
