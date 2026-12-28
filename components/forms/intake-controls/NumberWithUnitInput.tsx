'use client';

import { useEffect, useId, useState } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { normalizeLocalizedNumberInput } from '../../../lib/forms/client-answer-state';
import styles from './IntakeControls.module.css';

type Problem = 'syntax' | 'low' | 'high';

/** The same limits the answer contract checks (validateAnswerSet), read while the number is still being typed. */
function problemOf(text: string, min?: number, max?: number): Problem | null {
  const normalized = normalizeLocalizedNumberInput(text);
  if (normalized === '') return null;
  if (!/^-?\d*(?:\.\d*)?$/.test(normalized)) return 'syntax';
  const parsed = Number(normalized);
  if (!/\d/.test(normalized) || !Number.isFinite(parsed)) return 'syntax';
  if (max !== undefined && parsed > max) return 'high';
  if (min !== undefined && parsed < min) return 'low';
  return null;
}

const sameNumber = (text: string, value: number) =>
  text.trim() !== '' && Number(normalizeLocalizedNumberInput(text)) === value;

export function NumberWithUnitInput({
  id,
  label,
  value,
  unit,
  min,
  max,
  step,
  locale,
  disabled = false,
  onChange,
  onValidityChange,
}: {
  id: string;
  label: string;
  value: number | undefined;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  locale: Locale;
  disabled?: boolean;
  onChange: (next: number | undefined) => void;
  onValidityChange?: (valid: boolean) => void;
}) {
  const uid = useId();
  const inputId = `${uid}-${id}`;
  const hintId = `${uid}-hint`;
  const [draftText, setDraftText] = useState(() =>
    typeof value === 'number' && Number.isFinite(value) ? String(value) : '',
  );
  // "8" on the way to "80" is not a mistake yet: a number that may still grow is judged once the hand leaves it.
  const [settled, setSettled] = useState(false);
  const [lastValue, setLastValue] = useState<number | undefined>(value);
  const problem = problemOf(draftText, min, max);
  if (value !== lastValue) {
    setLastValue(value);
    if (typeof value === 'number' && Number.isFinite(value)) {
      if (!sameNumber(draftText, value)) setDraftText(String(value));
    } else if (!problem) {
      setDraftText('');
    }
  }

  useEffect(() => {
    onValidityChange?.(!problem);
  }, [problem, onValidityChange]);
  useEffect(
    () => () => {
      onValidityChange?.(true);
    },
    [onValidityChange],
  );

  const shown =
    problem && (settled || problem === 'high' || problem === 'syntax')
      ? problem
      : null;
  const ar = locale === 'ar';
  const between =
    min !== undefined && max !== undefined
      ? ar
        ? `اكتب رقم من ${min} لـ ${max}`
        : `Enter a number from ${min} to ${max}`
      : min !== undefined
        ? ar
          ? `اكتب رقم من ${min} أو أكتر`
          : `Enter ${min} or more`
        : max !== undefined
          ? ar
            ? `اكتب رقم لحد ${max}`
            : `Enter up to ${max}`
          : ar
            ? 'اكتب رقم صحيح'
            : 'Enter a valid number';
  return (
    <div className={styles.stack} data-control="number-unit">
      <div className={styles.numWrap} data-invalid={shown ? 'true' : undefined}>
        <input
          id={inputId}
          type="text"
          inputMode={step !== undefined && step < 1 ? 'decimal' : 'numeric'}
          dir="ltr"
          disabled={disabled}
          aria-label={label}
          aria-invalid={shown ? true : undefined}
          aria-describedby={shown ? hintId : undefined}
          placeholder={
            min !== undefined && max !== undefined ? `${min}–${max}` : ''
          }
          value={draftText}
          className={styles.numInput}
          onBlur={() => setSettled(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') setSettled(true);
          }}
          onChange={(e) => {
            const raw = e.currentTarget.value;
            setDraftText(raw);
            setSettled(false);
            const norm = normalizeLocalizedNumberInput(raw);
            // An unfinished or impossible number is never kept as the answer.
            if (norm === '' || problemOf(raw, min, max)) {
              if (value !== undefined) onChange(undefined);
              return;
            }
            const next = Number(norm);
            if (next !== value) onChange(next);
          }}
        />
        {unit ? (
          <span className={styles.numUnit} dir="ltr">
            {unit}
          </span>
        ) : null}
      </div>
      {shown ? (
        <p id={hintId} role="alert" className={styles.tagError}>
          {shown === 'syntax'
            ? ar
              ? 'اكتب أرقام بس'
              : 'Use digits only'
            : between}
        </p>
      ) : null}
    </div>
  );
}
