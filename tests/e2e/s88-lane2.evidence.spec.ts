import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile, writeFile } from 'node:fs/promises';
import { getMessages } from '../../lib/i18n';

const output = 'C:/Users/NEW LAP/.lifter/p9/s88/evidence/s88-pi-sol-lane2';
const origin = 'http://localhost:3132';

test('Workspace Owner production route matrix', async ({ browser }) => {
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
  if (!email || !password) throw new Error('Missing local seed credentials');
  const auth = await browser.newContext({ baseURL: origin });
  const login = await auth.newPage();
  await login.goto('/login');
  const form = login
    .locator('form')
    .filter({ has: login.locator('input[name="password"]') });
  await form.locator('input[name="email"]').fill(email);
  await form.locator('input[name="password"]').fill(password);
  await form.locator('button[type="submit"]').click();
  await expect(login.locator('[data-owner-shell]')).toBeVisible();
  const session = (await auth.cookies()).filter(
    ({ name }) => !name.startsWith('lifter_'),
  );
  await auth.close();
  const browserChecks: unknown[] = [];
  const hosts = new Set<string>();
  const errors: string[] = [];
  try {
    for (const locale of ['en', 'ar'] as const)
      for (const theme of ['light', 'dark'] as const)
        for (const width of [390, 768, 1440]) {
          const context = await browser.newContext({
            baseURL: origin,
            viewport: { width, height: 900 },
            reducedMotion: 'reduce',
          });
          await context.addCookies([
            ...session,
            { url: origin, name: 'lifter_theme', value: theme },
            { url: origin, name: 'lifter_locale', value: locale },
          ]);
          const page = await context.newPage();
          page.on('request', (request) =>
            hosts.add(new URL(request.url()).origin),
          );
          page.on('pageerror', (error) => errors.push(error.message));
          const m = getMessages(locale);
          const prefix = `${locale}-${theme}-${width}`;
          async function shot(state: string) {
            await page.locator('[data-owner-shell]').waitFor();
            const computed = await page.evaluate(async () => {
              await document.fonts.ready;
              return {
                canvas: getComputedStyle(document.body).backgroundColor,
                fonts: [...document.fonts]
                  .filter(({ status }) => status === 'loaded')
                  .map(({ family }) => family),
                width: document.documentElement.scrollWidth,
                direction: document.documentElement.dir,
              };
            });
            const axe = await new AxeBuilder({ page })
              .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
              .analyze();
            browserChecks.push({
              state: `${prefix}-${state}`,
              ...computed,
              axe: axe.violations.map(({ id, nodes }) => ({
                id,
                targets: nodes.map(({ target }) => target),
              })),
            });
            await page.screenshot({
              path: `${output}/${prefix}-${state}.png`,
              animations: 'disabled',
            });
          }
          await page.goto('/clients');
          const add = await page
            .locator('a[href^="/clients/add?"]')
            .getAttribute('href');
          const client = await page
            .locator(
              '[data-testid="client-directory-results"] a[href^="/clients/"]',
            )
            .first()
            .getAttribute('href');
          await shot('clients');
          const filter = page.getByRole('button', {
            name: m['staff.clientDirectory.filters'],
            exact: true,
          });
          await filter.focus();
          await page.keyboard.press('Enter');
          await expect(page.getByRole('dialog')).toBeVisible();
          await shot('filters');
          await page.keyboard.press('Escape');
          await expect(filter).toBeFocused();
          await page.goto(add!);
          await shot('add-choice');
          await page.goto(`${add}&method=manual`);
          await shot('add-manual');
          const packagePicker = page.getByRole('combobox', {
            name: m['registration.package'],
            exact: true,
          });
          if (await packagePicker.count()) {
            await packagePicker.focus();
            await page.keyboard.press('Enter');
            await expect(page.getByRole('listbox')).toBeVisible();
            await shot('add-select');
            await page.keyboard.press('Escape');
          }
          for (const tab of [
            'notes',
            'nutrition',
            'workout',
            'progress',
            'forms',
          ]) {
            await page.goto(`${client}?tab=${tab}`);
            await shot(`client-${tab}`);
          }
          const workspace = new URL(add!, origin).searchParams.get('workspace');
          for (const [label, href] of Object.entries({
            exercise: `/exercise-library?workspace=${workspace}`,
            'workout-templates': `/exercise-library?workspace=${workspace}&tab=templates`,
            'new-workout-template': `/exercise-library?workspace=${workspace}&tab=templates&template=new`,
            food: `/food-library?workspace=${workspace}`,
            'nutrition-templates': `/food-library?workspace=${workspace}&tab=templates`,
            'new-nutrition-template': `/food-library?workspace=${workspace}&tab=templates&template=new`,
          })) {
            await page.goto(href);
            await shot(label);
          }
          await context.close();
        }
  } finally {
    await writeFile(
      `${output}/browser-checks.json`,
      JSON.stringify({ browserChecks, hosts: [...hosts], errors }, null, 2),
    );
  }
});
