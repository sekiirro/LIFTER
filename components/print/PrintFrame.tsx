import type { ReactNode } from 'react';
import { dirFor, type Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { PrintToolbar } from './PrintToolbar';
import styles from './PrintFrame.module.css';

/**
 * On-screen frame for the /workouts/print and /nutrition/print renderers: app-themed canvas
 * and toolbar around a paper sheet that is always light. In print only the sheet remains.
 */
export function PrintFrame({
  locale,
  kind,
  revisionLabel,
  children,
}: {
  locale: Locale;
  kind: 'workout' | 'nutrition';
  revisionLabel: string;
  children: ReactNode;
}) {
  const m = getMessages(locale);
  return (
    <div className={styles.frame} dir={dirFor(locale)} lang={locale}>
      <PrintToolbar
        title={
          kind === 'workout'
            ? m['s93.print.workoutTitle']
            : m['s93.print.nutritionTitle']
        }
        subtitle={revisionLabel}
        backLabel={m['s93.print.back']}
        printLabel={m['s93.print.action']}
        fallbackHref="/clients"
      />
      <main className={styles.canvas} aria-label={m['s93.print.previewLabel']}>
        <p className={styles.hint}>{m['s93.print.hint']}</p>
        <div className={styles.sheet} data-print-sheet>
          {children}
        </div>
      </main>
    </div>
  );
}
