import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { settleAnimations } from './settle-animations';

const origin = new URL(process.env.PLAYWRIGHT_BASE_URL!).origin;
const local = Boolean(
  process.env.DB_URL || process.env.SUPABASE_DB_URL || process.env.API_URL,
);
let validToken: string;
let fixture: Awaited<
  ReturnType<
    typeof import('../integration/registration-links-fixture').registrationFixture
  >
>;

test.beforeAll(async () => {
  if (!local) return;
  const { registrationFixture, secret, issue, checked } =
    await import('../integration/registration-links-fixture');
  fixture = await registrationFixture();
  const value = secret();
  checked(await issue(fixture, fixture.po.client, { token_hash: value.hash }));
  validToken = value.token;
});

for (const locale of ['ar', 'en'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    for (const viewport of [
      { name: 'mobile', width: 390, height: 844 },
      { name: 'desktop', width: 1440, height: 900 },
    ]) {
      test(`${locale} ${theme} ${viewport.name} signup has no serious or critical axe violations`, async ({
        page,
        context,
      }) => {
        test.skip(!local, 'Requires the disposable local Supabase stack.');
        await page.setViewportSize({
          width: viewport.width,
          height: viewport.height,
        });
        // Measure the resting page: the staggered enter fade can restart after
        // hydration and leave axe a half-faded heading on CI.
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await context.addCookies([
          { name: LOCALE_COOKIE, value: locale, url: origin },
          { name: THEME_COOKIE, value: theme, url: origin },
        ]);
        await page.goto(`/register/${validToken}`);
        await settleAnimations(page);
        await expect(page.locator('html')).toHaveAttribute('lang', locale);
        await expect(page.locator('html')).toHaveAttribute(
          'dir',
          locale === 'ar' ? 'rtl' : 'ltr',
        );
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(
          page.getByLabel(locale === 'ar' ? 'الدولة' : 'Country'),
        ).toHaveValue('EG');
        await expect(
          page.getByLabel(
            `${getMessages(locale)['clientSignup.telegramUsername']} (${getMessages(locale)['clientSignup.optional']})`,
            { exact: true },
          ),
        ).toHaveCount(1);
        // Enter animations can restart after hydration; measure the resting
        // page, not a mid-fade frame.
        await settleAnimations(page);
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();
        expect(
          results.violations.filter((violation) =>
            ['serious', 'critical'].includes(violation.impact ?? ''),
          ),
        ).toEqual([]);
      });
    }
  }
}

for (const locale of ['ar', 'en'] as const) {
  test(`${locale} signup keyboard flow associates errors and focuses the first invalid field`, async ({
    page,
    context,
  }) => {
    test.skip(!local, 'Requires the disposable local Supabase stack.');
    await context.addCookies([
      { name: LOCALE_COOKIE, value: locale, url: origin },
      { name: THEME_COOKIE, value: 'light', url: origin },
    ]);
    await page.goto(`/register/${validToken}`);
    await settleAnimations(page);
    await page.waitForLoadState('networkidle');
    const messages = getMessages(locale);
    const dateOfBirth = page.getByLabel(messages['clientSignup.dateOfBirth'], {
      exact: true,
    });
    const username = page.getByLabel(messages['clientSignup.username'], {
      exact: true,
    });
    const telegram = page.getByLabel(
      `${messages['clientSignup.telegramUsername']} (${messages['clientSignup.optional']})`,
      { exact: true },
    );
    const name = page.getByLabel(messages['clientSignup.name'], {
      exact: true,
    });
    const email = page.getByLabel(
      locale === 'ar' ? 'البريد الإلكتروني' : 'Email',
      { exact: true },
    );
    const country = page.getByLabel(locale === 'ar' ? 'الدولة' : 'Country', {
      exact: true,
    });
    const phone = page.getByLabel(
      locale === 'ar' ? 'رقم الهاتف' : 'Phone number',
      { exact: true },
    );
    const password = page.getByLabel(
      locale === 'ar' ? 'كلمة المرور' : 'Password',
      { exact: true },
    );
    await name.focus();
    await expect(name).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(dateOfBirth).toBeFocused();
    // Chromium keeps Tab inside a date input across its month, day and year stops.
    for (let step = 0; step < 6; step += 1) {
      if (
        await username.evaluate((element) => element === document.activeElement)
      )
        break;
      await expect(dateOfBirth).toBeFocused();
      await page.keyboard.press('Tab');
    }
    await expect(username).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(telegram).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(email).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(country).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(phone).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(password).toBeFocused();
    const submit = page.locator('form button[type="submit"]');
    for (let step = 0; step < 3; step += 1) {
      if (
        await submit.evaluate((element) => element === document.activeElement)
      )
        break;
      await page.keyboard.press('Tab');
    }
    await expect(submit).toBeFocused();
    await name.fill('Heba Sami Nabil');
    await dateOfBirth.fill('1990-04-12');
    await username.fill('heba_keyboard_flow');
    let release!: () => void;
    let received!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const intercepted = new Promise<void>((resolve) => (received = resolve));
    await page.route(`**/register/${validToken}`, async (route) => {
      if (route.request().method() === 'POST') {
        received();
        await held;
      }
      await route.continue();
    });
    await submit.click();
    await intercepted;
    await expect(submit).toBeDisabled();
    await expect(page.getByRole('status')).toContainText(
      locale === 'ar' ? 'جارٍ الإرسال' : 'Submitting',
    );
    release();
    const invalidFields = [
      [email, 'signup-email-error'],
      [phone, 'signup-phone-error'],
      [password, 'signup-password-error'],
    ] as const;
    for (const [field, errorId] of invalidFields) {
      await expect(field).toHaveAttribute('aria-invalid', 'true');
      await expect(field).toHaveAttribute(
        'aria-describedby',
        field === password
          ? 'signup-password-rules signup-password-error'
          : errorId,
      );
    }
    await expect(name).not.toHaveAttribute(
      'aria-describedby',
      'signup-name-error',
    );
    await settleAnimations(page);
    await expect(email).toBeFocused();
    await expect(page.locator('form p[role="alert"]')).toBeVisible();
    await page.unrouteAll();
  });
}
