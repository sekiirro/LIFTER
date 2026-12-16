import { cookies } from 'next/headers';
import { PreviewFrame } from '../../../../../components/cp/preview/PreviewFrame';
import { ClientShell } from '../../../../../components/cp/shell/ClientShell';
import { SubscriptionView } from '../../../../../components/cp/subscription/SubscriptionView';
import { cpCopy } from '../../../../../lib/client-portal/copy';
import { subscriptionView } from '../../../../../lib/client-portal/subscription';
import type { ClientNotice } from '../../../../../lib/client-access/notices-projection';
import type { SubscriptionSummary } from '../../../../../lib/client-access/portal-projection';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n';

export const dynamic = 'force-dynamic';

/* Showcase only — synthetic F13 summaries and notices run through the real view model. */
const TODAY = '2026-12-13';
const notice = (
  kind: ClientNotice['kind'],
  createdAt: string,
): ClientNotice => ({
  noticeId: `n-${kind}`,
  kind,
  createdAt,
  readAt: null,
  expiryDate: null,
  dismissedAt: null,
});
const ACTIVATED = notice('subscription_activated', '2026-11-14T08:00:00Z');
const T3 = notice('subscription_expiring_t3', '2026-12-12T08:00:00Z');
const EXPIRED = notice('subscription_expired', '2026-12-10T22:00:00Z');

const SCENARIOS: Record<
  string,
  { sub: SubscriptionSummary; notices: ClientNotice[] }
> = {
  active: {
    sub: {
      status: 'active',
      effectiveEndExclusive: '2027-01-14',
      overdue: false,
    },
    notices: [ACTIVATED],
  },
  soon: {
    sub: {
      status: 'active',
      effectiveEndExclusive: '2026-12-16',
      overdue: false,
    },
    notices: [ACTIVATED, T3],
  },
  'last-day': {
    sub: {
      status: 'active',
      effectiveEndExclusive: '2026-12-14',
      overdue: false,
    },
    notices: [ACTIVATED, T3],
  },
  'active-facts': {
    sub: {
      status: 'active',
      effectiveEndExclusive: '2027-01-14',
      overdue: false,
      startDate: '2026-11-14',
      packageName: 'Gold 3M',
      freezeUntil: null,
    },
    notices: [ACTIVATED],
  },
  'frozen-facts': {
    sub: {
      status: 'frozen',
      effectiveEndExclusive: '2027-01-28',
      overdue: false,
      startDate: '2026-11-14',
      packageName: 'Gold 3M',
      freezeUntil: '2026-12-20',
    },
    notices: [ACTIVATED],
  },
  overdue: {
    sub: {
      status: 'active',
      effectiveEndExclusive: '2027-01-14',
      overdue: true,
    },
    notices: [ACTIVATED],
  },
  awaiting: {
    sub: {
      status: 'awaiting_activation',
      effectiveEndExclusive: null,
      overdue: false,
    },
    notices: [],
  },
  future: {
    sub: {
      status: 'future',
      effectiveEndExclusive: '2027-02-01',
      overdue: false,
    },
    notices: [],
  },
  frozen: {
    sub: {
      status: 'frozen',
      effectiveEndExclusive: '2027-01-28',
      overdue: false,
    },
    notices: [ACTIVATED],
  },
  expired: {
    sub: {
      status: 'expired',
      effectiveEndExclusive: '2026-12-11',
      overdue: false,
    },
    notices: [ACTIVATED, T3, EXPIRED],
  },
  'refund-full': {
    sub: {
      status: 'refunded',
      effectiveEndExclusive: '2026-12-11',
      overdue: false,
      refundScope: 'full',
    },
    notices: [ACTIVATED],
  },
  'refund-partial': {
    sub: {
      status: 'refunded',
      effectiveEndExclusive: '2026-12-11',
      overdue: false,
      refundScope: 'partial',
    },
    notices: [ACTIVATED],
  },
};
const STATES = Object.keys(SCENARIOS);

export default async function SubscriptionShowcasePage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; brand?: string }>;
}) {
  const [{ state, brand }, store] = await Promise.all([
    searchParams,
    cookies(),
  ]);
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const t = cpCopy(locale);
  const m = getMessages(locale);
  const active = state && SCENARIOS[state] ? state : 'active';
  const { sub, notices } = SCENARIOS[active]!;
  return (
    <PreviewFrame
      title="Subscription"
      banner={t('preview.banner')}
      basePath="/showcase/client/subscription"
      states={STATES.map((id) => ({ id, label: id }))}
      active={active}
      brand={brand}
    >
      <ClientShell
        locale={locale}
        active={null}
        unread={1}
        workspaceName="Iron Temple Gym"
      >
        <SubscriptionView
          locale={locale}
          messages={m}
          model={subscriptionView(sub, notices, m, TODAY)}
        />
      </ClientShell>
    </PreviewFrame>
  );
}
