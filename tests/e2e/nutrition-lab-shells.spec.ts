import { createServerClient } from '@supabase/ssr';
import {
  expect as strict,
  test,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import { randomUUID } from 'node:crypto';
import type { ClientNotesFixture } from '../integration/client-notes-fixture';
import { blankNutritionDocument } from '../../lib/plans/nutrition/blank';
import { omitApiKeyBearer } from '../../lib/supabase/api-key-fetch';

/* Nutrition Lab stands inside three different shells. Each has bars of its own, and each was once over the lab on a
   phone, in focus mode, or after browser Back, where no test in a trainer's shell could see it. */
const ROLES = ['platform owner', 'workspace owner', 'trainer'] as const;
type Role = (typeof ROLES)[number];

/* Three shells and three browsers, also on a computer that has other work. */
const expect = strict.configure({ timeout: 20_000 });
test.skip(
  !process.env.LIFTER_SUPABASE_STACK,
  'Requires a disposable local Supabase fixture stack.',
);
test.describe.configure({ timeout: 90_000 });
test.use({ actionTimeout: 20_000 });

let fixture: ClientNotesFixture;
let planId: string;
test.beforeAll(async () => {
  const { clientNotesFixture } =
    await import('../integration/client-notes-fixture');
  const { seedSubmittedIntake } =
    await import('../integration/f17-plan-publish-fixture');
  fixture = await clientNotesFixture();
  await fixture.db.begin((tx) =>
    seedSubmittedIntake(
      tx,
      fixture.workspaceId,
      fixture.clientId,
      {},
      {
        'Food allergy': 'Peanuts',
        'Foods they like': 'Rice and eggs',
        'A usual day': 'Work until five, then training',
      },
    ),
  );
  /* Approval has its own tests; here the client only has to be one. */
  await fixture.db.begin(async (tx) => {
    await tx`alter table public.clients disable trigger user`;
    await tx`update public.clients set approval_state='approved' where id=${fixture.clientId}`;
    await tx`alter table public.clients enable trigger user`;
  });
  const made = await fixture.context.trainerA.client.rpc('create_plan_draft', {
    p_workspace_id: fixture.workspaceId,
    p_client_id: fixture.clientId,
    p_plan_kind: 'nutrition',
    p_content: {
      ...blankNutritionDocument(randomUUID()),
      title: { ar: 'خطة', en: 'Shell plan' },
      meals: [
        {
          id: randomUUID(),
          name: { ar: 'فطار', en: 'Breakfast' },
          note: null,
          recipeUrl: null,
          items: [],
        },
      ],
    },
    p_operation_key: randomUUID(),
  });
  if (made.error) throw new Error(made.error.message);
  planId = made.data as string;
});
test.afterAll(async () => fixture?.close());

async function open(
  { page, context }: { page: Page; context: BrowserContext },
  role: Role,
  baseURL: string,
) {
  const { loadEnv } = await import('../integration/harness');
  const env = loadEnv();
  const { po, woA, trainerA } = fixture.context;
  const { client } = {
    'platform owner': po,
    'workspace owner': woA,
    trainer: trainerA,
  }[role];
  const session = (await client.auth.getSession()).data.session;
  if (!session) throw new Error(`Missing ${role} session.`);
  const cookies: { name: string; value: string; url: string }[] = [];
  const cookieClient = createServerClient(env.apiUrl, env.anonKey, {
    global: { fetch: omitApiKeyBearer(env.anonKey) },
    cookies: {
      getAll: () => [],
      setAll: (values) => {
        for (const { name, value } of values)
          cookies.push({ name, value, url: baseURL });
      },
    },
  });
  expect((await cookieClient.auth.setSession(session)).error).toBeNull();
  await context.addCookies([
    ...cookies,
    { name: 'lifter_locale', value: 'en', url: baseURL },
  ]);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(
    `/clients/${fixture.clientId}?tab=nutrition&workspace=${fixture.workspaceId}`,
  );
  await expect(
    page.locator('[data-testid=nutrition-lab]:not([data-waiting])'),
  ).toBeVisible();
}
/** Every tenth of the screen belongs to the lab: whatever is pressed there, the lab gets it. */
const strangers = (page: Page) =>
  page.evaluate(() => {
    const found = new Set<string>();
    for (let x = 1; x < 20; x += 2)
      for (let y = 1; y < 20; y += 2) {
        const node = document.elementFromPoint(
          (innerWidth * x) / 20,
          (innerHeight * y) / 20,
        );
        if (node && !node.closest('[data-testid=nutrition-lab]'))
          found.add(node.outerHTML.slice(0, 80));
      }
    return [...found];
  });

for (const role of ROLES) {
  test(`${role}: on a phone the lab has the whole screen`, async ({
    page,
    context,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open({ page, context }, role, baseURL!);
    await expect.poll(() => strangers(page)).toEqual([]);
    await page.getByRole('button', { name: 'Tools' }).click();
    await expect(
      page.getByRole('dialog').getByRole('button', { name: 'Calculator' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    /* While foods are added, the keyboard cannot reach what is behind. */
    await page
      .getByRole('combobox')
      .or(page.locator('.nxp-line input'))
      .first()
      .click();
    expect(
      await page
        .locator('.nxp-behind')
        .evaluate((node) => node.hasAttribute('inert')),
    ).toBe(true);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /^Back to/ }).click();
    await expect(page.locator('.nx-phone')).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveAttribute('data-nx-phone');
  });

  test(`${role}: focus mode covers the shell and gives it back`, async ({
    page,
    context,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 1920, height: 951 });
    await open({ page, context }, role, baseURL!);
    expect(await strangers(page)).not.toEqual([]);
    await page.getByRole('button', { name: 'Focus mode' }).click();
    await expect.poll(() => strangers(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect.poll(() => strangers(page)).not.toEqual([]);
  });

  test(`${role}: the answers can be searched and left`, async ({
    page,
    context,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 1920, height: 951 });
    await open({ page, context }, role, baseURL!);
    await page.getByRole('button', { name: /^Form answers/ }).click();
    await expect(page.getByText('Peanuts')).toBeVisible();
    await page.getByRole('button', { name: 'Search the answers' }).click();
    /* Letters stay in the field, also g then h, which is a way home in every shell. */
    await page.keyboard.type('eggs gh', { delay: 40 });
    const field = page.getByRole('textbox', { name: 'Search the answers' });
    await expect(field).toHaveValue('eggs gh');
    await field.fill('eggs');
    await expect(page.getByText('Peanuts')).toBeHidden();
    await expect(page.locator('.nx-reader mark').first()).toHaveText(/eggs/i);
    await page.keyboard.press('Escape');
    await expect(page.getByText('Peanuts')).toBeVisible();
    await page.getByRole('button', { name: 'Back to the client' }).click();
    await expect(page.locator('.nx-reader-in')).toHaveCount(0);
  });

  test(`${role}: an edit is saved on the way out and still there after Back`, async ({
    page,
    context,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 1920, height: 951 });
    await open({ page, context }, role, baseURL!);
    const name = page.getByRole('textbox', { name: 'Plan name' });
    const title = `Named by the ${role}`;
    await name.fill(title);
    await name.press('Enter');
    /* At once, before it is saved. No shell may ask whether to leave without saving. */
    await page.getByRole('link', { name: 'Overview' }).first().click();
    await expect(page.getByTestId('nutrition-lab')).toHaveCount(0);
    await expect(page.getByText('Leave without saving?')).toHaveCount(0);
    await expect
      .poll(
        async () =>
          (
            await fixture.db`select content -> 'title' ->> 'en' as title from public.plan_drafts where plan_id=${planId}`
          )[0]!.title,
      )
      .toBe(title);
    await page.goBack();
    await expect(name).toHaveValue(title);
    await expect(page.locator('[data-nav-guard]')).toHaveCount(0);
    await expect.poll(() => name.isVisible()).toBe(true);
  });
}
