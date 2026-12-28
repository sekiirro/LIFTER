/** @vitest-environment happy-dom */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DeckBell } from '../../../components/po/deck/DeckBell';
import { deckCopies } from '../../../components/po/deck/copy';
import type { Deck } from '../../../components/po/deck/useDeck';
import { fill } from '../../../lib/platform-owner/copy';
import { poPriorityCopy } from '../../../lib/platform-owner/priority-rows';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/overview',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.ComponentProps<'a'>) =>
    createElement('a', props, children),
}));
vi.mock('../../../components/shell/wo/hooks', () => ({
  useCompactViewport: () => false,
}));
vi.mock('../../../components/priorities/shared', async (original) => ({
  ...(await original<typeof import('../../../components/priorities/shared')>()),
  ThemeStyle: () => null,
  reducedMotion: () => true,
  useSegPill: () => ({}),
}));

let host: HTMLDivElement;
let root: Root;
const refresh = vi.fn(async () => {});
const setInbox = vi.fn();
const draw = (locale: 'en' | 'ar', inbox: boolean, unread = 4) =>
  act(async () =>
    root.render(
      <DeckBell
        shell={
          {
            c: deckCopies[locale],
            locale,
            decisions: [],
            unread,
            byId: new Map(),
            inbox,
            setInbox,
            refresh,
            status: 'ready',
            stale: false,
            busy: false,
            markRead: vi.fn(),
            visit: vi.fn(),
          } as unknown as Deck
        }
      />,
    ),
  );

beforeEach(() => {
  (
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

it('says how many decisions wait, in both languages, and opens a named panel that asks for what is new', async () => {
  await draw('en', false);
  const button = host.querySelector('button')!;
  expect(button.textContent).toContain('4');
  expect(button.getAttribute('aria-label')).toBe(
    fill(deckCopies.en.inboxN, { n: 4 }),
  );
  expect(button.getAttribute('aria-expanded')).toBe('false');
  expect(refresh).not.toHaveBeenCalled();
  await act(async () => button.click());
  expect(setInbox).toHaveBeenLastCalledWith(true);

  await draw('ar', true);
  expect(button.getAttribute('aria-label')).toBe(
    fill(deckCopies.ar.inboxN, { n: 4 }),
  );
  expect(button.getAttribute('aria-expanded')).toBe('true');
  expect(refresh).toHaveBeenCalled();
  const dialog = document.body.querySelector('[role="dialog"]');
  expect(dialog?.getAttribute('aria-labelledby')).toBe('pr-bp-t');
  expect(dialog?.querySelector('#pr-bp-t')?.textContent).toBe(
    poPriorityCopy('ar').title,
  );
  expect(dialog?.textContent).toContain(poPriorityCopy('ar').e_none_s);
  await act(async () =>
    dialog
      ?.querySelector<HTMLButtonElement>(
        `[aria-label="${poPriorityCopy('ar').k_close}"]`,
      )
      ?.click(),
  );
  expect(setInbox).toHaveBeenLastCalledWith(false);
});

it('is called what its badge shows, also past 99', async () => {
  for (const locale of ['en', 'ar'] as const) {
    await draw(locale, false, 184);
    const button = host.querySelector('button')!;
    expect(button.textContent).toBe('99+');
    expect(button.getAttribute('aria-label')).toBe(
      fill(deckCopies[locale].inboxN, { n: '99+' }),
    );
  }
});
