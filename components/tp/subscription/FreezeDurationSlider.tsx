'use client';

/*
 * Adapted from @shadcnspace/slider-06 (21st.dev):
 * - First thumb: today's date, fixed at 0.
 * - Second thumb: selected freeze end date, adjustable (1..30 days).
 * - Ghost hover preview outside the active range (RTL-aware).
 * - Animated NumberFlow readout + scale markers (1, 7, 14, 21, 30 days).
 */
import NumberFlow from '@number-flow/react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import React, { useRef, useState } from 'react';
import { Slider } from '../../ui/slider';

const MIN_OFFSET = 0;
const MIN_DAYS = 1;
const MAX_DAYS = 30;
const DEFAULT_DAYS = 7;
const SCALE_MARKERS = [1, 7, 14, 21, 30] as const;

export function FreezeDurationSlider({
  days,
  onDaysChange,
  disabled,
  dir,
  startDateLabel,
  endDateLabel,
  durationUnitLabel,
  fewerLabel,
  moreLabel,
  resetLabel,
  ariaLabel,
  dayUnitShort,
}: {
  days: number;
  onDaysChange: (days: number) => void;
  disabled: boolean;
  dir: 'ltr' | 'rtl';
  startDateLabel: string;
  endDateLabel: string;
  durationUnitLabel: string;
  fewerLabel: string;
  moreLabel: string;
  resetLabel: string;
  ariaLabel: string;
  dayUnitShort: string;
}) {
  const [preview, setPreview] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const clampedDays = Math.max(MIN_DAYS, Math.min(MAX_DAYS, days));
  const range: [number, number] = [MIN_OFFSET, clampedDays];
  const toPct = (v: number) =>
    ((v - MIN_OFFSET) / (MAX_DAYS - MIN_OFFSET)) * 100;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (disabled) return;
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const ratio =
      dir === 'rtl'
        ? (rect.right - e.clientX) / rect.width
        : (e.clientX - rect.left) / rect.width;
    const raw = ratio * (MAX_DAYS - MIN_OFFSET) + MIN_OFFSET;
    const snapped = Math.max(MIN_DAYS, Math.min(MAX_DAYS, Math.round(raw)));
    setPreview(snapped);
  };

  const highPct = toPct(clampedDays);
  const previewPct = preview !== null ? toPct(preview) : null;
  const ghostStart = previewPct !== null && previewPct > highPct ? highPct : 0;
  const ghostWidth =
    previewPct !== null && previewPct > highPct ? previewPct - highPct : 0;

  return (
    <div className="tp-s06">
      <div className="tp-s06-header">
        <div className="tp-s06-readout">
          <div className="tp-s06-dates">
            <span>{startDateLabel}</span>
            <span className="tp-s06-sep" aria-hidden>
              →
            </span>
            <span>{endDateLabel}</span>
          </div>
          <div className="tp-s06-value" aria-live="polite">
            <span className="tp-s06-num">
              <NumberFlow value={clampedDays} />
            </span>
            <span className="tp-s06-unit">{durationUnitLabel}</span>
          </div>
        </div>

        <div className="tp-s06-controls">
          <div className="tp-stepper" role="group" aria-label={ariaLabel}>
            <button
              type="button"
              aria-label={fewerLabel}
              disabled={disabled || clampedDays <= MIN_DAYS}
              onClick={() => onDaysChange(Math.max(MIN_DAYS, clampedDays - 1))}
            >
              <Minus size={15} aria-hidden />
            </button>
            <button
              type="button"
              aria-label={moreLabel}
              disabled={disabled || clampedDays >= MAX_DAYS}
              onClick={() => onDaysChange(Math.min(MAX_DAYS, clampedDays + 1))}
            >
              <Plus size={15} aria-hidden />
            </button>
          </div>
          {clampedDays !== DEFAULT_DAYS ? (
            <button
              type="button"
              className="tp-s06-reset"
              disabled={disabled}
              onClick={() => onDaysChange(DEFAULT_DAYS)}
              aria-label={resetLabel}
              title={resetLabel}
            >
              <RotateCcw size={13} aria-hidden />
            </button>
          ) : null}
        </div>
      </div>

      <div className="tp-s06-track-wrap">
        <div
          ref={rootRef}
          className="tp-s06-slider-box"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setPreview(null)}
        >
          <Slider
            role="group"
            value={range}
            dir={dir}
            min={MIN_OFFSET}
            max={MAX_DAYS}
            step={1}
            disabled={disabled}
            aria-label={ariaLabel}
            onValueChange={(val) => {
              if (!Array.isArray(val) || val.length < 2) return;
              // First thumb is fixed to today (0); second thumb adjusts freeze duration (1..30).
              const nextEnd = Math.max(
                MIN_DAYS,
                Math.min(MAX_DAYS, Math.round(val[1]!)),
              );
              onDaysChange(nextEnd);
            }}
            className="tp-s06-slider"
          />

          {previewPct !== null && ghostWidth > 0 ? (
            <div
              className="tp-s06-ghost"
              aria-hidden
              style={{
                insetInlineStart: `${ghostStart}%`,
                inlineSize: `${ghostWidth}%`,
              }}
            />
          ) : null}
        </div>

        <div className="tp-s06-labels">
          {SCALE_MARKERS.map((mark) => (
            <button
              key={mark}
              type="button"
              disabled={disabled}
              data-active={clampedDays === mark ? 'true' : undefined}
              className="tp-s06-mark"
              onClick={() => onDaysChange(mark)}
            >
              {mark} {dayUnitShort}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
