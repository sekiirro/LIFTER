'use client';

/*
 * While a coach works in a lab the client header folds into the top bar: the same back, name, tabs and
 * neighbours in one line, so the work gets the whole height. It returns to full size on every other tab.
 */
import {
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Dumbbell,
  LayoutGrid,
  LineChart,
  MessageSquareText,
  NotebookText,
  Salad,
} from 'lucide-react';
import Link from 'next/link';
import { useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { RecordTabItem } from './RecordTabs';
import styles from './compact-client-header.module.css';

const ICONS: Record<string, typeof LayoutGrid> = {
  overview: LayoutGrid,
  notes: NotebookText,
  progress: LineChart,
  checkins: MessageSquareText,
  nutrition: Salad,
  workout: Dumbbell,
  subscription: CreditCard,
};
type Step = { href: string; label: string } | null;

const never = () => () => undefined;
const slot = () =>
  document.getElementById('tp-title-slot') ??
  document.getElementById('po-title-slot');

export function CompactClientHeader({
  rtl,
  back,
  name,
  status,
  tabs,
  active,
  tabsLabel,
  prev,
  next,
  position,
  orderLabel,
}: {
  rtl: boolean;
  back: { href: string; label: string };
  name: string;
  status: ReactNode;
  tabs: readonly RecordTabItem[];
  active: string;
  tabsLabel: string;
  prev: Step;
  next: Step;
  position: string | null;
  orderLabel: string;
}) {
  /* Undefined until the page is alive: the bar has a place in the top bar, and must not take one here first. */
  const target = useSyncExternalStore<HTMLElement | null | undefined>(
    never,
    slot,
    () => undefined,
  );
  const Back = rtl ? ChevronRight : ChevronLeft;
  const Forward = rtl ? ChevronLeft : ChevronRight;
  const bar = (
    <div
      className={styles.bar}
      data-inline={target ? undefined : ''}
      data-waiting={target === undefined ? '' : undefined}
    >
      <Link
        href={back.href}
        className={styles.icon}
        aria-label={back.label}
        title={back.label}
      >
        <Back aria-hidden size={18} />
      </Link>
      <h1
        className={styles.name}
        title={name}
        data-arabic={/[\u0600-\u06ff]/.test(name) || undefined}
        dir={/[\u0600-\u06ff]/.test(name) ? 'rtl' : 'ltr'}
      >
        <bdi>{name}</bdi>
      </h1>
      <span className={styles.status}>{status}</span>
      <nav aria-label={tabsLabel} className={styles.tabs}>
        {tabs.map((tab) => {
          const Icon = ICONS[tab.id];
          const on = tab.id === active;
          return (
            <Link
              key={tab.id}
              href={tab.href}
              scroll={false}
              aria-current={on ? 'page' : undefined}
              title={tab.label}
            >
              {Icon && <Icon aria-hidden size={16} />}
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>
      {(prev || next) && (
        <span className={styles.steps} role="group" aria-label={orderLabel}>
          {[prev, next].map((step, i) => {
            const Icon = i === 0 ? Back : Forward;
            return step ? (
              <Link
                key={i}
                href={step.href}
                scroll={false}
                className={styles.icon}
                aria-label={step.label}
                title={step.label}
              >
                <Icon aria-hidden size={16} />
              </Link>
            ) : (
              <span key={i} className={styles.icon} data-off aria-hidden>
                <Icon size={16} />
              </span>
            );
          })}
          {position && <small title={orderLabel}>{position}</small>}
        </span>
      )}
    </div>
  );
  return target ? createPortal(bar, target) : bar;
}
