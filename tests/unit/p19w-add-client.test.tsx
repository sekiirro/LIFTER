import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  actor: vi.fn(),
  cookies: vi.fn(),
  session: vi.fn(),
  links: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: Record<string, unknown>) =>
    createElement('a', { href, ...rest }, children as never),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));
vi.mock('next/headers', () => ({ cookies: mocks.cookies }));
vi.mock('../../components/ui/Select', () => import('./helpers/select-double'));
vi.mock('../../app/(app)/clients/actions', () => ({
  createManualClientAction: mocks.create,
}));
vi.mock('../../lib/auth/actor', () => ({ requireCachedActor: mocks.actor }));
vi.mock('../../lib/route-gate', () => ({ enforceRouteGate: async () => {} }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.session,
}));
vi.mock('../../lib/registration-links/read', () => ({
  loadRegistrationLinks: mocks.links,
}));

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  InstallmentSchedule,
  defaultSplitRows,
  scheduleFromRows,
} from '../../app/(app)/clients/add/InstallmentSchedule';
import { ManualClientForm } from '../../app/(app)/clients/add/ManualClientForm';
import AddClientPage from '../../app/(app)/clients/add/page';
import { FlowBack, MultiStepFlow } from '../../components/ui/MultiStepFlow';
import { PhoneInput } from '../../components/ui/PhoneInput';
import { phoneCountryOptions } from '../../lib/client-accounts/phone';
import { getMessages } from '../../lib/i18n';

const ws = '00000000-0000-0000-0000-0000000000a1';

describe('P19W installment schedule contract', () => {
  it('pay in full / no price yields null (no schedule)', () => {
    expect(scheduleFromRows('full', [], '1000')).toBeNull();
    expect(
      scheduleFromRows('split', [{ amount: '1', offset: '0' }], null),
    ).toBeNull();
  });

  it('accepts exact strictly increasing rows that sum to the price', () => {
    const rows = [
      { amount: '400', offset: '0' },
      { amount: '600', offset: '30' },
    ];
    expect(scheduleFromRows('split', rows, '1000')).toEqual([
      { seq: 1, amountMinor: '400', dueOffsetDays: 0 },
      { seq: 2, amountMinor: '600', dueOffsetDays: 30 },
    ]);
  });

  it.each([
    [
      'sum below price',
      [
        ['400', '0'],
        ['500', '30'],
      ],
    ],
    [
      'sum above price',
      [
        ['400', '0'],
        ['700', '30'],
      ],
    ],
    [
      'equal offsets',
      [
        ['500', '30'],
        ['500', '30'],
      ],
    ],
    [
      'decreasing offsets',
      [
        ['500', '30'],
        ['500', '10'],
      ],
    ],
    [
      'empty offset',
      [
        ['500', '0'],
        ['500', ''],
      ],
    ],
    [
      'empty amount',
      [
        ['', '0'],
        ['1000', '30'],
      ],
    ],
    [
      'zero amount',
      [
        ['0', '0'],
        ['1000', '30'],
      ],
    ],
    [
      'non-numeric amount',
      [
        ['5.5', '0'],
        ['994.5', '30'],
      ],
    ],
  ] as const)('rejects %s', (_name, pairs) => {
    const rows = pairs.map(([amount, offset]) => ({ amount, offset }));
    expect(scheduleFromRows('split', rows, '1000')).toBeUndefined();
  });

  it('defaultSplitRows splits upfront and remainder, collapses a full upfront, rejects overpay and junk', () => {
    expect(defaultSplitRows('1000', '300')).toEqual([
      { amount: '300', offset: '0' },
      { amount: '700', offset: '30' },
    ]);
    expect(defaultSplitRows('1000', '1000')).toEqual([
      { amount: '1000', offset: '0' },
    ]);
    expect(defaultSplitRows('1000', '1001')).toBeNull();
    expect(defaultSplitRows('1000', '')).toBeNull();
    expect(defaultSplitRows('abc', '5')).toBeNull();
  });
});

describe('P19W MultiStepFlow (C32 adapter)', () => {
  const steps = [
    { id: 'a', label: 'One' },
    { id: 'b', label: 'Two' },
    { id: 'c', label: 'Three' },
  ];
  const html = (current: number, dir: 'ltr' | 'rtl' = 'ltr') =>
    renderToStaticMarkup(
      <MultiStepFlow
        steps={steps}
        current={current}
        onStepChange={() => undefined}
        dir={dir}
        navLabel="Steps"
        stepOfLabel={`Step ${current + 1} of 3`}
      >
        <p>body</p>
      </MultiStepFlow>,
    );

  it('marks the current step, exposes progress, and disables upcoming steps', () => {
    const out = html(1);
    expect(out).toContain('aria-label="Steps"');
    expect(out).toContain('aria-current="step"');
    expect(out).toMatch(/role="progressbar"[^>]*aria-valuenow="2"/);
    expect(out).toContain('aria-valuemax="3"');
    // upcoming step button disabled, past step enabled
    const buttons = out.match(/<button[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(3);
    expect(buttons[0]).not.toContain(' disabled=""');
    expect(buttons[2]).toContain(' disabled=""');
    expect(out).toContain('<h2');
    expect(out).toContain('Step 2 of 3');
  });

  it('keeps a 44px minimum target on step buttons and mirrors the back arrow in RTL', () => {
    expect(html(0)).toContain('min-h-11');
    const ltr = renderToStaticMarkup(
      createElement(FlowBack, { label: 'Back', onClick: () => undefined }),
    );
    const rtl = renderToStaticMarkup(
      createElement(FlowBack, {
        label: 'Back',
        dir: 'rtl',
        onClick: () => undefined,
      }),
    );
    expect(ltr).not.toContain('rotate-180');
    expect(rtl).toContain('rotate-180');
  });

  it('CRIT-01: step buttons omit conflicting aria-label and keep sr-only labels in DOM', () => {
    const out = html(1);
    const buttons = out.match(/<button[^>]*>/g) ?? [];
    for (const btn of buttons) {
      expect(btn).not.toContain('aria-label=');
    }
    expect(out).toContain('sr-only text-subheadline sm:not-sr-only');
    expect(out).toContain('One');
    expect(out).toContain('Two');
    expect(out).toContain('Three');
  });
});

describe('P19W PhoneInput (C37 adapter)', () => {
  it('renders the dial code, an accessible country control and the invalid state', () => {
    const countries = phoneCountryOptions('en')
      .slice(0, 3)
      .map((c) => ({
        code: c.code,
        name: c.name,
        dialCode: `+${c.callingCode}`,
        flag: '',
      }));
    const out = renderToStaticMarkup(
      createElement(PhoneInput, {
        label: 'Phone',
        countries,
        country: countries[0]!.code,
        onCountryChange: () => undefined,
        value: '',
        onChange: () => undefined,
        countryLabel: 'Country',
        searchLabel: 'Search',
        clearLabel: 'Clear',
        invalid: true,
      } as never),
    );
    expect(out).toContain(`<bdi dir="ltr">${countries[0]!.dialCode}</bdi>`);
    expect(out).toContain('aria-invalid="true"');
    expect(out).toContain('Country');
    // CRIT-01 / CRIT-03: trigger accessible name includes visible dial code without conflicting aria-label
    const triggerMatch = out.match(/<button[^>]*aria-haspopup="listbox"[^>]*>/);
    expect(triggerMatch?.[0]).not.toContain('aria-label=');
    expect(out).toContain('<span class="sr-only">Country </span>');
  });

  it('CRIT-14: uses canonical Apple DS typography/color tokens without upstream text-sm/text-xs/text-muted-foreground', () => {
    const src = readFileSync(
      join(__dirname, '../../components/ui/PhoneInput.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(
      /\b(?:text-sm|text-xs|text-muted-foreground|text-primary)\b/,
    );
  });
});

describe('P19W InstallmentSchedule zero formatting (CRIT-10)', () => {
  it('formats empty/zero row totals as 0.00 EGP in both EN and AR with Western digits', () => {
    for (const locale of ['en', 'ar'] as const) {
      const html = renderToStaticMarkup(
        createElement(InstallmentSchedule, {
          price: '84000',
          currency: 'EGP',
          locale,
          rows: [
            { amount: '', offset: '0' },
            { amount: '', offset: '30' },
          ],
          onRowsChange: () => undefined,
          upfront: '',
          onUpfrontChange: () => undefined,
          valid: false,
          showErrors: false,
        }),
      );
      expect(html).toContain('0.00 EGP');
      expect(html).toContain('840.00 EGP');
      expect(html).not.toMatch(/[\u0660-\u0669]/);
    }
  });
});

describe('P19W primitives.module.css password toggle target (CRIT-04)', () => {
  it('enforces 44px touch target on .passwordControl .iconButton below 1024px', () => {
    const css = readFileSync(
      join(__dirname, '../../components/ui/primitives.module.css'),
      'utf8',
    );
    expect(css).toMatch(/@media\s*\(max-width:\s*1023px\)/);
    expect(css).toMatch(
      /\.passwordControl\s+\.iconButton\s*\{[^}]*inline-size:\s*var\(--hit-min,\s*44px\)/s,
    );
  });
});

describe('P19W ManualClientForm (jsdom)', () => {
  let dom: JSDOM;
  let host: HTMLElement;
  let root: Root;
  const saved = new Map<string, PropertyDescriptor | undefined>();
  const offers = [
    {
      value: 'offer-1',
      label: 'Promotional · 30 days',
      description: 'EGP 1,000.00',
      price: '100000',
      currency: 'EGP',
    },
  ];

  beforeEach(() => {
    mocks.create.mockReset();
    dom = new JSDOM(
      '<!doctype html><html><body><div id="r"></div></body></html>',
      {
        url: 'http://localhost/',
        pretendToBeVisual: true,
      },
    );
    const g: Record<string, unknown> = {
      window: dom.window,
      document: dom.window.document,
      navigator: dom.window.navigator,
      Element: dom.window.Element,
      HTMLElement: dom.window.HTMLElement,
      HTMLInputElement: dom.window.HTMLInputElement,
      HTMLSelectElement: dom.window.HTMLSelectElement,
      HTMLFormElement: dom.window.HTMLFormElement,
      HTMLButtonElement: dom.window.HTMLButtonElement,
      Event: dom.window.Event,
      MouseEvent: dom.window.MouseEvent,
      getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
      requestAnimationFrame: (cb: FrameRequestCallback) =>
        setTimeout(() => cb(0), 0),
      IS_REACT_ACT_ENVIRONMENT: true,
    };
    for (const [k, v] of Object.entries(g)) {
      saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
      Object.defineProperty(globalThis, k, { configurable: true, value: v });
    }
    host = dom.window.document.getElementById('r')!;
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    dom.window.close();
    for (const [k, d] of saved) {
      if (d) Object.defineProperty(globalThis, k, d);
      else Reflect.deleteProperty(globalThis, k);
    }
    saved.clear();
  });

  const mount = async (locale: 'en' | 'ar' = 'en') =>
    act(async () => {
      root.render(
        createElement(ManualClientForm, {
          workspaceId: ws,
          locale,
          countries: phoneCountryOptions(locale),
          offers,
        } as never),
      );
    });
  const clickText = async (text: string) => {
    const el = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(text),
    );
    expect(el, `button "${text}"`).toBeDefined();
    await act(async () => {
      el!.click();
    });
  };

  it('starts on the package step and shows nothing from later steps', async () => {
    await mount();
    const m = getMessages('en');
    expect(host.textContent).toContain(m['s93.add.step.package']);
    expect(host.querySelector('input[type="password"]')).toBeNull();
    expect(host.querySelector('[role="progressbar"]')).not.toBeNull();
  });

  it('blocks Continue without a package: shows the alert and never calls the server', async () => {
    await mount();
    const m = getMessages('en');
    await clickText(m['s93.add.continue']);
    const alert = host.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain(m['s93.add.errPackage']);
    expect(host.querySelector('input[type="password"]')).toBeNull();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('renders RTL with Egyptian Arabic copy', async () => {
    await mount('ar');
    const m = getMessages('ar');
    expect(host.textContent).toContain(m['s93.add.step.package']);
    expect(host.querySelector('form')?.getAttribute('dir') ?? '').toBeDefined();
    expect(host.innerHTML).toContain('rotate-180');
  });

  it('CRIT-11: submitting form on step 0 advances/validates without calling createManualClientAction', async () => {
    await mount('en');
    const m = getMessages('en');
    const form = host.querySelector('form')!;
    await act(async () => {
      form.dispatchEvent(
        new dom.window.Event('submit', { bubbles: true, cancelable: true }),
      );
    });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      m['s93.add.errPackage'],
    );
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('CRIT-03 & CRIT-07: localizes phone placeholder in AR and reflects Split vs Pay in full in Step 3 Review', async () => {
    await mount('ar');
    const mAr = getMessages('ar');
    const mEn = getMessages('en');
    const selectPackage = async () => {
      const nativeSelect = host.querySelector('select')!;
      expect(nativeSelect).not.toBeNull();
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(
          dom.window.HTMLSelectElement.prototype,
          'value',
        )!.set!;
        setter.call(nativeSelect, 'offer-1');
        nativeSelect.dispatchEvent(
          new dom.window.Event('change', { bubbles: true }),
        );
      });
    };
    await selectPackage();
    await clickText(mAr['s93.add.continue']);

    const phoneInput =
      host.querySelector<HTMLInputElement>('#add-client-phone');
    expect(phoneInput).not.toBeNull();
    // D02-PD-001: the placeholder is an example number, not a repeat of the label.
    expect(phoneInput!.getAttribute('placeholder')).toBe(
      mAr['s93.add.phonePlaceholder'],
    );
    expect(phoneInput!.getAttribute('placeholder')).not.toBe(
      mEn['s93.add.phonePlaceholder'],
    );
    expect(host.innerHTML).toContain('<bdi dir="ltr">+20</bdi>');

    // Fill valid Step 1 fields to reach Step 3 Review
    const triggerReactChange = async (
      el: HTMLInputElement | HTMLSelectElement,
      val: string,
    ) => {
      await act(async () => {
        const proto =
          el instanceof dom.window.HTMLSelectElement
            ? dom.window.HTMLSelectElement.prototype
            : dom.window.HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, val);
        const key = Object.keys(el).find((k) => k.startsWith('__reactProps'));
        expect(key, 'reactProps').toBeDefined();
        const props = (
          el as unknown as Record<
            string,
            {
              onChange?: (e: {
                currentTarget: typeof el;
                target: typeof el;
              }) => void;
            }
          >
        )[key!];
        props?.onChange?.({ currentTarget: el, target: el });
      });
    };
    const fillInput = async (selector: string, val: string) => {
      const el = host.querySelector<HTMLInputElement>(selector)!;
      expect(el, selector).not.toBeNull();
      await triggerReactChange(el, val);
    };
    const setSelect = async (index: number, val: string) => {
      const sel = host.querySelectorAll<HTMLSelectElement>('select')[index]!;
      expect(sel, `select[${index}]`).not.toBeNull();
      await triggerReactChange(sel, val);
    };

    await fillInput('[data-field="name"] input', 'Ahmed Mohamed Hassan');
    await setSelect(0, '10');
    await setSelect(1, '5');
    await setSelect(2, '1995');
    await fillInput('[data-field="username"] input', 'ahmed.hassan');
    await fillInput('[data-field="password"] input', 'ValidPass123!');
    await fillInput('[data-field="email"] input', 'ahmed@example.com');
    await fillInput('#add-client-phone', '1012345678');

    await clickText(mAr['s93.add.continue']);

    const review = host.querySelector(
      `[aria-label="${mAr['s93.add.review']}"]`,
    )!;
    expect(review).not.toBeNull();
    expect(review.textContent).toContain(mAr['s93.add.payFull']);

    // Switch to Split the price: Review must immediately reflect Split (never Pay in full)
    await clickText(mAr['s93.add.paySplit']);
    expect(review.textContent).toContain(mAr['s93.add.paySplit']);
    expect(review.textContent).not.toContain(mAr['s93.add.payFull']);

    // Filling upfront produces valid 2-row schedule -> Review shows Split · 2
    await fillInput('[data-installment-schedule] input', '40000');
    expect(review.textContent).toContain(`${mAr['s93.add.paySplit']} · 2`);

    // Switching back to Pay in full restores Pay in full
    await clickText(mAr['s93.add.payFull']);
    expect(review.textContent).toContain(mAr['s93.add.payFull']);
    expect(review.textContent).not.toContain(mAr['s93.add.paySplit']);
  });
});

describe('P19W /clients/add page gate', () => {
  beforeEach(() => {
    mocks.actor.mockReset();
    mocks.cookies.mockResolvedValue({ get: () => undefined });
    mocks.session.mockReset();
    mocks.links.mockReset();
    mocks.session.mockResolvedValue(null);
  });

  it('404s for a missing or malformed workspace id', async () => {
    mocks.actor.mockResolvedValue({
      userId: ws,
      role: 'workspace_owner',
      activeWorkspaceIds: [ws],
    });
    await expect(
      AddClientPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(
      AddClientPage({ searchParams: Promise.resolve({ workspace: 'nope' }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('404s for an unknown method and for a role without approve_registration', async () => {
    mocks.actor.mockResolvedValue({
      userId: ws,
      role: 'workspace_owner',
      activeWorkspaceIds: [ws],
    });
    await expect(
      AddClientPage({
        searchParams: Promise.resolve({ workspace: ws, method: 'other' }),
      }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
    for (const role of ['trainer', 'sales']) {
      mocks.actor.mockResolvedValue({
        userId: ws,
        role,
        activeWorkspaceIds: [ws],
      });
      await expect(
        AddClientPage({ searchParams: Promise.resolve({ workspace: ws }) }),
      ).rejects.toThrow('NEXT_NOT_FOUND');
    }
    expect(mocks.links).not.toHaveBeenCalled();
  });

  it('404s for a workspace outside the actor scope', async () => {
    mocks.actor.mockResolvedValue({
      userId: ws,
      role: 'workspace_owner',
      activeWorkspaceIds: ['00000000-0000-0000-0000-0000000000b2'],
    });
    await expect(
      AddClientPage({ searchParams: Promise.resolve({ workspace: ws }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('opens the window over the list, for this gym and nothing else', async () => {
    mocks.actor.mockResolvedValue({
      userId: ws,
      role: 'workspace_owner',
      activeWorkspaceIds: [ws],
    });
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'eq']) q[m] = vi.fn(() => q);
    q.maybeSingle = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: ws }, error: null })
      .mockResolvedValueOnce({ data: { id: ws }, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    mocks.session.mockResolvedValue({ from: () => q });
    for (const method of [undefined, 'manual'])
      await expect(
        AddClientPage({
          searchParams: Promise.resolve({
            workspace: ws,
            method,
            next: 'https://elsewhere.example',
          } as never),
        }),
      ).rejects.toThrow(`NEXT_REDIRECT /clients?workspace=${ws}&add=client`);
    /* A gym that is not there is not found. */
    await expect(
      AddClientPage({ searchParams: Promise.resolve({ workspace: ws }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
