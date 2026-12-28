'use client';

/**
 * How recent all this is. Old data is still worth working from, so it says so quietly at the end of the header and
 * offers the way back. The board stays exactly where it is, before, during and after.
 */
import { CircleCheck, CloudOff, RotateCw } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { timeText, useParts } from './parts';
import { usePriorities } from './context';
import { useLine } from './use';

export function Fresh({ onGone }: { onGone: () => void }) {
  const { locale } = useParts();
  const { t } = useLine();
  const { stale, busy, retry, now } = usePriorities();
  const still = useReducedMotion();
  const [was, setWas] = useState(stale);
  const [good, setGood] = useState(false);
  if (was !== stale) {
    setWas(stale);
    setGood(!stale);
  }
  useEffect(() => {
    if (!good) return;
    const id = setTimeout(() => setGood(false), 2000);
    return () => clearTimeout(id);
  }, [good]);
  const swap = {
    initial: { opacity: 0, y: still ? 0 : 6 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: still ? 0 : -6, transition: { duration: 0.12 } },
    transition: { type: 'spring', duration: 0.32, bounce: 0 },
  } as const;
  return (
    <AnimatePresence initial={false} onExitComplete={onGone}>
      {stale || good ? (
        <motion.div
          key="fresh"
          className="ln-fresh"
          role="status"
          exit={{ opacity: 0, transition: { duration: 0.16 } }}
        >
          <AnimatePresence initial={false} mode="popLayout">
            {stale ? (
              <motion.div key="old" className="ln-fresh-in" {...swap}>
                <CloudOff size={20} aria-hidden />
                <p>
                  <b>{t.staleTitle}</b>
                  <span>{t.staleWhy(timeText(now, locale))}</span>
                </p>
                <button
                  type="button"
                  className="ln-second"
                  aria-disabled={busy || undefined}
                  data-turning={busy || undefined}
                  onClick={() => busy || retry()}
                >
                  <RotateCw size={16} aria-hidden />
                  {/* Both words hold the width, so the button never changes size. */}
                  <span>
                    <span data-on={!busy || undefined} aria-hidden={busy}>
                      {t.refresh}
                    </span>
                    <span data-on={busy || undefined} aria-hidden={!busy}>
                      {t.refreshing}
                    </span>
                  </span>
                </button>
              </motion.div>
            ) : (
              <motion.p key="new" className="ln-fresh-good" {...swap}>
                <CircleCheck size={20} aria-hidden />
                {t.fresh}
              </motion.p>
            )}
          </AnimatePresence>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
