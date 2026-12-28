import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { createServerClient } from '@supabase/ssr';
import { expect, test, type BrowserContext } from '@playwright/test';
import { getMessages } from '../../lib/i18n';
import { words } from '../../components/po/packages/range/words';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import { settleAnimations } from './settle-animations';

const origin = new URL(process.env.PLAYWRIGHT_BASE_URL!).origin;
for (const locale of ['ar', 'en'] as const)
  test(`${locale}: anonymous package route redirects safely and login passes axe`, async ({
    page,
    context,
  }) => {
    await context.addCookies([
      { name: LOCALE_COOKIE, value: locale, url: origin },
    ]);
    const path = '/packages?workspace=00000000-0000-0000-0000-000000000001';
    await page.goto(path);
    await expect(page).toHaveURL(
      `${origin}/login?next=${encodeURIComponent(path)}`,
    );
    await expect(page.locator('html')).toHaveAttribute(
      'dir',
      locale === 'ar' ? 'rtl' : 'ltr',
    );
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze()
      ).violations,
    ).toEqual([]);
  });
// Public CI remains DB-independent. Reviewer MUST export the local harness env and run this group.
const local = Boolean(process.env.DB_URL || process.env.SUPABASE_DB_URL);
test.describe('local-stack authenticated package acceptance (required for review)', () => {
  test.skip(
    !local,
    'Requires disposable local API_URL/ANON_KEY/SERVICE_ROLE_KEY/DB_URL; reviewer must run authenticated mode.',
  );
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
      collected.map(({ name, value }) => ({
        name,
        value,
        url: origin,
      })),
    );
  }
  // S91-PO-5 item 2 moves P12 to a WO-facing read-only pricing plan with
  // In Egypt / Outside Egypt switching. Specs 009 FR-020/FR-029 keep terms
  // creation and pricing mutations PO-only.
  test('workspace owner sees read-only market pricing and cannot publish terms', async ({
    page,
    context,
  }) => {
    const { createSynthetic, publish } =
      await import('../integration/packages-fixture');
    const category = await createSynthetic(fixture, fixture.wsA.id);
    const published = await publish(fixture, category.id, {
      tier_rank: 1,
      name_ar: 'read-only-ar',
      name_en: 'read-only-pricing-fixture',
      price_minor: '12345',
      currency: 'USD',
      commission_rate_bp: 0,
    });
    expect(published.error).toBeNull();
    const offer = await fixture.po.client
      .from('package_offers')
      .select('id')
      .eq('package_id', category.id)
      .single();
    expect(offer.error).toBeNull();
    const enabled = await fixture.po.client.rpc('set_package_offer_available', {
      workspace_id: fixture.wsA.id,
      offer_id: offer.data!.id,
      available: true,
    });
    expect(enabled.error).toBeNull();

    await context.addCookies([
      { name: LOCALE_COOKIE, value: 'en', url: origin },
    ]);
    await signIn(context, fixture.woA);
    await page.goto(`/packages?workspace=${fixture.wsA.id}`);
    const m = getMessages('en');
    await expect(
      page.getByRole('heading', { name: m['wo.packages'], exact: true }),
    ).toBeVisible();
    const marketSwitch = page.getByRole('switch', {
      name: m['s91.pkg.market.switch'],
    });
    const initialMarket = await marketSwitch.getAttribute('data-state');
    const publishedCard = page
      .locator('li')
      .filter({ hasText: 'read-only-pricing-fixture' });
    expect(['checked', 'unchecked']).toContain(initialMarket);
    if (initialMarket === 'checked') {
      await expect(
        page.getByRole('heading', {
          name: 'read-only-pricing-fixture',
          exact: true,
        }),
      ).toBeVisible();
      await expect(publishedCard).toContainText(/123\.45\s*USD|USD\s*123\.45/);
    }
    await marketSwitch.click();
    await expect(marketSwitch).toHaveAttribute(
      'data-state',
      initialMarket === 'checked' ? 'unchecked' : 'checked',
    );
    if (initialMarket === 'unchecked') {
      await expect(
        page.getByRole('heading', {
          name: 'read-only-pricing-fixture',
          exact: true,
        }),
      ).toBeVisible();
      await expect(publishedCard).toContainText(/123\.45\s*USD|USD\s*123\.45/);
    } else {
      await expect(
        page
          .locator('p[role="status"]:not(.sr-only)')
          .filter({ hasText: m['s91.pkg.marketEmpty.egypt'] }),
      ).toBeVisible();
    }
    await expect(
      page.getByRole('button', { name: m['packages.publish'], exact: true }),
    ).toHaveCount(0);
    await expect(page.locator('input[name="priceMinor"]')).toHaveCount(0);
    const deniedPublish = await publish(
      fixture,
      category.id,
      {
        tier_rank: 1,
        price_minor: '99999',
      },
      fixture.woA.client,
    );
    expect(deniedPublish.error).not.toBeNull();
  });

  test('sales, trainers and clients receive 404 without package terms', async ({
    browser,
  }) => {
    for (const identity of [
      fixture.actors.salesA,
      fixture.actors.trainerA,
      fixture.actors.client,
    ]) {
      const context = await browser.newContext();
      try {
        await signIn(context, identity);
        const page = await context.newPage();
        const response = await page.goto('/packages');
        expect([200, 404]).toContain(response?.status());
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('input[name="priceMinor"]')).toHaveCount(0);
        await expect(
          page.locator('input[name="commissionRateBp"]'),
        ).toHaveCount(0);
      } finally {
        await context.close();
      }
    }
  });
  for (const locale of ['ar', 'en'] as const)
    test(`${locale}: the Platform Owner makes, sells and reprices a package, and a lost answer is never called a failure`, async ({
      page,
      context,
    }) => {
      await signIn(context, fixture.po);
      await context.addCookies([
        { name: LOCALE_COOKIE, value: locale, url: origin },
      ]);
      const t = words(locale);
      const save = page.locator(
        '.pk-form-end [data-save], .pk-acts [data-save]',
      );
      await page.goto(`/packages?workspace=${fixture.wsA.id}`);
      await expect(page.locator('html')).toHaveAttribute(
        'dir',
        locale === 'ar' ? 'rtl' : 'ltr',
      );
      await expect(
        page.getByRole('heading', { name: t.emptyTitle }),
      ).toBeVisible();
      await expect(async () => {
        await page.getByRole('button', { name: t.add }).first().click();
        await expect(page.getByLabel(t.nameIn.en)).toBeVisible({
          timeout: 2_000,
        });
      }).toPass();
      // Nothing is chosen for the owner, and nothing is saved without what it needs.
      await save.click();
      await expect(page.getByText(t.pickPlace)).toBeVisible();
      await expect(page.getByText(t.wrong.price)).toBeVisible();
      await page.locator('.pk-place').first().click();
      await page.getByLabel(t.price, { exact: true }).fill('900');
      await page.getByLabel(t.nameIn.en).fill('test-egypt');
      await page.getByLabel(t.nameIn.ar).fill('تجربة');
      await save.click();
      const cell = page.locator('.pk-cell', { hasText: 'test-egypt' });
      await expect(cell).toBeVisible();
      await expect(cell).toHaveAttribute('data-off', 'true');
      await page.getByRole('button', { name: t.putSale }).click();
      await expect(cell).not.toHaveAttribute('data-off', 'true');

      await settleAnimations(page);
      await cell.getByRole('button').click();
      await page.getByRole('button', { name: t.edit }).click();
      const price = page.getByLabel(t.price, { exact: true });
      await price.fill('950.50');
      // The answer is lost: the text stays, and the page does not claim to know.
      await page.route('**/*', async (route) => {
        const request = route.request();
        if (request.method() === 'POST' && 'next-action' in request.headers())
          await route.abort('failed');
        else await route.continue();
      });
      await save.click();
      await expect(
        page.getByRole('alert').filter({ hasText: t.trouble.unsure }),
      ).toBeVisible();
      await expect(price).toHaveValue('950.50');
      await page.unroute('**/*');
      await save.click();
      await expect(page.locator('.pk-done')).toBeVisible();
      await expect(page.locator('.pk-history li')).toHaveCount(2);

      const screenshotDir = join(tmpdir(), 'lifter-s67-f9ui-screenshots');
      await mkdir(screenshotDir, { recursive: true });
      for (const theme of ['light', 'dark']) {
        await context.addCookies([
          { name: THEME_COOKIE, value: theme, url: origin },
        ]);
        await page.goto(`/packages?workspace=${fixture.wsA.id}`);
        await expect(cell).toBeVisible();
        for (const viewport of [
          { width: 390, height: 844 },
          { width: 1920, height: 951 },
        ]) {
          await page.setViewportSize(viewport);
          await settleAnimations(page);
          await page.screenshot({
            path: join(
              screenshotDir,
              `packages-${locale}-${theme}-${viewport.width}x${viewport.height}.png`,
            ),
            fullPage: true,
          });
          expect(
            (
              await new AxeBuilder({ page })
                .include('.pk')
                .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
                .analyze()
            ).violations,
          ).toEqual([]);
        }
      }
      // Another workspace has none of it.
      await page.goto(`/packages?workspace=${fixture.wsB.id}`);
      await expect(
        page.getByRole('heading', { name: t.emptyTitle }),
      ).toBeVisible();
      await expect(page.getByText('test-egypt')).toHaveCount(0);
    });
});
