'use client';

/*
 * C34 originui alert-dialog, Commit B. Upstream: components/vendor/originui__alert-dialog/commit-a/upstream/component.tsx
 * Kept: Radix AlertDialog Root/Portal/Overlay/Content/Header/Footer/Title/Description/Action/Cancel structure,
 * fade + zoom-in-95 + slide-from-top-48% enter and reverse exit, stacked footer on narrow widths.
 * Deltas: components/vendor/originui__alert-dialog/DELTA-P05.md. API mirrors ConfirmDialog so a caller swaps in place.
 */
import * as AlertDialog from '@radix-ui/react-alert-dialog';
import type { ReactNode } from 'react';
import { buttonVariants } from '../ds/Button';
import { cn } from '../../lib/utils';
import { ActionButton } from './ActionButton';
import './record.css';

export type AlertConfirmProps = {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel: string;
  tone?: 'default' | 'destructive';
  onConfirm: () => void;
  onCancel: () => void;
  children?: ReactNode;
  loading?: boolean;
  confirmDisabled?: boolean;
  onCloseAutoFocus?: (event: Event) => void;
};

export function AlertConfirm({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone = 'default',
  onConfirm,
  onCancel,
  children,
  loading = false,
  confirmDisabled = false,
  onCloseAutoFocus,
}: AlertConfirmProps) {
  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => !next && !loading && onCancel()}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="rec-ad-overlay fixed inset-0 z-[60] bg-overlay" />
        <AlertDialog.Content
          data-testid="confirm-dialog"
          onCloseAutoFocus={onCloseAutoFocus}
          className="rec-ad-content fixed start-1/2 top-1/2 z-[61] grid max-h-[calc(100%-4rem)] w-[calc(100%-2rem)] gap-4 overflow-y-auto rounded-2xl continuous border-[0.5px] border-separator bg-grouped-secondary p-6 text-label shadow-sheet sm:max-w-[400px]"
        >
          <div className="flex flex-col gap-1 text-center sm:text-start">
            <AlertDialog.Title className="m-0 text-headline font-semibold">
              {title}
            </AlertDialog.Title>
            {description ? (
              <AlertDialog.Description className="m-0 text-subheadline text-label-secondary">
                {description}
              </AlertDialog.Description>
            ) : (
              <AlertDialog.Description className="sr-only">
                {title}
              </AlertDialog.Description>
            )}
          </div>
          {children}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AlertDialog.Cancel
              data-testid="dialog-cancel"
              disabled={loading}
              className={cn(
                buttonVariants({ variant: 'gray', size: 'md' }),
                'pointer-coarse:min-h-[var(--hit-min)]',
              )}
            >
              {cancelLabel}
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <ActionButton
                data-testid="dialog-confirm"
                tone={tone === 'destructive' ? 'destructive' : 'filled'}
                status={loading ? 'pending' : 'idle'}
                pendingLabel={confirmLabel}
                disabled={confirmDisabled}
                onClick={(event) => {
                  event.preventDefault();
                  onConfirm();
                }}
              >
                {confirmLabel}
              </ActionButton>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
