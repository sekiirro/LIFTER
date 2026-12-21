'use client';

/**
 * Adapted from Halaska UI SegmentedControl (https://ui.halaska.com) — MIT License, Copyright (c) Halaska. See THIRD_PARTY_NOTICES.md.
 * Source: 21st.dev @halaska-studio/components/segmented-control/two-segments (id 34763)
 * Archived verbatim: components/vendor/halaska-studio__segmented-control/upstream/mcp-payload.md
 *
 * Preserved original mechanics:
 *   - Equal two-segment horizontal control with sliding elevated thumb
 *   - Roving keyboard arrow navigation (`ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown`, Home/End)
 *   - Smooth `cubic-bezier(0.2, 0, 0, 1)` thumb glide + color crossfade
 *
 * LIFTER adaptations:
 *   - Compact centered intrinsic width (no full-width tray)
 *   - Zero extra radio circles or duplicate checkmarks
 *   - Strictly distinct unanswered initial state (thumb hidden until Yes or No is chosen)
 *   - Apple/S91 semantic tokens, RTL-safe arrow handling, reduced-motion safe
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import type { Locale } from '../../../lib/design/preferences';
import styles from './ExactSources.module.css';

export function StatusPicker({
  name,
  label,
  value,
  locale,
  disabled = false,
  onChange,
}: {
  name: string;
  label: string;
  value: boolean | undefined;
  locale: Locale;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [indicator, setIndicator] = useState<{
    left: number;
    width: number;
  } | null>(null);

  const options: { val: boolean; text: string }[] =
    locale === 'ar'
      ? [
          { val: true, text: 'نعم' },
          { val: false, text: 'لأ' },
        ]
      : [
          { val: true, text: 'Yes' },
          { val: false, text: 'No' },
        ];

  const activeIdx = options.findIndex((o) => o.val === value);

  const updateIndicator = useCallback(() => {
    const container = containerRef.current;
    if (!container || activeIdx < 0) {
      setIndicator(null);
      return;
    }
    const btn = btnRefs.current[activeIdx];
    if (!btn) {
      setIndicator(null);
      return;
    }
    const cR = container.getBoundingClientRect();
    const bR = btn.getBoundingClientRect();
    setIndicator({ left: bR.left - cR.left, width: bR.width });
  }, [activeIdx]);

  useEffect(() => {
    updateIndicator();
    window.addEventListener('resize', updateIndicator);
    return () => window.removeEventListener('resize', updateIndicator);
  }, [updateIndicator, locale]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const isRtl = locale === 'ar';
    let next = -1;
    if (
      e.key === 'ArrowDown' ||
      e.key === (isRtl ? 'ArrowLeft' : 'ArrowRight')
    ) {
      next = activeIdx < 0 ? 0 : (activeIdx + 1) % options.length;
    } else if (
      e.key === 'ArrowUp' ||
      e.key === (isRtl ? 'ArrowRight' : 'ArrowLeft')
    ) {
      next =
        activeIdx < 0
          ? options.length - 1
          : (activeIdx - 1 + options.length) % options.length;
    } else if (e.key === 'Home') {
      next = 0;
    } else if (e.key === 'End') {
      next = options.length - 1;
    }
    if (next < 0) return;
    e.preventDefault();
    const target = options[next];
    if (!target) return;
    onChange(target.val);
    btnRefs.current[next]?.focus();
  };

  return (
    <div
      className={styles.hlkWrap}
      data-control="halaska-two-segments"
      data-source="halaska-studio/segmented-control/two-segments"
      data-answered={typeof value === 'boolean' ? 'true' : 'false'}
    >
      <div
        ref={containerRef}
        role="radiogroup"
        aria-label={label}
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        className={styles.hlkTrack}
        onKeyDown={onKeyDown}
      >
        <div
          aria-hidden="true"
          className={styles.hlkThumb}
          style={{
            width: indicator ? `${indicator.width}px` : '0px',
            transform: indicator
              ? `translateX(${indicator.left - 3}px)`
              : 'translateX(0px)',
            opacity: indicator ? 1 : 0,
          }}
        />
        {options.map((option, i) => {
          const selected = value === option.val;
          const tabIndex = selected ? 0 : activeIdx < 0 && i === 0 ? 0 : -1;
          return (
            <button
              key={String(option.val)}
              ref={(el) => {
                btnRefs.current[i] = el;
              }}
              type="button"
              role="radio"
              name={name}
              aria-checked={selected}
              tabIndex={tabIndex}
              disabled={disabled}
              className={styles.hlkBtn}
              onClick={() => onChange(option.val)}
            >
              {option.text}
            </button>
          );
        })}
      </div>
    </div>
  );
}
