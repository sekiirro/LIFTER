'use client';

import { useLayoutEffect, useState } from 'react';
import type { Locale } from '../../../lib/exercise-catalog/types';
import type { Loaded } from '../../../lib/exercise-library/shelf';
import { ExerciseLibrary } from '../xlb/Library';
import { livePort } from './port';

/** Narrower than this beside a sidebar, a row of numbers gives its room to the name. */
const TIGHT = 660;

/**
 * The Platform Owner's shell tells its pages how high its bar is and where its sidebar ends. The workspace owner's and the
 * coach's do not, so there it is measured: what sticks to the top stands right under the bar, and the save bar beside the
 * sidebar, however wide it is.
 */
function useShellRoom() {
  useLayoutEffect(() => {
    const el = document.querySelector<HTMLElement>('.xlb');
    if (!el || el.closest('.dk-shell')) return;
    const bar = [...document.querySelectorAll('header')].find(
      (h) =>
        !el.contains(h) &&
        ['sticky', 'fixed'].includes(getComputedStyle(h).position),
    );
    const measure = () => {
      const { left, right, width } = el.getBoundingClientRect();
      const side =
        getComputedStyle(el).direction === 'rtl'
          ? document.documentElement.clientWidth - right
          : left;
      el.style.setProperty('--side', `${Math.max(0, Math.round(side))}px`);
      el.toggleAttribute('data-tight', width < TIGHT);
      if (!bar) return;
      const top = `${Math.floor(bar.offsetHeight)}px`;
      el.style.setProperty('--bar', top);
      el.style.setProperty('--bar-phone', top);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    if (bar) watch.observe(bar);
    return () => watch.disconnect();
  }, []);
}

/** The Exercise Library on the person's own records. */
export function LiveExerciseLibrary({
  workspace,
  owns,
  first,
  locale,
}: {
  workspace: { id: string; name: string } | null;
  owns: boolean;
  first: Loaded | null;
  locale: Locale;
}) {
  const [port] = useState(() =>
    livePort({
      scope: workspace
        ? { kind: 'workspace', ...workspace }
        : { kind: 'shared' },
      owns,
      first,
    }),
  );
  useShellRoom();
  return <ExerciseLibrary port={port} locale={locale} />;
}
