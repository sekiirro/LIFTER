'use client';

/** The door to adding people. A page carries only this; the window itself comes in a quiet moment, or when it is asked for. */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from 'react';
import type { AddPeople, Asking } from './AddPeople';
import { AskContext, type Ask } from './ask';

type Props = Omit<ComponentProps<typeof AddPeople>, 'onAsk'>;
export function AddGate({
  ws,
  came = 0,
  children,
  ...rest
}: Props & {
  /** The gym people are added to. Null: a list of many gyms, where nobody is added. */
  ws: string | null;
  came?: number;
  children: ReactNode;
}) {
  const [Window, setWindow] = useState<ComponentType<
    ComponentProps<typeof AddPeople>
  > | null>(null);
  const [inner, setInner] = useState<{ ws: string; ask: Asking } | null>(null);
  const coming = useRef<Promise<void> | null>(null);
  /** Pressed before the window was here. */
  const want = useRef<Parameters<Ask['open']> | null>(null);
  const { onOpen } = rest;
  const bring = useCallback(
    () =>
      (coming.current ??= import('./AddPeople').then(
        (m) => setWindow(() => m.AddPeople),
        () => {
          coming.current = null;
          const w = want.current;
          want.current = null;
          w?.[1]?.removeAttribute('aria-busy');
          /* Pressed, and it can't come: the address opens it on a fresh page. Nothing has been written yet. */
          if (w) {
            const u = new URL(location.href);
            u.searchParams.set('add', w[0] ?? 'client');
            location.assign(u);
          }
        },
      )),
    [],
  );
  useEffect(() => {
    if (!ws) return;
    if (!('requestIdleCallback' in window)) {
      const id = setTimeout(bring, 1200);
      return () => clearTimeout(id);
    }
    const id = requestIdleCallback(() => void bring(), { timeout: 3000 });
    return () => cancelIdleCallback(id);
  }, [bring, ws]);
  const onAsk = useCallback(
    (ask: Asking) => {
      if (!ws) return;
      setInner({ ws, ask });
      const w = want.current;
      want.current = null;
      if (!w) return;
      w[1]?.removeAttribute('aria-busy');
      ask.open(...w);
    },
    [ws],
  );
  const ask = inner && inner.ws === ws ? inner.ask : null;
  const value = useMemo<Ask | null>(
    () =>
      !ws
        ? null
        : {
            came,
            ...(ask ?? {
              open: (method, from, key) => {
                want.current = [method, from, key];
                from?.setAttribute('aria-busy', 'true');
                onOpen?.();
                void bring();
              },
              near: () => {
                onOpen?.();
                void bring();
              },
              resume: null,
            }),
          },
    [ask, bring, came, onOpen, ws],
  );
  return (
    <AskContext.Provider value={value}>
      {children}
      {Window && ws ? <Window key={ws} {...rest} onAsk={onAsk} /> : null}
    </AskContext.Provider>
  );
}
