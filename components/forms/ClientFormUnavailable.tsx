import { FileX2 } from 'lucide-react';
import { dirFor, type Locale } from '../../lib/design/preferences';
import { cpCopy } from '../../lib/client-portal/copy';
import { getMessages } from '../../lib/i18n';
import { CpLinkButton } from '../cp/core/CpButton';
import { CpRoot } from '../cp/core/CpRoot';
import { JourneyHeaderView } from '../cp/core/JourneyHeader';
import styles from '../cp/plans/PlanState.module.css';

export function ClientFormUnavailable({ locale }: { locale: Locale }) {
  const messages = getMessages(locale);
  const t = cpCopy(locale);
  return (
    <CpRoot dir={dirFor(locale)} lang={locale}>
      <JourneyHeaderView locale={locale} />
      <main className={styles.wrap}>
        <section className={styles.card} aria-labelledby="cp-form-unavailable">
          <span className={styles.icon} aria-hidden>
            <FileX2 size={22} />
          </span>
          <h1 id="cp-form-unavailable" className={styles.title}>
            {messages['forms.title']}
          </h1>
          <p className={styles.body} role="alert">
            {messages['forms.invalidForm']}
          </p>
          <CpLinkButton href="/home" tone="secondary">
            {t('nav.today')}
          </CpLinkButton>
        </section>
      </main>
    </CpRoot>
  );
}
