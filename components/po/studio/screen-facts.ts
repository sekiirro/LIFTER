'use client';

import { createContext, useContext } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import type { Words } from './words';

/** What a drawn client screen needs to know. The studio fills it in; so can any page that shows a workspace's look. */
export type ScreenFacts = {
  ws: { label: string };
  model: { now: number };
  locale: Locale;
  w: Words;
  /** As the registration page writes it. */
  names?: Readonly<{ ar: string; en: string }>;
};
export const ScreenContext = createContext<ScreenFacts | null>(null);
export function useScreen() {
  const facts = useContext(ScreenContext);
  if (!facts) throw new Error('A client screen without its facts');
  return facts;
}
