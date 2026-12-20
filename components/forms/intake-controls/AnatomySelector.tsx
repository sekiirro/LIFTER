'use client';

import { X } from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import type { MuscleGroupCode } from '../../../lib/catalog/schemas';
import { ANATOMY_MUSCLE_OPTIONS } from '../../../lib/forms/presentation';
import { Anatomy } from '../../anatomy/Anatomy';
import styles from './IntakeControls.module.css';

export function AnatomySelector({
  label,
  value,
  gender,
  locale,
  disabled = false,
  onChange,
}: {
  label: string;
  value: readonly string[];
  gender: 'male' | 'female';
  locale: Locale;
  disabled?: boolean;
  onChange: (next: string[]) => void;
}) {
  const byCode = new Map(
    ANATOMY_MUSCLE_OPTIONS.map((item) => [item.code, item.label[locale]]),
  );
  const nameOf = (code: MuscleGroupCode) => byCode.get(code) ?? code;

  function toggle(code: string) {
    if (disabled) return;
    if (value.includes(code)) {
      onChange(value.filter((item) => item !== code));
    } else {
      onChange([...value, code]);
    }
  }

  return (
    <div className={styles.anatomyWrap} data-control="anatomy-selector">
      <div className={styles.anatomyStage}>
        <div className={styles.anatomyMap}>
          <Anatomy
            sex={gender}
            selected={value}
            nameOf={nameOf}
            label={label}
            viewLabels={{
              front: locale === 'ar' ? 'الأمام' : 'Front',
              back: locale === 'ar' ? 'الخلف' : 'Back',
            }}
            onToggle={disabled ? undefined : (code) => toggle(code)}
          />
        </div>
      </div>

      {value.length > 0 ? (
        <div
          className={styles.anatomyChips}
          aria-label={locale === 'ar' ? 'العضلات المختارة' : 'Selected muscles'}
        >
          {value.map((code) => (
            <button
              key={code}
              type="button"
              disabled={disabled}
              className={styles.muscleChip}
              aria-label={
                locale === 'ar'
                  ? `إزالة ${byCode.get(code) ?? code}`
                  : `Remove ${byCode.get(code) ?? code}`
              }
              onClick={() => toggle(code)}
            >
              <span>{byCode.get(code) ?? code}</span>
              <X size={13} aria-hidden />
            </button>
          ))}
        </div>
      ) : null}

      <div
        className={styles.muscleToggleGrid}
        role="group"
        aria-label={
          locale === 'ar'
            ? 'اختر العضلات من القائمة'
            : 'Toggle muscles from list'
        }
      >
        {ANATOMY_MUSCLE_OPTIONS.map((item) => {
          const pressed = value.includes(item.code);
          return (
            <button
              key={item.code}
              type="button"
              disabled={disabled}
              aria-pressed={pressed}
              className={styles.muscleToggleBtn}
              onClick={() => toggle(item.code)}
            >
              {item.label[locale]}
            </button>
          );
        })}
      </div>
    </div>
  );
}
