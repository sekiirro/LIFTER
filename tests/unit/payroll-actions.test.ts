import { beforeEach, describe, expect, it, vi } from 'vitest';
import { approveExternalPayroll } from '../../lib/workforce/payroll';

const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  client: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({ getActor: mocks.actor }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.client,
}));

describe('Payroll Service & RPC Action Handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.client.mockResolvedValue({
      rpc: mocks.rpc,
      from: mocks.from,
    });
  });

  it.each([['workspace_owner'], ['trainer'], ['sales'], [null]])(
    'refuses %s before anything is asked of the database',
    async (role) => {
      mocks.actor.mockResolvedValue(
        role ? { userId: 'user-1', role, activeWorkspaceIds: [] } : null,
      );
      expect(
        await approveExternalPayroll({
          employeeId: 'emp-1',
          effectiveMonth: '2026-11',
          snapshotId: 'snap-1',
          snapshotVersion: 1,
          amountMinor: '150000',
          currency: 'EGP',
        }),
      ).toEqual({ status: 'denied' });
      expect(mocks.rpc).not.toHaveBeenCalled();
    },
  );

  describe('approveExternalPayroll', () => {
    it('records external approval successfully', async () => {
      mocks.actor.mockResolvedValue({
        userId: 'po-1',
        role: 'platform_owner',
        activeWorkspaceIds: [],
      });
      mocks.rpc.mockResolvedValue({
        data: 'approval-1',
        error: null,
      });

      const result = await approveExternalPayroll({
        employeeId: 'emp-1',
        effectiveMonth: '2026-11',
        snapshotId: 'snap-1',
        snapshotVersion: 1,
        amountMinor: '525000',
        currency: 'EGP',
      });

      expect(mocks.rpc).toHaveBeenCalledWith(
        'p7_approve_external_payroll',
        expect.objectContaining({
          p_employee_id: 'emp-1',
          p_effective_month: '2026-11-01',
          p_snapshot_id: 'snap-1',
          p_snapshot_version: 1,
          p_amount_minor: '525000',
          p_currency: 'EGP',
        }),
      );
      expect(result).toEqual({ status: 'ok', id: 'approval-1' });
    });

    it('maps payroll_already_approved error', async () => {
      mocks.actor.mockResolvedValue({
        userId: 'po-1',
        role: 'platform_owner',
        activeWorkspaceIds: [],
      });
      mocks.rpc.mockResolvedValue({
        data: null,
        error: { message: 'payroll_already_approved' },
      });

      const result = await approveExternalPayroll({
        employeeId: 'emp-1',
        effectiveMonth: '2026-11',
        snapshotId: 'snap-1',
        snapshotVersion: 1,
        amountMinor: '525000',
        currency: 'EGP',
      });

      expect(result.status).toBe('already_approved');
    });

    it('maps stale_payroll_snapshot error', async () => {
      mocks.actor.mockResolvedValue({
        userId: 'po-1',
        role: 'platform_owner',
        activeWorkspaceIds: [],
      });
      mocks.rpc.mockResolvedValue({
        data: null,
        error: { message: 'stale_payroll_snapshot' },
      });

      const result = await approveExternalPayroll({
        employeeId: 'emp-1',
        effectiveMonth: '2026-11',
        snapshotId: 'snap-1',
        snapshotVersion: 1,
        amountMinor: '525000',
        currency: 'EGP',
      });

      expect(result.status).toBe('stale');
    });
  });
});
