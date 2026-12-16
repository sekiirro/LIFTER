import { expect, test } from '@playwright/test';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';

test.describe('client-side shell navigation', () => {
  test.use({ javaScriptEnabled: true });

  test.beforeEach(async ({ context }) => {
    await context.addCookies([
      { name: LOCALE_COOKIE, value: 'en', url: origin },
    ]);
  });

  test('keeps the document and enhanced GlassSurface mounted between destinations', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'chromium',
      'Client navigation preservation uses desktop Chromium.',
    );
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'hardwareConcurrency', {
        configurable: true,
        value: 8,
      });
      Object.defineProperty(navigator, 'deviceMemory', {
        configurable: true,
        value: 8,
      });
      (
        window as Window & { __shellDocumentMarker?: string }
      ).__shellDocumentMarker = crypto.randomUUID();
    });
    await page.goto(new URL('/showcase/shell?role=trainer', origin).toString());
    const marker = await page.evaluate(
      () =>
        (window as Window & { __shellDocumentMarker?: string })
          .__shellDocumentMarker,
    );
    const rail = page.getByTestId('nav-rail');
    await expect(rail).toHaveAttribute('data-glass-runtime', 'enhanced', {
      timeout: 15_000,
    });
    await rail
      .getByRole('link', { name: getMessages('en')['nav.clients'] })
      .click();
    await expect(page).toHaveURL(/\/showcase\/shell\?role=trainer#clients$/);
    await expect(rail).toHaveAttribute('data-glass-runtime', 'enhanced');
    expect(
      await page.evaluate(
        () =>
          (window as Window & { __shellDocumentMarker?: string })
            .__shellDocumentMarker,
      ),
    ).toBe(marker);
  });
});

// Both navigation variants and role selection must work without client JavaScript.
test.use({ javaScriptEnabled: false });
const origin = process.env.PLAYWRIGHT_BASE_URL!;
const trainerMobileKeys = [
  'home',
  'clients',
  'workout',
  'nutrition',
  'more',
] as const;
const clientMobileKeys = [
  'home',
  'workout',
  'nutrition',
  'progress',
  'more',
] as const;

for (const locale of ['ar', 'en'] as const) {
  test.describe(locale, () => {
    const m = getMessages(locale);
    test.beforeEach(async ({ context }) => {
      await context.addCookies([
        { name: LOCALE_COOKIE, value: locale, url: origin },
        { name: THEME_COOKIE, value: 'light', url: origin },
      ]);
    });

    test('desktop navigation stays inside the viewport across responsive widths', async ({
      page,
    }, testInfo) => {
      test.skip(
        testInfo.project.name !== 'chromium',
        'Desktop rail assertions use chromium.',
      );
      for (const [role, keys] of [
        ['trainer', ['home', 'clients', 'workout', 'nutrition']],
        ['client', ['home', 'workout', 'nutrition', 'progress']],
      ] as const) {
        const response = await page.goto(`/showcase/shell?role=${role}`);
        expect(response?.status()).toBe(200);
        const rail = page.getByTestId('nav-rail');
        const navigation = page.getByRole('navigation', {
          name: m['nav.label'],
        });
        await expect(navigation).toHaveCount(1);
        const links = navigation.getByRole('link');
        await expect(links).toHaveCount(4);
        await expect(rail.locator('[data-nav-key="more"]')).toHaveCount(0);
        for (const [index, key] of keys.entries()) {
          await expect(links.nth(index)).toHaveAttribute('data-nav-key', key);
          await expect(links.nth(index)).toHaveAccessibleName(m[`nav.${key}`]);
          await expect(links.nth(index)).toHaveAttribute(
            'href',
            `?role=${role}#${key}`,
          );
        }
        await expect(links.first()).toHaveAttribute('aria-current', 'page');

        for (const width of [1024, 1280, 1440]) {
          await page.setViewportSize({ width, height: 900 });
          const main = page.locator('main');
          const mainBox = await main.boundingBox();
          if (!mainBox) throw new Error('Expected visible main content');
          expect(mainBox.x).toBe(0);
          expect(mainBox.width).toBe(width);

          if (width === 1024) {
            // S31-PO-7 Q5: 1024px is the first sidebar width (was bottom bar).
            await expect(rail).toBeVisible();
            await expect(page.getByTestId('bottom-bar')).toBeHidden();
            const sidebarBox = await rail.boundingBox();
            if (!sidebarBox) throw new Error('Expected visible 1024px sidebar');
            expect(sidebarBox.x).toBeGreaterThanOrEqual(0);
            expect(sidebarBox.x + sidebarBox.width).toBeLessThanOrEqual(width);
            continue;
          }

          await expect(rail).toBeVisible();
          await expect(page.getByTestId('bottom-bar')).toBeHidden();
          const box = await rail.boundingBox();
          const headingBox = await page
            .getByRole('heading', { level: 1 })
            .boundingBox();
          if (!box) throw new Error('Expected visible desktop dock');
          if (!headingBox) throw new Error('Expected visible page heading');
          expect(box.height).toBeLessThan(900 / 2);

          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(width);
          if (locale === 'ar')
            expect(box.x).toBeGreaterThanOrEqual(
              headingBox.x + headingBox.width,
            );
          else expect(headingBox.x).toBeGreaterThanOrEqual(box.x + box.width);
        }
      }

      await page.setViewportSize({ width: 1280, height: 720 });
      const dockBox = await page.getByTestId('nav-rail').boundingBox();
      if (!dockBox) throw new Error('Expected visible dock at 1280×720');
      expect(dockBox.y).toBeGreaterThanOrEqual(0);
      expect(dockBox.y + dockBox.height).toBeLessThanOrEqual(720);
    });

    test('desktop keyboard focus retains the accessible name without moving the dock', async ({
      browser,
    }, testInfo) => {
      test.skip(
        testInfo.project.name !== 'chromium',
        'Desktop tooltip assertions use chromium.',
      );
      const context = await browser.newContext({
        javaScriptEnabled: true,
        viewport: { width: 1280, height: 900 },
      });
      try {
        await context.addCookies([
          { name: LOCALE_COOKIE, value: locale, url: origin },
          { name: THEME_COOKIE, value: 'light', url: origin },
        ]);
        const page = await context.newPage();
        const response = await page.goto(
          new URL('/showcase/shell?role=trainer', origin).toString(),
        );
        expect(response?.status()).toBe(200);
        const rail = page.getByTestId('nav-rail');
        const home = rail.getByRole('link', { name: m['nav.home'] });
        const before = await rail.boundingBox();
        if (!before) throw new Error('Expected visible desktop dock');

        for (let index = 0; index < 12; index += 1) {
          await page.keyboard.press('Tab');
          if (
            await home.evaluate((element) => element === document.activeElement)
          )
            break;
        }
        await expect(home).toBeFocused();
        await expect(home).toHaveAccessibleName(m['nav.home']);

        const after = await rail.boundingBox();
        if (!after) throw new Error('Expected focused navigation dock');
        expect(after).toEqual(before);
      } finally {
        await context.close();
      }
    });

    test('Arabic RTL navigation labels stay inside the dock in both themes', async ({
      browser,
    }, testInfo) => {
      test.skip(
        testInfo.project.name !== 'chromium',
        'Desktop portal tooltip geometry uses Chromium.',
      );
      test.skip(locale !== 'ar', 'RTL geometry applies to Arabic.');

      const context = await browser.newContext({
        javaScriptEnabled: true,
        viewport: { width: 1280, height: 800 },
      });
      try {
        await context.addCookies([
          { name: LOCALE_COOKIE, value: 'ar', url: origin },
        ]);
        const page = await context.newPage();
        for (const colorScheme of ['light', 'dark'] as const) {
          await context.addCookies([
            { name: THEME_COOKIE, value: colorScheme, url: origin },
          ]);
          await page.emulateMedia({ colorScheme });
          await page.goto(
            new URL('/showcase/shell?role=trainer', origin).toString(),
          );

          const rail = page.getByTestId('nav-rail');
          const link = rail.getByRole('link', { name: m['nav.home'] });
          const railBox = await rail.boundingBox();
          const labelBox = await link.boundingBox();
          if (!railBox || !labelBox)
            throw new Error('Expected visible RTL navigation and label');
          expect(labelBox.x).toBeGreaterThanOrEqual(0);
          expect(labelBox.x + labelBox.width).toBeLessThanOrEqual(1280);
          expect(labelBox.x).toBeGreaterThanOrEqual(railBox.x);
          expect(labelBox.x + labelBox.width).toBeLessThanOrEqual(
            railBox.x + railBox.width,
          );
          await expect(link).toHaveCSS('direction', 'rtl');

          await link.hover();
          await expect(link).toHaveAccessibleName(m['nav.home']);
          await page.mouse.move(0, 0);
          for (let index = 0; index < 12; index += 1) {
            await page.keyboard.press('Tab');
            if (
              await link.evaluate(
                (element) => element === document.activeElement,
              )
            )
              break;
          }
          await expect(link).toBeFocused();
          await expect(link).toHaveAccessibleName(m['nav.home']);
        }
      } finally {
        await context.close();
      }
    });

    for (const role of ['trainer', 'client'] as const) {
      test(`mobile ${role} bottom bar has ordered visible labels and 44px targets`, async ({
        page,
      }, testInfo) => {
        test.skip(
          testInfo.project.name !== 'mobile-chromium',
          'Bottom bar assertions use Pixel 7.',
        );
        await page.goto(`/showcase/shell?role=${role}`);
        const bottom = page.getByTestId('bottom-bar');
        await expect(bottom).toBeVisible();
        await expect(page.getByTestId('nav-rail')).toBeHidden();
        await expect(page.getByRole('navigation')).toHaveCount(1);
        await expect(bottom).toHaveAccessibleName(m['nav.label']);
        const keys = role === 'trainer' ? trainerMobileKeys : clientMobileKeys;
        const labels = bottom.getByTestId('bottom-label');
        await expect(labels).toHaveText(keys.map((key) => m[`nav.${key}`]));
        const links = bottom.getByRole('link');
        await expect(links).toHaveCount(5);
        for (const [index, key] of keys.entries()) {
          await expect(labels.nth(index)).toBeVisible();
          await expect(links.nth(index)).toHaveAccessibleName(m[`nav.${key}`]);
          await expect(links.nth(index)).not.toHaveAttribute('aria-label');
          await expect(links.nth(index)).toHaveAttribute('data-nav-key', key);
          const box = await links.nth(index).boundingBox();
          if (!box) throw new Error('Expected visible navigation target');
          expect(box.width).toBeGreaterThanOrEqual(44);
          expect(box.height).toBeGreaterThanOrEqual(44);
        }
        await expect(links.first()).toHaveAttribute('aria-current', 'page');
        const bottomBox = await bottom.boundingBox();
        if (!bottomBox) throw new Error('Expected visible bottom bar');
        const viewport = page.viewportSize();
        if (!viewport) throw new Error('Expected mobile viewport');
        expect(bottomBox.x).toBeGreaterThan(0);
        expect(bottomBox.y + bottomBox.height).toBeLessThan(viewport.height);
        const padding = await page
          .locator('main')
          .evaluate((element) =>
            parseFloat(getComputedStyle(element).paddingBlockEnd),
          );
        expect(
          padding,
          JSON.stringify({ padding, bottomNav: bottomBox }),
        ).toBeGreaterThanOrEqual(bottomBox.height);
      });
    }

    test('sales shows the localized pending-decision notice with no navigation', async ({
      page,
    }) => {
      await page.goto('/showcase/shell?role=sales');
      await expect(page.locator('nav')).toHaveCount(0);
      await expect(page.getByTestId('nav-needs-decision')).toHaveText(
        m['needsDecision.notice'],
      );
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        m['showcase.shell'],
      );
    });

    test('missing and unknown demo roles default to trainer', async ({
      page,
    }, testInfo) => {
      for (const suffix of ['', '?role=unknown']) {
        await page.goto(`/showcase/shell${suffix}`);
        const nav = page.getByTestId(
          testInfo.project.name === 'chromium' ? 'nav-rail' : 'bottom-bar',
        );
        await expect(nav).toBeVisible();
        await expect(nav.locator('[data-nav-key="clients"]')).toHaveCount(1);
        await expect(page.getByTestId('role-trainer')).toHaveAttribute(
          'aria-current',
          'page',
        );
      }
    });

    test('showcase previews roles and links to all full-size demos', async ({
      page,
    }, testInfo) => {
      test.skip(
        testInfo.project.name !== 'chromium',
        'Showcase preview assertions use desktop.',
      );
      await page.goto('/showcase?role=client#shell');
      const section = page.locator('#shell');
      await expect(section.getByRole('heading', { level: 2 })).toHaveText(
        m['showcase.shell'],
      );
      await expect(
        section.getByTestId('nav-rail').locator('[data-nav-key="progress"]'),
      ).toBeVisible();
      for (const role of ['trainer', 'client', 'sales'])
        await expect(
          section.locator(`a[href="/showcase/shell?role=${role}"]`),
        ).toBeVisible();
      await section.getByTestId('role-sales').click();
      await expect(section.getByTestId('nav-needs-decision')).toHaveText(
        m['needsDecision.notice'],
      );
      await expect(section.locator('nav')).toHaveCount(0);
    });
  });
}
