// @vitest-environment happy-dom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

describe('FoodLibrarySkeleton', () => {
  it('reserves the real page shape and announces loading once', async () => {
    const { FoodLibrarySkeleton } =
      await import('../../components/food-library/FoodLibrarySkeleton');
    for (const variant of ['foods', 'form'] as const) {
      const html = renderToStaticMarkup(
        createElement(FoodLibrarySkeleton, {
          title: 'Food library',
          status: 'Loading',
          variant,
        }),
      );
      expect(html).toContain('aria-busy="true"');
      expect(html).toContain('role="status"');
      expect(html).toContain('<h1');
    }
  });
});
