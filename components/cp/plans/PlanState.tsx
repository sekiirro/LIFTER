import { CloudOff, Lock } from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import { cpCopy } from '../../../lib/client-portal/copy';
import { CpLinkButton } from '../core/CpButton';
import styles from './PlanState.module.css';

/** Plan-mode page body for restricted access (approved F22 copy) or a failed read. */
export function PlanState({
  locale,
  kind,
  restrictedMessage,
}: {
  locale: Locale;
  kind: 'restricted' | 'error';
  /** m['client.portal.restricted'] — approved copy, passed from the server. */
  restrictedMessage?: string;
}) {
  const t = cpCopy(locale);
  const restricted = kind === 'restricted';
  return (
    <div className={styles.wrap}>
      <section className={styles.card} aria-labelledby="cp-plan-state">
        <span className={styles.icon} aria-hidden>
          {restricted ? <Lock size={22} /> : <CloudOff size={22} />}
        </span>
        <h1 id="cp-plan-state" className={styles.title}>
          {restricted ? t('today.restricted.title') : t('plan.error.title')}
        </h1>
        <p
          className={styles.body}
          data-testid={restricted ? 'client-portal-restricted' : undefined}
        >
          {restricted ? restrictedMessage : t('plan.error.body')}
        </p>
        <CpLinkButton
          href={restricted ? '/subscription' : '/home'}
          tone="secondary"
        >
          {restricted ? t('today.subscription.details') : t('nav.today')}
        </CpLinkButton>
      </section>
    </div>
  );
}
