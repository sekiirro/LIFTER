import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createSessionClient: vi.fn(),
  dismissAlert: vi.fn(),
  markAlertRead: vi.fn(),
  markAlertUnread: vi.fn(),
  readAlertInbox: vi.fn(),
  dismissStaffNotice: vi.fn(),
  markStaffNoticeRead: vi.fn(),
  markStaffNoticeUnread: vi.fn(),
  readStaffNotices: vi.fn(),
}));

vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.createSessionClient,
}));
vi.mock('../../lib/forms/alert-inbox', () => ({
  dismissAlert: mocks.dismissAlert,
  markAlertRead: mocks.markAlertRead,
  markAlertUnread: mocks.markAlertUnread,
  readAlertInbox: mocks.readAlertInbox,
}));
vi.mock('../../lib/progress-coaching/food-replacement/notifications', () => ({
  dismissStaffNotice: mocks.dismissStaffNotice,
  markStaffNoticeRead: mocks.markStaffNoticeRead,
  markStaffNoticeUnread: mocks.markStaffNoticeUnread,
  readStaffNotices: mocks.readStaffNotices,
}));

import {
  dismissStaffNotificationAction,
  markStaffNotificationUnreadAction,
} from '../../app/(app)/notifications/actions';

describe('staff notification actions', () => {
  beforeEach(() => vi.clearAllMocks());

  it('routes form-alert dismissal through the authenticated session RPC adapter', async () => {
    const client = { rpc: vi.fn() };
    mocks.createSessionClient.mockResolvedValue(client);
    mocks.dismissAlert.mockResolvedValue('dismissed');

    await expect(
      dismissStaffNotificationAction(
        'form_alert',
        '11111111-1111-4111-8111-111111111111',
      ),
    ).resolves.toEqual({ status: 'ok' });
    expect(mocks.createSessionClient).toHaveBeenCalledOnce();
    expect(mocks.dismissAlert).toHaveBeenCalledWith(
      client,
      '11111111-1111-4111-8111-111111111111',
    );
  });

  it('preserves not-found and session failure outcomes for form alerts', async () => {
    mocks.createSessionClient.mockResolvedValue({ rpc: vi.fn() });
    mocks.dismissAlert.mockResolvedValue('not_found');
    await expect(
      dismissStaffNotificationAction('form_alert', 'nonexistent'),
    ).resolves.toEqual({ status: 'not_found' });

    mocks.createSessionClient.mockResolvedValue(null);
    await expect(
      dismissStaffNotificationAction('form_alert', 'nonexistent'),
    ).resolves.toEqual({ status: 'error' });
    expect(mocks.dismissAlert).toHaveBeenCalledOnce();
  });

  it('routes mark-unread through the staff notice adapter and preserves safe outcomes', async () => {
    mocks.markStaffNoticeUnread.mockResolvedValueOnce('unread');
    await expect(
      markStaffNotificationUnreadAction('staff_notice', 'notice-id'),
    ).resolves.toEqual({ status: 'ok' });
    expect(mocks.markStaffNoticeUnread).toHaveBeenCalledWith('notice-id');

    const client = { rpc: vi.fn() };
    mocks.createSessionClient.mockResolvedValue(client);
    mocks.markAlertUnread.mockResolvedValueOnce('unread');
    await expect(
      markStaffNotificationUnreadAction('form_alert', 'alert-id'),
    ).resolves.toEqual({ status: 'ok' });
    expect(mocks.markAlertUnread).toHaveBeenCalledWith(client, 'alert-id');

    mocks.markStaffNoticeUnread.mockResolvedValueOnce('not_found');
    await expect(
      markStaffNotificationUnreadAction('staff_notice', 'foreign-id'),
    ).resolves.toEqual({ status: 'not_found' });
  });
});
