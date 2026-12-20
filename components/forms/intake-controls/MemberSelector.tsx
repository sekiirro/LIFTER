'use client';

/**
 * Genuine source port of 21st.dev Member Selector by @osiris-balonga
 * https://21st.dev/@osiris-balonga/components/member-selector (component 6721 / demo 9908)
 *
 * Preserved original mechanics & visual DNA:
 *   - Illustrated circular DiceBear `micah` portraits stored locally under
 *     `/images/intake-avatars/{male,female}.svg` (zero external CDN requests)
 *   - Framer Motion spring avatar buttons (`whileHover: 1.05`, `whileTap: 0.95`,
 *     stiffness 400 / damping 25)
 *   - Unselected avatars render in grayscale at softened opacity; selected
 *     avatar blooms to vibrant full color with refined workspace-brand ring
 *
 * Approved LIFTER adaptations (§10 Gender directive):
 *   - Strictly two circular illustrated options: Male / Female (ذكر / أنثى)
 *   - Single-select radio group with zero preselected default & no auto-advance
 *   - No Add button, no `+` badge, no corner check clutter, no rectangular box
 *   - Apple/S91 semantic tokens, RTL-safe roving focus, reduced-motion support
 */
import Image from 'next/image';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { useId, type KeyboardEvent } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import styles from './IntakeControls.module.css';

export function MemberSelector({
  label,
  value,
  choices,
  optionLabels,
  locale,
  disabled = false,
  onChange,
}: {
  label: string;
  value: string | undefined;
  choices: readonly string[];
  optionLabels?: readonly { en: string; ar: string }[];
  locale: Locale;
  disabled?: boolean;
  onChange: (next: string) => void;
}) {
  const reduced = useReducedMotion();
  const groupId = useId();

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled || choices.length === 0) return;
    const isRtl = locale === 'ar';
    const currentIdx = value ? choices.indexOf(value) : -1;
    let next = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      const step = event.key === 'ArrowRight' && isRtl ? -1 : 1;
      next =
        currentIdx < 0
          ? 0
          : (currentIdx + step + choices.length) % choices.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      const step = event.key === 'ArrowLeft' && isRtl ? 1 : -1;
      next =
        currentIdx < 0
          ? choices.length - 1
          : (currentIdx + step + choices.length) % choices.length;
    } else if (event.key === 'Home') {
      next = 0;
    } else if (event.key === 'End') {
      next = choices.length - 1;
    }
    if (next < 0) return;
    event.preventDefault();
    const targetChoice = choices[next];
    if (targetChoice === undefined) return;
    onChange(targetChoice);
    event.currentTarget
      .querySelectorAll<HTMLButtonElement>('[role="radio"]')
      [next]?.focus();
  }

  return (
    <LayoutGroup id={groupId}>
      <div
        role="radiogroup"
        aria-label={label}
        className={styles.msRow}
        data-control="member-selector"
        data-source="osiris-balonga/member-selector"
        data-answered={value !== undefined ? 'true' : 'false'}
        onKeyDown={onKeyDown}
      >
        {choices.map((choice, index) => {
          const isSelected = value === choice;
          const hasSelection = value !== undefined;
          const gender = choice === 'female' ? 'female' : 'male';
          const text =
            optionLabels?.[index]?.[locale] ??
            (gender === 'male'
              ? locale === 'ar'
                ? 'ذكر'
                : 'Male'
              : locale === 'ar'
                ? 'أنثى'
                : 'Female');
          const avatarSrc =
            gender === 'female'
              ? '/images/intake-avatars/female.svg'
              : '/images/intake-avatars/male.svg';

          return (
            <motion.button
              key={choice}
              type="button"
              role="radio"
              aria-checked={isSelected}
              tabIndex={
                isSelected || (value === undefined && index === 0) ? 0 : -1
              }
              disabled={disabled}
              className={styles.msItem}
              data-selected={isSelected ? 'true' : 'false'}
              data-dimmed={hasSelection && !isSelected ? 'true' : 'false'}
              data-gender={gender}
              whileHover={reduced ? undefined : { scale: 1.05 }}
              whileTap={reduced ? undefined : { scale: 0.95 }}
              transition={
                reduced
                  ? { duration: 0.01 }
                  : { type: 'spring', stiffness: 400, damping: 25 }
              }
              onClick={() => onChange(choice)}
            >
              <motion.span
                className={styles.msAvatarCircle}
                data-selected={isSelected ? 'true' : 'false'}
                data-gender={gender}
                animate={reduced ? undefined : { scale: isSelected ? 1.04 : 1 }}
                transition={
                  reduced
                    ? { duration: 0.01 }
                    : { type: 'spring', stiffness: 400, damping: 25 }
                }
              >
                <Image
                  src={avatarSrc}
                  alt=""
                  aria-hidden="true"
                  width={116}
                  height={116}
                  unoptimized
                  priority
                  className={styles.msAvatarImg}
                  draggable={false}
                />
              </motion.span>

              <span
                className={styles.msLabel}
                data-selected={isSelected ? 'true' : 'false'}
              >
                {text}
              </span>
            </motion.button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
