import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// CAPTURE-ONLY font proposal screenshots (S88 lane 2 round 2). The OFL files are
// read from the lane-1 evidence folder and injected as data URLs into the page
// under test. No font file or font change is committed to the app.
const fonts = 'C:/Users/NEW LAP/.lifter/p9/s88/evidence/s88-hyd-lane1/fonts';
const output = 'C:/Users/NEW LAP/.lifter/p9/s88/evidence/s88-pi-sol-lane2';
const origin = 'http://localhost:3132';

const b64 = async (name: string) =>
  (await readFile(`${fonts}/${name}`)).toString('base64');

test('font proposals on the Workout Lab', async ({ browser }) => {
  const credentials = await readFile(
    'C:/Users/NEW LAP/.lifter/runs/s88-pi-sol-lane2/credentials-stackC.md',
    'utf8',
  );
  const [, , email, password] =
    credentials
      .split('\n')
      .find((line) => line.startsWith('| workspace_owner |'))
      ?.split('|')
      .map((value) => value.trim()) ?? [];
  const auth = await browser.newContext({ baseURL: origin });
  const login = await auth.newPage();
  await login.goto('/login');
  const form = login
    .locator('form')
    .filter({ has: login.locator('input[name="password"]') });
  await form.locator('input[name="email"]').fill(email!);
  await form.locator('input[name="password"]').fill(password!);
  await form.locator('button[type="submit"]').click();
  await expect(login.locator('[data-owner-shell]')).toBeVisible();
  const session = (await auth.cookies()).filter(
    ({ name }) => !name.startsWith('lifter_'),
  );
  await login.goto('/clients');
  const clients = await login
    .locator('[data-testid="client-directory-results"] a[href^="/clients/"]')
    .evaluateAll((links) =>
      [...new Set(links.map((a) => a.getAttribute('href')!))].filter((href) =>
        /^\/clients\/[0-9a-f-]{36}$/.test(href),
      ),
    );
  let plan: string | null = null;
  for (const client of clients) {
    await login.goto(`${client}?tab=workout`);
    const link = login.locator('a[href*="&plan="]').first();
    if (await link.count()) {
      plan = await link.getAttribute('href');
      break;
    }
  }
  await auth.close();
  expect(plan).toBeTruthy();

  const plex = {
    css: `
      @font-face{font-family:'Prop';font-weight:400;src:url(data:font/woff2;base64,${await b64('IBMPlexSans-Regular.woff2')}) format('woff2');unicode-range:U+0000-024F,U+2000-206F;}
      @font-face{font-family:'Prop';font-weight:600 700;src:url(data:font/woff2;base64,${await b64('IBMPlexSans-SemiBold.woff2')}) format('woff2');unicode-range:U+0000-024F,U+2000-206F;}
      @font-face{font-family:'Prop';font-weight:400;src:url(data:font/ttf;base64,${await b64('IBMPlexSansArabic-Regular.ttf')}) format('truetype');unicode-range:U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFF;}
      @font-face{font-family:'Prop';font-weight:600 700;src:url(data:font/ttf;base64,${await b64('IBMPlexSansArabic-SemiBold.ttf')}) format('truetype');unicode-range:U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFF;}`,
  };
  const readex = {
    css: `@font-face{font-family:'Prop';font-weight:100 900;src:url(data:font/ttf;base64,${await b64('ReadexPro.ttf')}) format('truetype');}`,
  };
  const cairo = {
    css: `@font-face{font-family:'Prop';font-weight:200 1000;src:url(data:font/ttf;base64,${await b64('Cairo.ttf')}) format('truetype');}`,
  };
  const variants = { before: null, plex, readex, cairo } as const;

  for (const locale of ['en', 'ar'] as const) {
    for (const [name, variant] of Object.entries(variants)) {
      const context = await browser.newContext({
        baseURL: origin,
        viewport: { width: 1440, height: 900 },
        reducedMotion: 'reduce',
      });
      await context.addCookies([
        ...session,
        { url: origin, name: 'lifter_theme', value: 'dark' },
        { url: origin, name: 'lifter_locale', value: locale },
      ]);
      const page = await context.newPage();
      await page.goto(plan!);
      await page.waitForLoadState('load');
      await page.waitForTimeout(600);
      if (variant) {
        await page.addStyleTag({
          content: `${variant.css}
            html, body, body *:not(svg):not(svg *) { font-family: 'Prop', system-ui, sans-serif !important; }`,
        });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(400);
      }
      await page.screenshot({
        path: `${output}/fonts-${name}-${locale}-dark-1440-workout-lab.png`,
        animations: 'disabled',
      });
      await context.close();
    }
  }
});
