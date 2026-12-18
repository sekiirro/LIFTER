'use server';

import { requireActor } from '../../../lib/auth/actor';
import { createSessionClient } from '../../../lib/supabase/server';
import {
  dismissAlert,
  readAlertInbox,
  markAlertRead,
  markAlertUnread,
} from '../../../lib/forms/alert-inbox';
import {
  readStaffNotices,
  markStaffNoticeRead,
  markStaffNoticeUnread,
  dismissStaffNotice,
} from '../../../lib/progress-coaching/food-replacement/notifications';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type UnifiedStaffNotification =
  | {
      type: 'form_alert';
      id: string;
      stage: string;
      workspaceId: string;
      createdAt: string;
      readAt: string | null;
    }
  | {
      type: 'staff_notice';
      id: string;
      kind: string;
      workspaceId: string;
      sourceKey: string;
      createdAt: string;
      readAt: string | null;
      dismissedAt?: string | null;
      clientName?: string;
      expiryDate?: string;
    };

async function validateWorkspaceScope(
  workspaceId: string,
): Promise<'ok' | 'denied' | 'invalid'> {
  if (!UUID_RE.test(workspaceId)) return 'invalid';
  const actor = await requireActor();
  if (
    actor.role === 'platform_owner' ||
    actor.activeWorkspaceIds.includes(workspaceId)
  ) {
    return 'ok';
  }
  return 'denied';
}

export async function fetchStaffNotificationsAction(
  workspaceId?: string,
): Promise<{
  status: 'ok' | 'error';
  notifications: UnifiedStaffNotification[];
  partialFailure?: boolean;
}> {
  try {
    if (workspaceId !== undefined) {
      const scope = await validateWorkspaceScope(workspaceId);
      if (scope === 'invalid') return { status: 'error', notifications: [] };
      if (scope === 'denied') return { status: 'ok', notifications: [] };
    }

    const client = await createSessionClient();
    if (!client) return { status: 'error', notifications: [] };

    const [alertsResult, noticesResult] = await Promise.all([
      readAlertInbox(client, 50).catch(() => ({ ok: false as const })),
      readStaffNotices().catch(() => ({ status: 'unavailable' as const })),
    ]);

    const notifications: UnifiedStaffNotification[] = [];

    if (alertsResult.ok) {
      for (const alert of alertsResult.rows) {
        if (workspaceId && alert.workspace_id !== workspaceId) continue;
        notifications.push({
          type: 'form_alert',
          id: alert.delivery_id,
          stage: alert.stage,
          workspaceId: alert.workspace_id,
          createdAt: alert.created_at,
          readAt: alert.read_at,
        });
      }
    }

    if (noticesResult.status === 'ok') {
      for (const notice of noticesResult.notices) {
        if (workspaceId && notice.workspaceId !== workspaceId) continue;
        notifications.push({
          type: 'staff_notice',
          id: notice.noticeId,
          kind: notice.kind,
          workspaceId: notice.workspaceId,
          sourceKey: notice.requestId,
          createdAt: notice.createdAt,
          readAt: notice.readAt,
          dismissedAt: notice.dismissedAt,
          clientName: notice.clientName,
          expiryDate: notice.expiryDate,
        });
      }
    }

    const alertsFailed = !alertsResult.ok;
    const noticesFailed = noticesResult.status !== 'ok';

    // Both failing is an error; if at least one succeeded, return ok with partialFailure flag
    if (alertsFailed && noticesFailed) {
      return { status: 'error', notifications: [] };
    }

    // Sort descending by creation date
    notifications.sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );

    return {
      status: 'ok',
      notifications,
      ...(alertsFailed || noticesFailed ? { partialFailure: true } : {}),
    };
  } catch {
    return { status: 'error', notifications: [] };
  }
}

export async function markStaffNotificationReadAction(
  type: 'form_alert' | 'staff_notice',
  id: string,
  workspaceId?: string,
): Promise<{ status: 'ok' | 'not_found' | 'error' }> {
  try {
    if (workspaceId !== undefined) {
      const scope = await validateWorkspaceScope(workspaceId);
      if (scope === 'invalid') return { status: 'error' };
      if (scope === 'denied') return { status: 'not_found' };
    }

    if (type === 'form_alert') {
      const client = await createSessionClient();
      if (!client) return { status: 'error' };
      if (workspaceId) {
        const inbox = await readAlertInbox(client, 100);
        if (!inbox.ok) return { status: 'error' };
        const belongs = inbox.rows.some(
          (row) => row.delivery_id === id && row.workspace_id === workspaceId,
        );
        if (!belongs) return { status: 'not_found' };
      }
      const res = await markAlertRead(client, id);
      if (res === 'read') return { status: 'ok' };
      if (res === 'not_found') return { status: 'not_found' };
      return { status: 'error' };
    }

    if (type === 'staff_notice') {
      if (workspaceId) {
        const notices = await readStaffNotices();
        if (notices.status !== 'ok') return { status: 'error' };
        const belongs = notices.notices.some(
          (notice) =>
            notice.noticeId === id && notice.workspaceId === workspaceId,
        );
        if (!belongs) return { status: 'not_found' };
      }
      const res = await markStaffNoticeRead(id);
      if (res === 'read') return { status: 'ok' };
      if (res === 'not_found') return { status: 'not_found' };
      return { status: 'error' };
    }

    return { status: 'error' };
  } catch {
    return { status: 'error' };
  }
}

export async function markStaffNotificationUnreadAction(
  type: 'form_alert' | 'staff_notice',
  id: string,
): Promise<{ status: 'ok' | 'not_found' | 'error' }> {
  try {
    if (type === 'form_alert') {
      const client = await createSessionClient();
      if (!client) return { status: 'error' };
      const result = await markAlertUnread(client, id);
      if (result === 'unread') return { status: 'ok' };
      if (result === 'not_found') return { status: 'not_found' };
      return { status: 'error' };
    }
    const result = await markStaffNoticeUnread(id);
    if (result === 'unread') return { status: 'ok' };
    if (result === 'not_found') return { status: 'not_found' };
    return { status: 'error' };
  } catch {
    return { status: 'error' };
  }
}

export async function dismissStaffNotificationAction(
  type: 'form_alert' | 'staff_notice',
  id: string,
  workspaceId?: string,
): Promise<{ status: 'ok' | 'not_found' | 'error' }> {
  try {
    if (workspaceId !== undefined) {
      const scope = await validateWorkspaceScope(workspaceId);
      if (scope === 'invalid') return { status: 'error' };
      if (scope === 'denied') return { status: 'not_found' };
    }

    if (type === 'staff_notice') {
      if (workspaceId) {
        const notices = await readStaffNotices();
        if (notices.status !== 'ok') return { status: 'error' };
        const belongs = notices.notices.some(
          (notice) =>
            notice.noticeId === id && notice.workspaceId === workspaceId,
        );
        if (!belongs) return { status: 'not_found' };
      }
      const res = await dismissStaffNotice(id);
      if (res === 'dismissed') return { status: 'ok' };
      if (res === 'not_found') return { status: 'not_found' };
      return { status: 'error' };
    }

    if (type === 'form_alert') {
      const client = await createSessionClient();
      if (!client) return { status: 'error' };
      if (workspaceId) {
        const inbox = await readAlertInbox(client, 100);
        if (!inbox.ok) return { status: 'error' };
        const belongs = inbox.rows.some(
          (row) => row.delivery_id === id && row.workspace_id === workspaceId,
        );
        if (!belongs) return { status: 'not_found' };
      }
      const res = await dismissAlert(client, id);
      if (res === 'dismissed') return { status: 'ok' };
      if (res === 'not_found') return { status: 'not_found' };
      return { status: 'error' };
    }

    return { status: 'error' };
  } catch {
    return { status: 'error' };
  }
}
