import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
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
          `/settings?workspace=${fixtures.editor.workspaces[0]!.id}`,
        );
        await settleAnimations(page);
        await expect(page.locator('html')).toHaveAttribute('lang', locale);
        await expect(page.locator('html')).toHaveAttribute(
          'dir',
          locale === 'ar' ? 'rtl' : 'ltr',
        );
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        const stage = page.locator('.st-look-stage');
        await expect(page.locator('.st-swatches')).toBeVisible();
        // What is live and nothing else: no draft, no bar, no change to publish.
        await expect(stage.locator('.st-live')).toBeVisible();
        await expect(stage.locator('.st-live[data-new]')).toHaveCount(0);
        await expect(page.locator('.st-dock')).toHaveCount(0);
        // Corners, background and the sign-in page stay with the platform.
        await expect(page.locator('.st-shapes')).toHaveCount(0);
        await expect(
          page.locator(
            '.st-look-side [role="tab"], .st-look-side > .st-seg button',
          ),
        ).toHaveCount(2);
        await expect(
          page.getByRole('button', { name: /history|restore/i }),
        ).toHaveCount(0);
        // The preview is a picture of the page, not a second one to use.
        await expect(stage.locator('.st-app form')).toHaveCount(0);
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
        const drawn = await stage
          .locator('.st-app')
          .evaluate((element) =>
            getComputedStyle(element).getPropertyValue('--st-b').trim(),
          );
        expect(drawn).not.toBe('');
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

const open = async (page: Page, workspace: { id: string }) => {
  await authenticate(page, fixtures.editor, 'en', 'light');
  await page.goto(`/settings?workspace=${workspace.id}`);
  await expect(page.locator('.st-swatches')).toBeVisible();
};
const side = (page: Page, tab: 0 | 1) =>
  page.locator('.st-look-side > .st-seg button').nth(tab).click();
const names = (page: Page) => page.locator('[data-pair="name"] input');
const words = (page: Page) => page.locator('[data-pair="alt"] input');
const publish = (page: Page) =>
  page.locator('.st-dock button[data-main]').click();
const kept = (page: Page) =>
  expect(page.locator('.st-dock')).toContainText(/Draft saved|Only you see it/, {
    timeout: 15000,
  });
const out = (page: Page) =>
  expect(page.locator('.st-dock-done')).toBeVisible({ timeout: 15000 });

test('one name is enough, and with neither the workspace keeps its own', async ({
  page,
}) => {
  const workspace = fixtures.editor.workspaces[2]!;
  await open(page, workspace);
  await side(page, 1);
  await names(page).nth(1).fill('');
  await names(page).nth(0).fill('English only brand');
  await publish(page);
  await out(page);
  await page.reload();
  await side(page, 1);
  await expect(names(page).nth(0)).toHaveValue('English only brand');

  await names(page).nth(0).fill('');
  await publish(page);
  await out(page);
  await page.reload();
  await side(page, 1);
  // Empty, with what people read there now as the hint.
  await expect(names(page).nth(0)).toHaveValue('');
  await expect(names(page).nth(0)).toHaveAttribute(
    'placeholder',
    workspace.name,
  );
});

test('T033: a draft is private and comes back, and somebody else’s newer version is never written over unasked', async ({
  page,
}) => {
  const workspace = fixtures.editor.workspaces[3]!;
  const { sql } = await import('../integration/harness');
  const db = sql();
  try {
    await page.setViewportSize({ width: 768, height: 1024 });
    await open(page, workspace);
    await side(page, 1);
    await names(page).nth(0).fill('Saved Draft');
    await kept(page);
    const live = async () =>
      (
        await db<{ name: string }[]>`
          select v.fields#>>'{name,en}' as name from app_private.branding_current_publications c
          join app_private.branding_published_versions v on v.workspace_id = c.workspace_id and v.id = c.version_id
          where c.workspace_id = ${workspace.id}`
      )[0]?.name;
    expect(await live()).toBe('Draft 4');
    await page.reload();
    await side(page, 1);
    await expect(names(page).nth(0)).toHaveValue('Saved Draft');

    // The platform publishes another name while this page is open.
    await db`select app_private.look_write(${workspace.id}, null, '{"nameEn":"Published meanwhile"}')`;
    await publish(page);
    const question = page.locator('.st-clash');
    await expect(question).toContainText('LIFTER published another');
    expect(await live()).toBe('Published meanwhile');
    await question.locator('label').nth(1).click();
    await publish(page);
    await out(page);
    expect(await live()).toBe('Saved Draft');
  } finally {
    await db.end();
  }
});

test('T-u1/T-u2/T-u4: owner puts a logo and a banner, the banner needs words, and a broken file changes nothing', async ({
  page,
}) => {
  const workspace = fixtures.editor.workspaces[4]!;
  const image = await readFile('public/client-portal/strength.webp');
  const file = page.locator('.st-frame input[type=file]');
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page, workspace);
  await side(page, 1);
  await file.setInputFiles({
    name: 'logo.webp',
    mimeType: 'image/webp',
    buffer: image,
  });
  await expect(page.locator('.st-dock')).toBeVisible();
  await publish(page);
  await out(page);

  await page.locator('.st-tiles button').nth(1).click();
  await file.setInputFiles({
    name: 'banner.webp',
    mimeType: 'image/webp',
    buffer: image,
  });
  await expect(page.locator('.st-dock')).toBeVisible();
  // Without words it is not sent: the page goes to the missing field.
  await publish(page);
  await expect(words(page).nth(0)).toBeFocused();
  await words(page).nth(1).fill('وصف الغلاف');
  await page.locator('.st-sure input').check();

  // A broken file leaves the chosen picture where it was.
  await file.setInputFiles({
    name: 'bad.png',
    mimeType: 'image/png',
    buffer: Buffer.from('not-a-valid-png'),
  });
  await expect(page.locator('.st-frame-bad')).toBeVisible();
  await expect(page.locator('.st-frame img').first()).toBeVisible();
  await publish(page);
  await out(page);

  // One language of words is enough: the other one says the same.
  await page.reload();
  await side(page, 1);
  await page.locator('.st-tiles button').nth(1).click();
  await expect(words(page).nth(1)).toHaveValue('وصف الغلاف');
  await expect(words(page).nth(0)).toHaveValue('وصف الغلاف');
});
