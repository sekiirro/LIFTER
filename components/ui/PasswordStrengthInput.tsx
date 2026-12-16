'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useId, useState } from 'react';
import styles from './primitives.module.css';

export type PasswordStrength = 0 | 1 | 2 | 3 | 4;
const strengthNames = ['Not rated', 'Weak', 'Fair', 'Good', 'Strong'] as const;

export function PasswordStrengthInput({
  label,
  strength = 0,
  strengthLabels = strengthNames,
  value,
  onChange,
  placeholder,
  showLabel = 'Show password',
  hideLabel = 'Hide password',
  hint,
  error,
  required,
}: {
  label: string;
  strength?: PasswordStrength;
  strengthLabels?: readonly [string, string, string, string, string];
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  /** Localised accessible names (P19W delta: no hard-coded English in Arabic views). */
  showLabel?: string;
  hideLabel?: string;
  /** Helper line (password rules) and field error; both linked by aria-describedby. */
  hint?: string;
  error?: string;
  required?: boolean;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const [internal, setInternal] = useState('');
  const current = value ?? internal;
  const statusId = `${id}-strength`;
  const noteId = `${id}-note`;
  return (
    <div className={styles.field} data-password-strength>
      <label htmlFor={id}>{label}</label>
      <div className={styles.passwordControl}>
        <input
          id={id}
          name="password"
          autoComplete="new-password"
          type={visible ? 'text' : 'password'}
          value={current}
          placeholder={placeholder}
          aria-describedby={`${statusId}${error || hint ? ' ' + noteId : ''}`}
          aria-invalid={error ? true : undefined}
          required={required}
          dir="ltr"
          onChange={(event) => {
            setInternal(event.currentTarget.value);
            onChange?.(event.currentTarget.value);
          }}
        />
        <button
          type="button"
          className={styles.iconButton}
          aria-label={visible ? hideLabel : showLabel}
          aria-pressed={visible}
          onClick={() => setVisible((shown) => !shown)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      </div>
      <div className={styles.strengthBars} aria-hidden="true">
        {[1, 2, 3, 4].map((bar) => (
          <span
            key={bar}
            data-filled={strength >= bar || undefined}
            data-level={strength}
          />
        ))}
      </div>
      <p
        id={statusId}
        className={styles.muted}
        role="status"
        aria-live="polite"
      >
        {strengthLabels[strength]}
      </p>
      {error || hint ? (
        <p
          id={noteId}
          className={styles.muted}
          style={error ? { color: 'var(--sys-red-text)' } : undefined}
        >
          {error ?? hint}
        </p>
      ) : null}
    </div>
  );
}
