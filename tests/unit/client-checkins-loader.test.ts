import { describe, expect, it, vi } from 'vitest';
import { loadClientCheckins } from '../../lib/client-record/load';

vi.mock('server-only', () => ({}));

describe('loadClientCheckins', () => {
  const client = 'a81f9ad5-c677-40e8-a415-08a2d67641e9';
  const workspace = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
  const row = (n: number) => ({
    client_id: client,
    assignment_id: `as-${n}`,
    scheduled_at: '2026-12-01T08:00:00Z',
    submitted_at: null,
    followup_due_at: null,
    followup_at: null,
    answer_history: [],
    form_status: 'Awaiting Client',
    followup_status: 'Pending',
  });

  it('asks the database for this client, never for the whole gym', async () => {
    const rpc = vi.fn(async () => ({ data: [row(1), row(2)], error: null }));
    const result = await loadClientCheckins(
      { rpc },
      { clientId: client, workspaceId: workspace },
      Date.parse('2026-12-06T12:00:00Z'),
    );
    expect(rpc.mock.calls).toEqual([
      [
        'get_staff_checkins',
        {
          p_workspace_id: workspace,
          p_from: '2026-09-08',
          p_to: '2026-12-06',
          p_limit: 100,
          p_offset: 0,
          p_client_id: client,
        },
      ],
    ]);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.capped).toBe(false);
    expect(result.rows.map((r) => r.assignmentId)).toEqual(['as-1', 'as-2']);
  });

  it('goes on to the next page, and says when it stopped before the end', async () => {
    const full = Array.from({ length: 100 }, (_, i) => row(i));
    const two = vi
      .fn()
      .mockResolvedValueOnce({ data: full, error: null })
      .mockResolvedValueOnce({ data: [row(200)], error: null });
    const target = { clientId: client, workspaceId: workspace };
    const read = await loadClientCheckins({ rpc: two }, target);
    expect(two).toHaveBeenNthCalledWith(
      2,
      'get_staff_checkins',
      expect.objectContaining({ p_offset: 100, p_client_id: client }),
    );
    expect(read).toMatchObject({ status: 'ok', capped: false });
    const never = vi.fn(async () => ({ data: full, error: null }));
    expect(await loadClientCheckins({ rpc: never }, target)).toMatchObject({
      capped: true,
    });
    expect(never).toHaveBeenCalledTimes(5);
  });

  it('reports denied when the trainer projection refuses', async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { code: '42501' } }));
    const result = await loadClientCheckins(
      { rpc },
      { clientId: 'c', workspaceId: 'w' },
      Date.now(),
    );
    expect(result).toEqual({ status: 'denied' });
  });
});
