'use client';

import { pageKeyAllowed, layerOpen, typing } from '../../deck/pageKeys';

/**
 * The keys of this view. They are read by their place on the keyboard, so they work with an Arabic layout, and they stay out of
 * the way: not while somebody types or pulls a number, not over an open sheet or list, not after the shell's G, and not at all
 * when single-letter keys are turned off in the shell.
 */
import { useEffect, useRef } from 'react';
import { useTeam } from '../store';
import { say, type W } from './words';

/** `code` of the key → what it does. False: nothing to do here, so the key goes on. */
export function useKeys(
  map: Record<string, (e: KeyboardEvent) => void | false>,
  on = true,
) {
  const now = useRef(map);
  useEffect(() => {
    now.current = map;
  });
  useEffect(() => {
    if (!on) return;
    const press = (e: KeyboardEvent) => {
      const f = now.current[e.code];
      if (
        !f ||
        e.defaultPrevented ||
        e.repeat ||
        e.isComposing ||
        e.keyCode === 229 ||
        e.shiftKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        typing(e.target) ||
        layerOpen() ||
        document.querySelector('.ptr-tm-pop')
      )
        return;
      if (
        e.target instanceof Element &&
        ((e.code.startsWith('Arrow') &&
          e.target.closest('[role="radiogroup"]')) ||
          (e.code === 'Enter' && e.target.closest('button,a,[role="button"]')))
      )
        return;
      if (/^(Key|Digit|Slash)/.test(e.code) && !pageKeyAllowed(e)) return;
      if (f(e) === false) return;
      e.preventDefault();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [on]);
}

/** Every key, in the words of what it does. */
export const keyList = (w: W, one: boolean): [string, string[]][] => [
  ...(one
    ? ([
        [w.kbNextCoach, ['←', '→']],
        [w.kbTabs, ['C', 'R', 'F', 'O']],
        [w.kbVs, ['V']],
        [w.kbFind, ['/']],
        [w.kbBack, ['Esc']],
      ] as [string, string[]][])
    : ([
        [w.kbMove, ['↑', '↓']],
        [w.kbOpen, ['Enter']],
        [w.kbWaiting, ['U']],
        [w.kbSort, ['S']],
        [w.kbLoad, ['L']],
        [w.findCoach, ['/']],
      ] as [string, string[]][])),
  [w.kbLens, ['1', '2', '3']],
  [w.kbMonth, ['P', 'N']],
  [w.kbYou, ['Y']],
  [w.kbReview, ['E']],
  [w.kbHelp, ['H']],
];
export function Keys({ one }: { one: boolean }) {
  const { locale } = useTeam(),
    w = say(locale);
  return (
    <section className="wk-keys">
      <h3>{w.kbTitle}</h3>
      <dl>
        {keyList(w, one).map(([x, keys]) => (
          <div key={x}>
            <dt>{x}</dt>
            <dd dir="ltr">
              {keys.map((k) => (
                <kbd key={k}>{k}</kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <p>{w.kbShell}</p>
    </section>
  );
}
