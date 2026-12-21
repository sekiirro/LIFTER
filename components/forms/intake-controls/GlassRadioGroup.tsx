'use client';

/**
 * Source port: 21st.dev @ravikatiyar162/components/glass-radio-group (id 5408)
 * Archived provenance: components/vendor/ravikatiyar162__glass-radio-group/upstream/PROVENANCE.md
 *
 * LIFTER adaptations for N10 (before/after cooking preference):
 *   - Vertical Glass Radio Group with frosted surface + glowing sliding glider
 *   - Original glider spring curve `cubic-bezier(0.37, 1.95, 0.66, 0.56)`
 *   - Mapped to LIFTER blue token (zero styled-components runtime)
 *   - Bound to real localized option IDs; unanswered state hides the glider
 */
import { Fragment, useId } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import styles from './ExactSources.module.css';

export function GlassRadioGroup({
  label,
  choices,
  optionLabels,
  value,
  locale,
  disabled = false,
  onChange,
}: {
  label: string;
  choices: readonly string[];
  optionLabels?: readonly { en: string; ar: string }[];
  value: string | undefined;
  locale: Locale;
  disabled?: boolean;
  onChange: (next: string) => void;
}) {
  const uid = useId();
  const activeIdx = value ? choices.indexOf(value) : -1;
  const count = Math.max(1, choices.length);

  return (
    <div
      className={styles.grgWrap}
      data-control="glass-radio-group"
      data-source="ravikatiyar162/glass-radio-group"
      data-answered={activeIdx >= 0 ? 'true' : 'false'}
    >
      <div
        role="radiogroup"
        aria-label={label}
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        className={styles.grgGroup}
      >
        {choices.map((choice, idx) => {
          const inputId = `${uid}-${choice}`;
          const text = optionLabels?.[idx]?.[locale] ?? choice;
          const checked = value === choice;
          return (
            <Fragment key={choice}>
              <input
                type="radio"
                id={inputId}
                name={uid}
                value={choice}
                checked={checked}
                disabled={disabled}
                onChange={() => onChange(choice)}
                className={styles.grgInput}
              />
              <label htmlFor={inputId} className={styles.grgLabel}>
                {text}
              </label>
            </Fragment>
          );
        })}
        <div
          aria-hidden="true"
          className={styles.grgGlider}
          style={{
            height: `calc(100% / ${count})`,
            opacity: activeIdx >= 0 ? 1 : 0,
            transform: `translateY(${Math.max(0, activeIdx) * 100}%)`,
          }}
        />
      </div>
    </div>
  );
}
