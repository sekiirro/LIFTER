'use client';

import { useId, useState } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { normalizeLocalizedNumberInput } from '../../../lib/forms/client-answer-state';
import styles from './IntakeControls.module.css';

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
}) {
  const uid = useId();
  const inputId = `${uid}-${id}`;
  const [draftText, setDraftText] = useState(() =>
    typeof value === 'number' && Number.isFinite(value) ? String(value) : '',
  );
  const [lastValue, setLastValue] = useState<number | undefined>(value);
  if (value !== lastValue) {
    const parsedDraft = Number(normalizeLocalizedNumberInput(draftText));
    if (!(
      draftText.trim() !== '' &&
      Number.isFinite(parsedDraft) &&
      parsedDraft === value
    )) {
      setDraftText(
        typeof value === 'number' && Number.isFinite(value)
          ? String(value)
          : '',
      );
    }
    setLastValue(value);
  }

  const normalized = normalizeLocalizedNumberInput(draftText);
  const parsed = normalized === '' ? Number.NaN : Number(normalized);
  const outOfRange =
    normalized !== '' &&
    Number.isFinite(parsed) &&
    ((min !== undefined && parsed < min) ||
      (max !== undefined && parsed > max));
  const invalidSyntax =
    normalized !== '' && !/^-?\d*(?:\.\d*)?$/.test(normalized);

  return (
    <div className={styles.stack} data-control="number-unit">
      <div
        className={styles.numWrap}
        data-invalid={outOfRange || invalidSyntax ? 'true' : undefined}
      >
        <input
          id={inputId}
          type="text"
          inputMode={step !== undefined && step < 1 ? 'decimal' : 'numeric'}
          dir="ltr"
          disabled={disabled}
          aria-label={label}
          aria-invalid={outOfRange || invalidSyntax || undefined}
          placeholder={
            min !== undefined && max !== undefined ? `${min}–${max}` : ''
          }
          value={draftText}
          className={styles.numInput}
          onChange={(e) => {
            const raw = e.currentTarget.value;
            setDraftText(raw);
            const norm = normalizeLocalizedNumberInput(raw);
            if (norm === '') {
              onChange(undefined);
              return;
            }
            if (/^-?\d+(?:\.\d+)?$/.test(norm)) {
              const num = Number(norm);
              if (Number.isFinite(num)) onChange(num);
            }
          }}
        />
        {unit ? (
          <span className={styles.numUnit} dir="ltr">
            {unit}
          </span>
        ) : null}
      </div>
      {outOfRange ? (
        <p role="alert" className={styles.tagError}>
          {locale === 'ar'
            ? `أدخل قيمة بين ${min ?? '—'} و ${max ?? '—'}`
            : `Enter a value between ${min ?? '—'} and ${max ?? '—'}`}
        </p>
      ) : null}
    </div>
  );
}
