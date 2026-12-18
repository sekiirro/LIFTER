'use client';

import * as Tabs from '@radix-ui/react-tabs';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useRouter } from 'next/navigation';
import { useId, type ReactNode } from 'react';
import { dirFor, type Locale } from '../../lib/design/preferences';

// Adapted from 21st Animated Tabs 1115: preserve the shared-layout background
// and exit crossfade; Radix owns the keyboard model and the URL owns selection.
export function OwnerClientTabs({
  items,
  active,
  href,
  locale,
  label,
  children,
}: {
  items: readonly { value: string; label: string }[];
  active: string;
  href: string;
  locale: Locale;
  label: string;
  children: ReactNode;
}) {
  const id = useId();
  const reduce = useReducedMotion();
  const router = useRouter();
  return (
    <Tabs.Root
      value={active}
      className="min-w-0"
      dir={dirFor(locale)}
      activationMode="manual"
      onValueChange={(next) => {
        const url = new URL(href, window.location.origin);
        url.searchParams.set('tab', next);
        router.push(`${url.pathname}${url.search}`, { scroll: false });
      }}
    >
      <Tabs.List
        className="flex max-w-full gap-1 overflow-x-auto border-b border-input py-1"
        aria-label={label}
      >
        {items.map((item) => (
          <Tabs.Trigger
            key={item.value}
            value={item.value}
            className="relative inline-flex min-h-11 shrink-0 items-center rounded-lg border-0 bg-transparent px-4 text-sm font-semibold text-foreground"
          >
            <AnimatePresence initial={false}>
              {active === item.value && (
                <motion.span
                  layoutId={reduce ? undefined : `background-${id}`}
                  aria-hidden
                  className="pointer-events-none absolute inset-0 rounded-lg bg-muted"
                  initial={false}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={
                    reduce
                      ? { duration: 0 }
                      : { type: 'spring', duration: 0.4, bounce: 0 }
                  }
                />
              )}
            </AnimatePresence>
            <span className="relative">{item.label}</span>
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      <Tabs.Content value={active} className="mt-5 min-w-0">
        {children}
      </Tabs.Content>
    </Tabs.Root>
  );
}
