import type { Locale } from '../../../lib/design/preferences';
import { JourneyRail } from '../core/JourneyRail';
import styles from './QuestionnaireHeader.module.css';

/**
 * Journey chrome for the intake form. Deliberately contains no buttons: the
 * forms e2e contract addresses Previous/Next as the page's first two buttons.
 */
export function QuestionnaireHeader({
  locale,
  workspaceName,
}: {
  locale: Locale;
  workspaceName?: string;
}) {
  return (
    <header className={styles.header}>
      <div className={styles.brand}>
        <span className={styles.mark} aria-hidden />
        <span>{workspaceName ?? 'LIFTER'}</span>
      </div>
      <div className={styles.rail}>
        <JourneyRail current="form" locale={locale} />
      </div>
    </header>
  );
}
