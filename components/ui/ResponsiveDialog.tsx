'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type {
  CSSProperties,
  PointerEvent as ReactPointerEvent,
  ReactElement,
  ReactNode,
} from 'react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/utils';
import styles from './ResponsiveDialog.module.css';

export function ResponsiveDialog({
  trigger,
  open,
  onOpenChange,
  title,
  description,
  closeLabel,
  children,
  className,
  bodyClassName,
  mobileSheet = true,
  mobileBottom = false,
  lifterBrand = false,
  restoreFocusTo,
}: {
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: string;
  description?: string;
  closeLabel: string;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  mobileSheet?: boolean;
  mobileBottom?: boolean;
  lifterBrand?: boolean;
  restoreFocusTo?: React.RefObject<HTMLElement | null>;
}) {
  const [dragY, setDragY] = useState(0);
  const openerRef = useRef<HTMLElement | null>(null);
  const drag = useRef<{
    id: number;
    startY: number;
    lastY: number;
    lastAt: number;
    velocity: number;
  } | null>(null);

  useEffect(() => {
    if (open) {
      openerRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
    }
  }, [open]);

  const onGrabberDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!mobileBottom || event.button !== 0) return;
    drag.current = {
      id: event.pointerId,
      startY: event.clientY,
      lastY: event.clientY,
      lastAt: event.timeStamp,
      velocity: 0,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onGrabberMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const nextY = Math.max(0, event.clientY - current.startY);
    const elapsed = Math.max(1, event.timeStamp - current.lastAt);
    current.velocity = (event.clientY - current.lastY) / elapsed;
    current.lastY = event.clientY;
    current.lastAt = event.timeStamp;
    setDragY(nextY);
  };
  const onGrabberEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const dismiss =
      current.lastY - current.startY > 100 || current.velocity > 0.65;
    drag.current = null;
    setDragY(0);
    if (dismiss) onOpenChange?.(false);
  };
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>}
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content
          data-lifter-brand={lifterBrand ? '' : undefined}
          className={cn(
            styles.content,
            mobileSheet && styles.sheet,
            mobileBottom && styles.bottom,
            className,
          )}
          style={
            mobileBottom
              ? ({
                  '--sheet-drag-y': `${dragY}px`,
                  touchAction: 'pan-x',
                } as CSSProperties)
              : undefined
          }
          onEscapeKeyDown={(event) => {
            if (document.querySelector('dialog[open]')) {
              event.preventDefault();
            }
          }}
          onCloseAutoFocus={(event) => {
            const target = restoreFocusTo?.current ?? openerRef.current;
            if (target && target.isConnected) {
              event.preventDefault();
              target.focus();
            }
          }}
          {...(!description && { 'aria-describedby': undefined })}
        >
          {mobileBottom && (
            <div
              aria-hidden="true"
              className={styles.grabber}
              onPointerDown={onGrabberDown}
              onPointerMove={onGrabberMove}
              onPointerUp={onGrabberEnd}
              onPointerCancel={onGrabberEnd}
            >
              <span />
            </div>
          )}
          <header className={styles.header}>
            <Dialog.Title className="text-title-3 font-semibold text-label">
              {title}
            </Dialog.Title>
            <Dialog.Close
              type="button"
              aria-label={closeLabel}
              className="grid size-11 shrink-0 place-items-center rounded-full border-0 bg-transparent text-label-secondary hover:bg-fill-tertiary focus-visible:outline-2 focus-visible:outline-ring"
            >
              <X size={18} aria-hidden="true" />
            </Dialog.Close>
          </header>
          {description && (
            <Dialog.Description className="mb-3 shrink-0 text-subheadline text-label-secondary">
              {description}
            </Dialog.Description>
          )}
          <div className={cn(styles.body, bodyClassName)}>{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
