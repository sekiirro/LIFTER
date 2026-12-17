'use client';

/*
 * C35 ln-dev7 animated-navigation-tabs, Commit B. Upstream: components/vendor/ln-dev7__animated-navigation-tabs/commit-a/upstream/component.tsx
 * Kept: hover background (layoutId hover-bg), active underline (layoutId active), hover underline (layoutId hover),
 * 2px bars, 6px hover radius, colour transition 300ms.
 * Fixed (S14): auto-scroll active/focused link into view with logical padding so focus ring & active label
 * are never clipped on 320/390 mobile viewports; overflow fade cue on scrollable strip.
 * Deltas: components/vendor/ln-dev7__animated-navigation-tabs/DELTA-P05.md.
 */
import {
  Dumbbell,
  LayoutGrid,
  LineChart,
  MessageSquareText,
  NotebookText,
  Salad,
  CreditCard,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import styles from './record-tabs.module.css';

const ICONS = {
  overview: LayoutGrid,
  notes: NotebookText,
  progress: LineChart,
  checkins: MessageSquareText,
  nutrition: Salad,
  workout: Dumbbell,
  subscription: CreditCard,
} as const;

export type RecordTabItem = { id: string; label: string; href: string };

export function RecordTabs({
  items,
  active,
  label,
}: {
  items: readonly RecordTabItem[];
  active: string;
  label: string;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const [canScrollStart, setCanScrollStart] = useState(false);
  const [canScrollEnd, setCanScrollEnd] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const activeRef = useRef<HTMLAnchorElement>(null);
  const scope = useId();
  const reduced = useReducedMotion();
  const layout = (name: string) => (reduced ? undefined : `${name}-${scope}`);

  useEffect(() => {
    const el = activeRef.current;
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({
        inline: 'nearest',
        block: 'nearest',
        behavior: 'auto',
      });
    }
  }, [active]);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const check = () => {
      const max = list.scrollWidth - list.clientWidth;
      if (max <= 2) {
        setCanScrollStart(false);
        setCanScrollEnd(false);
        return;
      }
      const pos = Math.abs(list.scrollLeft);
      setCanScrollStart(pos > 2);
      setCanScrollEnd(pos < max - 2);
    };
    check();
    list.addEventListener('scroll', check, { passive: true });
    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(check) : null;
    ro?.observe(list);
    return () => {
      list.removeEventListener('scroll', check);
      ro?.disconnect();
    };
  }, [items]);

  return (
    <nav
      aria-label={label}
      className={styles.nav}
      data-overflow-start={canScrollStart || undefined}
      data-overflow-end={canScrollEnd || undefined}
    >
      <ul ref={listRef} className={styles.list}>
        {items.map((item) => {
          const isActive = item.id === active;
          return (
            <li key={item.id} className={styles.item}>
              <Link
                ref={isActive ? activeRef : undefined}
                href={item.href}
                scroll={false}
                aria-current={isActive ? 'page' : undefined}
                className={styles.tab}
                data-active={isActive || undefined}
                onMouseEnter={() => setHover(item.id)}
                onMouseLeave={() => setHover(null)}
                onFocus={(e) => {
                  setHover(item.id);
                  if (typeof e.currentTarget.scrollIntoView === 'function') {
                    e.currentTarget.scrollIntoView({
                      inline: 'nearest',
                      block: 'nearest',
                      behavior: 'auto',
                    });
                  }
                }}
                onBlur={() => setHover(null)}
              >
                {isActive && (
                  <motion.span
                    layoutId={layout('active')}
                    className={styles.thumb}
                    transition={{ type: 'spring', bounce: 0, duration: 0.32 }}
                    aria-hidden
                  />
                )}
                <span className={styles.label}>
                  {(() => {
                    const Icon = ICONS[item.id as keyof typeof ICONS];
                    return Icon ? <Icon size={16} aria-hidden /> : null;
                  })()}
                  {item.label}
                  {hover === item.id && !isActive && (
                    <motion.span
                      layoutId={layout('hover-bg')}
                      className={styles.hoverBg}
                      aria-hidden
                    />
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
