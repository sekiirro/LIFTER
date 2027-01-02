'use client';

/** What a page may ask for when somebody is to be added: small on purpose, so a list doesn't carry the modal itself. */
import { createContext, useContext } from 'react';

export const METHODS = ['client', 'link', 'sheet'] as const;
export type Method = (typeof METHODS)[number];
export type Ask = {
  /** With the button it was asked from: the modal comes out of it, and goes back into it. */
  open: (method?: Method, from?: HTMLElement | null, key?: boolean) => void;
  /** Somebody is near the button: what is on sale can be read already. */
  near?: () => void;
  /** Something was begun and put away. */
  resume: string | null;
  /** Goes up each time somebody has been added: a list may ask for the same page again. */
  came: number;
};
export const AskContext = createContext<Ask | null>(null);
/** null where nobody can be added from here. */
export const useAddPeople = () => useContext(AskContext);
