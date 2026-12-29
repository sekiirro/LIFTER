'use client';

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  type ReactNode,
} from 'react';
import { arrive, oldCopiesOf } from '../../lib/device/here';

const Person = createContext<string | null>(null);
/** Who is signed in, for what a page keeps for them. Null in a sample. */
export const usePerson = () => useContext(Person);

const useEarly = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Round every signed-in page. The tab is this person's from now on, and what others left readable is gone. */
export function Here({
  person,
  children,
}: {
  person: string;
  children: ReactNode;
}) {
  useEarly(() => void arrive(person), [person]);
  useEffect(() => {
    // The encryption is loaded only when there is something from before to protect.
    if (oldCopiesOf(person).length)
      void import('../../lib/device/old-drafts').then((old) =>
        old.protectOldCopies(person),
      );
  }, [person]);
  return <Person.Provider value={person}>{children}</Person.Provider>;
}
