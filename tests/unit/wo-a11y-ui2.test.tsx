import { readFileSync } from 'node:fs';
import { act, createElement } from 'react';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { contrastRatio } from '../../lib/design/color';
import { useFlip } from '../../components/clients-table/Flip';
import {
  MorphingPopover,
  MorphingPopoverContent,
  MorphingPopoverTrigger,
} from '../../components/client-record/morphing-popover';

const read = (path: string) => readFileSync(path, 'utf8');

/* ---------- jsdom harness ---------- */
let dom: JSDOM;
let root: import('react-dom/client').Root;
let container: HTMLElement;
let globals: Map<string, PropertyDescriptor | undefined>;

beforeEach(async () => {
  dom = new JSDOM(
    '<!doctype html><html><body><div id="root"></div></body></html>',
    {
      url: 'http://localhost/',
      pretendToBeVisual: true,
    },
  );
  const w = dom.window as unknown as Record<string, unknown>;
  const currentGlobals: Record<string, unknown> = {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
    KeyboardEvent: dom.window.KeyboardEvent,
    MouseEvent: dom.window.MouseEvent,
    requestAnimationFrame: (cb: FrameRequestCallback) =>
      setTimeout(() => cb(0), 0) as unknown as number,
    cancelAnimationFrame: (id: number) => clearTimeout(id),
    matchMedia: () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    }),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  void w;
  globals = new Map(
    Object.keys(currentGlobals).map((key) => [
      key,
      Object.getOwnPropertyDescriptor(globalThis, key),
    ]),
  );
  for (const [key, value] of Object.entries(currentGlobals)) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const { createRoot } = await import('react-dom/client');
  container = dom.window.document.getElementById('root') as HTMLElement;
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [key, descriptor] of globals ?? []) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

const flush = () => act(async () => new Promise((r) => setTimeout(r, 20)));

/* ---------- D02-004: keyboard username switch ---------- */
describe('D02-004 username switch is a keyboard-operable toggle', () => {
  function Probe() {
    const flip = useFlip(false);
    return createElement(
      'button',
      {
        type: 'button',
        'aria-pressed': flip.pinned,
        'data-active': String(flip.active),
        onClick: (event: { detail: number }) => {
          if (event.detail === 0) flip.toggle();
          else flip.tap();
        },
      },
      'username',
    );
  }

  it('Enter/Space activation (click detail 0) toggles aria-pressed and the flipped face', async () => {
    await act(async () => root.render(createElement(Probe)));
    const button = container.querySelector('button') as HTMLButtonElement;
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.dataset.active).toBe('false');
    await act(async () => button.click()); // jsdom click() has detail 0 = keyboard-style activation
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.dataset.active).toBe('true');
    await act(async () => button.click());
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  it('ClientsTable renders the username as a real button, not a click-only span', () => {
    const src = read('components/clients-table/ClientsTable.tsx');
    expect(src).toMatch(/<button\s+type="button"\s+className="ct-username"/);
    expect(src).not.toMatch(/<span className="ct-username" onClick/);
    expect(read('components/clients-table/clients-table.css')).toMatch(
      /\.ct-username:focus-visible/,
    );
  });
});

/* ---------- D02-013: popover focus trap ---------- */
describe('D02-013 client details dialog keeps Tab inside', () => {
  it('Shift+Tab from the dialog shell wraps to the last control; Tab from the last wraps to the first', async () => {
    dom.window.HTMLElement.prototype.getClientRects = function () {
      return [{}] as unknown as DOMRectList;
    };
    await act(async () =>
      root.render(
        createElement(
          MorphingPopover as unknown as React.ElementType,
          { defaultOpen: true },
          createElement(
            MorphingPopoverTrigger as unknown as React.ElementType,
            null,
            'open',
          ),
          createElement(
            MorphingPopoverContent as unknown as React.ElementType,
            { 'aria-label': 'details' },
            createElement('button', { id: 'a' }, 'a'),
            createElement('button', { id: 'b' }, 'b'),
          ),
        ),
      ),
    );
    await flush();
    const shell = container.querySelector('[role="dialog"]') as HTMLElement;
    const a = container.querySelector('#a') as HTMLElement;
    const b = container.querySelector('#b') as HTMLElement;
    expect(shell).toBeTruthy();

    shell.focus();
    const shiftTab = new dom.window.KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    dom.window.document.dispatchEvent(shiftTab);
    expect(shiftTab.defaultPrevented).toBe(true);
    expect(dom.window.document.activeElement).toBe(b);

    const tab = new dom.window.KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    });
    dom.window.document.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(dom.window.document.activeElement).toBe(a);
  });
});

/* ---------- D02-012 / D02-015 / D02-002 / D01-001 / D02-006: contracts ---------- */
describe('structural contracts', () => {
  it('D02-012: Priorities dialog focuses on open, is modal and contains Tab', () => {
    const src = read('components/priorities/BellPanel.tsx');
    expect(src).toContain('aria-modal="true"');
    expect(src).toMatch(/querySelector<HTMLElement>\('\.bp-h \.ib'\)/);
    expect(src).toMatch(/event\.key === 'Tab'/);
  });

  it('D02-015: Escape on the status popover cannot be undone by the focus return', () => {
    const src = read('components/client-record/ExpiryStatus.tsx');
    expect(src).toContain('suppressFocusOpen');
    expect(src).toContain('onEscapeKeyDown');
    expect(src).toMatch(/aria-label=\{copy\.title\}/);
  });

  it('D02-002: login smoke has a theme-matched fallback for WebGL failure / black output', () => {
    const src = read('components/auth/SmokeLogin.tsx');
    expect(src).toContain('data-smoke-fallback');
    expect(src).toContain('gl.readPixels');
    expect(src).toMatch(/setFallback\(\{ dark: darkRef\.current === 1 \}\)/);
  });

  it('D01-001: KPI amounts never wrap and the chart wraps below instead of squeezing the value', () => {
    expect(read('components/home/home.css')).toMatch(
      /\.home-kpi \{[^}]*white-space: nowrap/s,
    );
    const src = read('components/home/StatsCardAdapter.tsx');
    expect(src).toContain('flex-wrap');
    expect(src).toContain('min-w-[min(100%,max-content)]');
  });

  it('D02-006: client overview actions extend to a 44px hit area', () => {
    expect(read('components/client-record/overview.module.css')).toMatch(
      /\.attnAction::after \{[^}]*inset-block: -8px/s,
    );
  });
});

/* ---------- D02-005 / F01-003 / F02-*: token contrast ---------- */
describe('text token contrast (WCAG 1.4.3)', () => {
  const studio = read('components/approvals/studio/studio.css');
  const token = (block: string, name: string) =>
    new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(
      block,
    )?.[1] as `#${string}`;
  const light = studio.slice(
    studio.indexOf('--text:'),
    studio.indexOf('--text:') + 400,
  );
  const darkStart = studio.indexOf("data-theme='dark']");
  const dark = studio.slice(
    studio.indexOf('--text:', darkStart),
    studio.indexOf('--text:', darkStart) + 400,
  );

  it('approvals studio light text2/text3 pass on the tab pill, filter and panel surfaces', () => {
    for (const bg of ['#e3e3e5', '#f0f0f2', '#ffffff'] as const) {
      expect(contrastRatio(token(light, 'text2'), bg)).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(contrastRatio(token(light, 'text3'), bg)).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });

  it('approvals studio dark text3 passes on panel surfaces', () => {
    for (const bg of ['#161618', '#1a1a1b'] as const)
      expect(contrastRatio(token(dark, 'text3'), bg)).toBeGreaterThanOrEqual(
        4.5,
      );
  });

  it('app --text3 passes on revenue radio surfaces in both themes', () => {
    const m = /--text3: light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\)/i.exec(
      read('app/globals.css'),
    )!;
    expect(
      contrastRatio(m[1] as `#${string}`, '#f1f1f1'),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(m[2] as `#${string}`, '#2e2e32'),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it('registration-links amber badge and neutral badge pass on their 9% tint', () => {
    const css = read('components/registration-links/links.module.css');
    const amber = /--amber: light-dark\((#[0-9a-f]{6})/i.exec(
      css,
    )![1] as `#${string}`;
    expect(contrastRatio(amber, '#e9e2dd')).toBeGreaterThanOrEqual(4.5);
    expect(css).toContain('var(--badge, var(--sys-gray-text))');
    expect(contrastRatio('#636366', '#e4e4e6')).toBeGreaterThanOrEqual(4.5);
  });

  it('F02-007: filled check-in action keeps white-on-tint text in light theme', () => {
    expect(read('components/workforce/checkins-board/Panel.tsx')).toContain(
      "'text-on-tint!'",
    );
    expect(contrastRatio('#ffffff', '#0071e3')).toBeGreaterThanOrEqual(4.5);
  });

  it('F03-006: dark USD chart green sits in the dataviz band without touching the shared token', () => {
    const css = read('components/reports-wo/board.module.css');
    expect(css).toContain('--chart-usd: #28b84a');
    expect(css).toContain('--tone: var(--chart-usd)');
    // L of #28B84A (OKLCH) < 0.70, below the previous #30D158 (0.756).
    const lin = (c: number) =>
      c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    const oklabL = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) =>
        lin(parseInt(hex.slice(i, i + 2), 16) / 255),
      ) as [number, number, number];
      const l = Math.cbrt(
        0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b,
      );
      const m = Math.cbrt(
        0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b,
      );
      const s = Math.cbrt(
        0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b,
      );
      return 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    };
    expect(oklabL('#28b84a')).toBeLessThanOrEqual(0.7);
    expect(oklabL('#28b84a')).toBeGreaterThanOrEqual(0.48);
    expect(oklabL('#30d158')).toBeGreaterThan(0.7);
  });
});
