'use client';

import * as Popover from '@radix-ui/react-popover';
import { Info } from 'lucide-react';
import { useId, useRef, useState, type ReactNode } from 'react';
import styles from './InfoTip.module.css';

/**
 * Contextual help (§23). Opens on tap/click, on hover for fine pointers
 * (after a short intent delay) and on keyboard focus; Escape and outside
 * press close it. Content is announced as a labelled dialog-less popover.
 */
export function InfoTip({
  label,
  children,
  side = 'top',
}: {
  /** Accessible name of the trigger, e.g. "Why we ask this". */
  label: string;
  children: ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  // Portal inside the CP root so CP tokens and the locale font apply.
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const hoverOpen = (event: React.PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    clear();
    const el = event.currentTarget as HTMLElement;
    timer.current = setTimeout(() => {
      setContainer(el.closest<HTMLElement>('[data-cp]'));
      setOpen(true);
    }, 250);
  };
  const hoverClose = (event: React.PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    clear();
    timer.current = setTimeout(() => setOpen(false), 120);
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next)
          setContainer(
            trigger.current?.closest<HTMLElement>('[data-cp]') ?? null,
          );
        setOpen(next);
      }}
    >
      <Popover.Trigger
        ref={trigger}
        type="button"
        aria-label={label}
        aria-describedby={open ? id : undefined}
        className={`${styles.trigger} cp-press`}
        onPointerEnter={hoverOpen}
        onPointerLeave={hoverClose}
        onFocus={(event) => {
          if (event.currentTarget.matches(':focus-visible')) {
            setContainer(event.currentTarget.closest<HTMLElement>('[data-cp]'));
            setOpen(true);
          }
        }}
        onBlur={() => setOpen(false)}
      >
        <Info aria-hidden size={15} strokeWidth={2.2} />
      </Popover.Trigger>
      <Popover.Portal container={container}>
        <Popover.Content
          side={side}
          sideOffset={8}
          collisionPadding={12}
          className={styles.content}
          onPointerEnter={(event) => {
            if (event.pointerType === 'mouse') clear();
          }}
          onPointerLeave={hoverClose}
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <div id={id}>{children}</div>
          <Popover.Arrow className={styles.arrow} width={14} height={7} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
