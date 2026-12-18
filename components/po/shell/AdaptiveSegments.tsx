'use client';

/*
 * Segmented control that turns into a native pop-up menu when its labels would be truncated
 * (narrow phones). Same value/onValueChange contract as the DS SegmentedControl.
 */
import { ChevronsUpDown } from 'lucide-react';
import { SegmentedControl, type Segment } from '../../ds/SegmentedControl';
import './po-shell.css';

export function AdaptiveSegments<T extends string>({
  segments,
  value,
  onValueChange,
  'aria-label': ariaLabel,
  size = 'sm',
  narrowBelow = 'sm',
}: {
  segments: readonly Segment<T>[];
  value: T;
  onValueChange: (value: T) => void;
  'aria-label': string;
  size?: 'sm' | 'md';
  /** sm: menu under 480px wide; md: menu under 640px wide. */
  narrowBelow?: 'sm' | 'md';
}) {
  return (
    <div className="po-adapt" data-narrow={narrowBelow}>
      <div className="po-adapt-wide">
        <SegmentedControl<T>
          aria-label={ariaLabel}
          size={size}
          value={value}
          onValueChange={onValueChange}
          segments={segments}
        />
      </div>
      <label className="po-adapt-narrow">
        <span className="sr-only">{ariaLabel}</span>
        <select
          value={value}
          onChange={(e) => onValueChange(e.target.value as T)}
        >
          {segments.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <ChevronsUpDown size={14} aria-hidden />
      </label>
    </div>
  );
}
