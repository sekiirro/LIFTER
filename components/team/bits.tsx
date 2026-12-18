'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import type { Locale } from '../../lib/design/preferences';
import { cn } from '../../lib/utils';
import styles from './team.module.css';

export const numberTag = (locale: Locale) =>
  locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US';

export const num = (value: number, locale: Locale, digits = 0) =>
  value.toLocaleString(numberTag(locale), { maximumFractionDigits: digits });

export const fill = (text: string, values: Record<string, string>) =>
  Object.entries(values).reduce(
    (out, [key, value]) => out.replaceAll(`{${key}}`, value),
    text,
  );

/** First letters of the first and last name; ZWNJ stops Arabic initials from joining. */
export function initials(name: string) {
  const words = name.trim().split(/\s+/);
  const lettered = words.filter((word) => /^\p{L}+$/u.test(word));
  const parts = lettered.length ? lettered : words;
  const first = [...(parts[0] ?? '')];
  const second =
    parts.length > 1 ? [...(parts[parts.length - 1] ?? '')][0] : first[1];
  return [first[0], second].filter(Boolean).join('‌').toUpperCase();
}

/** Exact value for assistive tech and server render; the visible digits count up to it. */
export function Count({ value, locale }: { value: number; locale: Locale }) {
  const reduce = useReducedMotion();
  const raw = useMotionValue(value);
  const text = useTransform(raw, (latest) => num(Math.round(latest), locale));
  const started = useRef(false);
  useEffect(() => {
    if (reduce) {
      raw.set(value);
      return;
    }
    if (!started.current) {
      started.current = true;
      raw.jump(0);
    }
    const controls = animate(raw, value, {
      duration: 0.7,
      ease: [0.22, 1, 0.36, 1],
    });
    return () => controls.stop();
  }, [value, raw, reduce]);
  return (
    <>
      <span className="sr-only">{num(value, locale)}</span>
      <motion.span aria-hidden="true">{text}</motion.span>
    </>
  );
}

export type Series = 'plan' | 'ci' | 'planLate' | 'ciLate' | 'load';

export const SERIES_CLASS: Record<Series, string> = {
  plan: styles.cPlan!,
  ci: styles.cCi!,
  planLate: styles.cPlanLate!,
  ciLate: styles.cCiLate!,
  load: styles.cLoad!,
};

export function Key({ series, round }: { series: Series; round?: boolean }) {
  return (
    <i
      aria-hidden="true"
      className={cn(styles.key, round && styles.keyRound, SERIES_CLASS[series])}
    />
  );
}

export type TipContent = {
  title: string;
  rows?: { series: Series; value: string; label: string }[];
  note?: string;
};

/** One hover/focus tooltip for charts and formula explanations. */
export function useTip() {
  const [tip, setTip] = useState<{
    content: TipContent;
    x: number;
    y: number;
    below: boolean;
  } | null>(null);
  const show = (target: Element, content: TipContent) => {
    const box = target.getBoundingClientRect();
    const below = box.top < 150;
    setTip({
      content,
      below,
      x: Math.max(
        150,
        Math.min(window.innerWidth - 150, box.left + box.width / 2),
      ),
      y: below ? box.bottom + 8 : box.top - 8,
    });
  };
  const hide = () => setTip(null);
  useEffect(() => {
    if (!tip) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      setTip(null);
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('keydown', close);
    };
  }, [tip]);
  const bind = (content: TipContent) => ({
    onPointerEnter: (event: { currentTarget: Element }) =>
      show(event.currentTarget, content),
    onPointerLeave: hide,
    onFocus: (event: { currentTarget: Element }) =>
      show(event.currentTarget, content),
    onBlur: hide,
  });
  const node: ReactNode = tip
    ? createPortal(
        <div
          role="tooltip"
          className={cn(
            styles.tip,
            styles.colors,
            tip.below && styles.tipBelow,
          )}
          style={{ left: tip.x, top: tip.y }}
        >
          <strong dir="auto">{tip.content.title}</strong>
          {tip.content.rows?.map((row) => (
            <span key={row.label} className={styles.tipRow}>
              <Key series={row.series} />
              <b>{row.value}</b>
              <span>{row.label}</span>
            </span>
          ))}
          {tip.content.note ? <p>{tip.content.note}</p> : null}
        </div>,
        document.body,
      )
    : null;
  return { bind, show, hide, node };
}

export type Tip = ReturnType<typeof useTip>;
