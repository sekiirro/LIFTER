'use client';

/**
 * Redesigned N12 — Cardless Cover Flow Body Fat Reference Carousel.
 * Inspired by paid 21st.dev @wolfie2007/cover-deck (id 51134) & @sajad/timeline-scrubber (id 46731).
 * - Transparent floating figures (zero image cards, borders, gray overlays, or enclosing boxes).
 * - Normalized transparent WebP assets (male-10..40, female-18..50) with anatomy untouched.
 * - Cover Flow depth scaling, subtle rotateY perspective, progressive opacity, drag/swipe,
 *   wheel scrub, keyboard navigation, and interruptible spring physics.
 * - Borderless prominent rolling percentage beneath active image, subtle neighbor labels,
 *   compact integrated confirm button, and cardless floating ruler directly on the page.
 */
import Image from 'next/image';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
} from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { N12_DEFAULT_DISCLAIMER } from '../../../lib/forms/presentation';
import styles from './IntakeControls.module.css';

type GalleryItem = {
  id: string;
  label: string;
  numericValue: number | null;
  src: string;
};

function transparentAssetPath(raw: string): string {
  if (raw.startsWith('/images/body-fat-transparent/')) return raw;
  return raw.replace('/images/body-fat/', '/images/body-fat-transparent/');
}

function parsePercentNumber(label: string): number | null {
  const m = label.match(/(\d+)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

const COVERFLOW_SPRING = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 32,
  mass: 0.9,
};

const CONFIRM_SPRING = {
  type: 'spring' as const,
  duration: 0.3,
  bounce: 0,
};

function AnimatedCheckGlyph({ reduced }: { reduced: boolean | null }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={styles.bfConfirmSvg}
    >
      <motion.path
        d="M3.2 8.4L6.5 11.7L12.8 4.8"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={
          reduced
            ? { pathLength: 1, opacity: 1 }
            : { pathLength: 0, opacity: 0.4 }
        }
        animate={{ pathLength: 1, opacity: 1 }}
        transition={
          reduced
            ? { duration: 0.01 }
            : { duration: 0.28, ease: [0.23, 1, 0.32, 1] }
        }
      />
    </svg>
  );
}

function Reel({ digit, lh }: { digit: number; lh: number }) {
  const reduced = useReducedMotion();
  return (
    <span className={styles.bfOdoCol} style={{ height: lh }}>
      <motion.span
        className={styles.bfOdoStrip}
        initial={false}
        animate={{ y: -digit * lh }}
        transition={
          reduced
            ? { duration: 0.01 }
            : { duration: 0.45, ease: [0.23, 1, 0.32, 1] }
        }
      >
        {Array.from({ length: 10 }, (_, d) => (
          <span key={d} style={{ height: lh, lineHeight: `${lh}px` }}>
            {d}
          </span>
        ))}
      </motion.span>
    </span>
  );
}

function PercentOdometer({ value }: { value: number }) {
  const lh = 40;
  const chars = String(Math.max(0, Math.round(value))).split('');
  return (
    <span className={styles.bfOdoWrap} dir="ltr" aria-hidden>
      {chars.map((c, i) => (
        <Reel key={chars.length - i} digit={Number(c)} lh={lh} />
      ))}
      <span className={styles.bfOdoSuffix}>%</span>
    </span>
  );
}

export function ElasticBodyFatGallery({
  label,
  choices,
  optionLabels,
  assetReferences,
  series,
  value,
  disclaimer,
  locale,
  disabled = false,
  onConfirm,
}: {
  label: string;
  choices: readonly string[];
  optionLabels?: readonly { en: string; ar: string }[];
  assetReferences?: readonly string[];
  series: 'male' | 'female' | null;
  value: string | undefined;
  disclaimer?: { en: string; ar: string };
  locale: Locale;
  disabled?: boolean;
  onConfirm: (choiceId: string) => void;
}) {
  const reduced = useReducedMotion();
  const items = useMemo<GalleryItem[]>(() => {
    const out: GalleryItem[] = [];
    for (let i = 0; i < choices.length; i += 1) {
      const id = choices[i];
      const ref = assetReferences?.[i];
      if (!id || !ref) continue;
      if (series && !id.startsWith(`${series}-`)) continue;
      const text = optionLabels?.[i]?.[locale] ?? id;
      out.push({
        id,
        label: text,
        numericValue: parsePercentNumber(text),
        src: transparentAssetPath(ref),
      });
    }
    return out;
  }, [choices, optionLabels, assetReferences, series, locale]);

  const initialPreviewIdx = value
    ? Math.max(
        0,
        items.findIndex((item) => item.id === value),
      )
    : Math.min(2, Math.max(0, items.length - 1));
  const [previewId, setPreviewId] = useState<string>(
    () => items[initialPreviewIdx]?.id ?? '',
  );
  const [stageWidth, setStageWidth] = useState(720);
  const stageRef = useRef<HTMLDivElement>(null);
  const swipeStart = useRef<{
    x: number;
    y: number;
    locked: 'none' | 'x' | 'y';
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const scrubChangedRef = useRef(false);
  const handleX = useMotionValue(0);

  const confirmItem = useCallback(
    (itemId: string) => {
      if (disabled || !itemId || itemId === value) return;
      onConfirm(itemId);
    },
    [disabled, onConfirm, value],
  );

  const effectivePreviewId = items.some((item) => item.id === previewId)
    ? previewId
    : (items[Math.min(2, Math.max(0, items.length - 1))]?.id ?? '');
  const previewIndex = Math.max(
    0,
    items.findIndex((item) => item.id === effectivePreviewId),
  );
  const activeItem = items[previewIndex];
  const isConfirmedActive = Boolean(activeItem && value === activeItem.id);
  const activeIdxRef = useRef(previewIndex);
  useEffect(() => {
    activeIdxRef.current = previewIndex;
  }, [previewIndex]);

  useEffect(() => {
    const node = stageRef.current;
    if (!node) return;
    const sync = () => {
      if (node.clientWidth > 0) setStageWidth(node.clientWidth);
    };
    sync();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', sync);
      return () => window.removeEventListener('resize', sync);
    }
    const ro = new ResizeObserver(sync);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  const placeHandle = useCallback(
    (idx: number, smooth = true) => {
      const w = trackRef.current?.clientWidth ?? 0;
      if (items.length <= 1 || w <= 0) return;
      const target = (idx / (items.length - 1)) * w;
      if (smooth && !reduced) {
        animate(handleX, target, {
          type: 'spring',
          stiffness: 420,
          damping: 36,
          mass: 0.7,
        });
      } else {
        handleX.set(target);
      }
    },
    [handleX, items.length, reduced],
  );

  useEffect(() => {
    if (!draggingRef.current) placeHandle(previewIndex, true);
  }, [previewIndex, placeHandle]);

  useEffect(() => {
    const onResize = () => placeHandle(activeIdxRef.current, false);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [placeHandle]);

  const moveAndConfirm = useCallback(
    (delta: number) => {
      if (items.length === 0) return;
      const nextIdx = Math.max(
        0,
        Math.min(items.length - 1, previewIndex + delta),
      );
      const next = items[nextIdx];
      if (!next) return;
      setPreviewId(next.id);
      confirmItem(next.id);
    },
    [confirmItem, items, previewIndex],
  );

  function scrubFromPointer(clientX: number): string | null {
    const el = trackRef.current;
    if (!el || items.length <= 1) return null;
    const r = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(clientX - r.left, r.width));
    handleX.set(x);
    const ratio = x / Math.max(1, r.width);
    const idx = Math.round(ratio * (items.length - 1));
    const picked = items[idx];
    if (picked) {
      if (picked.id !== previewId) {
        setPreviewId(picked.id);
      }
      scrubChangedRef.current = true;
      return picked.id;
    }
    return null;
  }

  function onScrubDown(e: PointerEvent<HTMLDivElement>) {
    if (disabled) return;
    draggingRef.current = true;
    scrubChangedRef.current = false;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* scripted pointer */
    }
    scrubFromPointer(e.clientX);
  }

  function onScrubMove(e: PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current || disabled) return;
    scrubFromPointer(e.clientX);
  }

  function onScrubUp(e: PointerEvent<HTMLDivElement>, cancelled = false) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* not captured */
    }
    const target = items[activeIdxRef.current];
    placeHandle(activeIdxRef.current, true);
    if (!cancelled && target && scrubChangedRef.current) {
      confirmItem(target.id);
    }
    scrubChangedRef.current = false;
  }

  function onKeyNav(e: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      moveAndConfirm(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      moveAndConfirm(-1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      const first = items[0];
      if (first) {
        setPreviewId(first.id);
        confirmItem(first.id);
      }
    } else if (e.key === 'End') {
      e.preventDefault();
      const last = items[items.length - 1];
      if (last) {
        setPreviewId(last.id);
        confirmItem(last.id);
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (activeItem) confirmItem(activeItem.id);
    }
  }

  if (items.length === 0) {
    return (
      <p className={styles.helper}>
        {locale === 'ar'
          ? 'اختر النوع أولًا لعرض الصور المناسبة.'
          : 'Select your gender first to display matching reference images.'}
      </p>
    );
  }

  const compact = stageWidth < 540;
  const step1X = compact
    ? Math.round(stageWidth * 0.34)
    : Math.min(200, Math.round(stageWidth * 0.27));
  const step2X = compact
    ? Math.round(stageWidth * 0.62)
    : Math.min(340, Math.round(stageWidth * 0.45));
  const maxVisibleDist = compact ? 1 : 2;
  const totalTicks = Math.max(items.length * 4 - 3, 21);

  return (
    <div
      className={styles.bfRoot}
      role="group"
      aria-label={label}
      data-control="elastic-body-fat-gallery"
    >
      {/* Cardless floating Cover Flow stage */}
      <div
        ref={stageRef}
        className={styles.bfCoverStage}
        dir="ltr"
        onPointerDown={(e) => {
          suppressClickRef.current = false;
          swipeStart.current = {
            x: e.clientX,
            y: e.clientY,
            locked: 'none',
            moved: false,
          };
        }}
        onPointerMove={(e) => {
          const s = swipeStart.current;
          if (!s) return;
          const dx = Math.abs(e.clientX - s.x);
          const dy = Math.abs(e.clientY - s.y);
          if (s.locked === 'none' && (dx > 10 || dy > 10)) {
            s.locked = dy >= dx ? 'y' : 'x';
            s.moved = true;
          }
        }}
        onPointerUp={(e) => {
          const s = swipeStart.current;
          if (!s) return;
          const dx = e.clientX - s.x;
          swipeStart.current = null;
          if (s.locked === 'y') {
            suppressClickRef.current = true;
            return;
          }
          if (s.locked === 'x' && Math.abs(dx) > 36) {
            suppressClickRef.current = true;
            moveAndConfirm(dx < 0 ? 1 : -1);
          } else if (s.moved) {
            suppressClickRef.current = true;
          }
        }}
        onPointerCancel={() => {
          suppressClickRef.current = true;
          swipeStart.current = null;
        }}
      >
        {/* Subtle edge arrow triggers */}
        <button
          type="button"
          className={styles.bfSideArrow}
          data-side="left"
          aria-label={locale === 'ar' ? 'الصورة السابقة' : 'Previous image'}
          disabled={disabled || previewIndex === 0}
          onClick={() => moveAndConfirm(-1)}
        >
          <ChevronLeft size={18} aria-hidden />
        </button>

        <div className={styles.bfCoverTrack}>
          {items.map((item, idx) => {
            const dist = idx - previewIndex;
            const absDist = Math.abs(dist);
            if (absDist > maxVisibleDist + 1) return null;
            const sign = dist === 0 ? 0 : dist > 0 ? 1 : -1;
            const isExpanded = dist === 0;
            const isConfirmed = item.id === value;

            const targetX =
              absDist === 0 ? 0 : absDist === 1 ? sign * step1X : sign * step2X;
            const targetScale =
              absDist === 0
                ? 1
                : absDist === 1
                  ? 0.7
                  : absDist === 2
                    ? 0.48
                    : 0.34;
            const targetOpacity =
              absDist === 0
                ? 1
                : absDist === 1
                  ? 0.56
                  : absDist === 2
                    ? 0.24
                    : 0;
            const targetRotate =
              absDist === 0 ? 0 : absDist === 1 ? -sign * 14 : -sign * 22;

            return (
              <motion.button
                key={item.id}
                type="button"
                disabled={disabled || absDist > maxVisibleDist}
                tabIndex={isExpanded ? 0 : -1}
                data-expanded={isExpanded ? 'true' : 'false'}
                data-selected={isConfirmed ? 'true' : 'false'}
                aria-pressed={isConfirmed}
                aria-hidden={absDist > maxVisibleDist || undefined}
                aria-label={
                  isConfirmed
                    ? `${item.label} (${locale === 'ar' ? 'مؤكد' : 'selected'})`
                    : isExpanded
                      ? locale === 'ar'
                        ? `اضغط لتأكيد ${item.label}`
                        : `Click to select ${item.label}`
                      : locale === 'ar'
                        ? `عرض ${item.label}`
                        : `Preview ${item.label}`
                }
                className={styles.bfCoverItem}
                initial={false}
                animate={{
                  x: targetX,
                  scale: targetScale,
                  opacity: targetOpacity,
                  rotateY: reduced ? 0 : targetRotate,
                }}
                transition={reduced ? { duration: 0.01 } : COVERFLOW_SPRING}
                style={{
                  zIndex: 10 - absDist,
                  pointerEvents: absDist > maxVisibleDist ? 'none' : 'auto',
                }}
                onClick={() => {
                  if (suppressClickRef.current || swipeStart.current?.moved) {
                    suppressClickRef.current = false;
                    return;
                  }
                  setPreviewId(item.id);
                  confirmItem(item.id);
                }}
              >
                <span className={styles.bfCoverImgWrap}>
                  <Image
                    src={item.src}
                    alt={item.label}
                    fill
                    unoptimized
                    sizes="(max-width: 640px) 220px, 280px"
                    className={styles.bfCoverImg}
                    draggable={false}
                    priority={absDist <= 1}
                  />
                </span>
                {absDist === 1 ? (
                  <span className={styles.bfNeighborLabel} dir="ltr">
                    {item.label}
                  </span>
                ) : null}
              </motion.button>
            );
          })}
        </div>

        <button
          type="button"
          className={styles.bfSideArrow}
          data-side="right"
          aria-label={locale === 'ar' ? 'الصورة التالية' : 'Next image'}
          disabled={disabled || previewIndex === items.length - 1}
          onClick={() => moveAndConfirm(1)}
        >
          <ChevronRight size={18} aria-hidden />
        </button>
      </div>

      {/* Borderless prominent rolling percentage + passive animated confirmation status */}
      <div className={styles.bfHeroMeta}>
        <div className={styles.bfReadoutRow}>
          {activeItem?.numericValue !== null &&
          activeItem?.numericValue !== undefined ? (
            <PercentOdometer value={activeItem.numericValue} />
          ) : (
            <span className={styles.bfOdoSuffix} dir="ltr">
              {activeItem?.label}
            </span>
          )}
        </div>
        <div className={styles.bfStatusSlot} role="status" aria-live="polite">
          <AnimatePresence initial={false} mode="popLayout">
            {isConfirmedActive ? (
              <motion.span
                key="confirmed"
                className={styles.bfConfirmedStatus}
                initial={
                  reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 2 }
                }
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={
                  reduced ? { opacity: 0 } : { opacity: 0, scale: 0.92, y: -2 }
                }
                transition={reduced ? { duration: 0.01 } : CONFIRM_SPRING}
              >
                <span className={styles.bfConfirmCircle} aria-hidden="true">
                  <AnimatedCheckGlyph reduced={reduced} />
                </span>
                <span>{locale === 'ar' ? 'تم الاختيار' : 'Selected'}</span>
              </motion.span>
            ) : (
              <motion.span
                key="hint"
                className={styles.bfSelectHint}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduced ? 0.01 : 0.16 }}
              >
                {locale === 'ar'
                  ? 'اسحب المسطرة أو اضغط على الصورة للاختيار'
                  : 'Drag the ruler or tap a figure to select'}
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Cardless floating ruler directly on the page */}
      <div className={styles.bfScrubCard} dir="ltr">
        <div
          ref={trackRef}
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label={
            locale === 'ar'
              ? 'مسطرة نسب الدهون'
              : 'Body fat percentage scrubber'
          }
          aria-valuemin={0}
          aria-valuemax={items.length - 1}
          aria-valuenow={previewIndex}
          aria-valuetext={activeItem?.label ?? ''}
          className={styles.bfScrubTrack}
          onPointerDown={onScrubDown}
          onPointerMove={onScrubMove}
          onPointerUp={(e) => onScrubUp(e, false)}
          onPointerCancel={(e) => onScrubUp(e, true)}
          onKeyDown={onKeyNav}
        >
          {Array.from({ length: totalTicks }, (_, i) => {
            const major = i % 4 === 0;
            return (
              <span
                key={i}
                className={styles.bfScrubTick}
                data-major={major ? 'true' : undefined}
                style={{ left: `${(i / (totalTicks - 1)) * 100}%` }}
                aria-hidden
              />
            );
          })}
          {items.map((item, idx) => {
            const isActive = item.id === activeItem?.id;
            const isConfirmed = item.id === value;
            const pct =
              items.length > 1 ? (idx / (items.length - 1)) * 100 : 50;
            return (
              <span
                key={item.id}
                className={styles.bfScrubLabel}
                data-active={isActive ? 'true' : undefined}
                data-confirmed={isConfirmed ? 'true' : undefined}
                style={{ left: `${pct}%` }}
                aria-hidden
              >
                {item.numericValue !== null
                  ? `${item.numericValue}%`
                  : item.label}
              </span>
            );
          })}
          <motion.span
            className={styles.bfScrubHandle}
            style={{ x: handleX }}
            aria-hidden
          />
        </div>
      </div>

      <p className={styles.helper} style={{ textAlign: 'center' }}>
        {(disclaimer ?? N12_DEFAULT_DISCLAIMER)[locale]}
      </p>
    </div>
  );
}
