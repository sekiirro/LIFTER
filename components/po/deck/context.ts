'use client';

import { createContext, useContext } from 'react';
import type { Deck } from './useDeck';

/** null outside the Platform Owner shell. */
export const DeckContext = createContext<Deck | null>(null);
export const useDeckContext = () => useContext(DeckContext);
