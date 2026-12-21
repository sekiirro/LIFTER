import AxeBuilder from '@axe-core/playwright';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { assertLocalStackTarget } from '../../scripts/local-stack.mjs';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { settleAnimations } from './settle-animations';

const origin = process.env.PLAYWRIGHT_BASE_URL!;
const screenshotDir =
  process.env.LIFTER_SCREENSHOT_DIR ??
  join(process.cwd(), 'test-results', 'lifter-s47-t040-screens');

function isSelectedLocalStack(env: Record<string, string | undefined>) {
  const stack = env.LIFTER_SUPABASE_STACK;
  if (stack !== 'a' && stack !== 'c' && stack !== 's96') return false;
  const apiUrl = env.API_URL || env.SUPABASE_URL;
  const dbUrl = env.DB_URL || env.SUPABASE_DB_URL;
  if (!apiUrl || !dbUrl) return false;
  try {
    assertLocalStackTarget({ stack, apiUrl, dbUrl });
    return true;
  } catch {
    return false;
  }
}

let local = false;
let fixture: Awaited<
  ReturnType<(typeof import('../integration/harness'))['twoWorkspaceFixture']>
>;
let exerciseId: string;
let privateExerciseId: string;
let orderGlobalId: string;
let orderGlobalName: string;
let orderPrivateName: string;
let orderPrefix: string;
const axeResults: Array<{
  violationCount: number;
  violations: Array<{ id: string; impact: string | null; help: string }>;
}> = [];

async function authenticate(
  page: Page,
  locale: 'ar' | 'en',
  theme: 'light' | 'dark',
  actor = fixture.po,
) {
  await page.context().addCookies([
    { name: LOCALE_COOKIE, value: locale, url: origin },
    { name: THEME_COOKIE, value: theme, url: origin },
    {
      name: 'sb-127-auth-token',
      value: `base64-${Buffer.from(
        JSON.stringify((await actor.client.auth.getSession()).data.session),
      ).toString('base64url')}`,
      url: origin,
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);
}

async function assertAxe(page: Page) {
  await settleAnimations(page);
  const result = await new AxeBuilder({ page })
    .withTags([
      'wcag2a',
      'wcag2aa',
      'wcag21a',
      'wcag21aa',
      'wcag22a',
      'wcag22aa',
    ])
    .analyze();
  axeResults.push({
    violationCount: result.violations.length,
    violations: result.violations.map(({ id, impact, help }) => ({
      id,
      impact: impact ?? null,
      help,
    })),
  });
  await writeFile(
    join(screenshotDir, 'axe-results.json'),
    `${JSON.stringify(axeResults, null, 2)}\n`,
    'utf8',
  );
  expect(result.violations).toEqual([]);
}

test.beforeAll(async () => {
  let harness: typeof import('../integration/harness');
  try {
    harness = await import('../integration/harness');
    harness.loadEnv();
  } catch {
    test.skip(true, 'Requires the selected local Supabase stack.');
    return;
  }
  local = isSelectedLocalStack(process.env);
  test.skip(!local, 'Requires the selected local Supabase stack.');
  fixture = await harness.twoWorkspaceFixture();
  const brandDraft = await fixture.woA.client.rpc('branding_draft_save', {
    workspace_id: fixture.wsA.id,
    expected_revision: 0,
    fields: {
      name: { ar: '', en: 'Published Club' },
      bannerAlt: { ar: '', en: '' },
      color: '#2563EB',
      logo: null,
      banner: null,
    },
  });
  if (brandDraft.error) throw new Error(brandDraft.error.message);
  const brandPublish = await fixture.woA.client.rpc('branding_publish', {
    workspace_id: fixture.wsA.id,
    expected_revision: 1,
  });
  if (brandPublish.error) throw new Error(brandPublish.error.message);
  const created = await fixture.po.client.rpc('catalog_create_exercise', {
    p_operation_key: randomUUID(),
    p_request: {
      name_en: 'S47 authoring fixture press',
      name_ar: 'تمرين تأليف',
      primary_muscle_code: 'chest',
      secondary_muscle_codes: ['triceps'],
      equipment_codes: ['barbell'],
      description: 'Authoring fixture description',
      notes: 'Authoring fixture note',
      video_url: 'https://youtu.be/abcdefghijk',
      default_reps: { min: 8, max: 12 },
      default_rest_time: 90,
      default_rir: 2,
    },
  });
  if (created.error) throw new Error(created.error.message);
  exerciseId = created.data.exercise_id as string;

  orderPrefix = `S48 list ${randomUUID().slice(0, 8)}`;
  orderGlobalName = `${orderPrefix} Alpha`;
  orderPrivateName = `${orderPrefix} Bravo`;
  const ordered = await fixture.po.client.rpc('catalog_create_exercise', {
    p_operation_key: randomUUID(),
    p_request: {
      name_en: orderGlobalName,
      primary_muscle_code: 'chest',
      equipment_codes: ['barbell'],
    },
  });
  if (ordered.error) throw new Error(ordered.error.message);
  orderGlobalId = ordered.data.exercise_id as string;
  const workspaceOnly = await fixture.po.client.rpc(
    'catalog_write_workspace_exercise',
    {
      p_workspace_id: fixture.wsA.id,
      p_exercise_id: null,
      p_expected_version: null,
      p_operation_key: randomUUID(),
      p_request: {
        name_en: orderPrivateName,
        primary_muscle_code: 'lats',
        equipment_codes: ['cable'],
        video_url: 'https://youtu.be/abcdefghijk',
      },
    },
  );
  if (workspaceOnly.error) throw new Error(workspaceOnly.error.message);
  privateExerciseId = workspaceOnly.data.exercise_id as string;

  await mkdir(screenshotDir, { recursive: true });
});

test.afterAll(async () => {
  if (local) {
    const { sql } = await import('../integration/harness');
    await sql().end();
  }
});

for (const locale of ['ar', 'en'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    for (const viewport of [
      { name: '390', width: 390, height: 844 },
      { name: '1440', width: 1440, height: 900 },
    ]) {
      test(`${locale} ${theme} ${viewport.name}: library, add, edit and private video detail (T092 FR-024)`, async ({
        page,
      }) => {
        test.skip(!local, 'Requires the selected local Supabase stack.');
        // Library, add, edit and detail with four axe passes exceed the
        // default 30 s test budget on CI runners.
        test.setTimeout(120_000);
        await page.setViewportSize({
          width: viewport.width,
          height: viewport.height,
        });
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await authenticate(page, locale, theme);
        const m = getMessages(locale);

        await page.goto('/exercise-library');
        await expect(page.locator('html')).toHaveAttribute(
          'dir',
          locale === 'ar' ? 'rtl' : 'ltr',
        );
        await expect(
          page.getByRole('heading', {
            level: 1,
            name: m['catalog.exerciseTitle'],
          }),
        ).toBeVisible();
        await assertAxe(page);
        await page.screenshot({
          path: join(
            screenshotDir,
            `${locale}-${theme}-${viewport.name}-library.png`,
          ),
          fullPage: true,
        });

        await page.goto(`/exercise-library?workspace=${fixture.wsA.id}`);
        await page
          .getByRole('searchbox', { name: m['s98.lib.search'] })
          .fill(orderPrefix);
        const globalRow = page.locator(`button[data-id="${orderGlobalId}"]`);
        const privateRow = page.locator(
          `button[data-id="${privateExerciseId}"]`,
        );
        await expect(globalRow).toBeVisible();
        await expect(privateRow).toBeVisible();
        await expect(
          page.locator(`button[data-id="${exerciseId}"]`),
        ).toHaveCount(0);
        const visibleOrder = await page.locator('button[data-id]').evaluateAll(
          (buttons, { prefix, globalName, privateName }) =>
            buttons
              .map((button) => button.textContent?.trim() ?? '')
              .filter((text) => text.includes(prefix))
              .map((text) =>
                text.startsWith(globalName) ? globalName : privateName,
              ),
          {
            prefix: orderPrefix,
            globalName: orderGlobalName,
            privateName: orderPrivateName,
          },
        );
        expect(visibleOrder).toEqual([orderGlobalName, orderPrivateName]);
        await assertAxe(page);
        await page.screenshot({
          path: join(
            screenshotDir,
            `${locale}-${theme}-${viewport.name}-workspace-library.png`,
          ),
          fullPage: true,
        });

        for (const [id, name, muscle] of [
          [orderGlobalId, orderGlobalName, m['catalog.taxonomy.muscle.chest']],
          [
            privateExerciseId,
            orderPrivateName,
            m['catalog.taxonomy.muscle.lats'],
          ],
        ] as const) {
          await page.locator(`button[data-id="${id}"]`).click();
          const inspector =
            viewport.width < 1100
              ? page.getByRole('dialog')
              : page.getByRole('complementary', { name: m['s98.lib.details'] });
          await expect(inspector.getByRole('heading', { name })).toBeVisible();
          await expect(
            inspector.getByText(muscle, { exact: true }).first(),
          ).toBeVisible();
          await expect(page).toHaveURL(new RegExp(`[?&]exercise=${id}(?:&|$)`));
          if (viewport.width < 1100) await page.keyboard.press('Escape');
        }
        for (const [id, name, muscle, suffix] of [
          [
            orderGlobalId,
            orderGlobalName,
            m['catalog.taxonomy.muscle.chest'],
            '',
          ],
          [
            privateExerciseId,
            orderPrivateName,
            m['catalog.taxonomy.muscle.lats'],
            '&scope=workspace',
          ],
        ] as const) {
          await page.goto(
            `/exercise-library/${id}?workspace=${fixture.wsA.id}${suffix}`,
          );
          await expect(page.getByRole('heading', { name })).toBeVisible();
          const detail = page
            .getByTestId('exercise-detail')
            .filter({ visible: true })
            .first();
          await expect(detail).toBeVisible();
          await expect(
            detail.getByText(muscle, { exact: true }).first(),
          ).toBeVisible();
        }

        await page.goto('/exercise-library/new');
        const editor = page.getByTestId('exercise-form');
        // Wait out any streamed duplicate: exactly one editor must remain.
        await expect(editor).toHaveCount(1);
        await expect(editor).toBeVisible();
        await expect(
          editor.getByLabel(m['catalog.editorNameEn']),
        ).toBeVisible();
        await expect(
          editor.getByLabel(m['catalog.editorEquipment']),
        ).toBeVisible();
        await expect(
          editor.getByLabel(m['catalog.editorDescription']),
        ).toBeVisible();
        await expect(editor.getByLabel(m['catalog.editorNotes'])).toBeVisible();
        await expect(editor.getByLabel(m['catalog.editorVideo'])).toBeVisible();
        await expect(editor.getByLabel(m['catalog.editorRest'])).toBeVisible();
        await assertAxe(page);
        await page.screenshot({
          path: join(
            screenshotDir,
            `${locale}-${theme}-${viewport.name}-new.png`,
          ),
          fullPage: true,
        });

        await page.goto(`/exercise-library/${exerciseId}/edit`);
        const editMain = page.getByRole('main').filter({
          has: page.getByRole('heading', {
            name: m['catalog.editAsNewVersion'],
          }),
        });
        // Next's streamed replacement can temporarily retain a second editor.
        await expect(page.getByTestId('exercise-editor')).toHaveCount(1);
        await expect(editMain).toBeVisible();
        const editEditor = editMain.getByTestId('exercise-editor');
        await expect(editEditor).toBeVisible();
        await expect(
          editEditor.getByLabel(m['catalog.editorDescription']),
        ).toBeVisible();
        await expect(
          editEditor.getByLabel(m['catalog.editorVideo']),
        ).toBeVisible();
        await assertAxe(page);
        await page.screenshot({
          path: join(
            screenshotDir,
            `${locale}-${theme}-${viewport.name}-edit.png`,
          ),
          fullPage: true,
        });

        await page.goto(
          `/exercise-library/${exerciseId}?workspace=${fixture.wsA.id}`,
        );
        const override = page
          .getByTestId('exercise-override-editor')
          .filter({ visible: true })
          .first();
        await expect(override).toBeVisible();
        await expect(
          override.getByLabel(m['catalog.editorDescription']),
        ).toBeVisible();
        await expect(
          override.getByText(m['catalog.overrideInherited']).first(),
        ).toBeVisible();
        // Text inputs are disabled until the override panel hydrates.
        await expect(
          override.getByLabel(m['catalog.editorNameEn']),
        ).toBeEnabled();
        await assertAxe(page);
        await page.screenshot({
          path: join(
            screenshotDir,
            `${locale}-${theme}-${viewport.name}-override.png`,
          ),
          fullPage: true,
        });

        await authenticate(page, locale, theme, fixture.trainerA);
        await page.goto(
          `/exercise-library/${privateExerciseId}?workspace=${fixture.wsA.id}&scope=workspace`,
        );
        await expect(page.getByTestId('exercise-detail')).toBeVisible();
        await assertAxe(page);
        await expect(
          page.locator(`[data-staff-brand-workspace="${fixture.wsA.id}"]`),
        ).toBeVisible();
        const privateVideo = page.getByRole('link', {
          name: m['catalog.detailOpenVideo'],
        });
        await expect(privateVideo).toHaveAttribute(
          'href',
          'https://youtu.be/abcdefghijk',
        );
        // Keep tabbing until keyboard focus reaches the link; record where
        // focus went so a miss on CI names the element that held it.
        const focusTrail: string[] = [];
        let reached = false;
        for (let press = 0; press < 200 && !reached; press += 1) {
          await page.keyboard.press('Tab');
          reached = await privateVideo.evaluate(
            (element) => element === document.activeElement,
          );
          if (!reached)
            focusTrail.push(
              await page.evaluate(() => {
                const active = document.activeElement;
                if (!active) return 'none';
                const label =
                  active.getAttribute('aria-label') ??
                  active.textContent?.trim().slice(0, 30) ??
                  '';
                return `${active.tagName.toLowerCase()}[${label}]`;
              }),
            );
        }
        expect(reached, `focus trail: ${focusTrail.join(' > ')}`).toBe(true);
        await expect(privateVideo).toBeFocused();
        await expect(privateVideo).toHaveCSS('outline-style', 'solid');
        await assertAxe(page);
        await page.screenshot({
          path: join(
            screenshotDir,
            `${locale}-${theme}-${viewport.name}-private-video-detail.png`,
          ),
          fullPage: true,
        });
      });
    }
  }
}

test('creates an English-only Global exercise end to end', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await authenticate(page, 'en', 'light');
  const m = getMessages('en');
  const name = `S47 English only press ${randomUUID()}`;

  await page.goto('/exercise-library/new');
  const editor = page.getByTestId('exercise-form');
  await editor.getByLabel(m['catalog.editorNameEn']).fill(name);
  expect(await editor.getByLabel(m['catalog.editorNameAr']).inputValue()).toBe(
    '',
  );
  await page
    .getByRole('combobox', { name: m['catalog.editorPrimaryMuscle'] })
    .click();
  await page
    .getByRole('option', {
      name: m['catalog.taxonomy.muscle.chest'],
      exact: true,
    })
    .click();
  await page
    .getByRole('combobox', { name: m['catalog.editorEquipment'] })
    .click();
  await page
    .getByRole('option', {
      name: m['catalog.taxonomy.equipment.barbell'],
      exact: true,
    })
    .click();
  await editor.getByLabel(m['catalog.editorRepsFixedValue']).fill('8');
  await editor.getByRole('button', { name: m['catalog.editorSave'] }).click();

  await expect(page).toHaveURL(/\/exercise-library/);
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: m['catalog.exerciseTitle'],
    }),
  ).toBeVisible();

  const { sql } = await import('../integration/harness');
  const rows = (await sql()`
    select v.exercise_id::text as exercise_id,
      v.payload ->> 'name_en' as name_en,
      v.payload -> 'name_ar' as name_ar
    from public.exercise_versions v
    where v.payload ->> 'name_en' = ${name}
  `) as { exercise_id: string; name_en: string; name_ar: unknown }[];
  expect(rows).toHaveLength(1);
  expect(rows[0]?.name_en).toBe(name);
  expect(rows[0]?.name_ar ?? null).toBeNull();

  await page.goto(`/exercise-library/${rows[0]!.exercise_id}`);
  await expect(page.getByTestId('exercise-detail')).toContainText(name);
  await assertAxe(page);
  await page.screenshot({
    path: join(screenshotDir, 'en-light-1440-english-only-created.png'),
    fullPage: true,
  });
});

test('customizes a Global exercise locally and resets one field to Global', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await authenticate(page, 'en', 'light');
  const m = getMessages('en');
  const localDescription = `Local description ${randomUUID()}`;

  await page.goto(
    `/exercise-library/${exerciseId}?workspace=${fixture.wsA.id}`,
  );
  const override = page.getByTestId('exercise-override-editor');
  await expect(override).toBeVisible();
  const description = override.getByLabel(m['catalog.editorDescription']);
  const descriptionReset = override.getByRole('button', {
    name: `${m['catalog.overrideReset']}: ${m['catalog.editorDescription']}`,
  });
  await expect(descriptionReset).toHaveCount(0);

  await description.fill(localDescription);
  await expect(description).toHaveValue(localDescription);
  await override
    .getByRole('button', { name: m['catalog.editorSaveWorkspace'] })
    .click();
  await expect(descriptionReset).toBeVisible();
  await expect(
    override.getByText(m['catalog.overrideCustomized']).first(),
  ).toBeVisible();
  await assertAxe(page);
  await page.screenshot({
    path: join(screenshotDir, 'en-light-1440-override-customized.png'),
    fullPage: true,
  });

  const { sql } = await import('../integration/harness');
  const saved = await sql()`
    select v.payload ->> 'description' as description
    from public.exercise_override_versions v
    where v.workspace_id = ${fixture.wsA.id}
      and v.exercise_id = ${exerciseId}
      and v.version = (
        select current_version from public.exercise_overrides
        where workspace_id = ${fixture.wsA.id} and exercise_id = ${exerciseId}
      )
  `;
  expect(saved[0]?.description).toBe(localDescription);

  await descriptionReset.click();
  await expect(descriptionReset).toHaveCount(0);
  const reset = await sql()`
    select v.payload -> 'description' as description
    from public.exercise_override_versions v
    where v.workspace_id = ${fixture.wsA.id}
      and v.exercise_id = ${exerciseId}
      and v.version = (
        select current_version from public.exercise_overrides
        where workspace_id = ${fixture.wsA.id} and exercise_id = ${exerciseId}
      )
  `;
  expect(reset[0]?.description ?? null).toBeNull();
  await assertAxe(page);
  await page.screenshot({
    path: join(screenshotDir, 'en-light-1440-override-reset.png'),
    fullPage: true,
  });
});
