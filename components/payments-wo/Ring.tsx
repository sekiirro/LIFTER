/*
 * 21st dillionverma Animated Circular Progress Bar (id 920), adapted.
 * Upstream: components/vendor/dillionverma__animated-circular-progress-bar/commit-a/upstream/component.tsx
 * Kept: 100-unit viewBox, round-capped stroke-dasharray arc over a track, CSS transition.
 * Deltas: project tokens, decorative label slot, no gap geometry, null renders an empty track,
 * draws in from zero, reduced motion handled in CSS.
 */
import type { ReactNode } from 'react';
import styles from './board.module.css';

export function Ring({
  percent,
  label,
  children,
}: {
  percent: number | null;
  label: string;
  children?: ReactNode;
}) {
  return (
    <span className={styles.ring} role="img" aria-label={label}>
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle cx="50" cy="50" r="44" className={styles.ringTrack} />
        {percent !== null && percent > 0 && (
          <circle
            cx="50"
            cy="50"
            r="44"
            pathLength={100}
            className={styles.ringArc}
            strokeDasharray={`${percent} 100`}
          />
        )}
      </svg>
      <span aria-hidden>{children}</span>
    </span>
  );
}
