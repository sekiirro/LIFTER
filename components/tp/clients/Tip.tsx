'use client';

/** A few words beside a small control, on hover and focus. `hold` keeps them there, for something that was just said. */
import { Tooltip } from 'radix-ui';
import type { ReactElement, ReactNode } from 'react';
import { useShellCopy } from '../../shell/wo/hooks';

export function Tip({
  words,
  hold = false,
  open,
  onOpen,
  children,
}: {
  words: ReactNode;
  hold?: boolean;
  open: boolean;
  onOpen: (open: boolean) => void;
  children: ReactElement;
}) {
  const { locale } = useShellCopy();
  return (
    <Tooltip.Provider delayDuration={250} skipDelayDuration={300}>
      <Tooltip.Root open={hold || open} onOpenChange={onOpen}>
        <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            className="tpc-tip"
            dir={locale === 'ar' ? 'rtl' : 'ltr'}
            lang={locale}
            side="top"
            sideOffset={6}
            collisionPadding={12}
            onPointerDownOutside={() => onOpen(false)}
          >
            {words}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
