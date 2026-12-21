'use client';

/**
 * Source port: 21st.dev @zochory/components/prompt-input-dynamic-grow (id 9313)
 * Archived verbatim: docs/vendor-provenance/intake-controls.md
 *
 * LIFTER adaptations:
 *   - Rests as a small centered pill; expands smoothly from the center on hover,
 *     focus, click, tap, or when populated (`data-expanded`).
 *   - Characteristic soft glow + cursor-following radial glow + click ripple.
 *   - Auto-grows vertically for multiline content; preserves caret, selection,
 *     newlines, mixed-direction (`dir="auto"`), limits, counters, and restored values.
 *   - Strips chat upload/menu/send chrome.
 */
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import { useReducedMotion } from 'motion/react';
import type { Locale } from '../../../lib/design/preferences';
import { countTextAnswer } from '../../../lib/forms/validation';
import { getMessages } from '../../../lib/i18n';
import { formatUiNumber } from '../../../lib/i18n/format-digits';
import styles from './ExactSources.module.css';

type RippleEffect = { x: number; y: number; id: number };

export function DynamicGrowInput({
  id,
  kind,
  label,
  value,
  locale,
  disabled = false,
  charLimit,
  placeholder,
  onChange,
}: {
  id: string;
  kind: 'shortText' | 'longText';
  label: string;
  value: string;
  locale: Locale;
  disabled?: boolean;
  charLimit?: number;
  placeholder?: string;
  onChange: (next: string) => void;
}) {
  const reduced = useReducedMotion();
  const uid = useId();
  const inputId = `${uid}-${id}`;
  const countId = `${uid}-count`;
  const errorId = `${uid}-error`;
  const announcementId = `${uid}-announcement`;
  const messages = getMessages(locale);
  const containerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const throttleRef = useRef<number | null>(null);
  const rippleSeqRef = useRef(0);

  const [mousePos, setMousePos] = useState({ x: 50, y: 50 });
  const [ripples, setRipples] = useState<RippleEffect[]>([]);
  const [focused, setFocused] = useState(false);

  const limit = charLimit ?? (kind === 'shortText' ? 150 : 1000);
  const { used, over } = countTextAnswer(value, limit);
  const hasContent = value.length > 0;
  const expanded = focused || hasContent;
  const describedBy = [countId, over ? errorId : undefined]
    .filter(Boolean)
    .join(' ');
  const defaultPlaceholder =
    placeholder ?? (locale === 'ar' ? 'اكتب إجابتك هنا' : 'Type your answer');

  // Auto-resize textarea vertically cleanly (upstream mechanic), including on width/container changes.
  const resizeTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxH = kind === 'longText' ? 240 : 140;
    const minH = 46;
    el.style.height = `${Math.max(minH, Math.min(el.scrollHeight, maxH))}px`;
  }, [kind]);

  useEffect(() => {
    resizeTextarea();
    const raf = window.requestAnimationFrame(resizeTextarea);
    return () => window.cancelAnimationFrame(raf);
  }, [value, kind, expanded, resizeTextarea]);

  useEffect(() => {
    const node = containerRef.current ?? textareaRef.current;
    if (!node || typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', resizeTextarea);
      return () => window.removeEventListener('resize', resizeTextarea);
    }
    const ro = new ResizeObserver(() => resizeTextarea());
    ro.observe(node);
    window.addEventListener('resize', resizeTextarea);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', resizeTextarea);
    };
  }, [resizeTextarea]);

  useEffect(() => {
    return () => {
      if (throttleRef.current !== null)
        window.clearTimeout(throttleRef.current);
    };
  }, []);

  const handleMouseMove = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      if (reduced || disabled) return;
      if (throttleRef.current !== null) return;
      const clientX = e.clientX;
      const clientY = e.clientY;
      throttleRef.current = window.setTimeout(() => {
        const rect = containerRef.current?.getBoundingClientRect();
        if (rect && rect.width > 0 && rect.height > 0) {
          setMousePos({
            x: ((clientX - rect.left) / rect.width) * 100,
            y: ((clientY - rect.top) / rect.height) * 100,
          });
        }
        throttleRef.current = null;
      }, 50);
    },
    [reduced, disabled],
  );

  const handleClick = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      textareaRef.current?.focus();
      if (reduced || disabled) return;
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      rippleSeqRef.current += 1;
      const rippleId = rippleSeqRef.current;
      setRipples((prev) => [...prev.slice(-4), { x, y, id: rippleId }]);
      window.setTimeout(() => {
        setRipples((prev) => prev.filter((r) => r.id !== rippleId));
      }, 600);
    },
    [reduced, disabled],
  );

  return (
    <div
      className={styles.zchWrap}
      data-control="dynamic-grow"
      data-source="zochory/prompt-input-dynamic-grow"
      data-show-meta={expanded ? 'true' : 'false'}
    >
      <div
        ref={containerRef}
        className={styles.zchShell}
        data-invalid={over ? 'true' : undefined}
        data-kind={kind}
        data-expanded={expanded ? 'true' : 'false'}
        onMouseMove={handleMouseMove}
        onClick={handleClick}
        onTransitionEnd={resizeTextarea}
      >
        {!reduced ? (
          <>
            <span className={styles.zchGlowLayer} aria-hidden />
            <span
              className={styles.zchCursorGlow}
              style={{
                background: `radial-gradient(circle 140px at ${mousePos.x}% ${mousePos.y}%, color-mix(in srgb, var(--cp-accent, var(--tint)) 14%, transparent) 0%, transparent 72%)`,
              }}
              aria-hidden
            />
            {ripples.length > 0 ? (
              <span className={styles.zchRippleClip} aria-hidden>
                {ripples.map((r) => (
                  <span
                    key={r.id}
                    className={styles.zchRipple}
                    style={{ left: r.x - 28, top: r.y - 28 }}
                  />
                ))}
              </span>
            ) : null}
          </>
        ) : null}

        <textarea
          ref={textareaRef}
          id={inputId}
          aria-label={label}
          aria-describedby={describedBy}
          aria-invalid={over || undefined}
          rows={1}
          disabled={disabled}
          value={value}
          placeholder={defaultPlaceholder}
          dir="auto"
          className={styles.zchField}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => onChange(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (kind === 'shortText' && e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
            }
          }}
        />
      </div>
      <div
        id={countId}
        className={styles.zchMeta}
        data-over={over ? 'true' : undefined}
        aria-live="polite"
      >
        <bdi dir="ltr">
          {formatUiNumber(used, locale)} / {formatUiNumber(limit, locale)}
        </bdi>
      </div>
      {over ? (
        <p id={errorId} className={styles.zchError} role="alert">
          {messages['forms.answerTooLong']}
        </p>
      ) : null}
      <p
        id={announcementId}
        className="sr-only"
        aria-live="polite"
        aria-atomic="true"
      >
        {used === limit ? messages['forms.limitReached'] : ''}
      </p>
    </div>
  );
}
