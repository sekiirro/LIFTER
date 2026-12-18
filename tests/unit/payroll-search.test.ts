import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  decodePayrollCursor,
  encodePayrollCursor,
  searchPayrollEmployees,
} from '../../lib/workforce/payroll-search';

const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  session: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({ getActor: mocks.actor }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.session,
}));

const userId = '00000000-0000-0000-0000-000000000001';

describe('payroll employee search', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.actor.mockResolvedValue({ role: 'platform_owner', deleted: false });
    mocks.session.mockResolvedValue({ rpc: mocks.rpc });
  });

  it('round trips a display-name and user keyset cursor', () => {
    const cursor = encodePayrollCursor('Coach A', userId);
    expect(decodePayrollCursor(cursor)).toEqual({ name: 'Coach A', userId });
    expect(decodePayrollCursor('invalid')).toBe('invalid');
  });

  it('requests one extra identity row to determine the next page', async () => {
    mocks.rpc.mockResolvedValue({
      data: Array.from({ length: 51 }, (_, index) => ({
        user_id: `00000000-0000-0000-0000-${String(index + 1).padStart(12, '0')}`,
        display_name: `Coach ${String(index).padStart(2, '0')}`,
        role: 'trainer',
      })),
      error: null,
    });

    const result = await searchPayrollEmployees({
      text: 'Coach',
      cursor: null,
    });
    expect(mocks.rpc).toHaveBeenCalledWith('po_search_payroll_employees', {
      p_text: 'Coach',
      p_after_name: null,
      p_after_user: null,
      p_limit: 51,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.items).toHaveLength(50);
      expect(result.items[49]).toEqual({
        userId: '00000000-0000-0000-0000-000000000050',
        displayName: 'Coach 49',
        role: 'trainer',
      });
      expect(result.next).toBe(
        encodePayrollCursor('Coach 49', result.items[49]!.userId),
      );
      expect(result.items[0]).not.toHaveProperty('salary');
    }
  });

  it('rejects invalid cursor and overlong search before querying', async () => {
    const invalidCursor = await searchPayrollEmployees({ cursor: 'invalid' });
    const longText = await searchPayrollEmployees({ text: 'x'.repeat(101) });
    expect(invalidCursor).toEqual({ ok: false, code: 'invalid_input' });
    expect(longText).toEqual({ ok: false, code: 'invalid_input' });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
