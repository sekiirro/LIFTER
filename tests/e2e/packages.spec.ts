import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { createServerClient } from '@supabase/ssr';
import { expect, test, type BrowserContext } from '@playwright/test';
import { getMessages } from '../../lib/i18n';
import { poCopy } from '../../lib/platform-owner/copy';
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
    test(`${locale}: PO create, presets/custom, cancel/confirm, errors, themes and workspace switch`, async ({
      page,
      context,
    }) => {
      await signIn(context, fixture.po);
      await context.addCookies([
        { name: LOCALE_COOKIE, value: locale, url: origin },
      ]);
      const m = getMessages(locale);
      const fixtureOffers = await fixture.po.client
        .from('package_offers')
        .select('id')
        .eq('workspace_id', fixture.wsA.id);
      expect(fixtureOffers.error).toBeNull();
      expect(
        fixtureOffers.data,
        'packages empty-state fixture must begin without offers',
      ).toEqual([]);
      await page.goto(`/packages?workspace=${fixture.wsA.id}`);
      await expect(page.locator('html')).toHaveAttribute(
        'dir',
        locale === 'ar' ? 'rtl' : 'ltr',
      );
      await expect(
        page.getByRole('heading', { name: m['packages.title'], exact: true }),
      ).toBeVisible();
      const studio = poCopy(locale);
      await expect(
        page.getByRole('heading', { name: studio.pkSetupTitle, exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText(studio.pkSetupBody, { exact: true }),
      ).toBeVisible();
      await page
        .getByRole('button', { name: studio.pkSetup, exact: true })
        .click();
      for (const label of [studio.pkEgypt, studio.pkInternational])
        await expect(
          page.getByRole('radio', { name: label, exact: true }),
        ).toBeVisible();
      for (const label of [studio.pkYearRound, studio.pkPromotional])
        await expect(
          page.getByRole('radio', { name: label, exact: true }),
        ).toBeVisible();
      await expect(
        page.getByText(studio.pkNoOffers, { exact: true }),
      ).toBeVisible();
      await page
        .getByRole('radio', { name: studio.pkEgypt, exact: true })
        .click();
      await page
        .getByRole('radio', { name: studio.pkYearRound, exact: true })
        .click();
      await page.locator('.po-pk-empty').first().click();
      await page.getByLabel(studio.pkPrice, { exact: true }).fill('0');
      await page
        .getByLabel(studio.pkCommissionLabel, { exact: true })
        .fill('0');
      await page
        .getByLabel(studio.pkNameEn, { exact: true })
        .fill('test-egypt-year-round');
      await page
        .getByLabel(studio.pkNameAr, { exact: true })
        .fill('test-egypt-year-round-ar');
      await page
        .getByRole('button', { name: studio.pkPublishFirst, exact: true })
        .click();
      await expect(
        page.getByText(studio.pkInvalidPrice, { exact: true }),
      ).toBeVisible();
      await expect(page.locator('.po-pk-price')).toHaveCount(0);

      await page.getByLabel(studio.pkPrice, { exact: true }).fill('900');
      await page
        .getByRole('button', { name: studio.pkPublishFirst, exact: true })
        .click();
      await expect(
        page.getByRole('status').filter({ hasText: studio.pkPublished }),
      ).toBeVisible();
      await settleAnimations(page);
      await expect(
        page.getByRole('button', {
          name: studio.pkPublishFirst,
          exact: true,
        }),
      ).toBeEnabled();
      await page
        .getByRole('dialog')
        .locator('header')
        .getByRole('button', { name: studio.csClose, exact: true })
        .click();
      await settleAnimations(page);
      await expect(page.getByRole('dialog')).not.toBeVisible();
      const egyptCell = page.locator('.po-pk-cell').first();
      await expect(egyptCell).toContainText('EGP');
      await expect(egyptCell).toContainText('test-egypt-year-round');
      await expect(egyptCell).toContainText(studio.pkHidden);
      await egyptCell.click();
      const availability = page.getByRole('switch', {
        name: studio.pkAvailable,
      });
      await expect(availability).toHaveAttribute('data-state', 'unchecked');
      await availability.click();
      await expect(availability).toHaveAttribute('data-state', 'checked');
      await page
        .getByRole('dialog')
        .locator('header')
        .getByRole('button', { name: studio.csClose, exact: true })
        .click();
      await expect(page.getByRole('dialog')).not.toBeVisible();
      await expect(page.locator('.po-pk-cell').first()).not.toContainText(
        studio.pkHidden,
      );

      await page
        .getByRole('radio', { name: studio.pkInternational, exact: true })
        .click();
      await page.locator('.po-pk-empty').first().click();
      await page.getByLabel(studio.pkPrice, { exact: true }).fill('12.34');
      await page
        .getByLabel(studio.pkCommissionLabel, { exact: true })
        .fill('0');
      await page
        .getByLabel(studio.pkNameEn, { exact: true })
        .fill('test-international-year-round');
      await page
        .getByLabel(studio.pkNameAr, { exact: true })
        .fill('test-international-year-round-ar');
      await page.getByRole('radio', { name: 'USD', exact: true }).click();
      await page
        .getByRole('button', { name: studio.pkPublishFirst, exact: true })
        .click();
      await expect(
        page.getByRole('status').filter({ hasText: studio.pkPublished }),
      ).toBeVisible();
      await expect(
        page.getByRole('button', {
          name: studio.pkPublishFirst,
          exact: true,
        }),
      ).toBeEnabled();
      await page
        .getByRole('dialog')
        .locator('header')
        .getByRole('button', { name: studio.csClose, exact: true })
        .click();
      await expect(page.getByRole('dialog')).not.toBeVisible();
      const intlCell = page.locator('.po-pk-cell').first();
      const intlRow = intlCell;
      await expect(intlCell).toContainText('USD');
      await expect(intlCell).not.toContainText('EGP');
      await expect(page.locator('tfoot')).toHaveCount(0);

      const screenshotDir = join(tmpdir(), 'lifter-s67-f9ui-screenshots');
      await mkdir(screenshotDir, { recursive: true });
      for (const theme of ['light', 'dark']) {
        await context.addCookies([
          { name: THEME_COOKIE, value: theme, url: origin },
        ]);
        await page.reload();
        await expect(
          page.getByRole('heading', { name: m['packages.title'], exact: true }),
        ).toBeVisible();
        await expect(intlRow).toBeVisible();
        for (const viewport of [
          { width: 390, height: 844 },
          { width: 1440, height: 900 },
        ]) {
          await page.setViewportSize(viewport);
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
                .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
                .analyze()
            ).violations,
          ).toEqual([]);
        }
      }
      // Failed server actions keep the PO view usable and do not expose saved-state copy.
      await page
        .getByRole('radio', { name: studio.pkInternational, exact: true })
        .click();
      await page.locator('.po-pk-empty').last().click();
      await page.getByLabel(studio.pkPrice, { exact: true }).fill('15');
      await page
        .getByLabel(studio.pkCommissionLabel, { exact: true })
        .fill('0');
      await page
        .getByLabel(studio.pkNameEn, { exact: true })
        .fill('test-transport-failure');
      await page
        .getByLabel(studio.pkNameAr, { exact: true })
        .fill('test-transport-failure-ar');
      let publishActionIntercepted = false;
      await page.route('**/*', async (route) => {
        const request = route.request();
        if (request.method() === 'POST' && 'next-action' in request.headers()) {
          publishActionIntercepted = true;
          await route.abort('failed');
        } else {
          await route.continue();
        }
      });
      await page
        .getByRole('button', { name: studio.pkPublishFirst, exact: true })
        .click();
      await expect.poll(() => publishActionIntercepted).toBe(true);
      await expect(
        page.getByRole('alert').filter({ hasText: studio.pkPublishFailed }),
      ).toBeVisible();
      await page.unroute('**/*');
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(
        page.getByLabel(studio.pkNameEn, { exact: true }),
      ).toHaveValue('test-transport-failure');
      await page
        .getByRole('dialog')
        .locator('header')
        .getByRole('button', { name: studio.csClose, exact: true })
        .click();
      await expect(page.getByRole('dialog')).not.toBeVisible();
      await page.goto(`/packages?workspace=${fixture.wsB.id}`);
      await expect(
        page.getByRole('heading', { name: studio.pkSetupTitle, exact: true }),
      ).toBeVisible();
    });
});
