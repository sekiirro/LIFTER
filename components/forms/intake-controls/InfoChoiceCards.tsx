'use client';

/**
 * Source ports:
 * - 21st.dev @lavikatiyar/components/cards (id 7840 — Hover Reveal Cards)
 * - 21st.dev @sean0205/components/popover (id 4070 — Radix UI Portal Popover)
 * Archived verbatim:
 * - components/vendor/lavikatiyar__cards/upstream/mcp-payload.md
 * - components/vendor/sean0205__popover/upstream/mcp-payload.md
 * LIFTER adaptations: Apple/S91 semantic tokens, sibling blur/fade/scale spotlight on hover/focus,
 * separated radio-select card + Radix portal `i` popover trigger (never clipped, never nested buttons),
 * AR/EN RTL-safe layout, and prefers-reduced-motion.
 */
import { Popover as PopoverPrimitive } from 'radix-ui';
import {
  Activity,
  Armchair,
  Check,
  Flame,
  Footprints,
  Info,
  Scale,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { useId, useState } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import styles from './IntakeControls.module.css';

function OptionIcon({ choice }: { choice: string }) {
  const lower = choice.toLowerCase();
  if (lower.includes('extreme')) return <Zap size={20} aria-hidden />;
  if (lower.includes('cut')) return <Flame size={20} aria-hidden />;
  if (lower.includes('gain') || lower.includes('bulk'))
    return <TrendingUp size={20} aria-hidden />;
  if (lower.includes('recomp')) return <Scale size={20} aria-hidden />;
  if (lower.includes('sedentary')) return <Armchair size={20} aria-hidden />;
  if (lower.includes('light')) return <Footprints size={20} aria-hidden />;
  if (lower.includes('moderate')) return <Activity size={20} aria-hidden />;
  if (lower.includes('high')) return <Flame size={20} aria-hidden />;
  return <Scale size={20} aria-hidden />;
}

export function InfoChoiceCards({
  label,
  name,
  choices,
  optionLabels,
  optionDescriptions,
  value,
  locale,
  disabled = false,
  onChange,
}: {
  label: string;
  name?: string;
  choices: readonly string[];
  optionLabels?: readonly { en: string; ar: string }[];
  optionDescriptions?: readonly { en: string; ar: string }[];
  value: string | undefined;
  locale: Locale;
  disabled?: boolean;
  onChange: (next: string) => void;
}) {
  const uid = useId();
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const spotlightIndex = hoveredIndex ?? focusedIndex ?? openIndex;

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={styles.infoGrid}
      data-control="info-choice-cards"
      data-has-spotlight={spotlightIndex !== null ? 'true' : undefined}
      onMouseLeave={() => setHoveredIndex(null)}
    >
      {choices.map((choice, index) => {
        const selected = value === choice;
        const isSpot = spotlightIndex === index;
        const isDimmed = spotlightIndex !== null && !isSpot && !selected;
        const title = optionLabels?.[index]?.[locale] ?? choice;
        const desc = optionDescriptions?.[index]?.[locale]?.trim() ?? '';
        const popId = `${uid}-pop-${index}`;
        const descId = `${uid}-desc-${index}`;
        const isOpen = openIndex === index;

        return (
          <div
            key={choice}
            className={styles.infoCardWrap}
            data-selected={selected ? 'true' : undefined}
            data-spotlight={isSpot ? 'true' : undefined}
            data-dimmed={isDimmed ? 'true' : undefined}
            onMouseEnter={() => setHoveredIndex(index)}
            onFocus={() => setFocusedIndex(index)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setFocusedIndex((curr) => (curr === index ? null : curr));
              }
            }}
          >
            <label className={styles.infoCardSelect}>
              <input
                className={styles.infoCardRadio}
                type="radio"
                name={name ?? label}
                value={choice}
                checked={selected}
                disabled={disabled}
                aria-describedby={desc ? descId : undefined}
                onChange={() => onChange(choice)}
              />
              <span className={styles.infoCardIcon}>
                <OptionIcon choice={choice} />
              </span>
              <span className={styles.infoCardTitle}>{title}</span>
              {desc ? (
                <span className={styles.infoCardDescription} id={descId}>
                  {desc}
                </span>
              ) : null}
              {selected ? (
                <span className={styles.infoCardCheck} aria-hidden>
                  <Check size={13} strokeWidth={3} />
                </span>
              ) : null}
            </label>

            {desc ? (
              <PopoverPrimitive.Root
                open={isOpen}
                onOpenChange={(next) =>
                  setOpenIndex((curr) =>
                    next ? index : curr === index ? null : curr,
                  )
                }
              >
                <PopoverPrimitive.Trigger asChild>
                  <button
                    type="button"
                    aria-label={
                      locale === 'ar'
                        ? `معلومات عن ${title}`
                        : `Info about ${title}`
                    }
                    aria-controls={isOpen ? popId : undefined}
                    className={styles.infoTrigger}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Info size={16} aria-hidden />
                  </button>
                </PopoverPrimitive.Trigger>
                <PopoverPrimitive.Portal>
                  <PopoverPrimitive.Content
                    id={popId}
                    side="top"
                    align="center"
                    sideOffset={8}
                    collisionPadding={12}
                    dir={locale === 'ar' ? 'rtl' : 'ltr'}
                    className={styles.seanPopover}
                    data-slot="popover-content"
                  >
                    <p className={styles.seanPopoverTitle}>{title}</p>
                    <p className={styles.seanPopoverBody}>{desc}</p>
                    <PopoverPrimitive.Arrow
                      className={styles.seanPopoverArrow}
                    />
                  </PopoverPrimitive.Content>
                </PopoverPrimitive.Portal>
              </PopoverPrimitive.Root>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
