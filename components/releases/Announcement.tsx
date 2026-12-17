'use client';

/*
 * Release announcement runtime (P10-5): renders a release's screens and blocks for one
 * portal and language. The same component runs in the app and inside the studio's preview
 * device frame (`layer="contained"`), so the preview is the real experience.
 * Button actions are reported to the host; this component never navigates or mutates.
 */
import { AnimatePresence, motion } from 'motion/react';
import {
  BarChart3,
  Bell,
  ChevronLeft,
  Dumbbell,
  Eye,
  LayoutGrid,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type {
  Bilingual,
  Block,
  ButtonAction,
  HighlightIcon,
  Presentation,
  Screen,
} from '../../lib/platform-owner/releases';
import { spring } from '../cp/core/motion';
import { usePrefersReducedMotion } from '../cp/core/usePrefersReducedMotion';
import { ImageCompare } from '../po/releases/ImageCompare';
import './announcement.css';

export const HIGHLIGHT_ICON: Record<HighlightIcon, LucideIcon> = {
  sparkles: Sparkles,
  zap: Zap,
  eye: Eye,
  layout: LayoutGrid,
  shield: ShieldCheck,
  bell: Bell,
  chart: BarChart3,
  dumbbell: Dumbbell,
};

export type AnnouncementLabels = {
  close: string;
  back: string;
  /** "Screen {n} of {total}" */
  screenOf: string;
  compare: string;
  imageMissing: string;
  mediaPending: string;
};

export type AnnouncementEnd = 'dismissed' | 'finished';

const pick = (b: Bilingual, locale: 'en' | 'ar') =>
  locale === 'ar' ? b.ar || b.en : b.en || b.ar;

export function BlockView({
  block,
  locale,
  labels,
  onAction,
}: {
  block: Block;
  locale: 'en' | 'ar';
  labels: AnnouncementLabels;
  onAction: (action: ButtonAction) => void;
}) {
  switch (block.type) {
    case 'heading':
      return pick(block.text, locale) ? (
        <h2 className="an-heading">{pick(block.text, locale)}</h2>
      ) : null;
    case 'text':
      return pick(block.text, locale) ? (
        <p className="an-text">{pick(block.text, locale)}</p>
      ) : null;
    case 'image':
      return block.src ? (
        // eslint-disable-next-line @next/next/no-img-element -- author-supplied media of unknown size
        <img
          className="an-media"
          src={block.src}
          alt={pick(block.alt, locale)}
        />
      ) : (
        <div className="an-placeholder">{labels.mediaPending}</div>
      );
    case 'compare':
      return block.before && block.after ? (
        <ImageCompare
          className="an-compare"
          aspectRatio="16:10"
          before={{ src: block.before, alt: pick(block.alt, locale) }}
          after={{ src: block.after, alt: pick(block.alt, locale) }}
          beforeLabel={pick(block.beforeLabel, locale)}
          afterLabel={pick(block.afterLabel, locale)}
          defaultPosition={block.position}
          compareLabel={labels.compare}
          unavailableLabel={labels.imageMissing}
        />
      ) : (
        <div className="an-placeholder">{labels.mediaPending}</div>
      );
    case 'video':
      return block.src ? (
        <figure className="an-figure">
          <video
            className="an-media"
            src={block.src}
            controls
            muted
            playsInline
            preload="metadata"
          />
          {pick(block.caption, locale) ? (
            <figcaption className="an-caption">
              {pick(block.caption, locale)}
            </figcaption>
          ) : null}
        </figure>
      ) : (
        <div className="an-placeholder">{labels.mediaPending}</div>
      );
    case 'highlights':
      return (
        <ul className="an-highlights">
          {block.items.map((item) => {
            const Icon = HIGHLIGHT_ICON[item.icon];
            return (
              <li key={item.id}>
                <span className="an-hl-icon" aria-hidden>
                  <Icon size={18} />
                </span>
                <span className="grid gap-0.5">
                  <span className="an-hl-title">
                    {pick(item.title, locale)}
                  </span>
                  {pick(item.body, locale) ? (
                    <span className="an-hl-body">
                      {pick(item.body, locale)}
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      );
    case 'divider':
      return <hr className="an-divider" />;
    case 'buttons':
      return (
        <div className="an-buttons">
          {block.secondary ? (
            <button
              type="button"
              className="an-secondary"
              onClick={() => onAction(block.secondary!.action)}
            >
              {pick(block.secondary.label, locale)}
            </button>
          ) : null}
          <button
            type="button"
            className="an-primary"
            data-an-primary=""
            onClick={() => onAction(block.primary.action)}
          >
            {pick(block.primary.label, locale)}
          </button>
        </div>
      );
  }
}

export function Announcement({
  screens,
  locale,
  presentation,
  labels,
  onEnd,
  onAction,
  layer = 'fixed',
  initialScreen = 0,
  onScreenChange,
}: {
  screens: Screen[];
  locale: 'en' | 'ar';
  presentation: Presentation;
  labels: AnnouncementLabels;
  onEnd: (end: AnnouncementEnd) => void;
  /** `open` and `tour` actions; the host decides what they do (preview never navigates). */
  onAction: (action: Extract<ButtonAction, { kind: 'open' | 'tour' }>) => void;
  layer?: 'fixed' | 'contained';
  initialScreen?: number;
  onScreenChange?: (index: number) => void;
}) {
  const id = useId();
  const reduced = usePrefersReducedMotion();
  const [index, setIndex] = useState(
    Math.min(initialScreen, Math.max(screens.length - 1, 0)),
  );
  const [direction, setDirection] = useState(1);
  const card = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const rtl = locale === 'ar';
  const total = screens.length;
  const screen = screens[index];

  useEffect(() => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    return () => returnFocus.current?.focus?.({ preventScroll: true });
  }, []);

  useEffect(() => {
    const primary =
      card.current?.querySelector<HTMLElement>('[data-an-primary]') ??
      card.current;
    primary?.focus({ preventScroll: true });
  }, [index]);

  const goTo = (next: number) => {
    if (next < 0 || next >= total) return;
    setDirection(next > index ? 1 : -1);
    setIndex(next);
    onScreenChange?.(next);
  };

  const act = (action: ButtonAction) => {
    if (action.kind === 'next')
      return index < total - 1 ? goTo(index + 1) : onEnd('finished');
    if (action.kind === 'close')
      return onEnd(index === total - 1 ? 'finished' : 'dismissed');
    onAction(action);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onEnd('dismissed');
    } else if (event.key === 'Tab' && card.current) {
      const items = Array.from(
        card.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [role="slider"], video[controls]',
        ),
      );
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
  };

  if (!screen) return null;
  const offset = (rtl ? -1 : 1) * 28 * direction;
  const stepText = labels.screenOf
    .replace('{n}', String(index + 1))
    .replace('{total}', String(total));

  return (
    <div
      className="an-root"
      data-layer={layer}
      data-presentation={presentation}
      dir={rtl ? 'rtl' : 'ltr'}
      lang={locale}
    >
      <motion.div
        className="an-scrim"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={reduced ? { duration: 0 } : { duration: 0.2 }}
        onClick={() =>
          presentation === 'spotlight' ? undefined : onEnd('dismissed')
        }
        aria-hidden
      />
      <motion.div
        ref={card}
        role="dialog"
        aria-modal={presentation === 'spotlight' ? undefined : true}
        aria-labelledby={`${id}-h`}
        tabIndex={-1}
        className="an-card"
        initial={
          reduced
            ? { opacity: 0 }
            : presentation === 'sheet'
              ? { y: 40, opacity: 0 }
              : { scale: 0.96, opacity: 0 }
        }
        animate={reduced ? { opacity: 1 } : { y: 0, scale: 1, opacity: 1 }}
        transition={reduced ? { duration: 0.15 } : spring.calm}
        onKeyDown={onKeyDown}
      >
        <div className="an-top">
          {index > 0 ? (
            <button
              type="button"
              className="an-icon-btn"
              aria-label={labels.back}
              onClick={() => goTo(index - 1)}
            >
              <ChevronLeft size={18} aria-hidden className="an-flip" />
            </button>
          ) : (
            <span />
          )}
          {total > 1 ? (
            <div className="an-dots" role="img" aria-label={stepText}>
              {screens.map((s, i) => (
                <span
                  key={s.id}
                  className="an-dot"
                  data-on={i === index ? '' : undefined}
                />
              ))}
            </div>
          ) : (
            <span />
          )}
          <button
            type="button"
            className="an-icon-btn"
            aria-label={labels.close}
            onClick={() => onEnd('dismissed')}
          >
            <X size={18} aria-hidden />
          </button>
        </div>
        <span id={`${id}-h`} className="sr-only">
          {stepText}
        </span>
        <AnimatePresence mode="wait" initial={false} custom={offset}>
          <motion.div
            key={screen.id}
            className="an-screen"
            initial={reduced ? { opacity: 0 } : { opacity: 0, x: offset }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, x: -offset }}
            transition={reduced ? { duration: 0.12 } : spring.ui}
          >
            {screen.blocks.map((block) => (
              <BlockView
                key={block.id}
                block={block}
                locale={locale}
                labels={labels}
                onAction={act}
              />
            ))}
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
