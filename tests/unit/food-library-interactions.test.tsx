// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  reviewFoodDuplicatesAction: vi.fn(),
  saveCatalogFoodAction: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mocks.push,
    replace: mocks.replace,
    refresh: mocks.refresh,
  }),
}));
vi.mock('motion/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('motion/react')>();
  return { ...actual, useReducedMotion: () => true };
});
vi.mock('../../app/(dashboard)/catalog-foods/actions', () => ({
  reviewFoodDuplicatesAction: mocks.reviewFoodDuplicatesAction,
  saveCatalogFoodAction: mocks.saveCatalogFoodAction,
}));

import {
  AddFoodView,
  BLANK_FOOD,
} from '../../components/food-library/AddFoodView';
vi.mock('../../app/(app)/food-library/actions', () => ({
  loadFoodPage: vi.fn(),
}));
import { FoodsView } from '../../components/food-library/FoodsView';

const WS = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';

describe('food-library interactive regressions', () => {
  let host: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    host = document.createElement('div');
    document.body.appendChild(host);
  });

  afterEach(() => {
    vi.useRealTimers();
    host.remove();
  });

  it('SOL-P16W-02: switching basis during search debounce cancels the stale timer', async () => {
    vi.useFakeTimers();
    const root = createRoot(host);
    await act(async () => {
      root.render(
        createElement(FoodsView, {
          locale: 'en',
          workspaceId: WS,
          q: '',
          basis: '',
          cursor: null,
          rows: [],
          hasMore: false,
          nextCursor: null,
        }),
      );
    });
    const search = host.querySelector(
      'input[type="search"]',
    ) as HTMLInputElement;
    const mlRadio = Array.from(host.querySelectorAll('[role="radio"]')).find(
      (el) => el.textContent === '100 ml',
    ) as HTMLButtonElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set;
      setter?.call(search, 'oats');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      mlRadio.click();
    });
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(mocks.replace).toHaveBeenCalledTimes(1);
    expect(mocks.replace).toHaveBeenLastCalledWith(
      `/food-library?workspace=${WS}&q=oats&basis=ml`,
      { scroll: false },
    );
    await act(async () => root.unmount());
  });

  it('SOL-P16W-04: invalid second serving decorates row 2 without marking valid row 1 invalid', async () => {
    const root = createRoot(host);
    await act(async () => {
      root.render(
        createElement(AddFoodView, {
          locale: 'en',
          workspaceId: WS,
          role: 'po',
          workspaces: [{ id: WS, label: 'P9 Cairo Studio' }],
          initialDraft: {
            ...BLANK_FOOD,
            nameEn: 'Plain oats',
            productIdentity: 'Oats',
            preparationIdentity: 'Rolled',
            kcal: '389',
            protein: '17',
            carbs: '66',
            fat: '7',
            servings: [
              { labelAr: 'كوب', labelEn: 'Cup', basisQuantity: '40' },
              { labelAr: '', labelEn: '', basisQuantity: '' },
            ],
          },
        }),
      );
    });
    const form = host.querySelector('form') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      );
    });
    const qty0 = host.querySelector('input[id$="-serving-qty-0"]');
    const qty1 = host.querySelector('input[id$="-serving-qty-1"]');
    expect(qty0?.getAttribute('aria-invalid')).toBeNull();
    expect(qty1?.getAttribute('aria-invalid')).toBe('true');
    expect(mocks.reviewFoodDuplicatesAction).not.toHaveBeenCalled();
    await act(async () => root.unmount());
  });

  it('SOL-P16W-01: near-duplicate save locks Back to editing until the request settles', async () => {
    mocks.reviewFoodDuplicatesAction.mockResolvedValue({
      status: 'near',
      candidates: [{ id: 'c1', names: { en: 'Oats' }, basis: 'g', kcal: 380 }],
    });
    let resolveSave: ((v: { status: 'ok' }) => void) | null = null;
    mocks.saveCatalogFoodAction.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        }),
    );

    const root = createRoot(host);
    await act(async () => {
      root.render(
        createElement(AddFoodView, {
          locale: 'en',
          workspaceId: WS,
          role: 'po',
          workspaces: [{ id: WS, label: 'P9 Cairo Studio' }],
          initialDraft: {
            ...BLANK_FOOD,
            nameEn: 'S89 Plain Oats',
            productIdentity: 'Oats',
            preparationIdentity: 'Rolled',
            kcal: '389',
            protein: '17',
            carbs: '66',
            fat: '7',
            servings: [{ labelAr: 'كوب', labelEn: 'Cup', basisQuantity: '40' }],
          },
        }),
      );
    });

    const form = host.querySelector('form') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      );
    });

    const checkbox = document.body.querySelector(
      'input[type="checkbox"]',
    ) as HTMLInputElement;
    expect(checkbox).not.toBeNull();
    await act(async () => {
      checkbox.click();
    });

    const buttons = Array.from(document.body.querySelectorAll('button'));
    const continueBtn = buttons.find((b) =>
      b.textContent?.includes('Continue'),
    ) as HTMLButtonElement;
    const backBtn = buttons.find((b) =>
      b.textContent?.includes('Back to editing'),
    ) as HTMLButtonElement;
    expect(backBtn.disabled).toBe(false);

    await act(async () => {
      continueBtn.click();
    });

    expect(backBtn.disabled).toBe(true);
    expect(checkbox.disabled).toBe(true);

    await act(async () => {
      resolveSave?.({ status: 'ok' });
    });

    expect(host.querySelector('[data-testid="food-saved"]')).not.toBeNull();
    expect(host.textContent).toContain('S89 Plain Oats');
    await act(async () => root.unmount());
  });
});
