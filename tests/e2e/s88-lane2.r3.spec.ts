import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';

// Lane 2 round-3 evidence: Template Labs, exercise editor dialog, Add Client
// with the Select open, Add food states, and 768 width. Screenshots `r3-`.
const output = 'C:/Users/NEW LAP/.lifter/p9/s88/evidence/s88-pi-sol-lane2';
const origin = 'http://localhost:3132';
let combo = '';
try {
  combo = readFileSync(
    'C:/Users/NEW LAP/.lifter/runs/s88-sonnet-lane2/combo.txt',
    'utf8',
  ).trim();
} catch {
  combo = '';
}

function withTimeout<T>(work: Promise<T>, ms: number, label: string) {
  return Promise.race([
    work,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`timeout ${label}`)), ms),
    ),
  ]);
}

test.setTimeout(900_000);
test('Workspace Owner round-3 evidence', async ({ browser }) => {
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
  await login.goto('/clients');
  const clientHrefs = await login
    .locator('[data-testid="client-directory-results"] a[href^="/clients/"]')
    .evaluateAll((links) =>
      [...new Set(links.map((a) => a.getAttribute('href')!))].filter((href) =>
        /^\/clients\/[0-9a-f-]{36}$/.test(href),
      ),
    );
  const workspace = new URL(
    (await login.locator('a[href^="/clients/add?"]').getAttribute('href'))!,
    origin,
  ).searchParams.get('workspace');
  const planHref = async (kind: 'workout' | 'nutrition') => {
    for (const client of clientHrefs) {
      await login.goto(`${client}?tab=${kind}`);
      const plans = await login
        .locator('a[href*="&plan="]')
        .evaluateAll((links) => links.map((a) => a.getAttribute('href')!));
      for (const plan of plans) {
        await login.goto(plan);
        if (
          await login
            .locator(
              `a[href*="/${kind === 'workout' ? 'workouts' : 'nutrition'}/print"]`,
            )
            .count()
        )
          return plan;
      }
    }
    return null;
  };
  const workoutPlan = await planHref('workout');
  const nutritionPlan = await planHref('nutrition');
  await auth.close();
  expect(workoutPlan).toBeTruthy();
  expect(nutritionPlan).toBeTruthy();

  const browserChecks: unknown[] = [];
  const notes: string[] = [];
  const errors: string[] = [];
  try {
    for (const locale of ['en', 'ar'] as const)
      for (const theme of ['light', 'dark'] as const)
        for (const width of [390, 768, 1440]) {
          if (combo && combo !== `${locale}-${theme}-${width}`) continue;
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
          page.setDefaultTimeout(8000);
          page.on('pageerror', (error) => errors.push(error.message));
          const prefix = `r3-${locale}-${theme}-${width}`;
          const shot = async (state: string, fullPage = true) => {
            await page.locator('[data-owner-shell]').waitFor();
            const computed = await page.evaluate(async () => {
              await document.fonts.ready;
              return {
                width: document.documentElement.scrollWidth,
                direction: document.documentElement.dir,
              };
            });
            const axe = await withTimeout(
              new AxeBuilder({ page })
                .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
                .analyze(),
              30000,
              `axe ${state}`,
            );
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
              fullPage,
            });
          };
          const go = async (href: string) => {
            await page.goto(href);
            await page.waitForLoadState('load');
            await page.waitForTimeout(600);
          };
          const firstLink = async (selector: string) => {
            const link = page.locator(selector).first();
            return (await link.count()) ? link.getAttribute('href') : null;
          };
          const realTemplate =
            'a[href*="&template="]:not([href$="=new"]):not([href*="template=new"])';

          // Labs and Clients (all widths, 768 is the new one).
          await go('/clients');
          await shot('clients');
          await go(clientHrefs[0]!);
          await shot('client-details');
          await go(workoutPlan!);
          await shot('workout-lab');
          await go(nutritionPlan!);
          await shot('nutrition-lab');

          // Template Lab screens.
          await go(`/exercise-library?workspace=${workspace}&tab=templates`);
          const wTemplate = await firstLink(realTemplate);
          if (wTemplate) {
            await go(wTemplate);
            await shot('workout-template-lab');
          } else notes.push(`${prefix}: no workout template link`);
          await go(`/food-library?workspace=${workspace}&tab=templates`);
          const nTemplate = await firstLink(realTemplate);
          if (nTemplate) {
            await go(nTemplate);
            await shot('nutrition-template-lab');
          } else notes.push(`${prefix}: no nutrition template link`);

          // Exercise editor dialog.
          await go(`/exercise-library?workspace=${workspace}`);
          const exercise = await firstLink(
            'a[href^="/exercise-library/"]:not([href*="/new"])',
          );
          if (exercise) {
            const base = exercise.split('?')[0]!;
            await go(`${base}?workspace=${workspace}&view=dialog`);
            await page.waitForTimeout(500);
            const dialog = await page.locator('[role="dialog"]').count();
            notes.push(`${prefix}: exercise dialog count ${dialog}`);
            await shot('exercise-editor-dialog', false);
          }

          // Add Client with the Select open.
          await go(`/clients/add?workspace=${workspace}&method=manual`);
          await shot('add-client');
          const trigger = page.locator('button[role="combobox"]').first();
          if (await trigger.count()) {
            await trigger.click();
            await page.waitForTimeout(500);
            await shot('add-client-select-open', false);
            await page.keyboard.press('Escape');
          } else notes.push(`${prefix}: no combobox on add client`);

          // Add food: blank, 4/4/9 warning, exact duplicate block (near-duplicate confirm: see report GAP).
          const food = async (
            state: string,
            values: Record<string, string>,
          ) => {
            await go(`/food-library/new?workspace=${workspace}`);
            const workspaceSelect = page
              .locator('[id$="-origin-workspace"]')
              .first();
            if (await workspaceSelect.count()) {
              await workspaceSelect.click();
              await page.locator('[role="option"]').nth(1).click();
              await page.waitForTimeout(300);
            }
            for (const [selector, value] of Object.entries(values))
              await page.locator(selector).first().fill(value);
            return state;
          };
          await go(`/food-library/new?workspace=${workspace}`);
          await shot('food-new-blank');
          try {
            await food('warning', {
              '[id$="-name-en"]': 'Evidence granola',
              '[id$="-name-ar"]': 'جرانولا',
              '[id$="-productIdentity"]': 'evidence-granola',
              '[id$="-preparationIdentity"]': 'plain',
              '[id$="-kcal"]': '500',
              '[id$="-protein"]': '10',
              '[id$="-carbs"]': '10',
              '[id$="-fat"]': '10',
            });
            await shot('food-new-kcal-warning');
            const exact = {
              '[id$="-name-en"]': 'Chicken breast, grilled',
              '[id$="-name-ar"]': 'صدر دجاج مشوي',
              '[id$="-productIdentity"]': 'chicken-breast-grilled',
              '[id$="-preparationIdentity"]': 'plain',
              '[id$="-kcal"]': '165',
              '[id$="-protein"]': '31',
              '[id$="-carbs"]': '0',
              '[id$="-fat"]': '3.6',
              '[id$="-serving-en-0"]': '100 g',
              '[id$="-serving-quantity-0"]': '100',
            };
            await food('exact', exact);
            await page
              .locator('form:has([id$="-name-en"]) button[type="submit"]')
              .first()
              .click();
            await page.waitForTimeout(1500);
            await shot('food-duplicate-exact');
          } catch (error) {
            notes.push(
              `${prefix}: food states failed: ${String(error).slice(0, 300)}`,
            );
          }
          await context.close();
        }
  } finally {
    await writeFile(
      `${output}/browser-checks-r3${combo ? '-' + combo : ''}.json`,
      JSON.stringify({ browserChecks, notes, errors }, null, 2),
    );
  }
});
