'use client';

import { createContext, useContext } from 'react';
import type { Item, Person, SeatKind } from './model';
import type { LinePlan } from './plan';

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
  /** In place of the usual words, for something that was settled elsewhere. */
  says?: string;
  /** Said without naming a place. */
  alone?: boolean;
};
export type Priorities = {
  plan: LinePlan;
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
  /** Left out for a reader who opens things and settles them elsewhere. `on` is the day the money arrived. */
  settle?: (item: Item, ids: string[], on?: string) => Promise<void>;
  /** False when the limit stayed as it was. */
  seats?: (item: Item, kind: SeatKind, to: number) => Promise<boolean>;
  /** The owner has looked at it. */
  seen: (key: string) => void;
  hrefOf: (item: Item) => string;
  /** Somebody goes to a record from here. The place is kept for the way back. */
  leave?: (item: Item, person: { id: string; name: string }) => void;
  /** Where the reader stood before a record took them away. */
  back?: {
    key: string;
    id?: string;
    /** Who was settled there meanwhile, while others still wait in the same row. */
    settled?: string;
  } | null;
  /** Everything, while `items` is narrowed by a name or to what is new: the heading never changes with a search. */
  all?: readonly Item[];
  /** Finds a person in everything that waits. Left out where there is nothing to find. */
  find?: {
    text: string;
    set: (text: string) => void;
    busy: boolean;
    failed: boolean;
  };
  /** Only what was not opened yet. */
  news?: { n: number; on: boolean; set: (on: boolean) => void };
  /** What an address names, as a row of this board. Left out where the address names the row itself. */
  placeOf?: (asked: string) => string | null;
  /** Asks for more people of one row than came with it: all, or one part of them. They arrive in `loaded`. False: no answer. */
  load?: (item: Item, part: string, skip: number) => Promise<boolean>;
  /** The chosen kind and gathering stand in the address, so the way back finds them. */
  remember?: boolean;
  /** What was loaded so far, so the way back finds it again. */
  loaded?: ReadonlyMap<string, Person[]>;
};
export const PrioritiesContext = createContext<Priorities | null>(null);
export function usePriorities(): Priorities {
  const page = useContext(PrioritiesContext);
  if (!page) throw new Error('Priorities outside its provider');
  return page;
}
