import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getActor: vi.fn(),
  authorize: vi.fn(),
  createSessionClient: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({ getActor: mocks.getActor }));
vi.mock('../../lib/auth/authorize', () => ({ authorize: mocks.authorize }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.createSessionClient,
}));

import { retireNutritionTemplate } from '../../app/(app)/food-library/actions';

const ws = '11111111-1111-4111-8111-111111111111';
const tpl = '22222222-2222-4222-8222-222222222222';
const key = '33333333-3333-4333-8333-333333333333';
const input = {
  workspaceId: ws,
  templateId: tpl,
  expectedVersion: 2,
  operationKey: key,
};

describe('retireNutritionTemplate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getActor.mockResolvedValue({ role: 'workspace_owner' });
    mocks.authorize.mockReturnValue(true);
    mocks.createSessionClient.mockResolvedValue({ rpc: mocks.rpc });
    mocks.rpc.mockResolvedValue({
      data: { template_id: tpl, status: 'retired', version: 2 },
      error: null,
    });
  });

  it('calls the existing RPC with the expected version and operation key', async () => {
    await expect(retireNutritionTemplate(input)).resolves.toEqual({
      status: 'ok',
    });
    expect(mocks.rpc).toHaveBeenCalledWith(
      'retire_nutrition_workspace_template',
      {
        p_workspace_id: ws,
        p_template_id: tpl,
        p_expected_version: 2,
        p_operation_key: key,
      },
    );
  });

  it('never reaches the RPC without coaching_work in that workspace', async () => {
    mocks.authorize.mockReturnValue(false);
    await expect(retireNutritionTemplate(input)).resolves.toEqual({
      status: 'not_permitted',
    });
    mocks.getActor.mockResolvedValue(null);
    await expect(retireNutritionTemplate(input)).resolves.toEqual({
      status: 'not_permitted',
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('rejects malformed ids, versions and keys before any write', async () => {
    for (const bad of [
      { ...input, templateId: 'nope' },
      { ...input, operationKey: 'nope' },
      { ...input, expectedVersion: 0 },
      { ...input, expectedVersion: 1.5 },
    ])
      await expect(retireNutritionTemplate(bad)).resolves.toEqual({
        status: 'invalid_input',
      });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('maps stale version, denial and failure without claiming success', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '40001' } });
    await expect(retireNutritionTemplate(input)).resolves.toEqual({
      status: 'stale_version',
    });
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '42501' } });
    await expect(retireNutritionTemplate(input)).resolves.toEqual({
      status: 'not_permitted',
    });
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: 'XX000' } });
    await expect(retireNutritionTemplate(input)).resolves.toEqual({
      status: 'unavailable',
    });
    mocks.rpc.mockResolvedValueOnce({ data: { status: 'ok' }, error: null });
    await expect(retireNutritionTemplate(input)).resolves.toEqual({
      status: 'unavailable',
    });
  });
});
