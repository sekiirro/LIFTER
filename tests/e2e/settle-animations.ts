import type { Page } from '@playwright/test';

/** Wait for finite CSS/Web Animations to finish before measuring resting UI. */
export async function settleAnimations(page: Page) {
  await page.waitForFunction(
    () =>
      (() => {
        const runningFiniteAnimation = document
          .getAnimations()
          .some(
            (animation) =>
              animation.playState === 'running' &&
              Number.isFinite(animation.effect?.getComputedTiming().endTime),
          );
        const root = document.documentElement;
        if (runningFiniteAnimation) {
          delete root.dataset.lifterAnimationRestAt;
          return false;
        }
        const now = performance.now();
        const restAt = Number(root.dataset.lifterAnimationRestAt);
        if (!Number.isFinite(restAt)) {
          root.dataset.lifterAnimationRestAt = String(now);
          return false;
        }
        return now - restAt >= 100;
      })(),
    undefined,
    { polling: 50 },
  );
  await page.evaluate(() => {
    delete document.documentElement.dataset.lifterAnimationRestAt;
  });
}
