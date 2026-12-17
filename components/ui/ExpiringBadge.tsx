'use client';

import { useEffect, useState } from 'react';
import { Clock3, CircleOff } from 'lucide-react';
import styles from './primitives.module.css';

export function ExpiringBadge({
  expiresAt,
  now = Date.now,
  label,
  expiredLabel = 'Expired',
  locale = 'en',
  startedAt,
  duration,
}: {
  expiresAt: Date | number | string;
  now?: () => number;
  label: string;
  expiredLabel?: string;
  locale?: 'en' | 'ar';
  startedAt?: Date | number | string;
  duration?: number;
}) {
  const asMs = (value: Date | number | string | undefined) =>
    value instanceof Date
      ? value.getTime()
      : typeof value === 'number'
        ? value
        : value === undefined
          ? undefined
          : Date.parse(value);
  const expiry = asMs(expiresAt) ?? Number.NaN;
  const start =
    asMs(startedAt) ?? (duration === undefined ? undefined : expiry - duration);
  const [current, setCurrent] = useState(now);
  useEffect(() => {
    const timer = window.setInterval(() => setCurrent(now()), 1000);
    return () => window.clearInterval(timer);
  }, [now]);
  const remaining = Math.max(0, expiry - current);
  const expired = remaining === 0;
  const fraction =
    start !== undefined && expiry > start
      ? Math.max(0, Math.min(1, remaining / (expiry - start)))
      : null;
  const phase = expired
    ? 'expired'
    : fraction !== null && fraction <= 0.05
      ? 'danger'
      : fraction !== null && fraction <= 0.15
        ? 'warn'
        : 'ok';
  const shown = expired ? expiredLabel : label;
  return (
    <span
      className={styles.expiringBadge}
      data-expiring-badge
      data-phase={phase}
      title={
        Number.isFinite(expiry)
          ? new Intl.DateTimeFormat(
              locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en',
              {
                dateStyle: 'medium',
                numberingSystem: 'latn',
              },
            ).format(expiry)
          : undefined
      }
    >
      {fraction !== null && !expired && (
        <svg
          className={styles.expiringTrack}
          viewBox="0 0 100 32"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            className={styles.expiringRim}
            d="M 50 1 H 84 A 15 15 0 0 1 84 31 H 16 A 15 15 0 0 1 16 1 Z"
            pathLength="100"
          />
          <path
            className={styles.expiringProgress}
            d="M 50 1 H 84 A 15 15 0 0 1 84 31 H 16 A 15 15 0 0 1 16 1 Z"
            pathLength="100"
            strokeDasharray={`${fraction * 100} 100`}
          />
        </svg>
      )}
      {expired ? (
        <CircleOff aria-hidden="true" />
      ) : (
        <Clock3 aria-hidden="true" />
      )}
      <span>{shown}</span>
      <span className={styles.srOnly} role="status" aria-live="polite">
        {expired
          ? locale === 'ar'
            ? `${label} منتهية`
            : `${label} expired`
          : ''}
      </span>
    </span>
  );
}
