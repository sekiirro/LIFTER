'use client';

/*
 * C34 originui alert-dialog, Commit B adaptation.
 * Upstream: components/vendor/originui__alert-dialog/commit-a/upstream/component.tsx
 * Kept: header (title + description), footer (stacked column-reverse on mobile, row end-aligned on sm+, Cancel then Action),
 * keyboard Escape cancel, focus trap + focus restoration to trigger.
 * Deltas: native <dialog> for SSR/static-markup compatibility, solid Apple DS surface (no glass/blur),
 * canonical tokens (--bg-grouped-secondary, --overlay, --radius-3xl, --shadow-sheet), 44px touch targets.
 */
import { useEffect, useId, useRef, type ReactNode } from 'react';
import styles from './primitives.module.css';

export function AlertDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  destructive = true,
  busy = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  destructive?: boolean;
  busy?: boolean;
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      opener.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      dialog.showModal();
      cancel.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
      if (opener.current?.isConnected) {
        opener.current.focus();
      }
      opener.current = null;
    }
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (!busy) onOpenChange(false);
    };
    dialog.addEventListener('keydown', onKeyDown);
    return () => dialog.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onOpenChange]);

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      className={styles.dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      aria-busy={busy || undefined}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!busy) onOpenChange(false);
      }}
      onClose={() => {
        if (opener.current?.isConnected) {
          opener.current.focus();
        }
        opener.current = null;
        onOpenChange(false);
      }}
    >
      <div className={styles.dialogHeader}>
        <h2 id={`${id}-title`}>{title}</h2>
        <p id={`${id}-description`}>{description}</p>
      </div>
      <div className={styles.dialogActions}>
        <button
          ref={cancel}
          type="button"
          disabled={busy}
          className={styles.buttonSecondary}
          onClick={() => onOpenChange(false)}
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          disabled={busy}
          aria-busy={busy || undefined}
          className={
            destructive ? styles.buttonDestructive : styles.buttonPrimary
          }
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
