'use client';

import { useId, useRef, type KeyboardEvent } from 'react';
import { cn } from '../../lib/utils';

export type Segment<T extends string> = { value: T; label: string };

/** HIG segmented control: radio group semantics, arrow-key navigation, sliding thumb on solid surface. */
export function SegmentedControl<T extends string>({
  segments,
  value,
  onValueChange,
  'aria-label': ariaLabel,
  size = 'md',
  className,
}: {
  segments: readonly Segment<T>[];
  value: T;
  onValueChange: (value: T) => void;
  'aria-label': string;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const group = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const index = Math.max(
    0,
    segments.findIndex((s) => s.value === value),
  );
  function onKeyDown(event: KeyboardEvent, i: number) {
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const step =
      event.key === 'ArrowRight'
        ? rtl
          ? -1
          : 1
        : event.key === 'ArrowLeft'
          ? rtl
            ? 1
            : -1
          : event.key === 'ArrowDown'
            ? 1
            : event.key === 'ArrowUp'
              ? -1
              : 0;
    if (!step) return;
    event.preventDefault();
    const next = (i + step + segments.length) % segments.length;
    const target = segments[next];
    if (target) {
      onValueChange(target.value);
      refs.current[next]?.focus();
    }
  }
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        'relative inline-grid auto-cols-fr grid-flow-col rounded-lg bg-fill-tertiary p-[var(--segment-inset)] continuous',
        size === 'sm'
          ? 'min-h-[var(--control-sm)]'
          : 'min-h-[var(--control-md)]',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-[var(--segment-inset)] rounded-[calc(var(--radius-lg)-var(--segment-inset))] bg-grouped-secondary shadow-[var(--segment-thumb-shadow)] transition-transform duration-[var(--duration-base)] ease-[var(--ease-out)]"
        style={{
          width: `calc((100% - (var(--segment-inset) * 2)) / ${segments.length})`,
          insetInlineStart: 'var(--segment-inset)',
          transform: `translateX(calc(${index} * 100% * var(--seg-dir, 1)))`,
        }}
      />
      {segments.map((segment, i) => (
        <button
          key={segment.value}
          ref={(node) => {
            refs.current[i] = node;
          }}
          type="button"
          role="radio"
          name={group}
          aria-checked={segment.value === value}
          tabIndex={segment.value === value ? 0 : -1}
          onClick={() => onValueChange(segment.value)}
          onKeyDown={(event) => onKeyDown(event, i)}
          className={cn(
            'relative z-10 min-w-0 truncate rounded-[calc(var(--radius-lg)-var(--segment-inset))] px-3 text-subheadline font-medium transition-colors max-lg:min-h-11 pointer-coarse:min-h-11',
            segment.value === value ? 'text-label' : 'text-label-secondary',
          )}
        >
          {segment.label}
        </button>
      ))}
    </div>
  );
}
