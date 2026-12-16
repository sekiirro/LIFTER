import { act, createElement } from 'react';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  publish: vi.fn(),
  setAvailable: vi.fn(),
  init: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('../../app/(app)/packages/actions', () => ({
  publishPackageVersion: m.publish,
  setPackageOfferAvailable: m.setAvailable,
  initializePackageCategories: m.init,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
}));
vi.mock('../../components/shell/wo/hooks', () => ({
  useShellCopy: () => ({ locale: 'en', dir: 'ltr' }),
}));
vi.mock('../../components/ui/ResponsiveDialog', () => ({
  ResponsiveDialog: ({ children }: { children: React.ReactNode }) =>
    createElement('div', { role: 'dialog' }, children),
}));
import { PackagesStudio } from '../../components/po/packages/PackagesStudio';
import { poCopy } from '../../lib/platform-owner/copy';
import type { PackageStudioData } from '../../lib/platform-owner/packages';

const t = poCopy('en');
const name = { ar: 'x', en: 'x' };
const data: PackageStudioData = {
  workspaceId: 'w1',
  workspaceName: 'WS',
  categories: [{ id: 'c1', market: 'Egypt', type: 'Year-round' }],
  offers: [
    {
      id: 'o1',
      packageId: 'c1',
      tier: 1,
      durationDays: 30,
      durationMonths: 1,
      available: true,
      currentVersionId: 'v1',
    },
  ],
  versions: [
    {
      id: 'v1',
      offerId: 'o1',
      version: 1,
      nameAr: 'باقة',
      nameEn: 'Pack',
      priceMinor: '100000',
      currency: 'EGP',
      durationDays: 30,
      durationMonths: 1,
      publishedAt: '2026-01-01T00:00:00Z',
      commissionBp: 1000,
    },
  ],
  tierNames: { 1: name, 2: name, 3: name },
};

let dom: JSDOM;
let root: { render: (node: React.ReactNode) => void; unmount: () => void };
let globals: Map<string, PropertyDescriptor | undefined>;

beforeEach(async () => {
  dom = new JSDOM(
    '<!doctype html><html><body><div id="root"></div></body></html>',
    {
      url: 'http://localhost/',
    },
  );
  const w = dom.window as unknown as Record<string, unknown>;
  const next: Record<string, unknown> = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    HTMLFormElement: dom.window.HTMLFormElement,
    HTMLInputElement: dom.window.HTMLInputElement,
    HTMLButtonElement: dom.window.HTMLButtonElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
    MouseEvent: dom.window.MouseEvent,
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  w.matchMedia = () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  });
  globals = new Map(
    Object.keys(next).map((k) => [
      k,
      Object.getOwnPropertyDescriptor(globalThis, k),
    ]),
  );
  for (const [k, v] of Object.entries(next))
    Object.defineProperty(globalThis, k, { configurable: true, value: v });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(dom.window.document.getElementById('root') as HTMLElement);
  m.publish.mockReset();
  m.setAvailable.mockReset();
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [k, d] of globals ?? []) {
    if (d) Object.defineProperty(globalThis, k, d);
    else Reflect.deleteProperty(globalThis, k);
  }
});

async function openCell(): Promise<void> {
  await act(async () => root.render(createElement(PackagesStudio, { data })));
  const cell = dom.window.document.querySelector('.po-pk-cell') as HTMLElement;
  await act(async () =>
    cell.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })),
  );
}

const alerts = () =>
  [...dom.window.document.querySelectorAll('[role="alert"]')].map(
    (e) => e.textContent ?? '',
  );

describe('PackagesStudio rejected server actions (spec 009 US4 AS2)', () => {
  it('shows the publish error alert when publishPackageVersion rejects', async () => {
    m.publish.mockRejectedValue(new Error('aborted'));
    await openCell();
    const form = dom.window.document.querySelector('form') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(
        new dom.window.Event('submit', { bubbles: true, cancelable: true }),
      );
    });
    expect(m.publish).toHaveBeenCalledTimes(1);
    expect(alerts().some((a) => a.includes(t.pkPublishFailed))).toBe(true);
    // dialog stays usable: submit button is enabled for a retry
    expect(
      dom.window.document.querySelector(
        'button[type="submit"]:not([disabled])',
      ),
    ).not.toBeNull();
  });

  it('reverts availability and shows the error when setPackageOfferAvailable rejects', async () => {
    m.setAvailable.mockRejectedValue(new Error('aborted'));
    await openCell();
    const sw = dom.window.document.querySelector(
      '[role="switch"]',
    ) as HTMLElement;
    expect(sw.getAttribute('aria-checked')).toBe('true');
    await act(async () => sw.click());
    expect(m.setAvailable).toHaveBeenCalledTimes(1);
    expect(alerts()).toContain(t.pkAvailabilityFailed);
    expect(
      dom.window.document
        .querySelector('[role="switch"]')
        ?.getAttribute('aria-checked'),
    ).toBe('true');
  });
});
