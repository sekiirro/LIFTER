'use client';

import { createContext, useContext } from 'react';
import type { Item, SeatKind } from './model';

/** Why one did not go through, in the owner's terms. */
export type Reason =
  | 'seats'
  /** Decided, paid or edited since this was read. */
  | 'changed'
  | 'earlier'
  | 'intake'
  | 'suspended'
  /** Nobody can say whether it was saved. Trying again is safe. */
  | 'unsure';
export type Missed = {
  name: string;
  /** How many besides that one. */
  more: number;
  /** null when they did not all fail for the same reason. */
  reason: Reason | null;
};
export type Done = {
  id: number;
  item: Item;
  /** How many went through, or the new number of seats. */
  n: number;
  /** Only a seat limit can really be put back. */
  undo?: () => void;
  missed?: Missed;
};
export type Priorities = {
  /** The moment all of this was true. */
  now: number;
  status: 'loading' | 'ready' | 'failed';
  /** The last try to refresh failed; what is here is as of `now`. */
  stale: boolean;
  busy: boolean;
  items: Item[];
  last: Done | null;
  dismiss: () => void;
  retry: () => void;
  /** What is inside this item could not be read. */
  rowsFailed: (key: string) => boolean;
  retryRows: (key: string) => Promise<void>;
  /** `on` is the day the money arrived. */
  settle: (item: Item, ids: string[], on?: string) => Promise<void>;
  /** False when the limit stayed as it was. */
  seats: (item: Item, kind: SeatKind, to: number) => Promise<boolean>;
  /** The owner has looked at it. */
  seen: (key: string) => void;
  hrefOf: (item: Item) => string;
};
export const PrioritiesContext = createContext<Priorities | null>(null);
export function usePriorities(): Priorities {
  const page = useContext(PrioritiesContext);
  if (!page) throw new Error('Priorities outside its provider');
  return page;
}
