'use client';

/**
 * Adapted directly from 21st.dev MultiStepForm by Jatin Yadav
 * (https://21st.dev/@jatin-yadav05/components/multistep-form, id 9660).
 * Supports `variant="compact"` for the integrated Direction A card header.
 */
import { Check, Dumbbell, Salad, UserRound, ClipboardList } from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import { formatUiNumber } from '../../../lib/i18n/format-digits';
import styles from './SectionStepper.module.css';

export type StepperSection = {
  id: string;
  label: string;
  state: 'completed' | 'current' | 'upcoming';
  answeredCount: number;
  totalCount: number;
};

function SectionIcon({
  id,
  index,
  size = 14,
}: {
  id: string;
  index: number;
  size?: number;
}) {
  const lower = id.toLowerCase();
  if (lower.includes('basic') || lower.includes('profile')) {
    return <UserRound size={size} strokeWidth={2.2} aria-hidden />;
  }
  if (lower.includes('train') || lower.includes('workout')) {
    return <Dumbbell size={size} strokeWidth={2.2} aria-hidden />;
  }
  if (
    lower.includes('nutr') ||
    lower.includes('diet') ||
    lower.includes('food')
  ) {
    return <Salad size={size} strokeWidth={2.2} aria-hidden />;
  }
  if (lower === '__review__') {
    return <ClipboardList size={size} strokeWidth={2.2} aria-hidden />;
  }
  return <span className={styles.num}>{index + 1}</span>;
}

export function SectionStepper({
  locale,
  sections,
  onSelect,
  variant = 'compact',
}: {
  locale: Locale;
  sections: readonly StepperSection[];
  onSelect?: (sectionId: string) => void;
  variant?: 'default' | 'compact' | 'icons';
}) {
  if (sections.length === 0) return null;
  const activeIdx = sections.findIndex((s) => s.state === 'current');

  if (variant === 'icons') {
    return (
      <nav
        className={styles.iconsNav}
        aria-label={locale === 'ar' ? 'أقسام الاستمارة' : 'Form sections'}
        data-source="jatin-yadav05/multistep-form"
      >
        <ol className={styles.iconsList}>
          {sections.map((section, index) => {
            const isCompleted = section.state === 'completed';
            const isCurrent = section.state === 'current';
            const canJump = Boolean(onSelect && (isCompleted || isCurrent));
            const lineFilled = activeIdx > -1 ? index < activeIdx : isCompleted;

            return (
              <li key={section.id} className={styles.iconsItem}>
                <button
                  type="button"
                  className={styles.iconsNode}
                  data-state={section.state}
                  disabled={!canJump}
                  aria-current={isCurrent ? 'step' : undefined}
                  aria-label={`${section.label} (${formatUiNumber(section.answeredCount, locale)}/${formatUiNumber(section.totalCount, locale)})`}
                  onClick={() => {
                    if (canJump && onSelect) onSelect(section.id);
                  }}
                >
                  {isCurrent ? (
                    <span className={styles.iconsPulse} aria-hidden />
                  ) : null}
                  <span className={styles.iconsGlyph} aria-hidden>
                    {isCompleted ? (
                      <Check
                        size={15}
                        strokeWidth={2.5}
                        className={styles.iconsCheckAnim}
                      />
                    ) : (
                      <SectionIcon id={section.id} index={index} size={15} />
                    )}
                  </span>
                </button>
                {index < sections.length - 1 ? (
                  <span className={styles.iconsLine} aria-hidden>
                    <span
                      className={styles.iconsLineFill}
                      data-filled={lineFilled ? 'true' : 'false'}
                    />
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      </nav>
    );
  }

  if (variant === 'compact') {
    return (
      <nav
        className={styles.compactNav}
        aria-label={locale === 'ar' ? 'أقسام الاستمارة' : 'Form sections'}
      >
        <ol className={styles.compactList}>
          {sections.map((section, index) => {
            const isCompleted = section.state === 'completed';
            const isCurrent = section.state === 'current';
            const canJump = Boolean(onSelect && (isCompleted || isCurrent));
            return (
              <li key={section.id} className={styles.compactItem}>
                <button
                  type="button"
                  className={styles.compactPill}
                  data-state={section.state}
                  disabled={!canJump}
                  aria-current={isCurrent ? 'step' : undefined}
                  aria-label={`${section.label} (${formatUiNumber(section.answeredCount, locale)}/${formatUiNumber(section.totalCount, locale)})`}
                  onClick={() => {
                    if (canJump && onSelect) onSelect(section.id);
                  }}
                >
                  <span
                    className={styles.compactDot}
                    data-state={section.state}
                    aria-hidden
                  >
                    {isCompleted ? (
                      <Check size={12} strokeWidth={3} />
                    ) : (
                      <SectionIcon id={section.id} index={index} size={12} />
                    )}
                  </span>
                  <span className={styles.compactLabel}>{section.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
    );
  }

  return (
    <nav
      className={styles.nav}
      aria-label={locale === 'ar' ? 'أقسام الاستمارة' : 'Form sections'}
    >
      <ol className={styles.list}>
        {sections.map((section, index) => {
          const isCompleted = section.state === 'completed';
          const isCurrent = section.state === 'current';
          const canJump = Boolean(onSelect && (isCompleted || isCurrent));
          const connectorFilled =
            activeIdx > -1 ? index < activeIdx : isCompleted;

          return (
            <li key={section.id} className={styles.item}>
              <div className={styles.nodeRow}>
                {index > 0 ? (
                  <span className={styles.track} aria-hidden>
                    <span
                      className={styles.trackFill}
                      data-filled={
                        connectorFilled || isCurrent ? 'true' : 'false'
                      }
                    />
                  </span>
                ) : (
                  <span className={styles.trackSpacer} aria-hidden />
                )}
                <button
                  type="button"
                  className={styles.node}
                  data-state={section.state}
                  disabled={!canJump}
                  aria-current={isCurrent ? 'step' : undefined}
                  aria-label={`${section.label} (${formatUiNumber(section.answeredCount, locale)}/${formatUiNumber(section.totalCount, locale)})`}
                  onClick={() => {
                    if (canJump && onSelect) onSelect(section.id);
                  }}
                >
                  {isCurrent ? (
                    <span className={styles.halo} aria-hidden />
                  ) : null}
                  <span className={styles.glyph}>
                    {isCompleted ? (
                      <Check size={15} strokeWidth={2.75} aria-hidden />
                    ) : (
                      <SectionIcon id={section.id} index={index} />
                    )}
                  </span>
                </button>
                {index < sections.length - 1 ? (
                  <span className={styles.track} aria-hidden>
                    <span
                      className={styles.trackFill}
                      data-filled={isCompleted ? 'true' : 'false'}
                    />
                  </span>
                ) : (
                  <span className={styles.trackSpacer} aria-hidden />
                )}
              </div>
              <span className={styles.label} data-state={section.state}>
                {section.label}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
