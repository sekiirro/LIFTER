'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { LIVE } from './live';
import { emptyBook, lay, type Slice } from './port';
import { Steps } from './Steps';
import { FinanceStore, PATH } from './store';

/** The pages that are drawn here. The page of one payment, under the same address, is not. */
export const useDrawn = () => Object.values(PATH).includes(usePathname() ?? '');
/** Around the three pages, so that the drawing stays while somebody walks from one to the next. */
export function FinanceFrame({
  drawing,
  children,
}: {
  drawing: ReactNode;
  children: ReactNode;
}) {
  return useDrawn() ? drawing : children;
}
/** `start`: undefined while it is being read, null when it could not be read. */
export function LiveFinance({
  start,
  today,
  user,
}: {
  start: Slice | null | undefined;
  today: string;
  user: string;
}) {
  return (
    <FinanceStore
      port={LIVE}
      start={start ? lay(emptyBook(today), start) : start}
      today={today}
      memory={user}
    >
      <Steps />
    </FinanceStore>
  );
}
