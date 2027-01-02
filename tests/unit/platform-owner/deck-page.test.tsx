// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import {
  DeckContext,
  useDeckPage,
  type DeckPage,
} from '../../../components/po/deck/context';
import { platformPlan } from '../../../components/po/deck/plan';
import type { Deck } from '../../../components/po/deck/useDeck';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

async function read(deck: Deck | null): Promise<DeckPage> {
  (
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  let seen: DeckPage | undefined;
  function Page() {
    const page = useDeckPage();
    seen = page;
    return null;
  }
  const root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      <DeckContext.Provider value={deck}>
        <Page />
      </DeckContext.Provider>,
    ),
  );
  await act(async () => root.unmount());
  return seen!;
}

it('claims nothing outside a Deck, and still moves', async () => {
  const page = await read(null);
  expect(page.status).toBe('absent');
  expect(page.waitingOn('approvals')).toBeNull();
  expect(page.ws).toBeUndefined();
  page.visit({ key: 'payments', ws: 'a' });
  expect(push).toHaveBeenCalledWith('/payments?workspace=a');
});

it('says a number only when it was read', async () => {
  const deck = {
    plan: platformPlan,
    decisions: [],
    status: 'error',
  } as unknown as Deck;
  expect((await read(deck)).waitingOn('approvals')).toBeNull();
  expect(
    (await read({ ...deck, status: 'ready' } as Deck)).waitingOn('approvals'),
  ).toBe(0);
});
