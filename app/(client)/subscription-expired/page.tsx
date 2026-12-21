import { cookies } from 'next/headers';
import { CpRoot } from '../../../components/cp/core/CpRoot';
import { SubscriptionExpiredNotice } from '../../../components/plans/SubscriptionExpiredNotice';
import {
  dirFor,
  LOCALE_COOKIE,
  parseLocale,
} from '../../../lib/design/preferences';
import { getMessages } from '../../../lib/i18n';
import planStateStyles from '../../../components/cp/plans/PlanState.module.css';

export default async function SubscriptionExpiredPage() {
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const messages = getMessages(locale);

  return (
    <CpRoot
      dir={dirFor(locale)}
      lang={locale}
      style={{ minBlockSize: '100dvh', background: 'var(--cp-canvas)' }}
    >
      <main className={planStateStyles.wrap} style={{ minBlockSize: '100dvh' }}>
        <SubscriptionExpiredNotice locale={locale} messages={messages} />
      </main>
    </CpRoot>
  );
}
