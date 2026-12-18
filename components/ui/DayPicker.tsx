'use client';

import { Check, ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import styles from './primitives.module.css';

export type Frequency = 'daily' | 'weekly' | 'monthly' | 'yearly';
const defaultModes: Frequency[] = ['daily', 'weekly', 'monthly', 'yearly'];
const weekdayKeys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

export function getFrequencyKeyIndex(
  key: string,
  index: number,
  count: number,
  dir: 'ltr' | 'rtl',
): number | null {
  const forward = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
  const backward = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
  if (count < 1) return null;
  if (key === forward) return (index + 1) % count;
  if (key === backward) return (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}
const defaults = {
  en: {
    frequency: 'Frequency',
    daily: 'Daily',
    weekly: 'Weekly',
    monthly: 'Monthly',
    yearly: 'Yearly',
    save: 'Apply frequency',
    days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    daysFull: [
      'Sunday',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
    ],
  },
  ar: {
    frequency: 'التكرار',
    daily: 'يومي',
    weekly: 'أسبوعي',
    monthly: 'شهري',
    yearly: 'سنوي',
    save: 'تطبيق التكرار',
    days: ['حد', 'اتن', 'تلا', 'أرب', 'خم', 'جم', 'سب'],
    daysFull: [
      'الأحد',
      'الاثنين',
      'الثلاثاء',
      'الأربعاء',
      'الخميس',
      'الجمعة',
      'السبت',
    ],
  },
} as const;

export function DayPicker({
  locale = 'en',
  value = 'daily',
  selectedDays = [1],
  onChange,
  onDaysChange,
  labels,
}: {
  locale?: 'en' | 'ar';
  value?: Frequency;
  selectedDays?: number[];
  onChange?: (frequency: Frequency) => void;
  onDaysChange?: (days: number[]) => void;
  labels?: Partial<Record<Frequency | 'frequency' | 'save', string>>;
}) {
  const id = useId();
  const [frequency, setFrequency] = useState<Frequency>(value);
  const [days, setDays] = useState(selectedDays);
  const [editing, setEditing] = useState(false);
  const text = defaults[locale];
  const labelFor = (key: Frequency) => labels?.[key] ?? text[key];
  const chooseDay = (index: number) => {
    const next = days.includes(index)
      ? days.filter((day) => day !== index)
      : [...days, index].sort();
    setDays(next);
    onDaysChange?.(next);
  };
  return (
    <div
      className={styles.dayPicker}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-day-picker
    >
      <span className={styles.muted}>
        {labels?.frequency ?? text.frequency}
      </span>
      <div className={styles.frequencyControls}>
        {editing ? (
          <div
            id={`${id}-options`}
            role="radiogroup"
            aria-label={labels?.frequency ?? text.frequency}
            className={styles.frequencyOptions}
            onKeyDown={(event) => {
              const currentIndex = defaultModes.indexOf(frequency);
              const nextIndex = getFrequencyKeyIndex(
                event.key,
                currentIndex,
                defaultModes.length,
                locale === 'ar' ? 'rtl' : 'ltr',
              );
              if (nextIndex === null) return;
              event.preventDefault();
              const nextMode = defaultModes[nextIndex];
              if (!nextMode) return;
              setFrequency(nextMode);
              document.getElementById(`${id}-${nextMode}`)?.focus();
            }}
          >
            {defaultModes.map((mode) => (
              <button
                id={`${id}-${mode}`}
                key={mode}
                type="button"
                role="radio"
                aria-checked={frequency === mode}
                tabIndex={frequency === mode ? 0 : -1}
                className={styles.frequencyOption}
                data-active={frequency === mode || undefined}
                onClick={() => setFrequency(mode)}
              >
                {labelFor(mode)}
              </button>
            ))}
          </div>
        ) : (
          <button
            type="button"
            className={styles.frequencySummary}
            aria-expanded={editing}
            aria-controls={`${id}-options`}
            onClick={() => setEditing(true)}
          >
            {frequency === 'weekly'
              ? `${labelFor(frequency)} · ${days.map((day) => text.daysFull[day]).join(locale === 'ar' ? '، ' : ', ')}`
              : labelFor(frequency)}
            <ChevronDown aria-hidden="true" />
          </button>
        )}
        {editing && (
          <button
            type="button"
            className={styles.frequencyApply}
            aria-label={labels?.save ?? text.save}
            onClick={() => {
              setEditing(false);
              onChange?.(frequency);
            }}
          >
            <Check aria-hidden="true" />
          </button>
        )}
      </div>
      {editing && frequency === 'weekly' && (
        <div
          id={`${id}-days`}
          className={styles.weekdays}
          role="group"
          aria-label={locale === 'ar' ? 'أيام الأسبوع' : 'Days of the week'}
        >
          {weekdayKeys.map((key, index) => (
            <button
              key={key}
              type="button"
              aria-label={text.daysFull[index]}
              aria-pressed={days.includes(index)}
              className={styles.weekdayButton}
              data-selected={days.includes(index) || undefined}
              onClick={() => chooseDay(index)}
            >
              {text.days[index]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
