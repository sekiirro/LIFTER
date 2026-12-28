import AxeBuilder from '@axe-core/playwright';
import { createServerClient } from '@supabase/ssr';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { words } from '../../components/po/daylight/words';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import { settleAnimations } from './settle-animations';

const origin = new URL(process.env.PLAYWRIGHT_BASE_URL!).origin;
const local = Boolean(process.env.DB_URL || process.env.SUPABASE_DB_URL);

async function expectAxeClean(page: Page) {
  await settleAnimations(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .exclude('[data-aria-hidden="true"]')
    .analyze();
  expect(violations).toEqual([]);
}

/** Opening a new workspace on the Workspaces page: what is asked, what is refused and what is saved. */
test.describe('local-stack workspace creation acceptance', () => {
  test.skip(!local, 'Requires the disposable local Supabase stack.');
  let fixture: Awaited<
    ReturnType<typeof import('../integration/packages-fixture').packagesFixture>
  >;

  test.beforeEach(async () => {
    const { packagesFixture } = await import('../integration/packages-fixture');
    fixture = await packagesFixture();
  });

  async function signIn(context: BrowserContext, identity: typeof fixture.po) {
    const {
      data: { session },
      error,
    } = await identity.client.auth.getSession();
    expect(error).toBeNull();
    expect(session).not.toBeNull();
    const { loadEnv } = await import('../integration/harness');
    const env = loadEnv();
    const collected: { name: string; value: string }[] = [];
    const client = createServerClient(env.apiUrl, env.anonKey, {
      cookies: {
        getAll: () => [],
        setAll: (values) => {
          collected.push(...values);
        },
      },
    });
    const signed = await client.auth.setSession({
      access_token: session!.access_token,
      refresh_token: session!.refresh_token,
    });
    expect(signed.error).toBeNull();
    await context.addCookies(
      collected.map(({ name, value }) => ({ name, value, url: origin })),
    );
  }
  const speak = (
    context: BrowserContext,
    locale: 'ar' | 'en',
    theme = 'dark',
  ) =>
    context.addCookies([
      { name: LOCALE_COOKIE, value: locale, url: origin },
      { name: THEME_COOKIE, value: theme, url: origin },
    ]);
  /** The page as it stands once it answers, with the form's first question open. */
  async function begin(page: Page, locale: 'ar' | 'en') {
    const n = words(locale);
    await page.goto('/workspaces');
    const open = page.getByRole('button', { name: n.open, exact: true });
    await expect(async () => {
      if (await open.isVisible()) await open.click();
      await expect(
        page.getByRole('heading', { name: n.makeTitle }),
      ).toBeVisible({ timeout: 1500 });
    }).toPass();
    return {
      n,
      open,
      name: page.getByRole('textbox', { name: n.makeName, exact: true }),
      address: page.getByRole('button', { name: `${n.addressEdit}:` }),
      next: page.getByRole('button', { name: n.makeGo, exact: true }),
    };
  }

  test('non-PO actors cannot open the workspace management route', async ({
    browser,
  }) => {
    for (const [name, identity] of Object.entries(fixture.actors))
      if (name !== 'po' && identity.userId) {
        const context = await browser.newContext();
        try {
          await signIn(context, identity as typeof fixture.po);
          const page = await context.newPage();
          const response = await page.goto('/workspaces');
          expect([200, 404]).toContain(response?.status());
          await expect(page.getByRole('heading').first()).toBeVisible();
          for (const locale of ['ar', 'en'] as const)
            await expect(
              page.getByRole('button', { name: words(locale).open }),
            ).toHaveCount(0);
          await expect(page.locator('.dl')).toHaveCount(0);
        } finally {
          await context.close();
        }
      }
  });

  for (const locale of ['ar', 'en'] as const)
    test(`${locale}: the name makes the address, the keyboard is enough, and leaving keeps nothing empty`, async ({
      page,
      context,
    }) => {
      await signIn(context, fixture.po);
      await speak(context, locale);
      await page.setViewportSize({ width: 390, height: 844 });
      const { n, name, address, next } = await begin(page, locale);
      await expect(page.locator('html')).toHaveAttribute(
        'dir',
        locale === 'ar' ? 'rtl' : 'ltr',
      );
      await expect(name).toBeFocused();
      await expect(page.getByText(n.addressWhy)).toBeVisible();
      await expect(next).toHaveAttribute('aria-disabled', 'true');
      await expectAxeClean(page);

      await name.fill(' My @ Test -- 05 ');
      await expect(address).toHaveText('my-test-05');
      await name.fill(`${'a'.repeat(40)} ${'b'.repeat(20)}`);
      await expect(address).toHaveText('a'.repeat(40));
      await name.fill('مساحة عمل جديدة');
      await expect(address).toHaveText(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/);

      /* A chosen address no longer follows the name. */
      await address.click();
      const own = page.getByRole('textbox', { name: n.address, exact: true });
      await own.fill('Manual Workspace Slug');
      await page.keyboard.press('Enter');
      await expect(address).toHaveText('manual-workspace-slug');
      await name.fill('Changed workspace name');
      await expect(address).toHaveText('manual-workspace-slug');

      /* A name of spaces is no name. */
      await name.fill('   ');
      await expect(next).toHaveAttribute('aria-disabled', 'true');
      await name.fill('Changed workspace name');
      await name.press('Enter');
      const go = page.getByRole('button', {
        name: n.openIt('Changed workspace name'),
        exact: true,
      });
      await expect(go).toBeVisible();
      await expectAxeClean(page);
      await name.fill('');
      await expect(page.getByText(n.needName)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('.dl-make')).toHaveCount(0);
      await expect(
        page.getByRole('heading', { name: n.title, exact: true }),
      ).toBeVisible();
      /* It had no name when it was left, so no draft waits for it. */
      await page.reload();
      await expect(
        page.getByRole('heading', { name: n.title, exact: true }),
      ).toBeVisible();
      await expect(page.locator('.dl-list')).toBeVisible();
      await expect(page.getByText(n.draft)).toHaveCount(0);
    });

  test('PO submission creates an empty workspace and reports success', async ({
    page,
    context,
  }) => {
    await signIn(context, fixture.po);
    await speak(context, 'en');
    const token = crypto.randomUUID();
    const called = `S11-2 changed ${token.slice(0, 8)}`;
    const slug = `manual-${token}`;
    const { n, name, address, next } = await begin(page, 'en');
    await name.fill(called);
    await address.click();
    await page
      .getByRole('textbox', { name: n.address, exact: true })
      .fill(slug);
    await page.keyboard.press('Enter');
    await expect(page.getByText(n.addressFree, { exact: true })).toBeVisible();
    await next.click();
    await page.getByRole('button', { name: n.openIt(called) }).click();
    await expect(page.locator('.dl-fresh')).toContainText(called);
    const created = await fixture.po.client
      .from('workspaces')
      .select('id,name,slug,created_by')
      .eq('slug', slug)
      .single();
    expect(created.error).toBeNull();
    expect(created.data).toMatchObject({
      name: called,
      slug,
      created_by: fixture.po.userId,
    });
    const related = await fixture.po.client
      .from('workspace_memberships')
      .select('user_id')
      .eq('workspace_id', created.data!.id);
    expect(related.error).toBeNull();
    expect(related.data).toEqual([]);
  });

  test('a taken address is refused before anything is sent', async ({
    page,
    context,
  }) => {
    await signIn(context, fixture.po);
    await speak(context, 'en');
    const taken = await fixture.po.client
      .from('workspaces')
      .select('slug')
      .limit(1)
      .single();
    expect(taken.error).toBeNull();
    const { n, name, address, next } = await begin(page, 'en');
    await name.fill('Somewhere else');
    await address.click();
    await page
      .getByRole('textbox', { name: n.address, exact: true })
      .fill(taken.data!.slug as string);
    await page.keyboard.press('Enter');
    await expect(page.getByText(n.addressTaken, { exact: true })).toBeVisible();
    await expect(next).toHaveAttribute('aria-disabled', 'true');
  });

  for (const locale of ['ar', 'en'] as const)
    test(`${locale}: an interrupted opening says so and keeps everything written`, async ({
      page,
      context,
    }) => {
      await signIn(context, fixture.po);
      await speak(context, locale);
      const { n, name, address, next } = await begin(page, locale);
      const called = `S11-2 interrupted ${crypto.randomUUID().slice(0, 8)}`;
      await name.fill(called);
      await expect(
        page.getByText(n.addressFree, { exact: true }),
      ).toBeVisible();
      const slug = await address.innerText();
      await next.click();
      await page.route('**/workspaces*', async (route) => {
        if (route.request().method() === 'POST') {
          await new Promise((resolve) => setTimeout(resolve, 750));
          await route.abort('failed');
        } else await route.continue();
      });
      const go = page.getByRole('button', { name: n.openIt(called) });
      await go.click();
      await expect(page.getByText(n.opening, { exact: true })).toBeVisible();
      await expect(
        page.getByRole('alert').filter({ hasText: n.openBad }),
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: n.again, exact: true }),
      ).toBeEnabled();
      await expect(name).toHaveValue(called);
      await expect(address).toHaveText(slug);
      const none = await fixture.po.client
        .from('workspaces')
        .select('id')
        .eq('slug', slug);
      expect(none.data).toEqual([]);
      await page.unroute('**/workspaces*');
    });

  for (const locale of ['ar', 'en'] as const)
    test(`${locale}: 320px and 200% text zoom keep the form in bounds`, async ({
      page,
      context,
    }) => {
      await signIn(context, fixture.po);
      await speak(context, locale);
      await page.setViewportSize({ width: 320, height: 844 });
      const { name, next } = await begin(page, locale);
      const inBounds = async () => {
        const { clientWidth, scrollWidth } = await page.evaluate(() => ({
          clientWidth: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
        }));
        expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
      };
      await name.fill('N'.repeat(120));
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      await expect(name).toBeVisible();
      await inBounds();
      await expect(next).not.toHaveAttribute('aria-disabled', 'true');
      await next.click();
      await expect(page.locator('.dl-make[data-step="rest"]')).toBeVisible();
      await inBounds();
      await expectAxeClean(page);
    });

  for (const locale of ['ar', 'en'] as const)
    for (const width of [390, 1440])
      test(`${locale} ${width}px: the page and the form are accessible in both themes`, async ({
        page,
        context,
      }) => {
        // Four full pages, each settled and scanned: more than the usual 30 seconds on CI.
        test.setTimeout(90_000);
        await signIn(context, fixture.po);
        await page.setViewportSize({ width, height: width > 700 ? 900 : 844 });
        const backgrounds = new Map<string, string>();
        for (const theme of ['light', 'dark'] as const) {
          await speak(context, locale, theme);
          await page.goto('/workspaces');
          await expect(
            page.getByRole('heading', {
              name: words(locale).title,
              exact: true,
            }),
          ).toBeVisible();
          await expectAxeClean(page);
          backgrounds.set(
            theme,
            await page
              .locator('body')
              .evaluate((el) => getComputedStyle(el).backgroundColor),
          );
          await begin(page, locale);
          await expectAxeClean(page);
        }
        expect(backgrounds.get('dark')).not.toBe(backgrounds.get('light'));
      });
});
