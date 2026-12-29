import { expect, test } from '@playwright/test';

/** The owners' clients list with the longest states, package and coach names: nothing may run into the next column. */
for (const reader of ['po', 'plain'])
  for (const locale of ['ar', 'en'])
    test(`clients list keeps words in their column: ${reader}, ${locale}`, async ({
      page,
      context,
      baseURL,
    }) => {
      await context.addCookies([
        { name: 'lifter_locale', value: locale, url: baseURL! },
      ]);
      for (const width of [1920, 1680, 1536, 1440, 1280, 1024, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(
          `/showcase/clients-list/${reader}/long/clients?workspace=10000000-0000-4000-8000-000000000002`,
        );
        await page.locator('.ct-body .ct-row').first().waitFor();
        const past = await page.evaluate(() => {
          const rtl = document.documentElement.dir === 'rtl';
          const out: string[] = [];
          for (const cell of document.querySelectorAll<HTMLElement>(
            '.ct-body .ct-row > *',
          )) {
            const c = cell.getBoundingClientRect();
            if (!c.width) continue;
            const words = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
            for (let n = words.nextNode(); n; n = words.nextNode()) {
              if (
                !n.textContent!.trim() ||
                n.parentElement!.closest('.sr-only')
              )
                continue;
              const range = document.createRange();
              range.selectNodeContents(n);
              let { left, right } = range.getBoundingClientRect();
              /* What an ellipsis hides is not on the screen. */
              for (
                let e = n.parentElement!;
                e !== cell.parentElement;
                e = e.parentElement!
              )
                if (getComputedStyle(e).overflowX !== 'visible') {
                  const b = e.getBoundingClientRect();
                  left = Math.max(left, b.left);
                  right = Math.min(right, b.right);
                }
              if (right > left && (rtl ? c.left - left : right - c.right) > 1)
                out.push(`${cell.dataset.col}: ${n.textContent!.trim()}`);
            }
          }
          return [...new Set(out)];
        });
        expect(past, `${width} px`).toEqual([]);
      }
    });
