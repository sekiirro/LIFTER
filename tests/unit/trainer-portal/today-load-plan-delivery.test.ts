import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  directory: vi.fn(),
  session: vi.fn(),
}));
vi.mock('../../../lib/client-directory/service', () => ({
  loadClientDirectoryV2: mocks.directory,
}));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: mocks.session,
}));

import { loadTrainerToday } from '../../../lib/trainer-portal/today-load';
import type { Actor } from '../../../lib/auth/authorize';

const WS = '11111111-1111-4111-8111-111111111111';
const actor = {
  userId: '22222222-2222-4222-8222-222222222222',
  role: 'trainer',
  activeWorkspaceIds: [WS],
} as unknown as Actor;

function row(
  clientId: string,
  workout: string | null,
  nutrition: string | null,
) {
  return {
    clientId,
    displayName: `Client ${clientId}`,
    urgencyKind: 'plan',
    urgencyDueAt: '2026-12-15T10:00:00.000Z',
    initialWorkoutDeliveredAt: workout,
    initialNutritionDeliveredAt: nutrition,
  };
}

function sessionClient(checkins: unknown[] = []) {
  const query = {
    select: () => query,
    eq: () => query,
    order: () => query,
    limit: async () => ({ data: [], error: null }),
  };
  return {
    rpc: async () => ({ data: checkins, error: null }),
    from: () => query,
  };
}

describe('loadTrainerToday — initial plan delivery (TP-BG-11)', () => {
  beforeEach(() => {
    mocks.directory.mockReset();
    mocks.session.mockResolvedValue(sessionClient());
  });

  it('reports per-kind delivery from the directory projection and opens the lab still owed', async () => {
    const rows = [
      row('a', null, null),
      row('b', '2026-12-10T08:00:00.000Z', null),
      row('c', '2026-12-10T08:00:00.000Z', '2026-12-11T08:00:00.000Z'),
    ];
    mocks.directory.mockResolvedValue({ status: 'ok', rows });

    const data = await loadTrainerToday(
      actor,
      WS,
      'Coach',
      Date.parse('2026-12-14T09:00:00Z'),
    );
    const plans = (data?.items ?? []).filter((item) => item.kind === 'plan');
    const byClient = new Map(plans.map((item) => [item.clientId, item]));

    expect(byClient.get('a')?.plan).toEqual({
      workout: false,
      nutrition: false,
    });
    expect(byClient.get('a')?.href).toContain('tab=workout');
    expect(byClient.get('b')?.plan).toEqual({
      workout: true,
      nutrition: false,
    });
    expect(byClient.get('b')?.href).toContain('tab=nutrition');
    expect(byClient.get('c')?.plan).toEqual({ workout: true, nutrition: true });
  });

  it('a week nobody sent waits for the client until its deadline, then it is history', async () => {
    const week = (
      id: string,
      form: string,
      followup: string | null = null,
    ) => ({
      assignment_id: id,
      client_id: 'a',
      client_name: 'Client a',
      responsible_trainer_id: actor.userId,
      form_status: form,
      followup_status: followup,
      followup_due_at: followup ? '2026-12-14T08:00:00.000Z' : null,
      submitted_at: followup ? '2026-12-13T08:00:00.000Z' : null,
      scheduled_at: '2026-12-10T08:00:00.000Z',
    });
    mocks.directory.mockResolvedValue({
      status: 'ok',
      rows: [
        { ...row('a', null, null), urgencyKind: null, urgencyDueAt: null },
      ],
    });
    mocks.session.mockResolvedValue(
      sessionClient([
        week('missed', 'Client Overdue'),
        week('open', 'Awaiting Client'),
        week('sent', 'Submitted', 'Late'),
      ]),
    );
    const data = await loadTrainerToday(
      actor,
      WS,
      'Coach',
      Date.parse('2026-12-14T09:00:00Z'),
    );
    expect(data?.items.map((i) => i.id).sort()).toEqual([
      'awaiting:open',
      'followup:sent',
    ]);
  });
});
