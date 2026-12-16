import { mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { expect, test } from '@playwright/test';
import { getMessages } from '../../lib/i18n';

test.use({ video: 'on' });

test('records upstream and adapted page transition side by side', async ({
  page,
}) => {
  test.skip(
    process.env.S89_TOP_TRANSITION_EVIDENCE !== '1',
    'Requires the authenticated Stack D dev preview route.',
  );
  test.setTimeout(30_000);
  const evidence =
    'C:/Users/NEW LAP/.lifter/p9/s89/evidence/T-TOP-01/after-attempt4';
  await page.setViewportSize({ width: 1440, height: 1000 });
  const credentialFile = readFileSync(
    'C:/Users/NEW LAP/.lifter/p9/datasets/credentials-stackD.md',
    'utf8',
  );
  const ownerRow = credentialFile
    .split(/\r?\n/u)
    .map((line) => line.split('|').map((cell) => cell.trim()))
    .find((cells) => cells[1] === 'workspace_owner');
  if (!ownerRow?.[2] || !ownerRow[3])
    throw new Error('Stack D workspace_owner fixture row is unavailable.');
  await page.goto('/login?next=%2F');
  const login = page
    .locator('form')
    .filter({ has: page.locator('input[name="password"]') });
  await login.locator('input[name="email"]').fill(ownerRow[2]);
  await login.locator('input[name="password"]').fill(ownerRow[3]);
  await login
    .getByRole('button', { name: getMessages('ar')['auth.signIn'] })
    .click();
  await page.waitForFunction(
    () =>
      window.location.pathname === '/' ||
      Boolean(
        document.querySelector('form [role="alert"]')?.textContent?.trim(),
      ),
    { timeout: 20_000 },
  );
  const loginAlert = await page
    .locator('form [role="alert"]')
    .textContent()
    .catch(() => null);
  if (new URL(page.url()).pathname !== '/')
    throw new Error(
      `Stack D dev preview login failed: ${loginAlert ?? 'unknown error'}`,
    );
  await expect(page.locator('[data-owner-shell]')).toBeVisible({
    timeout: 30_000,
  });
  await page.goto('/dev/vendor/page-transition');

  const upstream = page.getByRole('navigation', { name: 'Upstream demo' });
  const lifter = page.getByRole('navigation', { name: 'LIFTER placement' });
  await expect(upstream).toBeVisible();
  await expect(lifter).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Home' })).toHaveCount(2);
  await page.screenshot({
    path: `${evidence}/page-transition-upstream-vs-placement.png`,
    fullPage: true,
  });

  await upstream.getByRole('button', { name: 'Docs' }).click();
  await lifter.getByRole('button', { name: 'Docs' }).click();
  await expect(page.getByRole('heading', { name: 'Docs' })).toHaveCount(2);
  await expect(page.getByText('The selected transition is Fade.')).toHaveCount(
    2,
  );
  await page.screenshot({
    path: `${evidence}/page-transition-docs-upstream-vs-placement.png`,
    fullPage: true,
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(upstream).toBeVisible();
  await expect(lifter).toBeVisible();
  await page.screenshot({
    path: `${evidence}/page-transition-mobile-upstream-vs-placement.png`,
    fullPage: true,
  });

  const video = page.video();
  mkdirSync(dirname(`${evidence}/page-transition-upstream-vs-placement.webm`), {
    recursive: true,
  });
  await page.close();
  if (video)
    copyFileSync(
      await video.path(),
      `${evidence}/page-transition-upstream-vs-placement.webm`,
    );
});
