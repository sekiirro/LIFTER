'use client';

/**
 * Where the Money pages ask and answer: the month, the payments behind a piece, one client's plan, recording. The portal gives
 * the server's answers, the sample invented ones. An answer that was read once stays for this visit, until something is recorded.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Answer } from '../home/day/model';
import type {
  Money,
  OpenKind,
  OpenPage,
  Owed,
  Pay,
  Plan,
  Upgrade,
} from './model';

export type Keep = { day?: number; pack?: string };
export type PayPage = { rows: Pay[]; count: number; minor: number };
export type MoneyPort = {
  records(month: string, keep: Keep): Promise<Pay[] | null>;
  list(
    month: string,
    keep: Keep,
    q: string,
    size: number,
  ): Promise<PayPage | null>;
  open(kind: OpenKind, q: string, size: number): Promise<OpenPage | null>;
  plan(id: string): Promise<Plan | null>;
  upgrades(plan: Plan): Promise<Upgrade | null>;
  record(owed: Owed, on: string, key: string): Promise<Answer>;
  /** Says no with `changed` when the price isn't the one that was shown. */
  upgrade(plan: Plan, offer: string, add: number, key: string): Promise<Answer>;
};
type Kept = { port: MoneyPort; got: Map<string, unknown> };
type Book = { money: Money; port: MoneyPort; kept: Kept };
const Ctx = createContext<Book | null>(null);
export const useBook = () => useContext(Ctx)!;

export function BookProvider({
  money,
  port,
  children,
}: {
  money: Money;
  /** Another object once something was recorded: what had been read is asked again. */
  port: MoneyPort;
  children: ReactNode;
}) {
  const kept = useMemo(() => ({ port, got: new Map() }), [port]);
  const book = useMemo(() => ({ money, port, kept }), [money, port, kept]);
  return <Ctx.Provider value={book}>{children}</Ctx.Provider>;
}

/** undefined: on its way. null: could not be read. What was on the screen for another question is never shown as the answer. */
export function useRead<T>(key: string, ask: (p: MoneyPort) => Promise<T>) {
  const { port, kept } = useBook();
  const [, draw] = useState(0);
  const latest = useRef(ask);
  useEffect(() => {
    latest.current = ask;
  });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (kept.got.has(key)) return;
    let here = true;
    void latest
      .current(port)
      .catch(() => null)
      .then((x) => {
        kept.got.set(key, x);
        if (here) draw((n) => n + 1);
      });
    return () => {
      here = false;
    };
  }, [key, port, kept, turn]);
  const again = useCallback(() => {
    kept.got.delete(key);
    setTurn((n) => n + 1);
  }, [kept, key]);
  return [kept.got.get(key) as T | null | undefined, again] as const;
}
/** Asked before anybody needs it, so that opening it doesn't wait. A question that fails is asked again when it is opened. */
export function useAhead() {
  const { port, kept } = useBook();
  return useCallback(
    <T,>(key: string, ask: (p: MoneyPort) => Promise<T>) => {
      if (kept.got.has(key)) return;
      void ask(port)
        .catch(() => null)
        .then((x) => {
          if (x !== null && !kept.got.has(key)) kept.got.set(key, x);
        });
    },
    [port, kept],
  );
}
export const recordsKey = (month: string, k: Keep) =>
  `records|${month}|${k.day ?? ''}|${k.pack ?? ''}`;
