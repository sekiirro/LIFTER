'use client';

import { useRouter } from 'next/navigation';
import { createContext, useContext, useMemo } from 'react';
import { useShellCopy } from '../../shell/wo/hooks';
import type { DeckKey } from './core';
import { platformPlan } from './plan';
import type { Deck } from './useDeck';

/** null outside a Deck. */
export const DeckContext = createContext<Deck | null>(null);
export const useDeckContext = () => useContext(DeckContext);

/** What a shared page may ask its frame: which workspace, what waits, which keys are on (W02-A-frame, CONTRACT.md). */
export type DeckPage = Pick<
  Deck,
  | 'locale'
  | 'dir'
  | 'profile'
  | 'ws'
  | 'arrival'
  | 'workspaces'
  | 'byId'
  | 'inWorkspace'
  | 'decisions'
  | 'asOf'
  | 'stale'
  | 'busy'
  | 'refresh'
  | 'single'
  | 'setSingle'
  | 'hinting'
  | 'setHelp'
  | 'visit'
  | 'href'
  | 'guard'
  | 'takeSummary'
> & {
  status: Deck['status'] | 'absent';
  /** null: not known. It draws no number, never 0. */
  waitingOn: (key: DeckKey) => number | null;
};

/** Never null. Where no Deck is around the page, it claims nothing and moves like an ordinary link. */
export function useDeckPage(): DeckPage {
  const deck = useDeckContext();
  const { locale, dir } = useShellCopy();
  const router = useRouter();
  return useMemo((): DeckPage => {
    if (deck)
      return {
        ...deck,
        waitingOn: (key) =>
          deck.status === 'ready'
            ? deck.plan.count(key, deck.decisions, deck.ws?.id, deck.tally)
            : null,
      };
    const href: DeckPage['href'] = (to) => platformPlan.hrefOf(to);
    return {
      locale,
      dir,
      profile: { name: '' },
      ws: undefined,
      arrival: 'open',
      workspaces: [],
      byId: new Map(),
      inWorkspace: (ws, intent) => ({ key: intent?.key ?? 'none', ws }),
      decisions: [],
      asOf: null,
      status: 'absent',
      stale: false,
      busy: false,
      refresh: async () => {},
      single: true,
      setSingle: () => {},
      hinting: false,
      setHelp: () => {},
      visit: (to) => {
        router.push(href(to));
        return true;
      },
      href,
      guard: (run) => run(),
      waitingOn: () => null,
    };
  }, [deck, locale, dir, router]);
}
