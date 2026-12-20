'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { cpCopy } from '../../../lib/client-portal/copy';
import { markMilestoneSeen } from '../../../lib/client-portal/milestones';
import { CpButton } from '../core/CpButton';
import { spring } from '../core/motion';
import { usePrefersReducedMotion } from '../core/usePrefersReducedMotion';
import { ChefStage } from '../kitchen/ChefStage';
import styles from './PlansReadyMoment.module.css';

const KEY = 'lifter.cp.plansReadySeen';

/**
 * P6-5 — the one-time Plans Ready reveal, shown over Today the first time
 * both plans are delivered. "Seen" is the server milestone (CP-BG-04,
 * `serverSeen` from client_portal_overview, recorded via
 * client_mark_milestone_seen when the moment opens); localStorage is only an
 * optimistic cache so a slow or failed write never repeats it on this device.
 * `seenKey` ties the milestone to the delivered plan pair, `forceOpen` is for
 * the showcase only.
 */
export function PlansReadyMoment({
  locale,
  seenKey,
  serverSeen = false,
  forceOpen = false,
}: {
  locale: Locale;
  seenKey: string;
  serverSeen?: boolean;
  forceOpen?: boolean;
}) {
  const t = cpCopy(locale);
  const reduce = usePrefersReducedMotion();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  // The optimistic device cache is only readable after mount: decide in a frame callback.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (forceOpen) return setOpen(true);
      if (serverSeen) return;
      let cached = false;
      try {
        cached = window.localStorage.getItem(KEY) === seenKey;
        if (!cached) window.localStorage.setItem(KEY, seenKey);
      } catch {
        /* storage unavailable: the server milestone below is the guard */
      }
      // Idempotent: a device-cached moment the server never recorded is synced up, not replayed.
      void markMilestoneSeen('plans_ready', seenKey).catch(() => undefined);
      if (!cached) setOpen(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [forceOpen, seenKey, serverSeen]);

  useEffect(() => {
    if (!open) return;
    returnFocus.current = document.activeElement as HTMLElement | null;
    button.current?.focus({ preventScroll: true });

    const inertEls: HTMLElement[] = [];
    let cur: HTMLElement | null =
      button.current?.closest('[role="dialog"]')?.parentElement ?? null;
    while (cur && cur.parentElement && cur.parentElement !== document.body) {
      for (const sib of Array.from(cur.parentElement.children)) {
        if (sib !== cur && sib instanceof HTMLElement && !sib.inert) {
          sib.inert = true;
          inertEls.push(sib);
        }
      }
      cur = cur.parentElement;
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
      if (e.key === 'Tab') {
        e.preventDefault();
        button.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      for (const el of inertEls) el.inert = false;
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      returnFocus.current?.focus?.({ preventScroll: true });
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="ready"
          className={styles.overlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="cp-ready-title"
          aria-describedby="cp-ready-body"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.2 } }}
        >
          <motion.div
            className={styles.sheet}
            initial={
              reduce ? { opacity: 0 } : { opacity: 0, y: 40, scale: 0.96 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{
              opacity: 0,
              ...(reduce ? {} : { y: 16, scale: 0.98 }),
              transition: { duration: 0.18 },
            }}
            transition={spring.character}
          >
            <div className={styles.stage}>
              <ChefStage
                scene="ready"
                alt=""
                priority
                sizes="(min-width: 640px) 320px, 62vw"
              />
            </div>
            <p className={styles.eyebrow}>{t('ready.eyebrow')}</p>
            <h2 id="cp-ready-title" className={styles.title}>
              {t('ready.title')}
            </h2>
            <p id="cp-ready-body" className={styles.body}>
              {t('ready.body')}
            </p>
            <CpButton
              ref={button}
              size="lg"
              block
              onClick={() => setOpen(false)}
            >
              {t('ready.cta')}
            </CpButton>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
