import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { getMessages } from '../../lib/i18n';

// Lane 2 evidence WITH seeded synthetic data (S88 round 2). Same login path as
// s88-lane2.evidence.spec.ts; screenshots are prefixed `data-`.
const output = 'C:/Users/NEW LAP/.lifter/p9/s88/evidence/s88-pi-sol-lane2';
const origin = 'http://localhost:3132';
// One combination per run keeps each run inside the test timeout (file selects it).
let combo = '';
try {
  combo = readFileSync(
    'C:/Users/NEW LAP/.lifter/runs/s88-sonnet-lane2/combo.txt',
    'utf8',
  ).trim();
} catch {
  combo = '';
}

test('Workspace Owner routes with seeded data', async ({ browser }) => {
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

  // Discover clients that own a workout plan and a nutrition plan.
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
    let fallback: string | null = null;
    for (const client of clientHrefs) {
      await login.goto(`${client}?tab=${kind}`);
      const plans = await login
        .locator('a[href*="&plan="]')
        .evaluateAll((links) => links.map((a) => a.getAttribute('href')!));
      for (const plan of plans) {
        fallback ??= plan;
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
    return fallback;
  };
  const workoutPlan = await planHref('workout');
  const nutritionPlan = await planHref('nutrition');
  await auth.close();
  expect(workoutPlan, 'seeded workout plan').toBeTruthy();
  expect(nutritionPlan, 'seeded nutrition plan').toBeTruthy();

  const browserChecks: unknown[] = [];
  const notes: string[] = [];
  const errors: string[] = [];
  try {
    for (const locale of ['en', 'ar'] as const)
      for (const theme of ['light', 'dark'] as const)
        for (const width of [390, 1440]) {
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
          page.on('pageerror', (error) => errors.push(error.message));
          const m = getMessages(locale);
          const prefix = `data-${locale}-${theme}-${width}`;
          const shot = async (state: string, fullPage = true) => {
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

          await go(workoutPlan!);
          await shot('workout-lab');
          const workoutPrint = await firstLink('a[href*="/workouts/print"]');
          await go(nutritionPlan!);
          await shot('nutrition-lab');
          const nutritionPrint = await firstLink('a[href*="/nutrition/print"]');

          if (workoutPrint) {
            await go(workoutPrint);
            await page.screenshot({
              path: `${output}/${prefix}-workout-print.png`,
              fullPage: true,
              animations: 'disabled',
            });
          } else notes.push(`${prefix}: no workout print link`);
          if (nutritionPrint) {
            await go(nutritionPrint);
            await page.screenshot({
              path: `${output}/${prefix}-nutrition-print.png`,
              fullPage: true,
              animations: 'disabled',
            });
          } else notes.push(`${prefix}: no nutrition print link`);

          await go(`/exercise-library?workspace=${workspace}`);
          await shot('exercise-library');
          const exercise = await firstLink(
            'a[href^="/exercise-library/"]:not([href*="/new"])',
          );
          if (exercise) {
            await go(exercise);
            await shot('exercise-details');
          }
          await go(`/exercise-library?workspace=${workspace}&tab=templates`);
          await shot('workout-templates');
          const wTemplate = await firstLink('a[href*="&template="]');
          if (wTemplate && !wTemplate.endsWith('=new')) {
            await go(wTemplate);
            await shot('workout-template-lab');
          }
          await go(`/food-library?workspace=${workspace}`);
          await shot('food-library');
          await go(`/food-library?workspace=${workspace}&tab=templates`);
          await shot('nutrition-templates');
          const nTemplate = await firstLink('a[href*="&template="]');
          if (nTemplate && !nTemplate.endsWith('=new')) {
            await go(nTemplate);
            await shot('nutrition-template-lab');
          }
          await go(`/food-library/new?workspace=${workspace}`);
          await shot('food-new');

          if (width === 1440 && locale === 'en') {
            // Keyboard reorder evidence: explicit Move action, then Sortable handle.
            await go(nutritionPlan!);
            const meals = () =>
              page.locator('ol > li h3[id*="-meal-"]').allTextContents();
            const before = await meals();
            const moveDown = page
              .getByRole('button', { name: m['nutritionPlan.moveDown'] })
              .first();
            await moveDown.focus();
            await page.keyboard.press('Enter');
            const afterMove = await meals();
            notes.push(
              `${prefix} nutrition Move action: ${before.join(' | ')} -> ${afterMove.join(' | ')}`,
            );
            expect(afterMove).not.toEqual(before);
            await shot('nutrition-move-action', false);
            const handle = page
              .locator('button[aria-label^="Drag to reorder"]')
              .first();
            await handle.focus();
            await page.keyboard.press('Space');
            await page.waitForTimeout(250);
            await page.keyboard.press('ArrowDown');
            await page.waitForTimeout(400);
            await page.keyboard.press('ArrowDown');
            await page.waitForTimeout(400);
            await page.keyboard.press('Space');
            await page.waitForTimeout(300);
            const afterSort = await meals();
            notes.push(
              `${prefix} nutrition Sortable keyboard: ${afterMove.join(' | ')} -> ${afterSort.join(' | ')}`,
            );
            await shot('nutrition-sortable-keyboard', false);

            await go(workoutPlan!);
            const names = () =>
              page.locator('[data-item-id] h4').allTextContents();
            const wBefore = await names();
            const wHandle = page
              .locator('button[aria-label^="Drag to reorder"]')
              .first();
            await wHandle.focus();
            await page.keyboard.press('Space');
            await page.waitForTimeout(250);
            await page.keyboard.press('ArrowDown');
            await page.waitForTimeout(250);
            await page.keyboard.press('Space');
            await page.waitForTimeout(300);
            const wAfter = await names();
            notes.push(
              `${prefix} workout Sortable keyboard: ${wBefore.slice(0, 3).join(' | ')} -> ${wAfter.slice(0, 3).join(' | ')}`,
            );
            await shot('workout-sortable-keyboard', false);
          }
          await context.close();
        }
  } finally {
    await writeFile(
      `${output}/browser-checks-data${combo ? '-' + combo : ''}.json`,
      JSON.stringify({ browserChecks, notes, errors }, null, 2),
    );
  }
});
