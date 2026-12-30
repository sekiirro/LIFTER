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
import type { AddPeople } from './AddPeople';
import { AskContext, type Ask } from './ask';

type Props = Omit<ComponentProps<typeof AddPeople>, 'onAsk'>;
export function AddGate({
  children,
  ...rest
}: Props & {
  children: ReactNode;
}) {
  const [Window, setWindow] = useState<ComponentType<
    ComponentProps<typeof AddPeople>
  > | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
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
    if (!('requestIdleCallback' in window)) {
      const id = setTimeout(bring, 1200);
      return () => clearTimeout(id);
    }
    const id = requestIdleCallback(() => void bring(), { timeout: 3000 });
    return () => cancelIdleCallback(id);
  }, [bring]);
  const onAsk = useCallback((it: Ask) => {
    setAsk(it);
    const w = want.current;
    want.current = null;
    if (!w) return;
    w[1]?.removeAttribute('aria-busy');
    it.open(...w);
  }, []);
  const value = useMemo<Ask>(
    () =>
      ask ?? {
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
      },
    [ask, bring, onOpen],
  );
  return (
    <AskContext.Provider value={value}>
      {children}
      {Window ? <Window {...rest} onAsk={onAsk} /> : null}
    </AskContext.Provider>
  );
}
