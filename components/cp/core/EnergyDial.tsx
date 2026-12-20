import type { ReactNode } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { cpCopy } from '../../../lib/client-portal/copy';
import {
  formatUiNumber,
  localizeUiDigits,
} from '../../../lib/i18n/format-digits';
import { macroShares } from './macro-shares';
import styles from './EnergyDial.module.css';

const keys = ['protein', 'carbs', 'fat'] as const;

/** The arcs encode composition, not progress toward an intake goal. */
export function EnergyDial({
  macros,
  locale,
  children,
}: {
  macros: Record<(typeof keys)[number], string | number>;
  locale: Locale;
  children: ReactNode;
}) {
  const shares = macroShares(macros);
  const t = cpCopy(locale);
  const n = (v: number | string) =>
    typeof v === 'number'
      ? formatUiNumber(v, locale)
      : localizeUiDigits(v, locale);
  return (
    <div className={styles.energy}>
      <div className={styles.dial}>
        {shares && (
          <svg viewBox="0 0 200 200" aria-hidden="true">
            <circle
              cx="100"
              cy="100"
              r="96"
              pathLength="120"
              strokeDasharray="0.23 0.77"
              className={styles.ticks}
            />
            {keys.map((key, index) => {
              const start = keys
                .slice(0, index)
                .reduce((sum, k) => sum + shares[k], 0);
              const span = shares[key] * 100;
              const gap = Math.min(span / 3, 1.2);
              return span > 0 ? (
                <circle
                  key={key}
                  data-nutrient={key}
                  cx="100"
                  cy="100"
                  r="80"
                  pathLength="100"
                  strokeDasharray={`${span - gap} ${100 - span + gap}`}
                  strokeDashoffset={-start * 100 - gap / 2}
                  transform="rotate(-90 100 100)"
                />
              ) : null;
            })}
          </svg>
        )}
        <div className={styles.total}>
          {children}
          <span>{t('today.macro.kcal')}</span>
        </div>
      </div>
      <dl className={styles.legend}>
        {keys.map((key) => (
          <div key={key} data-nutrient={key}>
            <dt>
              {t(`today.macro.${key}`)}
              {shares && <bdi>{n(shares.labels[key])}%</bdi>}
            </dt>
            <dd>{t('today.macro.gram', { n: n(macros[key]) })}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
