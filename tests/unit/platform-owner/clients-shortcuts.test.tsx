/** @vitest-environment happy-dom */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeckContext } from '../../../components/po/deck/context';
import type { Deck } from '../../../components/po/deck/useDeck';
import { KeysSheet } from '../../../components/po/clients/Keys';
import {
  FileProvider,
  LangProvider,
  type File,
} from '../../../components/po/clients/kit';
import type { Client } from '../../../components/po/clients/model';
import { Notes } from '../../../components/po/clients/Notes';
import type { Port } from '../../../components/po/clients/port';
import { Record as ClientRecord } from '../../../components/po/clients/Record';
import { useKeys } from '../../../components/po/clients/vis';

const nav = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  params: new URLSearchParams(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh }),
  useSearchParams: () => nav.params,
}));

vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.ComponentProps<'a'>) =>
    createElement('a', props, children),
}));

const makeClient = (overrides: Partial<Client> = {}): Client => ({
  id: 'c1',
  ws: 'ws1',
  wsName: 'Iron Gym',
  me: 'po1',
  today: '2026-12-27',
  now: Date.parse('2026-12-27T12:00:00Z'),
  name: 'Nadia Hassan',
  username: 'nadia',
  telegram: 'nadia_tg',
  code: 'CL-101',
  life: 'active',
  approved: true,
  closed: false,
  goal: null,
  near: null,
  joined: '2026-11-01',
  from: null,
  coach: 'coach1',
  people: {
    po1: {
      id: 'po1',
      name: 'Owner',
      role: 'platform_owner',
      look: null,
      here: true,
    },
    coach1: {
      id: 'coach1',
      name: 'Coach Ali',
      role: 'trainer',
      look: null,
      here: true,
    },
  },
  twins: [],
  terms: [
    {
      id: 't1',
      how: 'first',
      pack: { id: 'p1', version: 'v1', name: 'Gold 3M', days: 90, tier: 2 },
      start: '2026-11-01',
      end: '2027-01-30',
      contract: '2027-01-30',
      minor: 300000,
      cur: 'EGP',
      was: [],
      payments: [],
      freezes: [],
      checkins: [],
      cells: [],
    },
  ],
  weeks: [],
  metrics: [],
  asked: [],
  notes: [
    {
      id: 'n1',
      by: 'po1',
      name: 'Owner',
      on: '2026-12-20T10:00:00Z',
      edited: null,
      pinned: null,
      gone: false,
      text: 'Initial note',
    },
  ],
  moreNotes: false,
  notesFailed: false,
  workout: null,
  nutrition: null,
  plansFailed: false,
  intake: { state: 'none', form: null, choices: [], failed: false },
  sub: null,
  refund: null,
  past: {
    terms: 0,
    count: 1,
    since: '2026-11-01',
    money: [],
    pays: 0,
    reviews: 0,
    ice: [],
    readings: null,
  },
  events: [],
  ...overrides,
});

const makePort = (): Port => ({
  read: vi.fn(async () => null),
  answers: vi.fn(async () => null),
  olderTerms: vi.fn(async () => null),
  olderReadings: vi.fn(async () => null),
  searchNotes: vi.fn(async () => null),
  olderNotes: vi.fn(async () => null),
  freeze: vi.fn(async () => ({ ok: true as const })),
  stopFreeze: vi.fn(async () => ({ ok: true as const })),
  undoFreeze: vi.fn(async () => ({ ok: true as const })),
  renew: vi.fn(async () => ({ ok: true as const })),
  less: {
    offers: vi.fn(async () => null),
    plan: vi.fn(async () => ({ ok: true as const })),
    move: vi.fn(async () => ({ ok: true as const })),
    drop: vi.fn(async () => ({ ok: true as const })),
  },
  addReading: vi.fn(async () => ({ ok: true as const })),
  correct: vi.fn(async () => ({ ok: true as const })),
  reviewed: vi.fn(async () => ({ ok: true as const })),
  addNote: vi.fn(async () => ({ ok: true as const, id: 'n2' })),
  editNote: vi.fn(async () => ({ ok: true as const })),
  pinNote: vi.fn(async () => ({ ok: true as const })),
  dropNote: vi.fn(async () => ({ ok: true as const })),
  goal: vi.fn(async () => ({ ok: true as const })),
  coach: vi.fn(async () => ({ ok: true as const })),
  intake: vi.fn(async () => ({ ok: true as const })),
  recovery: vi.fn(async () => ({
    ok: true as const,
    link: 'https://example.test/r',
  })),
});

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
  if (!globalThis.ResizeObserver) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (!globalThis.IntersectionObserver) {
    globalThis.IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
      root = null;
      rootMargin = '';
      thresholds = [];
    } as unknown as typeof IntersectionObserver;
  }
  if (!HTMLElement.prototype.scrollIntoView) {
    HTMLElement.prototype.scrollIntoView = vi.fn();
  }
  Element.prototype.animate = vi.fn(() => ({
    cancel: vi.fn(),
    finish: vi.fn(),
    pause: vi.fn(),
    play: vi.fn(),
    reverse: vi.fn(),
    updatePlaybackRate: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    finished: Promise.resolve(),
    ready: Promise.resolve(),
    playState: 'finished',
    currentTime: 0,
    startTime: 0,
    playbackRate: 1,
    onfinish: null,
    oncancel: null,
  })) as unknown as typeof Element.prototype.animate;
  window.matchMedia = vi.fn().mockReturnValue({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  localStorage.clear();
  sessionStorage.clear();
  nav.push.mockReset();
  nav.refresh.mockReset();
  nav.params = new URLSearchParams();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
  localStorage.clear();
  sessionStorage.clear();
  vi.clearAllMocks();
});

describe('Clients keyboard shortcuts', () => {
  it('syncs KeysSheet preference with Deck single/setSingle and preserves non-Deck localStorage', async () => {
    const setSingle = vi.fn();
    localStorage.setItem('clients:keys', 'off');
    const seen: string[] = [];

    function Harness() {
      useKeys({ KeyJ: () => void seen.push('J') });
      return (
        <LangProvider value="en">
          <KeysSheet where="list" />
        </LangProvider>
      );
    }

    // Inside Deck: deck.single (true) wins over stale localStorage 'clients:keys'
    await act(async () => {
      root.render(
        <DeckContext.Provider
          value={{ single: true, setSingle, hinting: false } as unknown as Deck}
        >
          <Harness />
        </DeckContext.Provider>,
      );
    });

    press(document.body, { key: 'j', code: 'KeyJ' });
    expect(seen).toEqual(['J']);

    // Open KeysSheet via button and toggle off -> calls deck.setSingle(false), leaves clients:keys untouched
    const btn = host.querySelector<HTMLButtonElement>('button[data-keys]')!;
    await act(async () => {
      btn.click();
    });
    const checkbox = document.querySelector<HTMLInputElement>(
      '.keys-off input[type="checkbox"]',
    )!;
    expect(checkbox.checked).toBe(true);

    await act(async () => {
      checkbox.click();
    });
    expect(setSingle).toHaveBeenCalledWith(false);

    // When Deck single is false, H/?/J are blocked
    await act(async () => {
      root.render(
        <DeckContext.Provider
          value={
            { single: false, setSingle, hinting: false } as unknown as Deck
          }
        >
          <Harness />
        </DeckContext.Provider>,
      );
    });
    seen.length = 0;
    press(document.body, { key: 'j', code: 'KeyJ' });
    press(document.body, { key: 'h', code: 'KeyH' });
    press(document.body, { key: '?', code: 'Slash', shiftKey: true });
    expect(seen).toEqual([]);

    // Non-Deck consumer uses localStorage 'clients:keys'
    localStorage.setItem('clients:keys', 'off');
    await act(async () => {
      root.render(<Harness />);
    });
    press(document.body, { key: 'j', code: 'KeyJ' });
    expect(seen).toEqual([]);

    await act(async () => {
      host.querySelector<HTMLButtonElement>('button[data-keys]')!.click();
    });
    const nonDeckBox = document.querySelector<HTMLInputElement>(
      '.keys-off input[type="checkbox"]',
    )!;
    expect(nonDeckBox.checked).toBe(false);
    await act(async () => {
      nonDeckBox.click();
    });
    expect(localStorage.getItem('clients:keys')).toBe('on');

    // Close dialog then verify J works again
    const closeBtn = document.querySelector<HTMLButtonElement>('.cd-x')!;
    await act(async () => {
      closeBtn.click();
    });
    press(document.body, { key: 'j', code: 'KeyJ' });
    expect(seen).toEqual(['J']);
  });

  it('opens KeysSheet on H, ?, and physical Arabic keys without hijacking / or Shift+H', async () => {
    await act(async () => {
      root.render(
        <LangProvider value="ar">
          <KeysSheet where="overview" />
        </LangProvider>,
      );
    });

    // Unshifted Slash and Shift+KeyH must not open KeysSheet
    let e = press(document.body, { key: '/', code: 'Slash' });
    expect(e.defaultPrevented).toBe(false);
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    e = press(document.body, { key: 'H', code: 'KeyH', shiftKey: true });
    expect(e.defaultPrevented).toBe(false);
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    // Physical Arabic KeyH ('ا') opens KeysSheet
    await act(async () => {
      e = press(document.body, { key: 'ا', code: 'KeyH' });
    });
    expect(e.defaultPrevented).toBe(true);
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();

    await act(async () => {
      document.querySelector<HTMLButtonElement>('.cd-x')!.click();
    });
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    // Physical Arabic Shift+Slash ('؟') opens KeysSheet
    await act(async () => {
      e = press(document.body, { key: '؟', code: 'Slash', shiftKey: true });
    });
    expect(e.defaultPrevented).toBe(true);
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();

    await act(async () => {
      document.querySelector<HTMLButtonElement>('.cd-x')!.click();
    });

    // Logical Arabic '؟' on an alternate physical key also opens KeysSheet
    await act(async () => {
      e = press(document.body, { key: '؟', code: 'KeyM', shiftKey: true });
    });
    expect(e.defaultPrevented).toBe(true);
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();
  });

  it('respects pageKeyAllowed for IME, held keys, modifiers, overlays, and G sequence without a duplicate G timeout', async () => {
    const seen: string[] = [];
    function Harness() {
      useKeys({
        KeyJ: () => void seen.push('J'),
        KeyK: () => void seen.push('K'),
      });
      return <div />;
    }

    await act(async () => {
      root.render(<Harness />);
    });

    // Repeat, IME, modifiers, defaultPrevented blocked
    press(document.body, { key: 'j', code: 'KeyJ', repeat: true });
    press(document.body, { key: 'j', code: 'KeyJ', isComposing: true });
    press(document.body, { key: 'Process', code: 'KeyJ' });
    press(document.body, { key: 'j', code: 'KeyJ', keyCode: 229 });
    press(document.body, { key: 'j', code: 'KeyJ', ctrlKey: true });
    press(document.body, { key: 'j', code: 'KeyJ', metaKey: true });
    press(document.body, { key: 'j', code: 'KeyJ', altKey: true });
    expect(seen).toEqual([]);

    // Open menu/dialog blocks
    const menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    document.body.append(menu);
    press(document.body, { key: 'j', code: 'KeyJ' });
    expect(seen).toEqual([]);
    menu.remove();

    // G pending controlled solely by pageKeyAllowed (no local KeyG timeout)
    host.dataset.platformShell = '';
    host.dataset.hinting = '';
    press(document.body, { key: 'k', code: 'KeyK' });
    expect(seen).toEqual([]);

    delete host.dataset.hinting;
    press(document.body, { key: 'g', code: 'KeyG' });
    // Immediately pressing J still works when pageKeyAllowed says G is not pending
    press(document.body, { key: 'ت', code: 'KeyJ' });
    expect(seen).toEqual(['J']);
  });

  it('preserves focused-control Enter on Overview while keeping body Enter, J/K, and Lab shortcuts', async () => {
    const c = makeClient({ goal: null });
    const port = makePort();
    const file: File = {
      c,
      port,
      act: async (what) => what(),
      answers: {},
      unread: new Set(),
      ask: vi.fn(),
      told: null,
      tell: vi.fn(),
      doubt: null,
      look: vi.fn(async () => null),
      past: { terms: '', readings: '' },
      olderTerms: vi.fn(async () => null),
      olderReadings: vi.fn(async () => {}),
      drafts: {},
      draft: vi.fn(),
    };

    await act(async () => {
      root.render(
        <LangProvider value="en">
          <FileProvider value={file}>
            <ClientRecord
              c={c}
              tab="overview"
              list=""
              from={null}
              place={{
                position: 2,
                cursors: [],
                total: 3,
                me: {
                  name: 'Nadia Hassan',
                  life: 'active',
                },
                prev: { id: 'c0', ws: 'ws1', name: 'Omar' },
                next: { id: 'c2', ws: 'ws1', name: 'Sara' },
              }}
            />
          </FileProvider>
        </LangProvider>,
      );
    });

    // Focused button on Overview must receive Enter without being swallowed by Record's Enter shortcut
    const tabBtn = host.querySelector<HTMLButtonElement>(
      'button[data-k="checkins"]',
    )!;
    tabBtn.focus();
    const focusedEnter = press(tabBtn, { key: 'Enter', code: 'Enter' });
    expect(focusedEnter.defaultPrevented).toBe(false);
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    // Body Enter on Overview triggers first step (Set a goal -> opens goal dialog)
    tabBtn.blur();
    (document.body as HTMLElement).focus();
    await act(async () => {
      const bodyEnter = press(document.body, { key: 'Enter', code: 'Enter' });
      expect(bodyEnter.defaultPrevented).toBe(true);
    });
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();

    // Close goal dialog so J/K/Digit6/Digit7 can run
    await act(async () => {
      document.querySelector<HTMLButtonElement>('.cd-x')!.click();
    });
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    // J / K navigate to next / previous client (including physical Arabic keys)
    (document.body as HTMLElement).focus();
    press(document.body, { key: 'ت', code: 'KeyJ' });
    expect(nav.push).toHaveBeenCalledWith('/clients/c2?workspace=ws1', {
      scroll: false,
    });

    press(document.body, { key: 'ن', code: 'KeyK' });
    expect(nav.push).toHaveBeenCalledWith('/clients/c0?workspace=ws1', {
      scroll: false,
    });

    // Digit6 / Digit7 open Nutrition Lab and Workout Lab
    press(document.body, { key: '٦', code: 'Digit6' });
    expect(nav.push).toHaveBeenCalledWith(
      '/clients/c1?tab=nutrition&workspace=ws1',
      {
        scroll: false,
      },
    );

    press(document.body, { key: '٧', code: 'Digit7' });
    expect(nav.push).toHaveBeenCalledWith(
      '/clients/c1?tab=workout&workspace=ws1',
      {
        scroll: false,
      },
    );
  });

  it('guards Notes compose/search and handles overlay-local Reader Ctrl+Enter safely', async () => {
    const c = makeClient();
    const port = makePort();
    let draftText = 'Hello team';
    const file: File = {
      c,
      port,
      act: async (what) => what(),
      answers: {},
      unread: new Set(),
      ask: vi.fn(),
      told: null,
      tell: vi.fn(),
      doubt: null,
      look: vi.fn(async () => null),
      past: { terms: '', readings: '' },
      olderTerms: vi.fn(async () => null),
      olderReadings: vi.fn(async () => {}),
      drafts: { 'c1:note': draftText },
      draft: vi.fn((_k, v) => {
        draftText = v;
      }),
    };

    await act(async () => {
      root.render(
        <MotionConfig reducedMotion="always">
          <LangProvider value="en">
            <FileProvider value={file}>
              <Notes c={c} />
            </FileProvider>
          </LangProvider>
        </MotionConfig>,
      );
    });

    const compose =
      host.querySelector<HTMLTextAreaElement>('.nw-sheet textarea')!;
    // IME and repeat must not submit
    await act(async () => {
      press(compose, {
        key: 'Enter',
        code: 'Enter',
        ctrlKey: true,
        repeat: true,
      });
      press(compose, {
        key: 'Enter',
        code: 'Enter',
        ctrlKey: true,
        isComposing: true,
      });
      press(compose, {
        key: 'Enter',
        code: 'Enter',
        ctrlKey: true,
        keyCode: 229,
      });
    });
    expect(port.addNote).not.toHaveBeenCalled();

    // Valid Ctrl+Enter submits
    await act(async () => {
      const e = press(compose, { key: 'Enter', code: 'Enter', ctrlKey: true });
      expect(e.defaultPrevented).toBe(true);
    });
    expect(port.addNote).toHaveBeenCalledTimes(1);

    // Search Escape ignores IME, clears on plain Escape
    const search = host.querySelector<HTMLInputElement>('.nw-find input')!;
    await act(async () => {
      search.focus();
      const e = press(search, {
        key: 'Escape',
        code: 'Escape',
        isComposing: true,
      });
      expect(e.defaultPrevented).toBe(false);
    });
    expect(document.activeElement).toBe(search);

    await act(async () => {
      const e = press(search, { key: 'Escape', code: 'Escape' });
      expect(e.defaultPrevented).toBe(true);
    });
    expect(document.activeElement).not.toBe(search);

    // Open Reader dialog -> enter edit mode -> overlay-local Ctrl+Enter saves even while dialog is open
    const noteBtn = host.querySelector<HTMLButtonElement>('.nw-note')!;
    await act(async () => {
      noteBtn.click();
    });
    const editBtn = Array.from(
      document.querySelectorAll<HTMLButtonElement>('footer button'),
    ).find((b) => b.textContent?.includes('Edit'))!;
    await act(async () => {
      editBtn.click();
    });
    const editArea =
      document.querySelector<HTMLTextAreaElement>('.nw-open textarea')!;
    expect(editArea).toBeTruthy();

    // Change value via native setter + input event
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value',
      )!.set!;
      set.call(editArea, 'Updated note text');
      editArea.dispatchEvent(new Event('input', { bubbles: true }));
    });

    // IME / repeat ignored inside overlay
    await act(async () => {
      press(editArea, {
        key: 'Enter',
        code: 'Enter',
        ctrlKey: true,
        repeat: true,
      });
      press(editArea, {
        key: 'Enter',
        code: 'Enter',
        ctrlKey: true,
        isComposing: true,
      });
    });
    expect(port.editNote).not.toHaveBeenCalled();

    // Valid Ctrl+Enter inside Reader overlay saves
    await act(async () => {
      const e = press(editArea, { key: 'Enter', code: 'Enter', ctrlKey: true });
      expect(e.defaultPrevented).toBe(true);
    });
    expect(port.editNote).toHaveBeenCalledWith('n1', 'Updated note text');
  });
});
