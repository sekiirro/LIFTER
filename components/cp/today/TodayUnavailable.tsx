import { CloudOff } from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import { cpCopy } from '../../../lib/client-portal/copy';
import { CpLinkButton } from '../core/CpButton';
import { JourneyHeader } from '../core/JourneyHeader';
import { AccountMenu } from '../shell/AccountMenu';
import { accountMenuLabels } from '../shell/ClientShell';
import styles from './TodayView.module.css';

/** The overview read failed closed (denied): calm message, a way to the status page, sign-out. */
export function TodayUnavailable({ locale }: { locale: Locale }) {
  const t = cpCopy(locale);
  return (
    <div className={styles.unavailablePage}>
      <div className={styles.unavailableHeader}>
        <JourneyHeader
          end={<AccountMenu labels={accountMenuLabels(locale)} />}
        />
      </div>
      <main className={styles.unavailable}>
        <span className={styles.lock} aria-hidden>
          <CloudOff size={22} strokeWidth={2} />
        </span>
        <h1 className={styles.cardTitle}>{t('today.unavailable.title')}</h1>
        <p className={styles.body}>{t('today.unavailable.body')}</p>
        <CpLinkButton href="/account/status" tone="secondary">
          {t('today.unavailable.status')}
        </CpLinkButton>
      </main>
    </div>
  );
}
