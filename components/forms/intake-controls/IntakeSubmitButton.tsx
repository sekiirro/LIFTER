'use client';

/**
 * Source port: 21st.dev @rafa-porto/components/publish-button
 * Archived verbatim: components/vendor/rafa-porto__publish-button/commit-a/upstream/component.tsx
 * LIFTER adaptations: preserves upstream circular SVG progress ring, label slide-in, Check icon,
 * and scale feedback; triggers REAL backend submit immediately on click/Enter/hold completion
 * (never a fake success timer — success renders strictly from the server-confirmed `status` prop).
 */
import { Check, LoaderCircle, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import styles from './IntakeControls.module.css';

export function IntakeSubmitButton({
  locale,
  status,
  disabled = false,
  isCorrection = false,
  onClick,
}: {
  locale: Locale;
  status: 'idle' | 'submitting' | 'submitted';
  disabled?: boolean;
  isCorrection?: boolean;
  onClick?: () => void;
}) {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const intervalRef = useRef<number | null>(null);
  const startRef = useRef(0);
  const HOLD_MS = 650;

  useEffect(() => {
    return () => {
      if (intervalRef.current !== null)
        window.clearInterval(intervalRef.current);
    };
  }, []);

  const stopHolding = () => {
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setHolding(false);
    setProgress(0);
  };

  const startHolding = () => {
    if (disabled || status !== 'idle') return;
    setHolding(true);
    setProgress(0);
    startRef.current = Date.now();
    intervalRef.current = window.setInterval(() => {
      const pct = Math.min(
        ((Date.now() - startRef.current) / HOLD_MS) * 100,
        100,
      );
      setProgress(pct);
      if (pct >= 100) {
        if (intervalRef.current !== null) {
          window.clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
      }
    }, 30);
  };

  const label =
    status === 'submitting'
      ? locale === 'ar'
        ? 'جاري الإرسال…'
        : 'Submitting…'
      : status === 'submitted'
        ? locale === 'ar'
          ? 'تم الإرسال'
          : 'Submitted'
        : isCorrection
          ? locale === 'ar'
            ? 'حفظ التعديل'
            : 'Save correction'
          : locale === 'ar'
            ? 'إرسال الاستمارة'
            : 'Submit Form';

  return (
    <button
      type={onClick ? 'button' : 'submit'}
      disabled={disabled || status === 'submitting'}
      aria-busy={status === 'submitting' || undefined}
      data-state={holding ? 'holding' : status}
      className={styles.submitHoldBtn}
      onPointerDown={startHolding}
      onPointerUp={stopHolding}
      onPointerLeave={stopHolding}
      onPointerCancel={stopHolding}
      onClick={() => {
        stopHolding();
        onClick?.();
      }}
    >
      {holding && status === 'idle' ? (
        <span
          className={styles.submitHoldFill}
          style={{
            transform: `scaleX(${Math.max(0, Math.min(1, progress / 100))})`,
          }}
          aria-hidden
        />
      ) : null}

      <span className={styles.submitHoldLabel}>
        {status === 'submitting' ? (
          <LoaderCircle size={16} className="animate-spin" aria-hidden />
        ) : status === 'submitted' ? (
          <Check size={16} strokeWidth={3} aria-hidden />
        ) : holding ? (
          <svg className={styles.submitRingSvg} viewBox="0 0 36 36" aria-hidden>
            <path
              strokeWidth="3.2"
              fill="none"
              strokeLinecap="round"
              d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              style={{ stroke: 'currentColor', opacity: 0.3 }}
            />
            <path
              strokeWidth="3.2"
              fill="none"
              strokeLinecap="round"
              d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              style={{
                stroke: 'currentColor',
                strokeDasharray: `${progress}, 100`,
                transition: 'stroke-dasharray 0.08s linear',
              }}
            />
          </svg>
        ) : (
          <Send size={15} aria-hidden />
        )}
        <span>{label}</span>
      </span>
    </button>
  );
}
