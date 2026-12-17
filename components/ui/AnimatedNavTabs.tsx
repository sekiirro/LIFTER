'use client';

/*
 * C35 ln-dev7 animated-navigation-tabs (21st), Commit B.
 * Upstream: components/vendor/ln-dev7__animated-navigation-tabs/commit-a/upstream/component.tsx
 * Kept: motion/react layoutId active underline, hover-bg highlight, hover underline, actual trigger bounds.
 * Deltas: Apple DS tokens, scoped layoutId per instance, ARIA tablist/tab/tabpanel, RTL arrow keys, reduced motion.
 */
import { useId, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '../../lib/utils';

export type NavTab = { id: string; label: string; content?: ReactNode };

export function getTabArrowIndex(
  key: string,
  index: number,
  count: number,
  dir: 'ltr' | 'rtl',
): number | null {
  if (count < 1) return null;
  const forward = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
  const backward = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
  if (key === forward) return (index + 1) % count;
  if (key === backward) return (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

export function AnimatedNavTabs({
  items,
  value,
  onValueChange,
  dir,
  label = 'Sections',
  mode = 'tabs',
  panelContent,
  className,
  tabListClassName,
  panelClassName,
}: {
  items: NavTab[];
  value: string;
  onValueChange: (value: string) => void;
  dir?: 'ltr' | 'rtl';
  label?: string;
  /** `'radiogroup'` preserves the animated tab indicator while exposing setting-toggle ARIA without an empty tabpanel. */
  mode?: 'tabs' | 'radiogroup';
  /** Optional shared panel content when every tab filters one view (e.g. status-filtered list). */
  panelContent?: ReactNode;
  className?: string;
  tabListClassName?: string;
  panelClassName?: string;
}) {
  const baseId = useId();
  const reduced = useReducedMotion() ?? false;
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const activeIndex = Math.max(
    0,
    items.findIndex((item) => item.id === value),
  );
  const activeItem = items[activeIndex];
  const resolvedContent =
    panelContent !== undefined ? panelContent : activeItem?.content;
  const transition = reduced ? { duration: 0 } : undefined;

  return (
    <div
      className={cn('flex min-w-0 flex-col', className)}
      dir={dir}
      data-animated-tabs
    >
      <div
        role={mode === 'radiogroup' ? 'radiogroup' : 'tablist'}
        aria-label={label}
        onMouseLeave={() => setHoveredId(null)}
        onKeyDown={(event) => {
          const direction =
            dir ?? (document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr');
          const index = getTabArrowIndex(
            event.key,
            activeIndex,
            items.length,
            direction,
          );
          if (index === null) return;
          event.preventDefault();
          const nextItem = items[index];
          if (!nextItem) return;
          onValueChange(nextItem.id);
          const nextEl = document.getElementById(`${baseId}-${nextItem.id}`);
          nextEl?.focus();
          nextEl?.scrollIntoView({
            block: 'nearest',
            inline: 'nearest',
          });
        }}
        className={cn(
          'relative flex min-h-11 max-w-full items-center gap-1 overflow-x-auto overscroll-x-contain border-b border-[var(--separator)] [scrollbar-width:thin]',
          tabListClassName,
        )}
      >
        {items.map((item) => {
          const isActive = item.id === value;
          const isHovered = hoveredId === item.id;
          return (
            <button
              key={item.id}
              id={`${baseId}-${item.id}`}
              type="button"
              role={mode === 'radiogroup' ? 'radio' : 'tab'}
              {...(mode === 'radiogroup'
                ? { 'aria-checked': isActive }
                : {
                    'aria-selected': isActive,
                    'aria-controls': `${baseId}-panel`,
                  })}
              tabIndex={isActive ? 0 : -1}
              onClick={() => onValueChange(item.id)}
              onMouseEnter={() => setHoveredId(item.id)}
              onMouseLeave={() =>
                setHoveredId((cur) => (cur === item.id ? null : cur))
              }
              className={cn(
                'relative inline-flex min-h-[var(--hit-min)] shrink-0 cursor-pointer items-center whitespace-nowrap border-0 bg-transparent px-0 py-1.5 text-subheadline font-medium transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring',
                isActive
                  ? 'text-label'
                  : 'text-label-secondary hover:text-label',
              )}
            >
              <span className="relative z-10 inline-flex items-center px-3 py-1.5">
                {item.label}
                {isHovered && (
                  <motion.span
                    layoutId={reduced ? undefined : `${baseId}-hover-bg`}
                    transition={transition}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 -z-10 rounded-[var(--radius-sm)] bg-fill-tertiary"
                  />
                )}
              </span>
              {isActive && (
                <motion.span
                  layoutId={reduced ? undefined : `${baseId}-active`}
                  transition={transition}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-[var(--tint)]"
                />
              )}
              {isHovered && (
                <motion.span
                  layoutId={reduced ? undefined : `${baseId}-hover`}
                  transition={transition}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-[var(--tint)]/60"
                />
              )}
            </button>
          );
        })}
      </div>
      {mode !== 'radiogroup' && (
        <div
          id={`${baseId}-panel`}
          role="tabpanel"
          aria-labelledby={
            activeItem ? `${baseId}-${activeItem.id}` : undefined
          }
          className={cn(resolvedContent ? 'pt-3' : 'm-0 p-0', panelClassName)}
        >
          {resolvedContent}
        </div>
      )}
    </div>
  );
}
