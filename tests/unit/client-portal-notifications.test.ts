import { describe, expect, it } from 'vitest';
import type { ClientNotice } from '../../lib/client-access/notices-projection';
import { notificationItems } from '../../lib/client-portal/notifications';
import { getMessages } from '../../lib/i18n';

const n = (
  kind: ClientNotice['kind'],
  createdAt: string,
  extra: Partial<ClientNotice> = {},
): ClientNotice => ({
  noticeId: `${kind}-${createdAt}`,
  kind,
  createdAt,
  readAt: null,
  expiryDate: null,
  dismissedAt: null,
  ...extra,
});
const m = getMessages('en');

describe('P7-7 notificationItems', () => {
  it('drops dismissed, sorts newest first, resolves approved copy and Cairo "today"', () => {
    const items = notificationItems(
      [
        n('workout_delivered', '2026-12-10T10:00:00Z', {
          readAt: '2026-12-10T11:00:00Z',
        }),
        n('nutrition_delivered', '2026-12-12T23:30:00Z'),
        n('checkin_reminder_day_of', '2026-12-13T08:00:00Z', {
          dismissedAt: '2026-12-13T09:00:00Z',
        }),
        n('subscription_expiring_t1', '2026-12-11T08:00:00Z', {
          expiryDate: '2026-12-12',
        }),
      ],
      m,
      'en',
      new Date('2026-12-13T12:00:00Z'),
    );
    expect(items.map((i) => i.kind)).toEqual([
      'nutrition_delivered',
      'subscription_expiring_t1',
      'workout_delivered',
    ]);
    // 23:30 UTC on Dec 12 is Dec 13 in Cairo.
    expect(items[0]!.today).toBe(true);
    expect(items[0]!.title).toBe(m['client.portal.notice.nutritionDelivered']);
    expect(items[0]!.href).toBe('/plans/nutrition');
    expect(items[1]!.body).toContain('2026');
    expect(items[2]!.read).toBe(true);
  });
});
