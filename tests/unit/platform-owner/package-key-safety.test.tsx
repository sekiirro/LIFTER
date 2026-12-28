/** @vitest-environment happy-dom */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeckContext } from '../../../components/po/deck/context';
import type { Deck } from '../../../components/po/deck/useDeck';
import { Packages } from '../../../components/po/packages/range/Packages';
import { useKeys } from '../../../components/po/packages/range/keys';
import type { Shop } from '../../../components/po/packages/range/model';
import type { Port } from '../../../components/po/packages/range/port';
import { words } from '../../../components/po/packages/range/words';

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));

vi.mock('next/navigation', () => ({
  useSearchParams: () => nav.params,
}));
vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.ComponentProps<'a'>) =>
    createElement('a', props, children),
}));
vi.mock('../../../components/po/packages/range/water', () => ({
  water: () => ({ add: () => () => {}, drop: () => {} }),
}));
vi.mock('@number-flow/react', () => ({
  default: ({ value }: { value: number }) => createElement('span', null, value),
}));

const makeShop = (onSale = false): Shop => ({
  today: '2026-12-27',
  bp: 500,
  levels: {
    1: { en: 'Silver', ar: 'سيلفر' },
    2: { en: 'Gold', ar: 'جولد' },
    3: { en: 'Platinum', ar: 'بلاتينيوم' },
  },
  periods: {
    Egypt: { from: null, to: null },
    International: { from: null, to: null },
  },
  packs: [
    {
      id: 'p1',
      market: 'Egypt',
      kind: 'Year-round',
      level: 2,
      days: 90,
      months: 3,
      onSale,
      versions: [
        {
          id: 'v1',
          n: 1,
          at: '2026-12-01T10:00:00Z',
          en: 'Gold 3M',
          ar: 'جولد ٣ شهور',
          getsEn: 'Coaching plan',
          getsAr: 'خطة تدريب',
          minor: 270000,
          currency: 'EGP',
          bp: 500,
        },
      ],
      people: [
        {
          id: 'u1',
          name: 'Mona',
          is: 'on',
          v: 1,
          end: '2027-01-10',
        },
      ],
    },
    {
      id: 'p2',
      market: 'Egypt',
      kind: 'Year-round',
      level: 1,
      days: 30,
      months: 1,
      onSale: true,
      versions: [
        {
          id: 'v2',
          n: 1,
          at: '2026-12-01T10:00:00Z',
          en: 'Silver 1M',
          ar: 'سيلفر شهر',
          getsEn: 'Starter plan',
          getsAr: 'خطة بداية',
          minor: 100000,
          currency: 'EGP',
          bp: 500,
        },
      ],
      people: [],
    },
  ],
});

const makePort = (shop: Shop) => {
  const sale = vi.fn(async (_id: string, _v: string, on: boolean) => ({
    ok: true as const,
    shop: {
      ...shop,
      packs: shop.packs.map((p) => (p.id === _id ? { ...p, onSale: on } : p)),
    },
  }));
  const port: Port = {
    read: vi.fn(async () => shop),
    publish: vi.fn(async () => ({ ok: true as const, shop })),
    create: vi.fn(async () => ({ ok: true as const, shop })),
    sale,
    days: vi.fn(async () => ({ ok: true as const, shop })),
    levels: vi.fn(async () => ({ ok: true as const, shop })),
  };
  return { port, sale };
};

let host: HTMLDivElement;
let root: Root;

const press = (
  target: EventTarget,
  init: KeyboardEventInit & { keyCode?: number },
) => {
  const e = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  if (init.keyCode !== undefined) {
    Object.defineProperty(e, 'keyCode', { value: init.keyCode });
  }
  target.dispatchEvent(e);
  return e;
};

beforeEach(() => {
  (
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute('open', '');
    };
  }
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function () {
      this.removeAttribute('open');
    };
  }
  if (!HTMLElement.prototype.showPopover) {
    HTMLElement.prototype.showPopover = function () {
      this.setAttribute('data-popover-open', '');
    };
  }
  if (!HTMLElement.prototype.hidePopover) {
    HTMLElement.prototype.hidePopover = function () {
      this.removeAttribute('data-popover-open');
    };
  }
  if (!globalThis.ResizeObserver) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  window.scrollTo = vi.fn();
  nav.params = new URLSearchParams();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('package keyboard safety', () => {
  it('focuses .pk-switch on S in single package without toggling sale or calling port.sale', async () => {
    nav.params = new URLSearchParams('p=p1');
    const shop = makeShop(false);
    const { port, sale } = makePort(shop);

    await act(async () => {
      root.render(<Packages locale="en" first={shop} port={port} />);
    });

    const sw = host.querySelector<HTMLButtonElement>('.pk-open .pk-switch')!;
    expect(sw).toBeTruthy();
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(document.activeElement).not.toBe(sw);

    await act(async () => {
      const e = press(document.body, { key: 's', code: 'KeyS' });
      expect(e.defaultPrevented).toBe(true);
    });

    expect(document.activeElement).toBe(sw);
    expect(sale).not.toHaveBeenCalled();
    expect(sw.getAttribute('aria-checked')).toBe('false');

    // Explicit click on the switch turns sale on
    await act(async () => {
      sw.click();
    });
    expect(sale).toHaveBeenCalledTimes(1);
    expect(sale).toHaveBeenCalledWith('p1', 'v1', true);
    expect(sw.getAttribute('aria-checked')).toBe('true');

    // Pressing S when already on sale only focuses .pk-switch and never opens confirmation or calls port.sale
    (document.body as HTMLElement).focus();
    await act(async () => {
      press(document.body, { key: 's', code: 'KeyS' });
    });
    expect(document.activeElement).toBe(sw);
    expect(sale).toHaveBeenCalledTimes(1);
    expect(host.querySelector('dialog[open]')).toBeNull();

    // Explicit click when on sale opens confirmation sheet; confirming calls port.sale(false)
    await act(async () => {
      sw.click();
    });
    const confirmDialog = host.querySelector<HTMLDialogElement>('dialog[open]');
    expect(confirmDialog).toBeTruthy();
    expect(sale).toHaveBeenCalledTimes(1);

    const stopBtn = Array.from(confirmDialog!.querySelectorAll('button')).find(
      (b) => b.textContent?.includes(words('en').stopYes),
    )!;
    await act(async () => {
      stopBtn.click();
    });
    expect(sale).toHaveBeenCalledTimes(2);
    expect(sale).toHaveBeenLastCalledWith('p1', 'v1', false);
  });

  it('opens help on H as an alias for ? and uses focus wording for S in EN and AR', async () => {
    expect(words('en').keys.sale.toLowerCase()).toContain('focus');
    expect(words('ar').keys.sale).toContain('ركّز');

    const shop = makeShop(true);
    const { port } = makePort(shop);
    await act(async () => {
      root.render(<Packages locale="en" first={shop} port={port} />);
    });

    expect(host.querySelector('dialog[open]')).toBeNull();
    await act(async () => {
      const e = press(document.body, { key: 'h', code: 'KeyH' });
      expect(e.defaultPrevented).toBe(true);
    });

    const helpDialog = host.querySelector<HTMLDialogElement>('dialog[open]');
    expect(helpDialog).toBeTruthy();
    expect(helpDialog?.textContent).toContain(words('en').keys.sale);
    expect(helpDialog?.textContent).toContain('?');
    expect(helpDialog?.textContent).toContain('H');
  });

  it('guards repeat, IME, fields, comboboxes, dialogs, and G-sequence collision while preserving valid shortcuts and sliders', async () => {
    vi.useFakeTimers();
    const seen: string[] = [];
    function Harness() {
      useKeys((code) => {
        seen.push(code);
        return true;
      });
      return (
        <div>
          <input type="text" data-testid="text" />
          <input type="range" data-testid="slider" />
          <select data-testid="select">
            <option value="a">A</option>
          </select>
          <div
            role="combobox"
            aria-controls="combo-list"
            aria-expanded={false}
            tabIndex={0}
            data-testid="combo"
          />
          <div contentEditable data-testid="ce" />
        </div>
      );
    }

    const renderWithDeck = async (props: {
      single?: boolean;
      hinting?: boolean;
    }) => {
      await act(async () => {
        root.render(
          <DeckContext.Provider
            value={
              {
                single: props.single ?? true,
                hinting: props.hinting ?? false,
              } as unknown as Deck
            }
          >
            <Harness />
          </DeckContext.Provider>,
        );
      });
    };

    await renderWithDeck({ single: true, hinting: false });

    // Repeat and IME are ignored
    press(document.body, { key: 's', code: 'KeyS', repeat: true });
    press(document.body, { key: 's', code: 'KeyS', isComposing: true });
    press(document.body, { key: 'Process', code: 'KeyS' });
    press(document.body, { key: 's', code: 'KeyS', keyCode: 229 });
    expect(seen).toEqual([]);

    // Text fields block letters, allow Escape and Mod+Enter
    const textInput = host.querySelector('[data-testid="text"]')!;
    press(textInput, { key: 's', code: 'KeyS' });
    expect(seen).toEqual([]);
    press(textInput, { key: 'Escape', code: 'Escape' });
    press(textInput, { key: 'Enter', code: 'Enter', ctrlKey: true });
    expect(seen).toEqual(['Escape', 'mod+Enter']);
    seen.length = 0;

    // Contenteditable blocks letters
    const ce = host.querySelector('[data-testid="ce"]')!;
    press(ce, { key: 'n', code: 'KeyN' });
    expect(seen).toEqual([]);

    // Select & combobox block letters AND Escape
    const select = host.querySelector('[data-testid="select"]')!;
    const combo = host.querySelector('[data-testid="combo"]')!;
    press(select, { key: 's', code: 'KeyS' });
    press(select, { key: 'Escape', code: 'Escape' });
    press(combo, { key: 's', code: 'KeyS' });
    press(combo, { key: 'Escape', code: 'Escape' });
    expect(seen).toEqual([]);

    // Slider allows non-arrow shortcuts (arrow keys are guarded by Packages)
    const slider = host.querySelector('[data-testid="slider"]')!;
    press(slider, { key: 'h', code: 'KeyH' });
    expect(seen).toEqual(['KeyH']);
    seen.length = 0;

    // G sequence collision: 1600ms shell timeout
    press(document.body, { key: 'g', code: 'KeyG' });
    vi.advanceTimersByTime(1500);
    press(document.body, { key: 's', code: 'KeyS' });
    expect(seen).toEqual([]);

    // After 1600ms, S works again
    press(document.body, { key: 'g', code: 'KeyG' });
    vi.advanceTimersByTime(1650);
    press(document.body, { key: 's', code: 'KeyS' });
    expect(seen).toEqual(['KeyS']);
    seen.length = 0;

    // Shift during G sequence keeps sequence open for the next key
    press(document.body, { key: 'g', code: 'KeyG' });
    press(document.body, { key: 'Shift', code: 'ShiftLeft', shiftKey: true });
    press(document.body, { key: '?', code: 'Slash', shiftKey: true });
    expect(seen).toEqual([]);

    // Shell hinting via useDeckContext blocks page shortcuts even without local KeyG
    await renderWithDeck({ single: true, hinting: true });
    press(document.body, { key: 's', code: 'KeyS' });
    expect(seen).toEqual([]);

    // Open modal/dialog blocks shortcuts
    await renderWithDeck({ single: true, hinting: false });
    const modal = document.createElement('div');
    modal.setAttribute('aria-modal', 'true');
    document.body.append(modal);
    press(document.body, { key: 'n', code: 'KeyN' });
    expect(seen).toEqual([]);
    modal.remove();

    // Valid shortcut works when clear
    press(document.body, { key: 'n', code: 'KeyN' });
    expect(seen).toEqual(['KeyN']);
  });
});
