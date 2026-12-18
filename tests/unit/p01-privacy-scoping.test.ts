import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  createSessionClient: vi.fn(),
  dismissAlert: vi.fn(),
  markAlertRead: vi.fn(),
  readAlertInbox: vi.fn(),
  dismissStaffNotice: vi.fn(),
  markStaffNoticeRead: vi.fn(),
  readStaffNotices: vi.fn(),
}));

vi.mock('../../lib/auth/actor', () => ({
  requireActor: mocks.requireActor,
}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.createSessionClient,
}));
vi.mock('../../lib/forms/alert-inbox', () => ({
  dismissAlert: mocks.dismissAlert,
  markAlertRead: mocks.markAlertRead,
  readAlertInbox: mocks.readAlertInbox,
}));
vi.mock('../../lib/progress-coaching/food-replacement/notifications', () => ({
  dismissStaffNotice: mocks.dismissStaffNotice,
  markStaffNoticeRead: mocks.markStaffNoticeRead,
  readStaffNotices: mocks.readStaffNotices,
}));

import {
  dismissStaffNotificationAction,
  fetchStaffNotificationsAction,
  markStaffNotificationReadAction,
} from '../../app/(app)/notifications/actions';
import {
  clearAllPaletteRecents,
  clearWorkspacePaletteRecents,
  LEGACY_RECENT_KEY,
  paletteRecentStorageKey,
  readScopedRecents,
  writeScopedRecent,
} from '../../components/shell/wo/palette-recents';

const WS_RICH = '11111111-1111-4111-8111-111111111111';
const WS_EMPTY = '22222222-2222-4222-8222-222222222222';
const WS_OTHER = '33333333-3333-4333-8333-333333333333';
const ALERT_RICH = 'aaaa1111-1111-4111-8111-111111111111';
const NOTICE_RICH = 'bbbb1111-1111-4111-8111-111111111111';
const CLIENT_RICH = 'cccc1111-1111-4111-8111-111111111111';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('SOL-01 palette recents scoping and eviction', () => {
  it('scopes recents by userId + workspaceId, never stores client names, and purges legacy key', () => {
    const storage = createMemoryStorage();
    storage.setItem(
      LEGACY_RECENT_KEY,
      JSON.stringify([
        { id: 'client:x', title: 'Leaked Name', href: '/clients/x' },
      ]),
    );

    writeScopedRecent(
      'user-1',
      WS_RICH,
      {
        id: `client:${CLIENT_RICH}`,
        group: 'clients',
        clientId: CLIENT_RICH,
        workspaceId: WS_RICH,
      },
      storage,
    );

    // Legacy key is purged immediately.
    expect(storage.getItem(LEGACY_RECENT_KEY)).toBeNull();

    // Rich workspace for user-1 sees only the canonical ID (never a client name).
    const rawStored = storage.getItem(
      paletteRecentStorageKey('user-1', WS_RICH),
    );
    expect(rawStored).not.toContain('title');
    expect(readScopedRecents('user-1', WS_RICH, storage)).toEqual([
      {
        id: `client:${CLIENT_RICH}`,
        group: 'clients',
        clientId: CLIENT_RICH,
        workspaceId: WS_RICH,
      },
    ]);

    // Empty workspace for same user sees zero recents.
    expect(readScopedRecents('user-1', WS_EMPTY, storage)).toEqual([]);

    // Different user in same workspace sees zero recents.
    expect(readScopedRecents('user-2', WS_RICH, storage)).toEqual([]);
  });

  it('evicts recents on workspace switch and sign-out', () => {
    const storage = createMemoryStorage();
    writeScopedRecent(
      'user-1',
      WS_RICH,
      { id: 'page:clients', group: 'pages' },
      storage,
    );
    writeScopedRecent(
      'user-1',
      WS_EMPTY,
      { id: 'page:priority', group: 'pages' },
      storage,
    );

    clearWorkspacePaletteRecents('user-1', WS_RICH, storage);
    expect(readScopedRecents('user-1', WS_RICH, storage)).toEqual([]);
    expect(readScopedRecents('user-1', WS_EMPTY, storage)).toHaveLength(1);

    clearAllPaletteRecents(storage);
    expect(readScopedRecents('user-1', WS_EMPTY, storage)).toEqual([]);
    expect(storage.length).toBe(0);
  });
});

describe('SOL-02 notification workspace scoping', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireActor.mockResolvedValue({
      userId: 'user-1',
      role: 'workspace_owner',
      activeWorkspaceIds: [WS_RICH, WS_EMPTY],
    });
    mocks.createSessionClient.mockResolvedValue({ rpc: vi.fn() });
    mocks.readAlertInbox.mockResolvedValue({
      ok: true,
      rows: [
        {
          delivery_id: ALERT_RICH,
          workspace_id: WS_RICH,
          source_assignment_id: 'dddd1111-1111-4111-8111-111111111111',
          stage: 'client_owners_immediate',
          created_at: '2026-12-05T10:00:00Z',
          read_at: null,
        },
      ],
    });
    mocks.readStaffNotices.mockResolvedValue({
      status: 'ok',
      notices: [
        {
          noticeId: NOTICE_RICH,
          kind: 'food_replacement_opened',
          workspaceId: WS_RICH,
          requestId: 'req-1',
          createdAt: '2026-12-05T11:00:00Z',
          readAt: null,
          dismissedAt: null,
          clientName: 'Rich Client',
        },
      ],
    });
  });

  it('returns only notifications belonging to the active workspace (empty workspace -> 0)', async () => {
    const rich = await fetchStaffNotificationsAction(WS_RICH);
    expect(rich.status).toBe('ok');
    expect(rich.notifications).toHaveLength(2);
    expect(rich.notifications.every((n) => n.workspaceId === WS_RICH)).toBe(
      true,
    );

    const empty = await fetchStaffNotificationsAction(WS_EMPTY);
    expect(empty.status).toBe('ok');
    expect(empty.notifications).toEqual([]);
  });

  it('returns empty non-disclosing list for an unauthorized workspace', async () => {
    const res = await fetchStaffNotificationsAction(WS_OTHER);
    expect(res).toEqual({ status: 'ok', notifications: [] });
    expect(mocks.readAlertInbox).not.toHaveBeenCalled();
    expect(mocks.readStaffNotices).not.toHaveBeenCalled();
  });

  it('rejects cross-workspace mark-read and dismiss mutations', async () => {
    const readCross = await markStaffNotificationReadAction(
      'form_alert',
      ALERT_RICH,
      WS_EMPTY,
    );
    expect(readCross).toEqual({ status: 'not_found' });
    expect(mocks.markAlertRead).not.toHaveBeenCalled();

    const dismissCross = await dismissStaffNotificationAction(
      'staff_notice',
      NOTICE_RICH,
      WS_EMPTY,
    );
    expect(dismissCross).toEqual({ status: 'not_found' });
    expect(mocks.dismissStaffNotice).not.toHaveBeenCalled();
  });

  it('reports partialFailure when one notification source fails', async () => {
    mocks.readStaffNotices.mockResolvedValue({ status: 'unavailable' });
    const res = await fetchStaffNotificationsAction(WS_EMPTY);
    expect(res).toEqual({
      status: 'ok',
      notifications: [],
      partialFailure: true,
    });
  });
});
