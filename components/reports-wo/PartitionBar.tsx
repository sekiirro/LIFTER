'use client';

/*
 * 21st 8starlabs Partition Bar (id 26545), adapted.
 * Upstream: components/vendor/8starlabs__partition-bar/commit-a/upstream/component.tsx
 * Kept: total-from-segments context, flex-basis proportions, bar-above-caption anatomy.
 * Deltas: project tones instead of cva variants, optional captions, width transition,
 * zero segments are omitted, buttons when a segment filters.
 */
import { createContext, useContext, type ReactNode } from 'react';
import styles from './board.module.css';

const Total = createContext(0);

export type Segment = {
  key: string;
  value: bigint;
  tone: string;
  title: string;
  caption?: ReactNode;
  onSelect?: () => void;
  selected?: boolean;
};

function PartitionBarSegment({ segment }: { segment: Segment }) {
  const total = useContext(Total);
  const percent = total > 0 ? (Number(segment.value) / total) * 100 : 0;
  const bar = (
    <span className={styles.segment} data-tone={segment.tone} aria-hidden />
  );
  return (
    <li
      className={styles.partitionItem}
      style={{ flexBasis: `${percent}%` }}
      title={segment.title}
    >
      {segment.onSelect ? (
        <button
          type="button"
          className={styles.segmentButton}
          aria-label={segment.title}
          aria-pressed={segment.selected}
          onClick={segment.onSelect}
        >
          {bar}
        </button>
      ) : (
        bar
      )}
      {segment.caption}
    </li>
  );
}

export function PartitionBar({
  segments,
  label,
}: {
  segments: Segment[];
  label: string;
}) {
  const visible = segments.filter((segment) => segment.value > 0n);
  const total = visible.reduce(
    (sum, segment) => sum + Number(segment.value),
    0,
  );
  return (
    <Total.Provider value={total}>
      <ul className={styles.partition} aria-label={label}>
        {visible.length === 0 ? (
          <li className={styles.partitionItem} style={{ flexBasis: '100%' }}>
            <span className={styles.segment} data-tone="empty" aria-hidden />
          </li>
        ) : (
          visible.map((segment) => (
            <PartitionBarSegment key={segment.key} segment={segment} />
          ))
        )}
      </ul>
    </Total.Provider>
  );
}
