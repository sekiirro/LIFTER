'use client';

/** The page's sign: the three longest waits as they stand, running into now. It redraws when one is finished. */
import { Check } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';

const EASE = [0.23, 1, 0.32, 1] as const;
export function Mark({ waits }: { waits: readonly number[] }) {
  const still = useReducedMotion();
  const most = Math.max(0.01, ...waits);
  return (
    <span className="ln-mark" data-scope-theme="light" aria-hidden>
      {waits.length ? (
        <span className="ln-mark-bars" dir="ltr">
          {waits.map((d, i) => (
            <motion.i
              key={i}
              initial={still ? false : { scaleX: 0 }}
              animate={{ scaleX: 0.3 + 0.7 * Math.sqrt(d / most) }}
              transition={{
                duration: still ? 0 : 0.55,
                delay: still ? 0 : 0.12 + i * 0.05,
                ease: EASE,
              }}
            />
          ))}
        </span>
      ) : (
        <motion.span
          className="ln-mark-check"
          initial={still ? false : { scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', duration: 0.4, bounce: 0 }}
        >
          <Check size={24} strokeWidth={2.75} />
        </motion.span>
      )}
      <motion.b
        initial={still ? false : { scaleY: 0 }}
        animate={{ scaleY: 1 }}
        transition={{ duration: still ? 0 : 0.35, ease: EASE }}
      />
    </span>
  );
}
