'use client';

/**
 * A date answer, on the app's own shared calendar (RecordDatePicker). The stored answer stays the plain
 * `YYYY-MM-DD` text the contract has always used, so older answers open on the right day.
 */
import type { Locale } from '../../../lib/design/preferences';
import { RecordDatePicker } from '../../client-record/RecordDatePicker';
import styles from './IntakeControls.module.css';

export function parseDateAnswer(value: string | undefined): Date | undefined {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  if (!parts) return undefined;
  const [year, month, day] = [
    Number(parts[1]),
    Number(parts[2]),
    Number(parts[3]),
  ];
  const date = new Date(year, month - 1, day);
  return date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : undefined;
}

export function formatDateAnswer(date: Date): string {
  return [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

export function DateChoice({
  label,
  value,
  locale,
  disabled = false,
  onChange,
}: {
  label: string;
  value: string | undefined;
  locale: Locale;
  disabled?: boolean;
  onChange: (next: string) => void;
}) {
  const ar = locale === 'ar';
  return (
    <div className={styles.dateChoice} data-control="date-choice">
      <RecordDatePicker
        value={parseDateAnswer(value)}
        onChange={(next) => onChange(formatDateAnswer(next))}
        locale={locale}
        label={label}
        placeholder={ar ? 'اختار اليوم' : 'Pick a day'}
        prevMonthLabel={ar ? 'الشهر اللي قبله' : 'Previous month'}
        nextMonthLabel={ar ? 'الشهر اللي بعده' : 'Next month'}
        jump={
          ar
            ? { month: 'الشهر', year: 'السنة' }
            : { month: 'Month', year: 'Year' }
        }
        weekStartsOn={ar ? 6 : 0}
        disabled={disabled}
        className={styles.dateTrigger}
      />
    </div>
  );
}
