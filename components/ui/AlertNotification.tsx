'use client';

import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import styles from './primitives.module.css';

export type AlertTone = 'info' | 'success' | 'warning' | 'error';
const icons = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: AlertTriangle,
};

export function AlertNotification({
  tone = 'info',
  title,
  children,
  dismissible = true,
  dismissLabel = 'Dismiss notification',
}: {
  tone?: AlertTone;
  title: string;
  children?: ReactNode;
  dismissible?: boolean;
  dismissLabel?: string;
}) {
  const [visible, setVisible] = useState(true);
  const Icon = icons[tone];
  if (!visible) return null;
  return (
    <div
      className={styles.alert}
      role={tone === 'error' ? 'alert' : 'status'}
      data-tone={tone}
      data-alert-notification
    >
      <Icon className={styles.alertIcon} aria-hidden="true" />
      <div className={styles.alertContent}>
        <strong>{title}</strong>
        {children && <div className={styles.muted}>{children}</div>}
      </div>
      {dismissible && (
        <button
          type="button"
          className={styles.iconButton}
          aria-label={dismissLabel}
          onClick={() => setVisible(false)}
        >
          <X aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
