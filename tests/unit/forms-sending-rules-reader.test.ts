import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import { createFormsSendingRulesReader } from '../../lib/forms/sending-rules-reader';

const rules = {
  policies: [
    {
      formId: 'form-1',
      versionNumber: 4,
      audienceKind: 'all_active_clients',
      specificClientIds: [],
      triggerKind: 'recurring',
      timing: { recurrence_interval_days: 7 },
      stopConditions: { frozen: true, inactive: true },
      configuredAt: '2027-01-08T00:00:00Z',
      updatedAt: '2027-01-08T00:00:00Z',
    },
  ],
  approvedClients: [{ id: 'client-1', name: 'Synthetic client' }],
  schedulerActive: false,
};

function clientFor(rpc: ReturnType<typeof vi.fn>) {
  return { rpc } as unknown as SupabaseClient;
}

describe('Forms sending-rules read adapter', () => {
  it('uses the typed session RPC and returns persisted rule fields', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { status: 'ok', ...rules },
      error: null,
    });
    const reader = createFormsSendingRulesReader(clientFor(rpc));
    await expect(reader.read('workspace-1')).resolves.toEqual({
      status: 'ok',
      rules,
    });
    expect(rpc).toHaveBeenCalledWith('read_forms_sending_rules', {
      p_workspace_id: 'workspace-1',
    });
  });

  it('keeps denial and transport failures generic', async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: { status: 'not_found' }, error: null })
      .mockResolvedValueOnce({
        data: null,
        error: new Error('private database detail'),
      })
      .mockResolvedValueOnce({
        data: { status: 'ok', policies: [] },
        error: null,
      });
    const reader = createFormsSendingRulesReader(clientFor(rpc));
    await expect(reader.read('foreign')).resolves.toEqual({
      status: 'not_found',
    });
    await expect(reader.read('workspace-1')).resolves.toEqual({
      status: 'unavailable',
    });
    await expect(reader.read('workspace-1')).resolves.toEqual({
      status: 'unavailable',
    });
  });

  it('surfaces separate intake delivery, alert monitor telemetry, draft rules, and last run status', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        status: 'ok',
        policies: [],
        draftRules: [
          {
            formId: 'form-draft-1',
            draftRevision: 1,
            audienceKind: 'all_active_clients',
            specificClientIds: [],
            triggerKind: 'joining',
            timing: { client_deadline_days: 3 },
            stopConditions: { frozen: true, inactive: true },
            configuredAt: '2026-12-18T00:00:00Z',
            updatedAt: '2026-12-18T00:00:00Z',
          },
        ],
        deactivatedFormIds: ['form-deactivated-1'],
        approvedClients: [],
        schedulerActive: true,
        alertsSchedulerActive: false,
        lastDeliveryRunAt: '2026-12-18T10:00:00Z',
        lastDeliveryRunStatus: 'ok',
      },
      error: null,
    });
    const reader = createFormsSendingRulesReader(clientFor(rpc));
    await expect(reader.read('workspace-1')).resolves.toEqual({
      status: 'ok',
      rules: {
        policies: [],
        draftRules: [
          {
            formId: 'form-draft-1',
            draftRevision: 1,
            audienceKind: 'all_active_clients',
            specificClientIds: [],
            triggerKind: 'joining',
            timing: { client_deadline_days: 3 },
            stopConditions: { frozen: true, inactive: true },
            configuredAt: '2026-12-18T00:00:00Z',
            updatedAt: '2026-12-18T00:00:00Z',
          },
        ],
        deactivatedFormIds: ['form-deactivated-1'],
        approvedClients: [],
        schedulerActive: true,
        alertsSchedulerActive: false,
        lastDeliveryRunAt: '2026-12-18T10:00:00Z',
        lastDeliveryRunStatus: 'ok',
      },
    });
  });
});
