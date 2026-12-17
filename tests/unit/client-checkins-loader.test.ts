import { describe, expect, it, vi } from 'vitest';
import { loadClientCheckins } from '../../lib/client-record/load';

vi.mock('server-only', () => ({}));

describe('loadClientCheckins', () => {
  it('requests only the open client in its workspace for the Cairo record window', async () => {
    const rpc = vi.fn(async () => ({ data: [], error: null }));
    const result = await loadClientCheckins(
      { rpc },
      {
        clientId: 'a81f9ad5-c677-40e8-a415-08a2d67641e9',
        workspaceId: '8c7b63e6-5cba-4948-b55e-cb76174b2f27',
      },
      Date.parse('2026-12-06T12:00:00Z'),
    );
    expect(rpc).toHaveBeenCalledWith('get_client_checkins', {
      p_workspace_id: '8c7b63e6-5cba-4948-b55e-cb76174b2f27',
      p_client_id: 'a81f9ad5-c677-40e8-a415-08a2d67641e9',
      p_from: '2026-09-08',
      p_to: '2026-12-06',
    });
    expect(result).toMatchObject({ status: 'ok', rows: [] });
  });

  it('reads trainers through get_trainer_checkins, paging and keeping only this client', async () => {
    const client = 'a81f9ad5-c677-40e8-a415-08a2d67641e9';
    const other = 'b0000000-0000-4000-8000-000000000000';
    const row = (id: string, n: number) => ({
      client_id: id,
      assignment_id: `as-${id}-${n}`,
      scheduled_at: '2026-12-01T08:00:00Z',
      submitted_at: null,
      followup_due_at: null,
      followup_at: null,
      answer_history: [],
      form_status: 'Awaiting Client',
      followup_status: 'Pending',
    });
    const first = Array.from({ length: 100 }, (_, i) =>
      row(i === 7 ? client : other, i),
    );
    const second = [row(client, 200), row(other, 201)];
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: first, error: null })
      .mockResolvedValueOnce({ data: second, error: null });
    const result = await loadClientCheckins(
      { rpc },
      { clientId: client, workspaceId: '8c7b63e6-5cba-4948-b55e-cb76174b2f27' },
      Date.parse('2026-12-06T12:00:00Z'),
      'trainer',
    );
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenNthCalledWith(1, 'get_trainer_checkins', {
      p_workspace_id: '8c7b63e6-5cba-4948-b55e-cb76174b2f27',
      p_from: '2026-09-08',
      p_to: '2026-12-06',
      p_limit: 100,
      p_offset: 0,
    });
    expect(rpc).toHaveBeenNthCalledWith(
      2,
      'get_trainer_checkins',
      expect.objectContaining({ p_offset: 100 }),
    );
    expect(rpc).not.toHaveBeenCalledWith(
      'get_client_checkins',
      expect.anything(),
    );
    expect(result).toMatchObject({ status: 'ok', capped: false });
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.rows.map((r) => r.assignmentId)).toEqual([
      `as-${client}-7`,
      `as-${client}-200`,
    ]);
  });

  it('reports denied when the trainer projection refuses', async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { code: '42501' } }));
    const result = await loadClientCheckins(
      { rpc },
      { clientId: 'c', workspaceId: 'w' },
      Date.now(),
      'trainer',
    );
    expect(result).toEqual({ status: 'denied' });
  });
});
