import { act, createElement } from 'react';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LabFrame, resolvePanelSizes } from '../../components/lab/LabFrame';

let dom: JSDOM;
let root: { render: (node: React.ReactNode) => void; unmount: () => void };
let container: HTMLElement;
let globals: Map<string, PropertyDescriptor | undefined>;

beforeEach(async () => {
  dom = new JSDOM(
    '<!doctype html><html><body><div id="root"></div></body></html>',
    {
      url: 'http://localhost/',
    },
  );
  const current: Record<string, unknown> = {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    Event: dom.window.Event,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  globals = new Map(
    Object.keys(current).map((k) => [
      k,
      Object.getOwnPropertyDescriptor(globalThis, k),
    ]),
  );
  for (const [k, v] of Object.entries(current))
    Object.defineProperty(globalThis, k, { configurable: true, value: v });
  const { createRoot } = await import('react-dom/client');
  container = dom.window.document.getElementById('root') as HTMLElement;
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [k, d] of globals ?? []) {
    if (d) Object.defineProperty(globalThis, k, d);
    else Reflect.deleteProperty(globalThis, k);
  }
});

const labels = {
  group: 'Panels',
  back: 'Back',
  resize: (p: string) => `Resize ${p}`,
  collapse: (p: string) => `Collapse ${p}`,
  expand: (p: string) => `Expand ${p}`,
};

async function mount(dir: 'ltr' | 'rtl', step = 0) {
  class FakeResizeObserver {
    constructor(
      private cb: (entries: { contentRect: { width: number } }[]) => void,
    ) {}
    observe() {
      this.cb([{ contentRect: { width: 1280 } }]);
    }
    disconnect() {}
  }
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    value: FakeResizeObserver,
  });
  await act(async () =>
    root.render(
      createElement(LabFrame, {
        dir,
        step,
        onStepChange: () => {},
        labels,
        ariaLabel: 'Lab',
        panels: [
          {
            id: 'a',
            label: 'A',
            node: 'a',
            defaultSize: 280,
            minSize: 200,
            maxSize: 400,
            collapsible: true,
          },
          {
            id: 'b',
            label: 'B',
            node: 'b',
            defaultSize: 300,
            minSize: 200,
            maxSize: 400,
          },
          { id: 'c', label: 'C', node: 'c' },
        ],
      }),
    ),
  );
}

function key(el: Element, k: string, shiftKey = false) {
  return act(async () => {
    el.dispatchEvent(
      new dom.window.KeyboardEvent('keydown', {
        key: k,
        shiftKey,
        bubbles: true,
      }),
    );
  });
}

describe('LabFrame splitter', () => {
  it('exposes two separators with value/min/max and a label', async () => {
    await mount('ltr');
    const seps = container.querySelectorAll('[role="separator"]');
    expect(seps).toHaveLength(2);
    expect(seps[0]!.getAttribute('aria-valuenow')).toBe('280');
    expect(seps[0]!.getAttribute('aria-valuemin')).toBe('200');
    expect(seps[0]!.getAttribute('aria-label')).toBe('Resize A');
    expect(seps[0]!.getAttribute('tabindex')).toBe('0');
  });

  it('grows with ArrowRight in LTR and ArrowLeft in RTL, 16px per press, 64px with Shift', async () => {
    await mount('ltr');
    let sep = container.querySelectorAll('[role="separator"]')[0]!;
    await key(sep, 'ArrowRight');
    expect(sep.getAttribute('aria-valuenow')).toBe('296');
    await key(sep, 'ArrowRight', true);
    expect(sep.getAttribute('aria-valuenow')).toBe('360');
    await act(async () => root.unmount());
    const { createRoot } = await import('react-dom/client');
    root = createRoot(container);
    await mount('rtl');
    sep = container.querySelectorAll('[role="separator"]')[0]!;
    await key(sep, 'ArrowRight');
    expect(sep.getAttribute('aria-valuenow')).toBe('264');
    await key(sep, 'ArrowLeft');
    expect(sep.getAttribute('aria-valuenow')).toBe('280');
  });

  it('clamps to max and min with End and Home', async () => {
    await mount('ltr');
    const sep = container.querySelectorAll('[role="separator"]')[1]!;
    await key(sep, 'End');
    expect(Number(sep.getAttribute('aria-valuenow'))).toBe(
      Number(sep.getAttribute('aria-valuemax')),
    );
    await key(sep, 'Home');
    expect(sep.getAttribute('aria-valuenow')).toBe('200');
  });

  it('collapses a collapsible panel with Enter and offers an expand rail', async () => {
    await mount('ltr');
    const sep = container.querySelectorAll('[role="separator"]')[0]!;
    await key(sep, 'Enter');
    expect(container.querySelector('.lab-rail')).not.toBeNull();
    expect(sep.getAttribute('aria-valuenow')).toBe('0');
    await key(sep, 'Enter');
    expect(container.querySelector('.lab-rail')).toBeNull();
  });

  it('marks only the current step panel active for the mobile drill-down', async () => {
    await mount('ltr', 1);
    const active = container.querySelectorAll('.lab-slot[data-active]');
    expect(active).toHaveLength(1);
    expect(active[0]!.getAttribute('data-slot')).toBe('b');
  });

  it('clamps persisted oversized widths on load and viewport shrink so flex panel keeps >= 320px (S06-01)', async () => {
    const panels = [
      {
        id: 'a',
        label: 'A',
        node: 'a',
        defaultSize: 280,
        minSize: 220,
        maxSize: 420,
        collapsible: true,
      },
      {
        id: 'b',
        label: 'B',
        node: 'b',
        defaultSize: 340,
        minSize: 260,
        maxSize: 520,
        collapsible: true,
      },
      { id: 'c', label: 'C', node: 'c' },
    ];
    // Oversized persisted values (e.g. 900, 900) clamped to panel maxes and frame budget
    const at960 = resolvePanelSizes(panels, [420, 520], [false, false], 960);
    // 960 - 320 (flex) - 24 (2 seps) = 616 budget
    expect(at960[0]! + at960[1]!).toBeLessThanOrEqual(960 - 320 - 24);
    expect(at960[0]!).toBeGreaterThanOrEqual(220);
    expect(at960[1]!).toBeGreaterThanOrEqual(260);

    // Extreme shrink at 900px still leaves >= 320px for panel C
    const at900 = resolvePanelSizes(panels, [420, 384], [false, false], 900);
    expect(900 - at900[0]! - at900[1]! - 24).toBeGreaterThanOrEqual(320);

    // Persisted localStorage values are clamped on mount and re-clamped on resize
    let resizeCb:
      ((entries: { contentRect: { width: number } }[]) => void) | null = null;
    class ControllableRO {
      constructor(cb: (entries: { contentRect: { width: number } }[]) => void) {
        resizeCb = cb;
      }
      observe() {
        resizeCb?.([{ contentRect: { width: 1200 } }]);
      }
      disconnect() {}
    }
    Object.defineProperty(globalThis, 'ResizeObserver', {
      configurable: true,
      value: ControllableRO,
    });
    dom.window.localStorage.setItem(
      'lab.test.clamp',
      JSON.stringify({ sizes: [420, 520], collapsed: [false, false] }),
    );
    await act(async () =>
      root.render(
        createElement(LabFrame, {
          dir: 'ltr',
          step: 0,
          onStepChange: () => {},
          labels,
          storageKey: 'lab.test.clamp',
          ariaLabel: 'Lab',
          panels,
        }),
      ),
    );
    let seps = container.querySelectorAll('[role="separator"]');
    const sumBefore =
      Number(seps[0]!.getAttribute('aria-valuenow')) +
      Number(seps[1]!.getAttribute('aria-valuenow'));
    expect(1200 - sumBefore - 24).toBeGreaterThanOrEqual(320);

    await act(async () => {
      resizeCb?.([{ contentRect: { width: 920 } }]);
    });
    seps = container.querySelectorAll('[role="separator"]');
    const sumAfter =
      Number(seps[0]!.getAttribute('aria-valuenow')) +
      Number(seps[1]!.getAttribute('aria-valuenow'));
    expect(920 - sumAfter - 24).toBeGreaterThanOrEqual(320);
  });

  it('mounts active panel content in drill-down even when collapsed on desktop, and restores rail on desktop (S06-02)', async () => {
    let resizeCb:
      ((entries: { contentRect: { width: number } }[]) => void) | null = null;
    class ControllableRO {
      constructor(cb: (entries: { contentRect: { width: number } }[]) => void) {
        resizeCb = cb;
      }
      observe() {
        resizeCb?.([{ contentRect: { width: 1280 } }]);
      }
      disconnect() {}
    }
    Object.defineProperty(globalThis, 'ResizeObserver', {
      configurable: true,
      value: ControllableRO,
    });
    dom.window.localStorage.setItem(
      'lab.test.collapse',
      JSON.stringify({ sizes: [280, 340], collapsed: [false, true] }),
    );
    await act(async () =>
      root.render(
        createElement(LabFrame, {
          dir: 'ltr',
          step: 1,
          onStepChange: () => {},
          labels,
          storageKey: 'lab.test.collapse',
          ariaLabel: 'Lab',
          panels: [
            {
              id: 'a',
              label: 'A',
              node: 'panel-a',
              defaultSize: 280,
              collapsible: true,
            },
            {
              id: 'b',
              label: 'B',
              node: 'panel-b-content',
              defaultSize: 340,
              collapsible: true,
            },
            { id: 'c', label: 'C', node: 'panel-c' },
          ],
        }),
      ),
    );
    // Desktop: panel B is collapsed to rail
    expect(container.querySelector('.lab-rail')).not.toBeNull();
    expect(container.textContent).not.toContain('panel-b-content');

    // Narrow to mobile (390px): active step 1 mounts full content, no rail
    await act(async () => {
      resizeCb?.([{ contentRect: { width: 390 } }]);
    });
    expect(container.querySelector('.lab-rail')).toBeNull();
    expect(container.textContent).toContain('panel-b-content');

    // Return to desktop (1280px): collapsed rail is restored
    await act(async () => {
      resizeCb?.([{ contentRect: { width: 1280 } }]);
    });
    expect(container.querySelector('.lab-rail')).not.toBeNull();
  });

  it('keeps separator aria-valuenow in range when collapsed and links both adjacent panels (S06-09)', async () => {
    await mount('ltr');
    const seps = container.querySelectorAll('[role="separator"]');
    expect(seps[1]!.getAttribute('aria-controls')?.split(' ')).toHaveLength(2);
    await key(seps[0]!, 'Enter');
    expect(seps[0]!.getAttribute('aria-valuemin')).toBe('0');
    expect(seps[0]!.getAttribute('aria-valuenow')).toBe('0');
    expect(seps[0]!.getAttribute('aria-valuetext')).toBe('Collapsed');
  });
});
