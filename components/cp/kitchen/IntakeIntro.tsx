'use client';

import { motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import { cpCopy } from '../../../lib/client-portal/copy';
import { BrandShader } from '../core/BrandShader';
import { CpButton } from '../core/CpButton';
import { usePrefersReducedMotion } from '../core/usePrefersReducedMotion';
import styles from './IntakeIntro.module.css';

/**
 * P6-1 — shown ONLY after the authoritative first intake submission resolved
 * (CpQuestionnaire `onSubmitted`). Three lines arrive word by word over the
 * brand smoke (reads as kitchen steam), then hand off to the kitchen. The
 * continue button is live from the first frame: no artificial wait.
 */
export function IntakeIntro({
  locale,
  onContinue,
}: {
  locale: Locale;
  onContinue: () => void;
}) {
  const t = cpCopy(locale);
  const reduce = usePrefersReducedMotion();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const lines = [t('intro.l1'), t('intro.l2'), t('intro.l3')];

  useEffect(() => {
    buttonRef.current?.focus({ preventScroll: true });
  }, []);

  let wordIndex = 0;
  const Arrow = locale === 'ar' ? ArrowLeft : ArrowRight;
  return (
    <motion.section
      className={styles.intro}
      role="dialog"
      aria-modal="true"
      aria-labelledby="cp-intro-title"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.2 } }}
      transition={{ duration: 0.35 }}
    >
      <div className={styles.backdrop} aria-hidden>
        <BrandShader />
      </div>
      <div className={styles.content}>
        <h2 id="cp-intro-title" className={styles.lines}>
          {lines.map((line, li) => (
            <span key={li} className={styles.line} data-line={li}>
              {line.split(' ').map((word, wi) => {
                const i = wordIndex++;
                // line pauses: each new line starts a beat after the previous
                const delay = reduce ? 0 : 0.15 + li * 0.55 + i * 0.07;
                return (
                  <motion.span
                    key={wi}
                    className={styles.word}
                    initial={
                      reduce
                        ? { opacity: 0 }
                        : { opacity: 0, y: 14, filter: 'blur(8px)' }
                    }
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    transition={{
                      delay,
                      duration: reduce ? 0.2 : 0.5,
                      ease: [0.23, 1, 0.32, 1],
                    }}
                  >
                    {word}{' '}
                  </motion.span>
                );
              })}
            </span>
          ))}
        </h2>
        <motion.div
          className={styles.actions}
          initial={reduce ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            delay: reduce ? 0 : 0.35,
            duration: 0.4,
            ease: [0.23, 1, 0.32, 1],
          }}
        >
          <CpButton ref={buttonRef} size="lg" onClick={onContinue}>
            {t('intro.go')}
            <Arrow aria-hidden size={18} />
          </CpButton>
        </motion.div>
      </div>
    </motion.section>
  );
}
