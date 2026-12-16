'use client';

/*
 * C16 serafimcloud alert-notification, Commit B adaptation.
 * Upstream: vendor/serafimcloud__alert/commit-a/upstream/component.tsx + demo-selected.tsx
 * Structure: row layout, leading warning triangle, text, trailing ghost close button.
 * Deltas in evidence/P02/delta-tables.md (C16).
 */
import { TriangleAlert, X } from 'lucide-react';
import styles from './auth-alert.module.css';

export function AuthAlertNotification({
  message,
  closeLabel,
  onClose,
}: {
  message: string;
  closeLabel: string;
  onClose: () => void;
}) {
  return (
    <div className={styles.slot}>
      <div className={styles.clip}>
        <div role="alert" className={styles.alert} data-notification>
          <div className={styles.row}>
            <div className={styles.grow}>
              <span className={styles.icon}>
                <TriangleAlert size={16} strokeWidth={2} aria-hidden="true" />
              </span>
              <p className={styles.text}>{message}</p>
            </div>
            <div className={styles.action}>
              <button
                type="button"
                className={styles.close}
                aria-label={closeLabel}
                onClick={onClose}
              >
                <X size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
