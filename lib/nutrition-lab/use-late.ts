import { useEffect, useState } from 'react';

/**
 * The same value a moment later, so typing never waits for what is drawn from it.
 *
 * A timer on purpose, not `useDeferredValue` or `startTransition`: the workspace owner's shell wraps its pages in a
 * view transition. React runs deferred work inside one, and the browser throws away the keys pressed while it starts.
 */
export function useLate<T>(value: T, wait = 40): T {
  const [late, setLate] = useState(value);
  useEffect(() => {
    if (Object.is(late, value)) return;
    const timer = window.setTimeout(() => setLate(value), wait);
    return () => window.clearTimeout(timer);
  }, [value, late, wait]);
  return late;
}
