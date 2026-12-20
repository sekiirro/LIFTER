'use client';

/**
 * Source port: 21st.dev @ruixen.ui/components/rating-scale-group (id 8241)
 * Archived provenance: components/vendor/ruixen.ui__rating-scale-group/upstream/PROVENANCE.md
 *
 * LIFTER adaptations for T03 (training days per week):
 *   - Uses real form choices (currently 1–6), no 1–10 demo scale
 *   - No satisfaction copy, endpoints, or emojis
 *   - Glowing indicator dot mapped to LIFTER blue token
 */
import * as RadioGroupPrimitive from '@radix-ui/react-radio-group';
import type { Locale } from '../../../lib/design/preferences';
import { formatUiNumber } from '../../../lib/i18n/format-digits';
import { Bidi } from '../../ui/Bidi';
import styles from './ExactSources.module.css';

export function RatingScaleGroup({
  label,
  value,
  choices,
  optionLabels,
  locale,
  disabled = false,
  onChange,
}: {
  label: string;
  value: string | undefined;
  choices: readonly string[];
  optionLabels?: readonly { en: string; ar: string }[];
  locale: Locale;
  disabled?: boolean;
  onChange: (next: string) => void;
}) {
  return (
    <RadioGroupPrimitive.Root
      aria-label={label}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      value={value ?? ''}
      disabled={disabled}
      onValueChange={(next) => {
        if (next) onChange(next);
      }}
      className={styles.rsgRoot}
      data-count={choices.length}
      data-control="rating-scale-group"
      data-source="ruixen.ui/rating-scale-group"
    >
      {choices.map((choice, idx) => {
        const isNumeric = /^\d+$/.test(choice);
        const text = isNumeric
          ? formatUiNumber(Number(choice), locale)
          : (optionLabels?.[idx]?.[locale] ?? choice);
        const ariaLabel = optionLabels?.[idx]?.[locale] ?? text;
        return (
          <RadioGroupPrimitive.Item
            key={choice}
            value={choice}
            aria-label={ariaLabel}
            className={styles.rsgItem}
          >
            <Bidi dir="ltr">{text}</Bidi>
            <RadioGroupPrimitive.Indicator className={styles.rsgIndicator}>
              <span className={styles.rsgDot} aria-hidden />
            </RadioGroupPrimitive.Indicator>
          </RadioGroupPrimitive.Item>
        );
      })}
    </RadioGroupPrimitive.Root>
  );
}
