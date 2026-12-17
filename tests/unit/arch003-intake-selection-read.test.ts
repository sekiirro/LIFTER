import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readIntakeSelection } from '../../lib/forms/intake-selection';

const rpc = vi.fn();
const session = { rpc } as unknown as SupabaseClient;

describe('readIntakeSelection', () => {
  beforeEach(() => rpc.mockReset());

  it('calls the read RPC and validates a full selection projection', async () => {
    rpc.mockResolvedValue({
      data: {
        status: 'ok',
        selection: {
          formId: 'form-1',
          versionNumber: 3,
          state: 'assigned',
        },
        assignable: [{ formId: 'form-1', versionNumber: 3 }],
      },
      error: null,
    });
    await expect(
      readIntakeSelection(session, 'workspace-1', 'client-1'),
    ).resolves.toEqual({
      status: 'ok',
      selection: {
        formId: 'form-1',
        versionNumber: 3,
        state: 'assigned',
      },
      assignable: [{ formId: 'form-1', versionNumber: 3 }],
    });
    expect(rpc).toHaveBeenCalledWith('read_intake_selection', {
      p_workspace_id: 'workspace-1',
      p_client_id: 'client-1',
    });
  });

  it('preserves a generic denied result and accepts an empty selection', async () => {
    rpc.mockResolvedValueOnce({ data: { status: 'not_found' }, error: null });
    await expect(readIntakeSelection(session, 'w', 'c')).resolves.toEqual({
      status: 'not_found',
    });
    rpc.mockResolvedValueOnce({
      data: { status: 'ok', selection: null, assignable: [] },
      error: null,
    });
    await expect(readIntakeSelection(session, 'w', 'c')).resolves.toEqual({
      status: 'ok',
      selection: null,
      assignable: [],
    });
  });

  it.each([
    null,
    { status: 'ok', selection: null },
    {
      status: 'ok',
      selection: { formId: 'x', versionNumber: 0, state: 'assigned' },
      assignable: [],
    },
    {
      status: 'ok',
      selection: null,
      assignable: [{ formId: 'x', versionNumber: 1.5 }],
    },
    {
      status: 'ok',
      selection: { formId: 'x', versionNumber: 1, state: 'mystery' },
      assignable: [],
    },
    { status: 'ok', selection: null, assignable: [], extra: true },
    { status: 'not_found', selection: null },
  ])('fails closed on invalid response %j', async (data) => {
    rpc.mockResolvedValue({ data, error: null });
    await expect(readIntakeSelection(session, 'w', 'c')).resolves.toEqual({
      status: 'unavailable',
    });
  });

  it('returns unavailable for RPC errors and thrown failures', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: '500' } });
    await expect(readIntakeSelection(session, 'w', 'c')).resolves.toEqual({
      status: 'unavailable',
    });
    rpc.mockRejectedValueOnce(new Error('offline'));
    await expect(readIntakeSelection(session, 'w', 'c')).resolves.toEqual({
      status: 'unavailable',
    });
  });
});
