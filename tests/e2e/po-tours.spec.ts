import { createServerClient } from '@supabase/ssr';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import type { StoredTour } from '../../lib/platform-owner/releases';
import {
  putRelease,
  update,
  type Update,
} from '../integration/support/releases';

/*
 * Product Tours from the owner's first press to a person taking the tour, on the real database: what is written here
 * is what comes back after a reload, on another device, and in the app of the people it is for. Nobody else gets it.
 */
const origin = new URL(process.env.PLAYWRIGHT_BASE_URL!).origin;
const local = Boolean(process.env.DB_URL || process.env.SUPABASE_DB_URL);

test.describe('product tours, kept for real', () => {
  test.skip(!local, 'Requires the disposable local Supabase stack.');
  test.setTimeout(150_000);
  type Harness = typeof import('../integration/harness');
  let harness: Harness;
  let fx: Awaited<ReturnType<Harness['twoWorkspaceFixture']>>;
  const releases: string[] = [];
  const tours: string[] = [];

  test.beforeAll(async () => {
    harness = await import('../integration/harness');
    fx = await harness.twoWorkspaceFixture();
  });
  test.afterAll(async () => {
    // A published release would open for every trainer in later runs on this database.
    const db = harness.sql();
    try {
      await db`delete from public.po_releases where id = any(${releases}::uuid[])`;
      await db`delete from public.po_tours where id = any(${tours}::uuid[])`;
    } finally {
      await db.end();
    }
  });

  async function as(
    browser: Browser,
    who: { client: typeof fx.po.client },
    locale: 'en' | 'ar' = 'en',
  ): Promise<{ context: BrowserContext; page: Page }> {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    // Sessions rotate, so every window signs in with a copy of its own.
    const { data } = await who.client.auth.refreshSession();
    const env = harness.loadEnv();
    const cookies: { name: string; value: string }[] = [];
    const server = createServerClient(env.apiUrl, env.anonKey, {
      cookies: {
        getAll: () => [],
        setAll: (values) => void cookies.push(...values),
      },
    });
    const signed = await server.auth.setSession({
      access_token: data.session!.access_token,
      refresh_token: data.session!.refresh_token,
    });
    expect(signed.error).toBeNull();
    await context.addCookies([
      ...cookies.map(({ name, value }) => ({ name, value, url: origin })),
      { name: LOCALE_COOKIE, value: locale, url: origin },
      { name: THEME_COOKIE, value: 'light', url: origin },
    ]);
    const page = await context.newPage();
    return { context, page };
  }

  const stored = async (id: string) => {
    const { data, error } = await fx.po.client.rpc('po_read_tour', {
      p_id: id,
    });
    expect(error).toBeNull();
    return data as { status: string; tour?: StoredTour; live?: boolean };
  };
  const title = (page: Page) => page.locator('.tg-card-title');
  const idIn = (page: Page) => new URL(page.url()).searchParams.get('tour')!;
  /** Two windows on one address. The live page inside the studio loads by itself, so its own parts are waited for. */
  const open = async (page: Page, id: string) => {
    await page.goto(`/studio/tours?tour=${id}`);
    await expect(page.locator('.tg-stage[data-ready]')).toBeVisible();
    await expect(title(page)).toBeVisible();
  };

  async function put(name: string, words: string, portal = 'trainer') {
    const id = crypto.randomUUID();
    tours.push(id);
    const { data } = await fx.po.client.rpc('po_save_tour', {
      p_tour: {
        id,
        name,
        portal,
        steps: [
          {
            id: 's1',
            path: '/',
            anchor: 'tp-today-queue',
            title: { en: words, ar: 'ابدأ من هنا' },
            body: { en: '', ar: '' },
            placement: 'auto',
            spotlight: true,
            waitForClick: false,
            optional: false,
          },
        ],
      },
      p_revision: 0,
    });
    expect(data).toMatchObject({ status: 'ok' });
    return id;
  }
  async function publish(
    tourId: string,
    targets: { portal: string; workspaceId: string | null }[],
    status: 'published' | 'archived' = 'published',
    id: string = crypto.randomUUID(),
  ) {
    if (!releases.includes(id)) releases.push(id);
    const words = {
      ...update(targets, { tourIds: [tourId], dismissal: 'until_finished' }),
      id,
      version: `e2e-${id.slice(0, 8)}`,
      title: { en: 'A synthetic release', ar: 'تحديث تجريبي' },
      screens: [
        {
          id: 'one',
          blocks: [
            {
              id: 'h',
              type: 'heading',
              text: { en: 'Something new', ar: 'حاجة جديدة' },
            },
            {
              id: 'b',
              type: 'buttons',
              primary: {
                label: { en: 'Show me around', ar: 'لفّ معايا' },
                action: { kind: 'tour', tourId },
              },
              secondary: null,
            },
          ],
        },
      ],
    };
    const db = harness.sql();
    try {
      await putRelease(
        fx.po.client,
        db,
        words as unknown as Update,
        targets,
        status,
      );
    } finally {
      await db.end();
    }
    return id;
  }

  test('a tour made here is there after a reload, on another device, and until it is deleted', async ({
    browser,
  }) => {
    const { context, page } = await as(browser, fx.po);
    await page.goto('/studio/tours?new=1&at=trainer:/');
    const light = page.locator('.tg-dusk-light');
    await expect(light.locator('img')).toBeVisible();
    await page.waitForTimeout(900);
    // Point at a part of the page: the tour begins with it.
    const at = (await light.boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2, {
      steps: 4,
    });
    await page.waitForTimeout(400);
    await page.mouse.down();
    await page.mouse.up();
    await expect(title(page)).toBeFocused();
    await page.keyboard.type('Start your day here');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Late work comes first.');
    await expect(page).toHaveURL(/tour=/);
    const id = idIn(page);
    tours.push(id);
    await expect
      .poll(async () => (await stored(id)).tour?.steps[0]?.body.en)
      .toBe('Late work comes first.');
    const first = (await stored(id)).tour!;
    expect(first).toMatchObject({
      portal: 'trainer',
      name: 'Start your day here',
      draft: null,
    });
    expect(first.steps[0]).toMatchObject({
      path: '/',
      title: { en: 'Start your day here', ar: '' },
      spotlight: true,
    });
    // It points at a name, not at a position.
    expect(first.steps[0]!.anchor).toMatch(/^tp-/);

    await page.reload();
    await expect(title(page)).toHaveValue('Start your day here');
    // The other language, on the same card.
    await page.locator('.tg-card').getByText('ع', { exact: true }).click();
    await title(page).fill('ابدأ يومك من هنا');
    await expect
      .poll(async () => (await stored(id)).tour?.steps[0]?.title.ar)
      .toBe('ابدأ يومك من هنا');

    // Another device: nothing of this browser is there.
    const other = await as(browser, fx.po, 'ar');
    await open(other.page, id);
    await expect(title(other.page)).toHaveValue('ابدأ يومك من هنا');
    await other.context.close();

    await page.goto('/studio/tours');
    const tile = page.locator(`[data-tour-id="${id}"]`);
    await expect(tile).toBeVisible();
    await open(page, id);
    await page.getByRole('button', { name: 'More for this tour' }).click();
    await page.getByRole('menuitem', { name: 'Delete tour' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Delete tour' })
      .click();
    await expect.poll(async () => (await stored(id)).status).toBe('gone');
    await expect(page.locator('.tg-tile, .tg-start').first()).toBeVisible();
    await expect(tile).toHaveCount(0);
    await context.close();
  });

  test('people get the published words until the owner updates them, and only the people it is for', async ({
    browser,
  }) => {
    const id = await put('For workspace A', 'The first words');
    await publish(id, [{ portal: 'trainer', workspaceId: fx.wsA.id }]);
    const owner = await as(browser, fx.po);
    await open(owner.page, id);
    await title(owner.page).fill('Better words');
    await expect(
      owner.page.getByText('People still see the earlier version'),
    ).toBeVisible();
    await expect
      .poll(async () => (await stored(id)).tour?.draft?.steps[0]?.title.en)
      .toBe('Better words');
    // The draft is on the server: another device of the owner has it, people do not.
    const second = await as(browser, fx.po);
    await open(second.page, id);
    await expect(title(second.page)).toHaveValue('Better words');
    await second.context.close();

    const take = async () => {
      const { context, page } = await as(browser, fx.trainerA);
      await page.goto('/');
      await page.getByRole('button', { name: 'Show me around' }).click();
      const words = page.locator('.tr-card');
      await expect(words).toBeVisible();
      const text = await words.innerText();
      await context.close();
      return text;
    };
    expect(await take()).toContain('The first words');

    await owner.page
      .getByRole('button', { name: 'Update for everyone' })
      .click();
    await expect(
      owner.page.getByText('Updated. People see it from now on.'),
    ).toBeVisible();
    expect(await stored(id)).toMatchObject({
      live: true,
      tour: { draft: null, steps: [{ title: { en: 'Better words' } }] },
    });
    expect(await take()).toContain('Better words');
    await owner.context.close();

    // The other workspace, and the other roles of the same workspace, get nothing.
    for (const who of [fx.trainerB, fx.woA, fx.salesA]) {
      const { context, page } = await as(browser, who);
      await page.goto('/');
      // Its releases have been asked for by then.
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(1500);
      await expect(
        page.getByRole('button', { name: 'Show me around' }),
      ).toHaveCount(0);
      await context.close();
    }
  });

  test('two windows never overwrite each other', async ({ browser }) => {
    const id = await put('Two windows', 'As it was');
    const a = await as(browser, fx.po);
    const b = await as(browser, fx.po);
    await open(a.page, id);
    await open(b.page, id);
    await title(a.page).fill('From window A');
    await expect
      .poll(async () => (await stored(id)).tour?.steps[0]?.title.en)
      .toBe('From window A');

    await title(b.page).fill('From window B');
    const ask = b.page.getByRole('dialog', {
      name: 'This tour was changed somewhere else',
    });
    await expect(ask).toBeVisible();
    expect((await stored(id)).tour?.steps[0]?.title.en).toBe('From window A');
    await ask.getByRole('button', { name: 'Take the newer one' }).click();
    await expect(title(b.page)).toHaveValue('From window A');
    // Undo brings the other one back, and now it is saved.
    await b.page.getByRole('button', { name: 'Undo' }).first().click();
    await expect(title(b.page)).toHaveValue('From window B');
    await expect
      .poll(async () => (await stored(id)).tour?.steps[0]?.title.en)
      .toBe('From window B');

    // And the first window is told in turn, and may insist.
    await title(a.page).fill('A again');
    await a.page.getByRole('button', { name: 'Keep mine' }).click();
    await expect
      .poll(async () => (await stored(id)).tour?.steps[0]?.title.en)
      .toBe('A again');
    await a.context.close();
    await b.context.close();
  });

  test('a window from before the release cannot send half a sentence to everyone', async ({
    browser,
  }) => {
    const id = await put('Older window', 'Finished words');
    const { context, page } = await as(browser, fx.po);
    await open(page, id);
    const release = await publish(id, [
      { portal: 'sales', workspaceId: fx.wsB.id },
      { portal: 'trainer', workspaceId: fx.wsB.id },
    ]);
    await title(page).fill('Half a sen');
    await expect
      .poll(async () => (await stored(id)).tour?.draft?.steps[0]?.title.en)
      .toBe('Half a sen');
    expect((await stored(id)).tour?.steps[0]?.title.en).toBe('Finished words');
    await expect(
      page.getByText('People still see the earlier version'),
    ).toBeVisible();

    // While people can start it, it cannot be deleted.
    const { data } = await fx.po.client.rpc('po_delete_tour', { p_id: id });
    expect(data).toEqual({ status: 'in_use' });
    // Thrown away here, it is thrown away there.
    await page.getByRole('button', { name: 'Discard changes' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Discard changes' })
      .click();
    await expect(title(page)).toHaveValue('Finished words');
    await expect.poll(async () => (await stored(id)).tour?.draft).toBeNull();
    await publish(
      id,
      [{ portal: 'trainer', workspaceId: fx.wsB.id }],
      'archived',
      release,
    );
    await context.close();
  });

  test('only the platform owner gets in, also to the sample pages', async ({
    browser,
  }) => {
    const visitor = await browser.newContext();
    const open =
      (
        await visitor.request.get('/showcase/trainer/requests', {
          maxRedirects: 0,
        })
      ).status() === 200;
    await visitor.close();
    for (const [who, allowed] of [
      [fx.po, true],
      [fx.woA, false],
      [fx.trainerA, false],
      [fx.salesA, false],
    ] as const) {
      const { context, page } = await as(browser, who);
      await page.goto('/studio/tours');
      if (allowed)
        await expect(page.locator('[data-product-tours]')).toBeVisible();
      else await expect(page.locator('[data-product-tours]')).toHaveCount(0);
      // A server that opens the showcase to everybody says nothing about rights here.
      if (!open)
        expect(
          (await page.request.get('/showcase/trainer/requests')).status(),
        ).toBe(allowed ? 200 : 404);
      await context.close();
    }
  });
});
