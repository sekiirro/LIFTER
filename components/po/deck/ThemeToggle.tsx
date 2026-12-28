'use client';

/**
 * Daybreak and nightfall. Light opens outward from the switch; dark draws the light back into it. The browser
 * holds one picture of each appearance, so every surface changes at the same edge and nothing can flash.
 * Builds on the shipped switch (CinematicSwitcher) and the idea of the shipped iris, with one direction for each.
 */
import { Moon, Sun } from 'lucide-react';
import { useRef } from 'react';
import {
  serializePreferenceCookie,
  THEME_COOKIE,
} from '../../../lib/design/preferences';
import { CinematicSwitcher } from '../../ui/CinematicSwitcher';
import { useDocumentTheme } from '../../ui/useDocumentTheme';
import type { Deck } from './useDeck';

type Theme = 'light' | 'dark';
let running: ViewTransition | null = null;

export function changeTheme(next: Theme, from?: HTMLElement | null) {
  const root = document.documentElement;
  const apply = () => {
    document.cookie = serializePreferenceCookie(THEME_COOKIE, next);
    root.dataset.theme = next;
  };
  if (
    typeof document.startViewTransition !== 'function' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return apply();
  /* Pressed again mid-way: finish the first change at once, then begin the next from a true picture. */
  running?.skipTransition();
  const box = from?.getBoundingClientRect();
  const x = box ? box.left + box.width / 2 : window.innerWidth / 2;
  const y = box ? box.top + box.height / 2 : 0;
  const reach = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  );
  root.dataset.dawn = next;
  const vt = document.startViewTransition(apply);
  running = vt;
  root.style.setProperty('--dawn-x', `${x}px`);
  root.style.setProperty('--dawn-y', `${y}px`);
  /* The edge is feathered in deck.css: the reach has to clear the feather too. */
  const wide = `${Math.ceil(reach / 0.8)}px`;
  const day = next === 'light';
  vt.ready
    .then(() => {
      root.animate(
        {
          '--dawn': day ? ['0px', wide] : [wide, '0px'],
        } as PropertyIndexedKeyframes,
        {
          duration: day ? 620 : 540,
          easing: day
            ? 'cubic-bezier(0.32, 0, 0.12, 1)'
            : 'cubic-bezier(0.5, 0, 0.2, 1)',
          fill: 'both',
          pseudoElement: `::view-transition-${day ? 'new' : 'old'}(root)`,
        },
      );
    })
    .catch(() => {});
  void vt.finished.finally(() => {
    if (running !== vt) return;
    running = null;
    delete root.dataset.dawn;
    root.style.removeProperty('--dawn-x');
    root.style.removeProperty('--dawn-y');
  });
}

export function ThemeToggle({ shell }: { shell: Deck }) {
  const theme = useDocumentTheme();
  const at = useRef<HTMLSpanElement>(null);
  const { c, dir } = shell;
  const label = theme === 'dark' ? c.toLight : c.toDark;
  return (
    <span ref={at} className="dk-bar-theme" data-tip={label}>
      <CinematicSwitcher
        scale={0.5625}
        value={theme}
        options={[
          {
            value: 'light',
            label: c.light,
            content: <Sun size={24} aria-hidden />,
            thumb: <Sun size={26} aria-hidden />,
          },
          {
            value: 'dark',
            label: c.dark,
            content: <Moon size={24} aria-hidden />,
            thumb: <Moon size={26} aria-hidden />,
          },
        ]}
        label={label}
        onChange={(v) => changeTheme(v as Theme, at.current)}
        direction={dir}
        darkTheme={theme === 'dark'}
      />
    </span>
  );
}
