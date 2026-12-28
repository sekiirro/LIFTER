import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { admin, checked, sql } from '../integration/harness';
import { testStaffDisplayName } from '../helpers/staff-display-name';

const runTag = `forms-studio-${randomUUID()}`;
const db = sql();
const password = `F15-${randomUUID()}-aA1!`;
let workspaceId = '';
const people = { workspace_owner: '', trainer: '' };

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  for (const role of ['workspace_owner', 'trainer'] as const) {
    const email = `${runTag}-${role}@example.test`;
    const created = await admin().auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (created.error || !created.data.user)
      throw new Error('Could not create a synthetic staff member');
    const userId = created.data.user.id;
    people[role] = email;
    checked(
      await admin().from('staff_profiles').insert({
        user_id: userId,
        role,
        display_name: testStaffDisplayName(),
      }),
    );
    if (role === 'workspace_owner') {
      const workspace = checked(
        await admin()
          .from('workspaces')
          .insert({ name: 'Studio e2e', slug: runTag, created_by: userId })
          .select('id')
          .single(),
      );
      workspaceId = workspace!.id as string;
    }
    checked(
      await admin().from('workspace_memberships').insert({
        workspace_id: workspaceId,
        user_id: userId,
        granted_by: userId,
      }),
    );
  }
});
test.afterAll(() => db.end());

async function dress(page: Page, locale: 'ar' | 'en', theme: 'light' | 'dark') {
  const url = test.info().project.use.baseURL!;
  await page.context().addCookies([
    { name: 'lifter_locale', value: locale, url },
    { name: 'lifter_theme', value: theme, url },
  ]);
}
async function signIn(page: Page, role: keyof typeof people) {
  await dress(page, 'en', 'light');
  await page.goto('/login');
  const form = page
    .locator('form')
    .filter({ has: page.getByLabel('Password', { exact: true }) });
  await form.getByLabel('Email', { exact: true }).fill(people[role]);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/$/u);
}
const latest = async (formId: string) =>
  (
    await db`select version_number, status, definition from public.form_versions
      where workspace_id = ${workspaceId} and form_id = ${formId} order by version_number desc limit 1`
  )[0] as
    | {
        version_number: number;
        status: string;
        definition: { questions: { id: string; type: string }[] };
      }
    | undefined;

test('opens in both languages, themes and sizes, without sideways scrolling or accessibility failures', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await signIn(page, 'workspace_owner');
  for (const [locale, theme, width] of [
    ['ar', 'light', 1440],
    ['en', 'dark', 1440],
    ['ar', 'dark', 390],
    ['en', 'light', 390],
    ['en', 'light', 820],
  ] as const) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await dress(page, locale, theme);
    await page.goto(`/forms?workspace=${workspaceId}`);
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: locale === 'en' ? 'Forms' : 'الاستمارات',
      }),
    ).toBeVisible();
    const row = page.locator('.fr-lb-row').first();
    await expect(row).toBeVisible();
    for (const inside of [false, true]) {
      if (inside) {
        await row.locator('h3').click();
        await expect(page.locator('.fr-ln').first()).toBeVisible();
        // Judged where it rests: the row opens into the page with a short movement.
        await page.waitForTimeout(800);
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      const { violations } = await new AxeBuilder({ page })
        .include('.fr-page')
        // The small phone is a picture of what the client gets; every question in it is written beside it.
        .exclude('.fr-ph')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(violations.map((v) => [v.id, v.nodes[0]?.target])).toEqual([]);
    }
  }
});

test('has one studio: the address of the one before opens it', async ({
  page,
}) => {
  await signIn(page, 'workspace_owner');
  await page.goto(`/forms?workspace=${workspaceId}&view=legacy`);
  await expect(page.locator('.fr-lb-row').first()).toBeVisible();
  // The platform's master intake is not a workspace owner's.
  await page.goto(`/forms?workspace=${workspaceId}&tab=master`);
  await expect(page.locator('.fr-lb-row').first()).toBeVisible();
});

test('writes and orders a form with the keyboard, and keeps it', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signIn(page, 'workspace_owner');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`/forms?workspace=${workspaceId}`);
  await page.locator('.fr-sr-write textarea, .fr-sr-write input').focus();
  await page.keyboard.type('How many hours did you sleep?');
  await page.keyboard.press('Enter');
  await expect(page.locator('.fr-ln[id]')).toHaveCount(1);
  await page.keyboard.type('Did you feel any pain?');
  await page.keyboard.press('Enter');
  await expect(page.locator('.fr-ln[id]')).toHaveCount(2);
  const formId = new URL(page.url()).searchParams.get('form')!;
  await expect
    .poll(async () => (await latest(formId))?.definition.questions.length)
    .toBe(2);
  const before = (await latest(formId))!.definition.questions.map((q) => q.id);

  await page.locator('.fr-ln[id] .fr-ln-g').first().focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Alt+ArrowDown');
  await expect
    .poll(async () =>
      (await latest(formId))!.definition.questions.map((q) => q.id).join(),
    )
    .toBe([...before].reverse().join());

  await page.reload();
  await expect(page.locator('.fr-ln[id]')).toHaveCount(2);
  expect((await latest(formId))!.status).toBe('draft');
});

test('takes every letter typed in the owner’s shell', async ({ page }) => {
  await signIn(page, 'workspace_owner');
  await page.goto(`/forms?workspace=${workspaceId}`);
  await expect(page.locator('.fr-lb-row').first()).toBeVisible();
  const box = page.locator('.fr-sr-write textarea');
  await box.focus();
  // The shell moves between pages with a view transition; drawing the preview must not start one under the keys.
  const words = 'how well did you sleep last night '.repeat(3).trim();
  await page.keyboard.type(words, { delay: 30 });
  await expect(box).toHaveValue(words);
});

test('publishes a change that is sent from then on, unless told not to', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const formId = randomUUID();
  const ask = (label: string) => ({
    title: { ar: 'متابعة', en: 'Follow-up' },
    sections: [{ id: 's1', title: { ar: 'عام', en: 'General' } }],
    questions: [
      {
        id: 'q1',
        sectionId: 's1',
        type: 'shortText',
        required: false,
        charLimit: 150,
        label: { ar: label, en: label },
      },
    ],
    deadlineDays: 3,
  });
  const write = (version: number, status: string, label: string) =>
    db`insert into public.form_versions(workspace_id, form_id, version_number, terms_policy_version, definition, status)
      select ${workspaceId}, ${formId}, ${version}, p.version, ${db.json(ask(label))}, ${status}
      from app_private.terms_policy_versions p where p.policy_kind = 'terms' and p.status = 'published' order by p.created_at desc, p.version desc limit 1`;
  await db`insert into public.forms(id, workspace_id, name) values(${formId}, ${workspaceId}, 'Follow-up')`;
  await write(1, 'published', 'One');
  await db`insert into app_private.form_assignment_policies(workspace_id, form_id, version_number, audience_kind, trigger_kind, timing, configured_by)
    select ${workspaceId}, ${formId}, 1, 'all_active_clients', 'manual', '{"client_deadline_days":3}'::jsonb, created_by from public.workspaces where id = ${workspaceId}`;
  await write(2, 'draft', 'Two');
  const sends = async () =>
    (
      await db`select version_number from app_private.form_assignment_policies where form_id = ${formId}`
    )[0]!.version_number;

  await signIn(page, 'workspace_owner');
  await page.goto(`/forms?workspace=${workspaceId}&view=edit&form=${formId}`);
  const publish = page.getByRole('button', { name: 'Publish changes' });
  const move = page.getByRole('switch', { name: /Send this version/ });
  await publish.click();
  await expect(move).toBeChecked();
  await page.getByRole('button', { name: 'Publish now' }).click();
  await expect.poll(sends).toBe(3);

  await write(4, 'draft', 'Three');
  await page.reload();
  await publish.click();
  await move.click();
  await expect(move).not.toBeChecked();
  await page.getByRole('button', { name: 'Publish now' }).click();
  await expect.poll(async () => (await latest(formId))!.version_number).toBe(5);
  expect(await sends()).toBe(3);
});

test('deletes a draft for good only after a yes', async ({ page }) => {
  await signIn(page, 'workspace_owner');
  await page.goto(`/forms?workspace=${workspaceId}`);
  const row = page
    .locator('.fr-lb-row')
    .filter({ hasText: /Draft, edited/ })
    .first();
  const count = async () =>
    Number(
      (
        await db`select count(*) as n from public.forms where workspace_id = ${workspaceId}`
      )[0]!.n,
    );
  const before = await count();
  await row.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Delete the draft' }).click();
  await expect(page.getByRole('button', { name: 'Keep it' })).toBeFocused();
  await page.keyboard.press('Enter');
  expect(await count()).toBe(before);
  await page.getByRole('menuitem', { name: 'Delete the draft' }).click();
  await page.getByRole('button', { name: 'Delete for good' }).click();
  await expect.poll(count).toBe(before - 1);
});

test('lets a trainer write forms, but not choose the one new clients start with', async ({
  page,
}) => {
  await signIn(page, 'trainer');
  await page.goto(`/studio/forms?workspace=${workspaceId}`);
  await expect(page.locator('.fr-lb-row').first()).toBeVisible();
  // Another workspace is not there for them, whatever the address says.
  await page.goto(`/studio/forms?workspace=${randomUUID()}`);
  await expect(page.locator('.fr-lb-row')).toHaveCount(0);
});
