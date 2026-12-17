/** @vitest-environment happy-dom */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PricingPlans,
  type PricingCopy,
} from '../../components/packages/PricingPlans';
import {
  buildPricingModel,
  type PricingModel,
} from '../../lib/packages/pricing-model';

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const confetti = vi.hoisted(() => {
  const fn = vi.fn();
  return Object.assign(fn, { create: undefined as unknown });
});
const motionState = vi.hoisted(() => ({ reduced: false }));
vi.mock('framer-motion', async () => {
  const { createElement: h } = await import('react');
  const tag =
    (name: string) =>
    ({
      children,
      className,
      'aria-labelledby': labelled,
    }: Record<string, unknown>) =>
      h(name, { className, 'aria-labelledby': labelled }, children as never);
  return {
    motion: { li: tag('li'), h2: tag('h2') },
    useReducedMotion: () => motionState.reduced,
  };
});
vi.mock('canvas-confetti', () => ({ default: confetti }));
vi.mock('@number-flow/react', () => ({
  default: ({
    value,
    format,
  }: {
    value: number;
    format: { currency: string };
  }) => createElement('span', { 'data-nf': format.currency }, String(value)),
}));

const id = (n: number) =>
  `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const base = {
  workspace_id: id(99),
  created_at: '2026-01-01T00:00:00Z',
  created_by: id(98),
  code: null,
};
const model: PricingModel = buildPricingModel({
  packages: [
    { ...base, id: id(1), market: 'Egypt', type: 'Year-round' },
    { ...base, id: id(2), market: 'International', type: 'Year-round' },
    { ...base, id: id(3), market: 'Egypt', type: 'Promotional' },
  ],
  offers: [
    [10, id(1), 1, 1, 30],
    [11, id(1), 2, 1, 30],
    [12, id(1), 2, 3, 90],
    [13, id(2), 1, 1, 30],
    [14, id(3), 1, 1, 30],
  ].map(([n, pkg, tier, months, days]) => ({
    id: id(n as number),
    workspace_id: id(99),
    package_id: pkg as string,
    tier_rank: tier as 1 | 2 | 3,
    duration_days: days as number,
    duration_months: months as number,
    available: true,
    current_version_id: id((n as number) + 500),
  })),
  versions: [
    [10, '42000', 'EGP', 'Move Better Starter'],
    [11, '84000', 'EGP', 'Move Better Plus'],
    [12, '168000', 'EGP', 'Move Better Quarter'],
    [13, '12600', 'USD', 'Daily Balance Plan'],
    [14, '30000', 'EGP', 'Promo Plan'],
  ].map(([n, price, currency, name]) => ({
    workspace_id: id(99),
    id: id((n as number) + 500),
    offer_id: id(n as number),
    version: 1,
    market: null,
    type: null,
    name_ar: 'x',
    name_en: name as string,
    price_minor: price as string,
    currency: currency as string,
    duration_days: 30,
    duration_months: 1,
    published_at: '2026-01-01T00:00:00Z',
    published_by: id(98),
  })),
});
const copy: PricingCopy = {
  type: 'Package type',
  duration: 'Duration',
  marketEgypt: 'In Egypt',
  marketOutside: 'Outside Egypt',
  marketSwitch: 'Show prices for clients outside Egypt',
  per: 'per {duration}',
  commission: 'Commission rate',
  notOffered: 'Not offered',
  notOfferedEgypt: 'Not offered in Egypt',
  notOfferedOutside: 'Not offered outside Egypt',
  marketEmptyEgypt: 'none egypt',
  marketEmptyOutside: 'none outside',
  features: { 1: ['feature-a'], 2: ['feature-b'], 3: ['feature-c'] },
  descriptions: { 1: 'desc-1', 2: 'desc-2', 3: 'desc-3' },
};

let host: HTMLDivElement;
let root: Root;
function mount(customModel: PricingModel = model) {
  act(() => {
    root.render(
      createElement(PricingPlans, {
        model: customModel,
        initial: { type: 'Year-round', market: 'Egypt' },
        locale: 'en',
        copy,
        tierNames: { 1: 'Silver', 2: 'Gold', 3: 'Platinum' },
        typeLabels: { 'Year-round': 'Year-Round', Promotional: 'Promotional' },
        durationLabels: { m1: '1 month', m3: '3 months' },
      }),
    );
  });
}
function reduceMotion(reduce: boolean) {
  motionState.reduced = reduce;
}
const text = () => (host.textContent ?? '').replace(/\u00a0/g, ' ');
async function toggle() {
  const sw = host.querySelector('[role="switch"]') as HTMLButtonElement;
  await act(async () => {
    sw.click();
  });
  return sw;
}
beforeEach(() => {
  confetti.mockClear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('WO pricing plan (S91 P12)', () => {
  it('exposes a labelled switch, exact Egypt prices, distinct authored names, and no Popular badge', () => {
    reduceMotion(false);
    mount();
    const sw = host.querySelector('[role="switch"]')!;
    expect(sw.getAttribute('aria-label')).toBe(copy.marketSwitch);
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(text()).toContain('EGP 420 per 1 month');
    expect(text()).toContain('EGP 840 per 1 month');
    expect(text()).toContain('Move Better Starter');
    expect(text()).toContain('Move Better Plus');
    expect(text()).not.toContain('Popular');
    expect(text()).not.toContain('Priced in');
  });

  it('switching to Outside Egypt shows foreign-currency price, suppresses features on unavailable tier, and fires confetti', async () => {
    reduceMotion(false);
    mount();
    const sw = await toggle();
    expect(sw.getAttribute('aria-checked')).toBe('true');
    expect(text()).toContain('USD 126 per 1 month');
    expect(text()).toContain('Daily Balance Plan');
    expect(text()).toContain('Not offered outside Egypt');
    expect(text()).not.toContain('feature-b');
    expect(text()).not.toContain('desc-2');
    expect(text()).not.toContain('EGP 840');
    expect(confetti).toHaveBeenCalledTimes(1);
    const live = host.querySelector('[role="status"][aria-live="polite"]')!;
    expect(live.textContent).toContain('Outside Egypt');
    expect(live.textContent).toContain('126');
  });

  it('clicking flanking market labels selects the corresponding market', async () => {
    reduceMotion(true);
    mount();
    const spans = [...host.querySelectorAll('span')];
    const outsideLabel = spans.find(
      (el) => el.textContent === 'Outside Egypt',
    )!;
    const egyptLabel = spans.find((el) => el.textContent === 'In Egypt')!;
    await act(async () => {
      outsideLabel.click();
    });
    expect(
      host.querySelector('[role="switch"]')?.getAttribute('aria-checked'),
    ).toBe('true');
    await act(async () => {
      egyptLabel.click();
    });
    expect(
      host.querySelector('[role="switch"]')?.getAttribute('aria-checked'),
    ).toBe('false');
  });

  it('announces duration updates and switches authored offer name per duration', async () => {
    reduceMotion(true);
    mount();
    const radios = [...host.querySelectorAll('[role="radio"]')];
    const m3 = radios.find(
      (el) => el.textContent === '3 months',
    ) as HTMLButtonElement;
    await act(async () => {
      m3.click();
    });
    expect(text()).toContain('Move Better Quarter');
    expect(text()).toContain('EGP 1,680 per 3 months');
    const live = host.querySelector('[role="status"][aria-live="polite"]')!;
    expect(live.textContent).toContain('Move Better Quarter');
    expect(live.textContent).toContain('1,680');
  });

  it('renders a single market empty state with no cards when a type has no offers in that market', async () => {
    reduceMotion(true);
    mount();
    const radios = [...host.querySelectorAll('[role="radio"]')];
    const promo = radios.find(
      (el) => el.textContent === 'Promotional',
    ) as HTMLButtonElement;
    await act(async () => {
      promo.click();
    });
    await toggle();
    expect(text()).toContain('none outside');
    expect(host.querySelectorAll('li').length).toBe(0);
  });

  it('fires no confetti when reduced motion is preferred, and switching back does not either', async () => {
    reduceMotion(true);
    mount();
    await toggle();
    expect(text()).toContain('USD 126 per 1 month');
    await toggle();
    expect(text()).toContain('EGP 420 per 1 month');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(confetti).not.toHaveBeenCalled();
  });

  it('renders exact static fallback without NumberFlow for float-rounded cent boundary prices', () => {
    reduceMotion(true);
    const stressModel = buildPricingModel({
      packages: [{ ...base, id: id(1), market: 'Egypt', type: 'Year-round' }],
      offers: [
        {
          id: id(10),
          workspace_id: id(99),
          package_id: id(1),
          tier_rank: 1,
          duration_days: 30,
          duration_months: 1,
          available: true,
          current_version_id: id(510),
        },
      ],
      versions: [
        {
          workspace_id: id(99),
          id: id(510),
          offer_id: id(10),
          version: 1,
          market: null,
          type: null,
          name_ar: 'x',
          name_en: 'Exact Precision Plan',
          price_minor: '9007199254740971',
          currency: 'EGP',
          duration_days: 30,
          duration_months: 1,
          published_at: '2026-01-01T00:00:00Z',
          published_by: id(98),
        },
      ],
    });
    mount(stressModel);
    expect(host.querySelector('[data-nf]')).toBeNull();
    expect(text()).toContain('EGP 90,071,992,547,409.71');
  });
});
