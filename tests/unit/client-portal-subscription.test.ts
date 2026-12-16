import { describe, expect, it } from 'vitest';
import type { ClientNotice } from '../../lib/client-access/notices-projection';
import type { SubscriptionSummary } from '../../lib/client-access/portal-projection';
import { getMessages } from '../../lib/i18n';
import { subscriptionView } from '../../lib/client-portal/subscription';

const m = getMessages('en');
const TODAY = '2026-12-13';
const sub = (s: Partial<SubscriptionSummary>): SubscriptionSummary => ({
  status: 'active',
  effectiveEndExclusive: '2027-01-14',
  overdue: false,
  ...s,
});
const notice = (
  kind: ClientNotice['kind'],
  createdAt: string,
): ClientNotice => ({
  noticeId: kind,
  kind,
  createdAt,
  readAt: null,
  expiryDate: null,
  dismissedAt: '2026-12-01T00:00:00Z',
});

describe('subscriptionView', () => {
  it('active: days left, last covered day, plans open; soon at <= 3 days', () => {
    const v = subscriptionView(sub({}), [], m, TODAY);
    expect(v).toMatchObject({
      tone: 'good',
      daysLeft: 32,
      lastDay: '2027-01-13',
      plansOpen: true,
      headlineKey: null,
    });
    expect(
      subscriptionView(
        sub({ effectiveEndExclusive: '2026-12-16' }),
        [],
        m,
        TODAY,
      ),
    ).toMatchObject({
      tone: 'soon',
      daysLeft: 3,
      bodyKey: 'sub.active.soon',
    });
  });

  it('overdue locks plans but keeps status and end date', () => {
    const v = subscriptionView(sub({ overdue: true }), [], m, TODAY);
    expect(v).toMatchObject({
      status: 'active',
      overdue: true,
      plansOpen: false,
      lastDay: '2027-01-13',
      bodyKey: 'sub.active.overdue',
    });
  });

  it('refunded label only for a full refund; non-active states lock plans', () => {
    const full = subscriptionView(
      sub({ status: 'refunded', refundScope: 'full' }),
      [],
      m,
      TODAY,
    );
    const partial = subscriptionView(
      sub({ status: 'refunded', refundScope: 'partial' }),
      [],
      m,
      TODAY,
    );
    expect(full.labelKey).toBe('client.portal.subscriptionStatus.refunded');
    expect(partial.labelKey).toBeNull();
    expect(partial.headlineKey).toBe('sub.ended.headline');
    for (const status of [
      'awaiting_activation',
      'future',
      'frozen',
      'expired',
    ] as const) {
      const v = subscriptionView(
        sub({ status, effectiveEndExclusive: null }),
        [],
        m,
        TODAY,
      );
      expect(v.plansOpen).toBe(false);
      expect(v.daysLeft).toBeNull();
      expect(v.headlineKey).not.toBeNull();
    }
  });

  it('history lists subscription notices only (dismissed included), newest first', () => {
    const v = subscriptionView(
      sub({}),
      [
        notice('subscription_activated', '2026-11-14T08:00:00Z'),
        notice('workout_delivered', '2026-11-15T08:00:00Z'),
        notice('subscription_expiring_t3', '2026-12-12T08:00:00Z'),
      ],
      m,
      TODAY,
    );
    expect(v.history.map((h) => h.kind)).toEqual([
      'subscription_expiring_t3',
      'subscription_activated',
    ]);
  });
});
