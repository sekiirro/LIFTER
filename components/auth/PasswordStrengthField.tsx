'use client';

/*
 * C31 originui input with password strength (comp-51), Commit B adaptation.
 * Upstream: vendor/originui__input/commit-a/source/demo/comp-51.tsx
 * Structure kept: input + visibility toggle, 1px-tall progress bar, strength sentence,
 * requirement list with check / x marks. Deltas in evidence/P02/delta-tables.md (C31).
 */
import { Check, Eye, EyeOff, X } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import type { Messages } from '../../lib/i18n';
import styles from './password-strength.module.css';

export function PasswordStrengthField({
  messages: m,
  label,
  name,
  invalid,
  describedBy,
}: {
  messages: Messages;
  label: string;
  name: string;
  invalid?: boolean;
  describedBy?: string;
}) {
  const id = useId();
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);

  /* LIFTER policy (lib/auth/password-policy.ts): 8+ characters, a digit, a printable symbol. */
  const reqs = useMemo(
    () => [
      {
        met: Array.from(password).length >= 8,
        text: m['auth.pwReqLength'],
      },
      { met: /\p{Nd}/u.test(password), text: m['auth.pwReqDigit'] },
      {
        met: /[^\p{L}\p{Nd}\p{Z}\p{C}\s]/u.test(password),
        text: m['auth.pwReqSymbol'],
      },
    ],
    [password, m],
  );
  const score = reqs.filter((r) => r.met).length;
  const tone =
    score === 0
      ? 'none'
      : score === 1
        ? 'weak'
        : score === 2
          ? 'mid'
          : 'strong';
  const text =
    score === 0
      ? m['auth.pwEnter']
      : score === 1
        ? m['auth.pwWeak']
        : score === 2
          ? m['auth.pwMedium']
          : m['auth.pwStrong'];

  return (
    <div className={styles.root}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <div className={styles.wrap}>
        <input
          id={id}
          name={name}
          className={styles.input}
          type={visible ? 'text' : 'password'}
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={invalid || undefined}
          aria-describedby={[`${id}-description`, describedBy]
            .filter(Boolean)
            .join(' ')}
        />
        <button
          type="button"
          className={styles.toggle}
          aria-label={visible ? m['auth.hidePassword'] : m['auth.showPassword']}
          aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? (
            <EyeOff size={18} aria-hidden="true" />
          ) : (
            <Eye size={18} aria-hidden="true" />
          )}
        </button>
      </div>

      <div
        aria-label={m['auth.pwStrengthLabel']}
        aria-valuemax={3}
        aria-valuemin={0}
        aria-valuenow={score}
        role="progressbar"
        className={styles.track}
      >
        <div
          className={styles.bar}
          data-tone={tone}
          style={{ inlineSize: `${(score / 3) * 100}%` }}
        />
      </div>

      <p className={styles.description} id={`${id}-description`}>
        {text}. {m['auth.pwMustContain']}
      </p>

      <ul aria-label={m['auth.pwMustContain']} className={styles.list}>
        {reqs.map((req) => (
          <li className={styles.item} key={req.text} data-met={req.met}>
            {req.met ? (
              <Check size={16} aria-hidden="true" />
            ) : (
              <X size={16} aria-hidden="true" />
            )}
            <span>
              {req.text}
              <span className={styles.sr}>
                {' - '}
                {req.met ? m['auth.pwReqMet'] : m['auth.pwReqNotMet']}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
