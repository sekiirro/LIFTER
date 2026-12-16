'use client';
import { useEffect, useState } from 'react';
/* Harness-only stand-in for the `@/hooks/use-media-query` hook the 21st Pricing block assumes (absent from its payload). Not product code. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const update = () => setMatches(mql.matches);
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, [query]);
  return matches;
}
