'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { Settling } from '../../home/light/Settle';

export type Opened = { who?: string; report?: true };
export type Desk = {
  show: (x: Opened) => void;
  close: () => void;
  /** Days chosen, and what was sent without an answer: they outlive the sheet. */
  hand: Omit<Settling, 'finish' | 'renew' | 'port'>;
};
export const Ctx = createContext<Desk | null>(null);
/** For a window of its own on another page: it only has to be closed. */
export function DeskAlone({
  close,
  children,
}: {
  close: () => void;
  children: ReactNode;
}) {
  const desk = useMemo(() => ({ close }) as Desk, [close]);
  return <Ctx.Provider value={desk}>{children}</Ctx.Provider>;
}
export const useDesk = () => useContext(Ctx)!;
