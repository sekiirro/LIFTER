'use client';

import { motion } from 'motion/react';
import { usePrefersReducedMotion } from '../core/usePrefersReducedMotion';
import { cpCopy, type CpKey } from '../../../lib/client-portal/copy';
import type { Locale } from '../../../lib/design/preferences';
import styles from './PasswordRules.module.css';

/**
 * Live password checklist (P3-2). Structure adapted from 21st.dev
 * "Password Strength" (ddoemonn, id 23542): animated check marks and a
 * settled screen-reader summary. No strength score: the rules mirror the
 * authoritative binary policy in lib/auth/password-policy.ts (8+ code
 * points, a digit, a printable symbol); the server still decides.
 */
const RULES: ReadonlyArray<{ key: CpKey; test: (v: string) => boolean }> = [
  { key: 'register.rule.length', test: (v) => Array.from(v).length >= 8 },
  { key: 'register.rule.digit', test: (v) => /\p{Nd}/u.test(v) },
  {
    key: 'register.rule.symbol',
    test: (v) => /[^\p{L}\p{Nd}\p{Z}\p{C}\s]/u.test(v),
  },
];

const tick = {
  type: 'spring',
  stiffness: 520,
  damping: 34,
  mass: 0.45,
} as const;

export function PasswordRules({
  value,
  locale,
}: {
  value: string;
  locale: Locale;
}) {
  const t = cpCopy(locale);
  const reduced = usePrefersReducedMotion();
  return (
    <div id="signup-password-rules" className={styles.wrap}>
      <p className={styles.title}>{t('register.rules')}</p>
      <ul className={styles.list}>
        {RULES.map((rule) => {
          const met = value.length > 0 && rule.test(value);
          return (
            <li
              key={rule.key}
              className={styles.rule}
              data-met={met ? '' : undefined}
            >
              <span className={styles.box} aria-hidden>
                <motion.span
                  className={styles.fill}
                  initial={false}
                  animate={{ opacity: met ? 1 : 0, scale: met ? 1 : 0.6 }}
                  transition={reduced ? { duration: 0 } : tick}
                />
                <motion.svg
                  viewBox="0 0 12 12"
                  fill="none"
                  className={styles.check}
                  initial={false}
                  animate={{ opacity: met ? 1 : 0, scale: met ? 1 : 0.5 }}
                  transition={reduced ? { duration: 0 } : tick}
                >
                  <path
                    d="M2 6.2 4.7 8.9 10 3.3"
                    stroke="currentColor"
                    strokeWidth={1.9}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </motion.svg>
              </span>
              <span>{t(rule.key)}</span>
              <span className="cp-visually-hidden">
                {' — '}
                {met ? t('register.rule.met') : t('register.rule.unmet')}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
