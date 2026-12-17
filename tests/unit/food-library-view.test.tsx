// @vitest-environment happy-dom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('../../app/(app)/food-library/actions', () => ({
  retireNutritionTemplate: vi.fn(),
  loadFoodPage: vi.fn(),
}));
vi.mock('../../app/(dashboard)/catalog-foods/actions', () => ({
  reviewFoodDuplicatesAction: vi.fn(),
  saveCatalogFoodAction: vi.fn(),
}));

vi.mock('../../components/workout-templates/actions', () => ({
  searchAssignClientsAction: vi.fn(),
}));
import { AddFoodView } from '../../components/food-library/AddFoodView';
import { FoodsView } from '../../components/food-library/FoodsView';
import { TemplatesView } from '../../components/food-library/TemplatesView';
import type { FoodRowView } from '../../lib/food-library/model';

const WS = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
const row = (over: Partial<FoodRowView> = {}): FoodRowView => ({
  id: 'f1',
  name: 'Plain oats',
  kcal: 389,
  basis: 'g',
  protein: 17,
  carbs: 66,
  fat: 7,
  ...over,
});

function foods(
  props: Partial<Parameters<typeof FoodsView>[0]> = {},
  locale: 'en' | 'ar' = 'en',
) {
  return renderToStaticMarkup(
    createElement(FoodsView, {
      locale,
      workspaceId: WS,
      q: '',
      basis: '',
      cursor: null,
      rows: [row()],
      hasMore: false,
      nextCursor: null,
      ...props,
    }),
  );
}

describe('FoodsView', () => {
  it('renders one row per food with bidi-isolated name, per-100 line, macros and kcal', () => {
    const html = foods();
    expect(html).toContain('<bdi');
    expect(html).toContain('Plain oats');
    expect(html).toContain('Per 100 g');
    expect(html).toContain('17 g');
    expect(html).toContain('389');
    expect(html).toContain('1 food shown');
  });

  it('keeps Western digits and localized Arabic units (جم / مل) without raw Latin g/ml', () => {
    const html = foods({ rows: [row({ name: 'شوفان' })] }, 'ar');
    expect(html).toContain('شوفان');
    expect(html).toContain('389');
    expect(html).toContain('>جم<');
    expect(html).toContain('>100 مل<');
    expect(html).not.toContain('>g<');
    expect(html).not.toContain('>ml<');
    expect(html).not.toMatch(/[\u0660-\u0669]/);
  });

  it('removes the hidden submit button from sequential tab order and announces zero results', () => {
    const html = foods({ rows: [], q: 'zzz' });
    expect(html).not.toContain('type="submit"');
    expect(html).toMatch(/role="status"[^>]*>No results</);
  });

  it('offers a search field with a visible label and the g / ml / All basis control', () => {
    const html = foods({ basis: 'ml' });
    expect(html).toContain('role="search"');
    expect(html).toContain('Search foods');
    expect(html).toContain('role="radiogroup"');
    expect(html).toMatch(/aria-checked="true"[^>]*>100 ml/);
  });

  it('pages by cursor and offers a way back to the first page', () => {
    const more = foods({ hasMore: true, nextCursor: 'cur-1', q: 'oat' });
    expect(more).toContain('Load more');

    const second = foods({ cursor: 'cur-1', q: 'oat' });
    expect(second).toContain('Back to first page');
    expect(second).not.toContain('Load more');
  });

  it('shows the empty library and the no-results state as different states', () => {
    const empty = foods({ rows: [] });
    expect(empty).toContain('No foods yet');
    const none = foods({ rows: [], q: 'zzz' });
    expect(none).toContain('No results');
    expect(none).not.toContain('No foods yet');
    expect(none).toContain('role="search"');
  });
});

describe('TemplatesView', () => {
  const view = (templates: { id: string; name: string; version: number }[]) =>
    renderToStaticMarkup(
      createElement(TemplatesView, {
        locale: 'en',
        workspaceId: WS,
        templates,
      }),
    );

  it('lists active templates with a version, Lab link and management menu', () => {
    const html = view([{ id: 't1', name: 'P16W test cut plan', version: 3 }]);
    expect(html).toContain('P16W test cut plan');
    expect(html).toContain('Version 3');
    expect(html).toContain(
      `/nutrition-templates?workspace=${WS}&amp;template=t1`,
    );
    expect(html).toContain('More actions');
    expect(html).toContain('1 template');
  });

  it('shows the empty state with a new-template action', () => {
    const html = view([]);
    expect(html).toContain('No templates yet');
    expect(html).toContain('New template');
  });
});

describe('AddFoodView', () => {
  const add = (
    role: 'workspace_owner' | 'trainer' | 'po' = 'workspace_owner',
  ) =>
    renderToStaticMarkup(
      createElement(AddFoodView, {
        locale: 'en',
        workspaceId: WS,
        role,
        workspaces: [{ id: WS, label: 'P9 Cairo Studio' }],
      }),
    );

  it('renders the sectioned form, an origin picker and one save action', () => {
    const html = add();
    for (const text of [
      'Arabic name',
      'English name',
      'Canonical product',
      'Preparation',
      'Weighing state',
      'Energy (kcal)',
      'Serving units',
      'Where you’re adding it from',
      'Save food',
    ])
      expect(html).toContain(text);
    expect(html).toContain('Nutrition per 100 g');
    expect(html).toContain('Protein, carbs and fat total 0 of 100 g');
  });

  it('does not offer alternatives (no source list; server reports unsupported)', () => {
    expect(add()).not.toContain('Add alternative');
  });

  it('omits dead-end library links for trainer and uses origin-free placeholder for PO', () => {
    const trainerHtml = add('trainer');
    expect(trainerHtml).not.toContain('Back to food library');
    expect(trainerHtml).not.toContain('>Cancel<');
    const poHtml = add('po');
    expect(poHtml).toContain('No workspace origin');
  });

  it('uses localized Arabic units and Egyptian colloquial copy on Add food', () => {
    const html = renderToStaticMarkup(
      createElement(AddFoodView, {
        locale: 'ar',
        workspaceId: WS,
        role: 'workspace_owner',
        workspaces: [{ id: WS, label: 'P9 Cairo Studio' }],
      }),
    );
    expect(html).toContain('اختار مساحة عمل');
    expect(html).toContain('الكمية بالوحدة المختارة (جم)');
    expect(html).not.toContain('(g)');
  });
});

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
