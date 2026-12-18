'use client';

import { Check } from 'lucide-react';
import { motion } from 'motion/react';
import { cpCopy } from '../../../lib/client-portal/copy';
import type { Locale } from '../../../lib/design/preferences';
import { spring } from './motion';
import styles from './JourneyRail.module.css';

export type JourneyStation =
  'registered' | 'approval' | 'form' | 'cooking' | 'ready';
const STATIONS: readonly JourneyStation[] = [
  'registered',
  'approval',
  'form',
  'cooking',
  'ready',
];

/**
 * Five-station rail shown during the pre-plan journey (D-IA Journey mode).
 * Stations before `current` are done; `tone="alert"` marks the current
 * station as needing attention (burnt / rejected).
 */
export function JourneyRail({
  current,
  locale,
  tone = 'normal',
}: {
  current: JourneyStation;
  locale: Locale;
  tone?: 'normal' | 'alert';
}) {
  const t = cpCopy(locale);
  const index = STATIONS.indexOf(current);
  const progress = index / (STATIONS.length - 1);
  return (
    <nav
      aria-label={t('journey.label')}
      className={styles.rail}
      data-tone={tone}
    >
      <div className={styles.track} aria-hidden>
        <motion.div
          className={styles.fill}
          initial={false}
          animate={{ scaleX: progress }}
          transition={spring.calm}
        />
      </div>
      <ol className={styles.list}>
        {STATIONS.map((station, i) => {
          const state = i < index ? 'done' : i === index ? 'current' : 'todo';
          return (
            <li
              key={station}
              className={styles.station}
              data-state={state}
              aria-current={state === 'current' ? 'step' : undefined}
            >
              <span className={styles.dot} aria-hidden>
                {state === 'done' ? <Check size={12} strokeWidth={3} /> : null}
              </span>
              <span className={styles.stationLabel}>
                {t(`journey.${station}`)}
              </span>
              <span className="cp-visually-hidden">
                {state === 'done'
                  ? `— ${t('journey.done')}`
                  : state === 'current'
                    ? `— ${t('journey.current')}`
                    : ''}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
