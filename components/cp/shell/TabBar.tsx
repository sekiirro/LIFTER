'use client';

import Link from 'next/link';
import { motion } from 'motion/react';
import {
  ChartLine,
  Dumbbell,
  House,
  Salad,
  type LucideIcon,
} from 'lucide-react';
import { spring } from '../core/motion';
import styles from './ClientShell.module.css';

export type ClientTab = 'today' | 'workout' | 'nutrition' | 'progress';

export const CLIENT_TABS: ReadonlyArray<{
  id: ClientTab;
  href: string;
  icon: LucideIcon;
}> = [
  { id: 'today', href: '/home', icon: House },
  { id: 'workout', href: '/plans/workout', icon: Dumbbell },
  { id: 'nutrition', href: '/plans/nutrition', icon: Salad },
  { id: 'progress', href: '/progress', icon: ChartLine },
];

/**
 * The four Plan-mode destinations (D-IA). `placement="bottom"`: solid
 * bar on phones — every tab shows icon + label; the shared pill marks the current tab
 * (21st 8343 structure). `placement="top"`: the same tabs as a centred pill in
 * the desktop top bar. One layoutId per placement so the pill glides between
 * tabs on navigation.
 */
export function TabBar({
  active,
  labels,
  navLabel,
  placement,
}: {
  active: ClientTab | null;
  labels: Record<ClientTab, string>;
  navLabel: string;
  placement: 'top' | 'bottom';
}) {
  const activeIndex = active
    ? CLIENT_TABS.findIndex((tab) => tab.id === active)
    : -1;
  return (
    <nav
      aria-label={navLabel}
      className={styles[placement === 'top' ? 'topNav' : 'bottomNav']}
    >
      <ul className={styles.tabs}>
        {CLIENT_TABS.map(({ id, href, icon: Icon }, idx) => {
          const current = id === active;
          const transitionTypes =
            activeIndex >= 0 && idx < activeIndex
              ? ['nav-back']
              : ['nav-forward'];
          return (
            <li key={id}>
              <Link
                href={href}
                transitionTypes={transitionTypes}
                className={`${styles.tab} cp-press`}
                aria-current={current ? 'page' : undefined}
                data-active={current ? '' : undefined}
                data-tour={`tab-${id}`}
              >
                {current ? (
                  <motion.span
                    layoutId={`cp-tab-pill-${placement}`}
                    className={styles.pill}
                    transition={spring.ui}
                    aria-hidden
                  />
                ) : null}
                <Icon
                  className={styles.tabIcon}
                  size={20}
                  strokeWidth={current ? 2.2 : 1.9}
                  aria-hidden
                />
                <span className={styles.tabLabel}>{labels[id]}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
