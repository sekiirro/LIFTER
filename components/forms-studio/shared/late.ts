import { useEffect, useState } from 'react';

/**
 * The same value a moment later, so typing never waits for what is drawn from it. A timer on purpose, not
 * `useDeferredValue`: the owners' shell wraps its pages in a view transition, React runs deferred work inside one, and
 * the browser throws away what is typed while it starts.
 */
export function useLate<T>(value: T, wait = 50): T {
  const [late, setLate] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setLate(value), wait);
    return () => window.clearTimeout(timer);
  }, [value, wait]);
  return late;
}
