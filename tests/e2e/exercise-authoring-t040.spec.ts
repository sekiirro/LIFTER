import AxeBuilder from '@axe-core/playwright';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { assertLocalStackTarget } from '../../scripts/local-stack.mjs';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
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
let privateName: string;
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
  const { publishDraft } = await import('../integration/publish-draft');
  const brandPublish = await publishDraft(fixture.woA.client, fixture.wsA.id);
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

  privateName = `Workspace only ${randomUUID().slice(0, 8)}`;
  const workspaceOnly = await fixture.po.client.rpc(
    'catalog_write_workspace_exercise',
    {
      p_workspace_id: fixture.wsA.id,
      p_exercise_id: null,
      p_expected_version: null,
      p_operation_key: randomUUID(),
      p_request: {
        name_en: privateName,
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

const versionOf = async (field: string, id = exerciseId) => {
  const { sql } = await import('../integration/harness');
  const rows = (await sql()`
    select v.payload -> ${field} as value
    from public.exercises e
    join public.exercise_versions v
      on v.exercise_id = e.id and v.version = e.current_version
    where e.id = ${id}
  `) as { value: unknown }[];
  return rows[0]?.value ?? null;
};

/** Types a number the way a person does: open the field, write, Enter. */
async function setNumber(page: Page, field: string, value: string) {
  const at = page.locator(`.xlb-number[data-field=${field}]`);
  const blank = at.locator('.xlb-blank');
  if (await blank.count()) await blank.click();
  else await at.locator('input').click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type(value);
  await page.keyboard.press('Enter');
}

for (const locale of ['ar', 'en'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    for (const viewport of [
      { name: '390', width: 390, height: 844 },
      { name: '1440', width: 1440, height: 900 },
    ]) {
      test(`${locale} ${theme} ${viewport.name}: library, old links, and private video detail (T092 FR-024)`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await authenticate(page, locale, theme);

        await page.goto('/exercise-library');
        await expect(page.locator('.xlb-index')).toBeVisible();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        ).toBe(true);
        await assertAxe(page);

        // The old form's address opens the library's own way of adding.
        await page.goto('/exercise-library/new');
        await expect(page).toHaveURL(/\/exercise-library\?show=new$/);
        await expect(page.locator('.xlb-make')).toBeVisible();

        // The old edit address opens the record.
        await page.goto(`/exercise-library/${exerciseId}/edit`);
        await expect(page).toHaveURL(
          new RegExp(`/exercise-library\\?exercise=${exerciseId}$`),
        );
        await expect(page.locator('.xlb-record')).toContainText(
          'Authoring fixture note',
        );
        await assertAxe(page);

        // A workspace's own exercise, with its video, only inside that workspace.
        await page.goto(
          `/exercise-library/${privateExerciseId}?workspace=${fixture.wsA.id}&scope=workspace`,
        );
        await expect(page.locator('.xlb-record')).toContainText(privateName);
        await expect(page.locator('.xlb-record')).toContainText('YouTube');
        await page.screenshot({
          path: join(
            screenshotDir,
            `${locale}-${theme}-${viewport.name}-private.png`,
          ),
          fullPage: true,
        });
      });
    }
  }
}

test('creates a Global exercise end to end', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await authenticate(page, 'en', 'light');
  const name = `Kneeling Cable Lateral Raise ${randomUUID().slice(0, 8)}`;

  await page.goto('/exercise-library?show=new');
  await expect(page.locator('.xlb-make')).toBeVisible();
  await page.keyboard.type(name);
  const make = page.locator('.xlb-make');
  const add = make.locator('.xlb-go');
  const record = page.locator('.xlb-record');
  await add.click();
  // A library without exercises like it asks for the muscle. One that has the same movement asks whether it is another one.
  const muscle = make.getByRole('button', { name: 'Side delts', exact: true });
  const different = make.getByRole('button', {
    name: 'It is different',
    exact: true,
  });
  for (let asked = 0; asked < 2; asked += 1) {
    await expect(record.or(muscle).or(different).first()).toBeVisible();
    if (await record.isVisible()) break;
    await ((await different.isVisible()) ? different : muscle).click();
    if (await add.isEnabled()) await add.click();
  }
  await expect(page.locator('.xlb-record')).toBeVisible();
  const id = new URL(page.url()).searchParams.get('exercise')!;
  expect(await versionOf('name_en', id)).toBe(name);
  await page.reload();
  await expect(page.locator('.xlb-record-name')).toContainText(name);
  await assertAxe(page);
});

test('a workspace value stays in the workspace, and a shared value reaches everyone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await authenticate(page, 'en', 'light');

  await page.goto(
    `/exercise-library?exercise=${exerciseId}&workspace=${fixture.wsA.id}`,
  );
  await setNumber(page, 'rest', '45');
  await page.locator('[data-xlb-save]').click();
  await expect(page.locator('.xlb-dock-say')).toContainText('Saved for');
  expect(await versionOf('default_rest_time')).toBe(90);

  await page.goto(`/exercise-library?exercise=${exerciseId}`);
  await setNumber(page, 'rest', '120');
  await page.locator('[data-xlb-save]').click();
  await expect(page.locator('.xlb-dock-say')).toContainText('Saved for');
  expect(await versionOf('default_rest_time')).toBe(120);

  await page.goto(
    `/exercise-library?exercise=${exerciseId}&workspace=${fixture.wsA.id}`,
  );
  await expect(page.locator('.xlb-number[data-field=rest] input')).toHaveValue(
    '45 s',
  );
});

test('another workspace is not found, and its exercise is not shown', async ({
  page,
}) => {
  await authenticate(page, 'en', 'light', fixture.trainerB);
  for (const at of [
    `/exercise-library?workspace=${fixture.wsA.id}`,
    `/exercise-library/${privateExerciseId}?workspace=${fixture.wsA.id}&scope=workspace`,
  ]) {
    await page.goto(at);
    await expect(page.locator('.xlb')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(privateName);
  }
});
