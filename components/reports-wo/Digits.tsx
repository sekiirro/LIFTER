'use client';

/*
 * 21st unlumen Animate Digits (id 20071), adapted.
 * Upstream: components/vendor/unlumen__animate-digits/commit-a/upstream/component.tsx
 * Kept: per-digit spring blur-slide, only changed digits move, up/down by magnitude.
 * Deltas: cells keyed from the right so digits stay aligned across lengths, one
 * AnimatePresence layer per cell (no exit queue or timer), smaller travel for
 * data type, plain text under reduced motion, full value for screen readers.
 */
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import styles from './board.module.css';

export function Digits({
  value,
  className,
}: {
  value: string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const chars = [...value.replace(/[⁨⁩]/g, '')];
  return (
    <span className={className} dir="ltr">
      <span className={styles.srOnly}>{value}</span>
      <span className={styles.digits} aria-hidden>
        {reduced
          ? chars.join('')
          : chars.map((char, index) => (
              <span className={styles.digit} key={chars.length - index}>
                <AnimatePresence initial={false} mode="popLayout">
                  <motion.span
                    key={char}
                    initial={{ y: '0.6em', opacity: 0, filter: 'blur(6px)' }}
                    animate={{ y: 0, opacity: 1, filter: 'blur(0px)' }}
                    exit={{ y: '-0.6em', opacity: 0, filter: 'blur(6px)' }}
                    transition={{ type: 'spring', stiffness: 260, damping: 24 }}
                  >
                    {char}
                  </motion.span>
                </AnimatePresence>
              </span>
            ))}
      </span>
    </span>
  );
}
