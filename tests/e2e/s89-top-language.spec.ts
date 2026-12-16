import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { LOCALE_COOKIE } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';

test.use({ video: 'on' });

test('authenticated owner home updates heading, navigation, and cards in both locales', async ({
  page,
  context,
}, testInfo) => {
  test.skip(
    process.env.S89_TOP_AUTH_EVIDENCE !== '1',
    'Requires the explicitly provisioned read-only Stack D production server.',
  );

  const credentialFile = readFileSync(
    'C:/Users/NEW LAP/.lifter/p9/datasets/credentials-stackD.md',
    'utf8',
  );
  const ownerRow = credentialFile
    .split(/\r?\n/u)
    .map((line) => line.split('|').map((cell) => cell.trim()))
    .find((cells) => cells[1] === 'workspace_owner');
  if (!ownerRow?.[2] || !ownerRow[3])
    throw new Error('Stack D workspace_owner fixture row is unavailable.');

  const origin = new URL(testInfo.project.use.baseURL as string).origin;
  await context.addCookies([{ name: LOCALE_COOKIE, value: 'ar', url: origin }]);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => {
    if (
      /hydrat|server rendered|text content did not match/i.test(error.message)
    )
      pageErrors.push(error.message);
  });
  page.on('console', (message) => {
    if (
      message.type() === 'error' &&
      /hydrat|server rendered|text content did not match/i.test(message.text())
    )
      pageErrors.push(message.text());
  });
  const rscResponses: { url: string; bytes: number }[] = [];
  page.on('response', async (response) => {
    if (!response.url().includes('_rsc=')) return;
    if (response.request().headers()['next-router-prefetch'] === '1') return;
    const body = await response.body().catch(() => Buffer.alloc(0));
    rscResponses.push({
      url: new URL(response.url()).pathname,
      bytes: body.length,
    });
  });

  await page.goto('/login?next=%2F');
  await expect(page.locator('[data-language-switcher]')).toBeVisible();
  await expect(page.locator('[data-theme-switcher]')).toBeVisible();
  const login = page
    .locator('form')
    .filter({ has: page.locator('input[name="password"]') });
  await login.locator('input[name="email"]').fill(ownerRow[2]);
  await login.locator('input[name="password"]').fill(ownerRow[3]);
  await login
    .getByRole('button', { name: getMessages('ar')['auth.signIn'] })
    .click();
  await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
  await expect(page.locator('[data-owner-shell]')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId('home-heading')).toBeVisible({
    timeout: 30_000,
  });
  await page.goto('/?period=week');
  await expect(page).toHaveURL(/period=week/u);
  await expect(page.getByTestId('home-heading')).toBeVisible();
  const shell = page.locator('[data-owner-shell]');
  const primaryNav = shell.locator('[data-sidebar="sidebar-slot"] nav').first();
  const heading = page.getByTestId('home-heading');
  const navClients = (locale: 'ar' | 'en') =>
    primaryNav.getByRole('link', {
      name: getMessages(locale)['wo.clients'],
      exact: true,
    });
  const grossCardTitle = page.locator('#home-gross-collections');

  await page.evaluate(() => window.scrollTo(0, 420));
  const retainedScrollY = await page.evaluate(() => window.scrollY);
  const collapsedButton = shell.locator('button[aria-expanded]').first();
  if ((await collapsedButton.getAttribute('aria-expanded')) === 'true')
    await collapsedButton.click();
  const collapsedState = await collapsedButton.getAttribute('aria-expanded');
  await page.evaluate(() => {
    (
      window as typeof window & { __s89Nodes?: Record<string, Element | null> }
    ).__s89Nodes = {
      shell: document.querySelector('[data-owner-shell]'),
      heading: document.querySelector('[data-testid="home-heading"]'),
      card: document.querySelector('#home-gross-collections'),
    };
  });

  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState('networkidle').catch(() => undefined);
  const initialFontResources = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .filter((entry) => /\.woff2?(?:\?|$)/iu.test(entry.name))
      .map((entry) => ({
        name: new URL(entry.name).pathname,
        duration: entry.duration,
      })),
  );
  await page.evaluate(() => performance.clearResourceTimings());
  rscResponses.length = 0;

  await page.evaluate(() => {
    const state: { mixed: string[]; shifts: number[]; longTasks: number[] } = {
      mixed: [],
      shifts: [],
      longTasks: [],
    };
    (window as typeof window & { __s89Top?: typeof state }).__s89Top = state;
    const probe = () => {
      const { lang, dir } = document.documentElement;
      if ((lang === 'en' && dir !== 'ltr') || (lang === 'ar' && dir !== 'rtl'))
        state.mixed.push(`${lang}/${dir}`);
      requestAnimationFrame(probe);
    };
    requestAnimationFrame(probe);
    for (const type of ['layout-shift', 'longtask'] as const) {
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (type === 'layout-shift')
              state.shifts.push(
                (entry as PerformanceEntry & { value: number }).value,
              );
            else state.longTasks.push(entry.duration);
          }
        }).observe({ type, buffered: false });
      } catch {
        // Unsupported entries are reported as empty arrays in the evidence.
      }
    }
  });

  const samples: { direction: string; trial: number; ms: number }[] = [];
  const switchTo = async (locale: 'ar' | 'en', trial: number) => {
    const messages = getMessages(locale);
    const expectedPrefix = messages['wo.ops.greeting'].split('{name}')[0] ?? '';
    const expectedSuffix = messages['wo.ops.greeting'].split('{name}')[1] ?? '';
    const target = locale === 'en' ? 'EN' : 'AR';
    const ms = await page.evaluate(
      ({
        target,
        locale,
        expectedPrefix,
        expectedSuffix,
        homeText,
        navText,
        cardText,
      }) =>
        new Promise<number>((resolve) => {
          const control = document.querySelector('[data-language-switcher]');
          const button = [...(control?.querySelectorAll('button') ?? [])].find(
            (candidate) => candidate.textContent?.trim() === target,
          );
          if (!button) throw new Error(`Missing language option ${target}`);
          const start = performance.now();
          const probe = () => {
            const heading =
              document
                .querySelector('[data-testid="home-heading"]')
                ?.textContent?.trim() ?? '';
            const headingMatches =
              heading === homeText ||
              (heading.startsWith(expectedPrefix) &&
                heading.endsWith(expectedSuffix));
            const navMatches = [
              ...document.querySelectorAll(
                '[data-sidebar="sidebar-slot"] nav a',
              ),
            ].some((link) => link.textContent?.trim() === navText);
            const cardMatches =
              document
                .querySelector('#home-gross-collections')
                ?.textContent?.trim() === cardText;
            if (
              document.documentElement.lang === locale &&
              document.documentElement.dir ===
                (locale === 'ar' ? 'rtl' : 'ltr') &&
              headingMatches &&
              navMatches &&
              cardMatches
            ) {
              resolve(performance.now() - start);
            } else {
              requestAnimationFrame(probe);
            }
          };
          button.click();
          probe();
        }),
      {
        target,
        locale,
        expectedPrefix,
        expectedSuffix,
        homeText: messages['wo.home'],
        navText: messages['wo.clients'],
        cardText: messages['wo.ops.collected'],
      },
    );
    samples.push({ direction: locale === 'en' ? 'ar-en' : 'en-ar', trial, ms });
    await expect(heading).toContainText(expectedPrefix || messages['wo.home']);
    await expect(navClients(locale)).toBeVisible();
    await expect(grossCardTitle).toHaveText(messages['wo.ops.collected']);
    expect(await page.locator('html').getAttribute('lang')).toBe(locale);
    expect(await page.locator('html').getAttribute('dir')).toBe(
      locale === 'ar' ? 'rtl' : 'ltr',
    );
    expect(await collapsedButton.getAttribute('aria-expanded')).toBe(
      collapsedState,
    );
    expect(await page.evaluate(() => window.scrollY)).toBe(retainedScrollY);
  };

  await switchTo('en', 0);
  await switchTo('ar', 0);
  samples.length = 0;
  for (let trial = 1; trial <= 5; trial += 1) {
    await switchTo('en', trial);
    await switchTo('ar', trial);
  }

  const runtime = {
    ...(await page.evaluate(() => {
      const state = (
        window as typeof window & {
          __s89Top?: { mixed: string[]; shifts: number[]; longTasks: number[] };
        }
      ).__s89Top;
      const fonts = performance
        .getEntriesByType('resource')
        .filter((entry) => /\.woff2?(?:\?|$)/iu.test(entry.name));
      return {
        mixedDirectionFrames: state?.mixed ?? [],
        clsEntries: state?.shifts ?? [],
        longTasks: state?.longTasks ?? [],
        fontResources: fonts.map((entry) => ({
          name: new URL(entry.name).pathname,
          duration: entry.duration,
        })),
        route: location.pathname + location.search,
        scrollY: window.scrollY,
      };
    })),
    initialFontResources,
    rscResources: rscResponses,
  };
  const finalNodeIdentity = await page.evaluate(() => {
    const prior = (
      window as typeof window & {
        __s89Nodes?: Record<string, Element | null>;
      }
    ).__s89Nodes;
    return {
      shell: document.querySelector('[data-owner-shell]') === prior?.shell,
      heading:
        document.querySelector('[data-testid="home-heading"]') ===
        prior?.heading,
      card: document.querySelector('#home-gross-collections') === prior?.card,
    };
  });
  const evidenceDir =
    process.env.S89_TOP_EVIDENCE_DIR ??
    'C:/Users/NEW LAP/.lifter/p9/s89/evidence/T-TOP-01/after-attempt4';
  mkdirSync(evidenceDir, { recursive: true });
  await page.screenshot({
    path: `${evidenceDir}/home-ar-final.png`,
    fullPage: true,
  });
  await page
    .locator('[data-language-switcher] button')
    .filter({ hasText: 'EN' })
    .click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.screenshot({
    path: `${evidenceDir}/home-en-final.png`,
    fullPage: true,
  });
  const result = {
    samples,
    clickToContentMedianMs: {
      arToEn: median(
        samples
          .filter((sample) => sample.direction === 'ar-en')
          .map((sample) => sample.ms),
      ),
      enToAr: median(
        samples
          .filter((sample) => sample.direction === 'en-ar')
          .map((sample) => sample.ms),
      ),
    },
    rscResponseBodies: rscResponses,
    reactProfiler: {
      status: 'unavailable',
      reason:
        'React production profiling is not enabled; stable DOM identity is recorded as a remount proxy.',
    },
    retainedNodeIdentity: finalNodeIdentity,
    hydrationErrors: pageErrors,
    ...runtime,
  };
  writeFileSync(
    `${evidenceDir}/measurements.json`,
    JSON.stringify(result, null, 2),
  );
  expect(samples).toHaveLength(10);
  expect(finalNodeIdentity).toEqual({ shell: true, heading: true, card: true });
  expect(pageErrors).toEqual([]);
  expect(runtime.mixedDirectionFrames).toEqual([]);
  expect(runtime.rscResources).toEqual([]);
  expect(runtime.route).toBe('/?period=week');
  expect(runtime.scrollY).toBe(retainedScrollY);
  expect(rscResponses).toEqual([]);
  expect(Math.max(...samples.map((sample) => sample.ms))).toBeLessThanOrEqual(
    50,
  );
});

function median(values: number[]) {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}
