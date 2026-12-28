import { createServerClient } from '@supabase/ssr';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import { LOCALE_COOKIE, THEME_COOKIE } from '../../lib/design/preferences';
import {
  putRelease,
  update,
  words,
  type Target,
  type Update,
} from '../integration/support/releases';

/*
 * Releases from the first word to the person who reads it, on the real database. Everybody here is made up, and
 * everything that was published is taken away again at the end.
 */
const origin = new URL(process.env.PLAYWRIGHT_BASE_URL!).origin;
const local = Boolean(process.env.DB_URL || process.env.SUPABASE_DB_URL);

test.describe('releases and What’s New, kept for real', () => {
  test.skip(!local, 'Requires the disposable local Supabase stack.');
  test.setTimeout(120_000);
  type Harness = typeof import('../integration/harness');
  let harness: Harness;
  let db: ReturnType<Harness['sql']>;
  let fx: Awaited<ReturnType<Harness['twoWorkspaceFixture']>>;
  const made: string[] = [];

  test.beforeAll(async () => {
    harness = await import('../integration/harness');
    db = harness.sql();
    fx = await harness.twoWorkspaceFixture();
  });
  test.afterAll(async () => {
    try {
      await db`delete from public.po_releases where id = any(${made}::uuid[])`;
    } finally {
      await db.end();
    }
  });

  async function as(
    browser: Browser,
    who: { client: typeof fx.po.client },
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
      { name: LOCALE_COOKIE, value: 'en', url: origin },
      { name: THEME_COOKIE, value: 'light', url: origin },
    ]);
    return { context, page: await context.newPage() };
  }

  const stored = async (id: string) => {
    const [row] = await db<
      { status: string; revision: number; en: string | null }[]
    >`select status, revision, content->'title'->>'en' as en from public.po_releases where id = ${id}::uuid`;
    return row;
  };
  async function put(
    title: string,
    targets: Target[],
    status: 'draft' | 'published',
    more: Record<string, unknown> = {},
  ) {
    const r = {
      ...update(targets, more),
      title: words(title, 'تحديث تجريبي'),
      // As the page asks for it: numbers and points.
      version: `9.${Date.now() % 10_000}.${made.length}`,
      audience: {
        scope: 'workspaces',
        workspaceIds: [fx.wsA.id],
        labels: { [fx.wsA.id]: 'Workspace A' },
      },
      delivery: status === 'draft' ? 'history' : 'automatic',
      screens: [
        {
          id: 's1',
          blocks: [
            { id: 'h', type: 'heading', text: words(title, 'تحديث تجريبي') },
            {
              id: 'b',
              type: 'buttons',
              primary: {
                label: words('I understand', 'فهمت'),
                action: { kind: 'close' },
              },
              secondary: null,
            },
          ],
        },
      ],
    } as unknown as Update;
    made.push(r.id);
    await putRelease(fx.po.client, db, r, targets, status);
    return r.id;
  }
  const trainersOfA = (): Target[] => [
    { portal: 'trainer', workspaceId: fx.wsA.id },
  ];
  /** The name at the top of the update being written. */
  const name = (page: Page) => page.locator('.rd-ed-title .rd-edit').first();
  const saved = (page: Page) => page.locator('.rd-saved[data-is="saved"]');
  const edit = async (page: Page, id: string) => {
    await page.goto(`/studio/releases?release=${id}`);
    await expect(name(page)).toBeVisible();
  };
  const news = (page: Page) =>
    page.getByRole('dialog', { name: 'What’s new', exact: true });
  /** The app has asked what is new and knows the answer. */
  const here = async (page: Page) => {
    const answer = page.waitForResponse((r) =>
      r.url().includes('/api/whats-new'),
    );
    await page.goto('/');
    await answer;
  };
  const askForNews = async (page: Page) => {
    await here(page);
    await page.evaluate(() =>
      window.dispatchEvent(
        new CustomEvent('lifter:whats-new', { detail: null }),
      ),
    );
    await expect(news(page)).toBeVisible();
  };

  test('looking at a draft writes nothing, and what is written is there on another device', async ({
    browser,
  }) => {
    const id = await put('As it was', trainersOfA(), 'draft');
    const before = await stored(id);
    const { context, page } = await as(browser, fx.po);
    await edit(page, id);
    // Longer than the wait before a save.
    await page.waitForTimeout(2500);
    expect(await stored(id)).toEqual(before);

    await name(page).click();
    await page.keyboard.press('End');
    await page.keyboard.type(', and more');
    await expect
      .poll(async () => (await stored(id))?.en)
      .toBe('As it was, and more');
    await expect(saved(page)).toBeVisible();
    const after = await stored(id);
    await page.waitForTimeout(2000);
    // One change, one save.
    expect(await stored(id)).toEqual(after);

    const other = await as(browser, fx.po);
    await edit(other.page, id);
    await expect(name(other.page)).toHaveText('As it was, and more');
    await other.context.close();
    await context.close();
  });

  test('one window never writes over another', async ({ browser }) => {
    const id = await put('Two windows', trainersOfA(), 'draft');
    const a = await as(browser, fx.po);
    const b = await as(browser, fx.po);
    await edit(a.page, id);
    await edit(b.page, id);
    await name(a.page).click();
    await a.page.keyboard.press('End');
    await a.page.keyboard.type(' A');
    await expect.poll(async () => (await stored(id))?.en).toBe('Two windows A');

    await name(b.page).click();
    await b.page.keyboard.press('End');
    await b.page.keyboard.type(' B');
    await expect(
      b.page.getByText('These words were changed in another window'),
    ).toBeVisible();
    expect((await stored(id))?.en).toBe('Two windows A');
    await b.page
      .getByRole('button', { name: 'Show the newer version' })
      .click();
    await expect(name(b.page)).toHaveText('Two windows A');
    await a.context.close();
    await b.context.close();
  });

  test('it goes out once, and only to the people it is for', async ({
    browser,
  }) => {
    const id = await put('For workspace A', trainersOfA(), 'draft');
    const owner = await as(browser, fx.po);
    await edit(owner.page, id);
    await owner.page
      .getByRole('button', { name: 'Publish', exact: true })
      .first()
      .click();
    await owner.page.getByRole('button', { name: /^Publish to/ }).click();
    await expect.poll(async () => (await stored(id))?.status).toBe('published');
    const [count] = await db<
      { times: number }[]
    >`select count(*)::int as times from public.audit_events where target_id = ${id} and details->>'to' = 'published'`;
    expect(count?.times).toBe(1);
    await owner.context.close();

    const hers = await as(browser, fx.trainerA);
    await askForNews(hers.page);
    await expect(
      news(hers.page).getByRole('button', { name: /For workspace A/ }),
    ).toBeVisible();
    await hers.context.close();

    for (const who of [fx.trainerB, fx.woA]) {
      const { context, page } = await as(browser, who);
      await askForNews(page);
      await expect(news(page).getByText('For workspace A')).toHaveCount(0);
      await context.close();
    }
  });

  test('one that must be read opens by itself and returns until it is finished', async ({
    browser,
  }) => {
    await put('Must be read', trainersOfA(), 'published', {
      dismissal: 'until_finished',
    });
    const visit = async (act: (page: Page) => Promise<void>) => {
      // A window of its own is a visit of its own.
      const { context, page } = await as(browser, fx.trainerA);
      await here(page);
      await act(page);
      await context.close();
    };
    const it = (page: Page) =>
      page.getByRole('dialog').filter({ hasText: 'Must be read' });
    await visit(async (page) => {
      await expect(it(page)).toBeVisible({ timeout: 10_000 });
      await page.keyboard.press('Escape');
      await expect(it(page)).toHaveCount(0);
      // Not twice in one visit.
      await here(page);
      await page.waitForTimeout(2500);
      await expect(it(page)).toHaveCount(0);
    });
    await visit(async (page) => {
      await expect(it(page)).toBeVisible({ timeout: 10_000 });
      await it(page).getByRole('button', { name: 'I understand' }).click();
      await expect(it(page)).toHaveCount(0);
      await expect
        .poll(
          async () =>
            (
              await db`select 1 from public.po_release_views v join auth.users u on u.id = v.user_id where v.finished_at is not null and v.release_id = any(${made}::uuid[])`
            ).length,
        )
        .toBeGreaterThan(0);
    });
    await visit(async (page) => {
      await page.waitForTimeout(3000);
      await expect(it(page)).toHaveCount(0);
    });
  });
});
