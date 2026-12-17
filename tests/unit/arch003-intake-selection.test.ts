// ARCH-003 / W3 / F01-006 UI contract: intake selection states and F12 reason-code copy.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mapIntakeSelectionResult } from '../../lib/forms/intake-selection';
import {
  mapRegistrationApprovalError,
  registrationApprovalNoticeKey,
} from '../../lib/registration-approval/results';
import { getMessages } from '../../lib/i18n';

const ws = '00000000-0000-4000-8000-000000000001';
const client = '00000000-0000-4000-8000-000000000002';
const form = '00000000-0000-4000-8000-000000000003';

const mocks = vi.hoisted(() => ({
  getActor: vi.fn(),
  rpc: vi.fn(),
  revalidate: vi.fn(),
}));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }));
vi.mock('../../lib/auth/actor', () => ({ getActor: mocks.getActor }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: async () => ({ rpc: mocks.rpc }),
}));
import { selectIntakeFormAction } from '../../app/(app)/clients/[clientId]/intake-actions';

describe('select_intake_form result mapping', () => {
  it.each(['assigned', 'waiting_for_approval', 'conflict', 'not_found'])(
    'passes through %s',
    (status) => expect(mapIntakeSelectionResult({ status }, null)).toBe(status),
  );
  it('keeps unavailable generic and never trusts unknown statuses', () => {
    expect(mapIntakeSelectionResult({ status: 'unavailable' }, null)).toBe(
      'unavailable',
    );
    expect(mapIntakeSelectionResult({ status: 'weird' }, null)).toBe(
      'unavailable',
    );
    expect(mapIntakeSelectionResult(null, null)).toBe('unavailable');
    expect(
      mapIntakeSelectionResult({ status: 'assigned' }, { code: 'x' }),
    ).toBe('unavailable');
  });
});

describe('selectIntakeFormAction', () => {
  beforeEach(() => {
    mocks.getActor.mockReset();
    mocks.rpc.mockReset();
    mocks.revalidate.mockReset();
  });
  const owner = {
    userId: 'u',
    role: 'workspace_owner',
    activeWorkspaceIds: [ws],
  };
  it('calls the RPC with the staff-selected form and revalidates on success', async () => {
    mocks.getActor.mockResolvedValue(owner);
    mocks.rpc.mockResolvedValue({
      data: { status: 'waiting_for_approval' },
      error: null,
    });
    await expect(selectIntakeFormAction(ws, client, form, 2)).resolves.toBe(
      'waiting_for_approval',
    );
    expect(mocks.rpc).toHaveBeenCalledWith('select_intake_form', {
      p_workspace_id: ws,
      p_client_id: client,
      p_form_id: form,
      p_version_number: 2,
    });
    expect(mocks.revalidate).toHaveBeenCalled();
  });
  it('maps conflict and does not revalidate', async () => {
    mocks.getActor.mockResolvedValue(owner);
    mocks.rpc.mockResolvedValue({ data: { status: 'conflict' }, error: null });
    await expect(selectIntakeFormAction(ws, client, form, 1)).resolves.toBe(
      'conflict',
    );
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });
  it('rejects bad input and other workspaces without calling the RPC', async () => {
    mocks.getActor.mockResolvedValue({ ...owner, activeWorkspaceIds: [] });
    await expect(selectIntakeFormAction(ws, client, form, 1)).resolves.toBe(
      'not_found',
    );
    await expect(selectIntakeFormAction('x', client, form, 1)).resolves.toBe(
      'not_found',
    );
    await expect(selectIntakeFormAction(ws, client, form, 0)).resolves.toBe(
      'not_found',
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('returns unavailable when the RPC errors', async () => {
    mocks.getActor.mockResolvedValue(owner);
    mocks.rpc.mockResolvedValue({ data: null, error: { code: '500' } });
    await expect(selectIntakeFormAction(ws, client, form, 1)).resolves.toBe(
      'unavailable',
    );
  });
});

describe('registration approval reason codes', () => {
  it('maps the new errors and keeps the rest', () => {
    expect(
      mapRegistrationApprovalError({
        code: 'P0001',
        message: 'missing_intake',
      }),
    ).toEqual({ status: 'missing_intake' });
    expect(
      mapRegistrationApprovalError({
        code: 'P0001',
        message: 'invalid_translation',
      }),
    ).toEqual({ status: 'invalid_translation' });
    expect(mapRegistrationApprovalError({ code: '42501' })).toEqual({
      status: 'not_permitted',
    });
    expect(mapRegistrationApprovalError({ code: '?' })).toEqual({
      status: 'unavailable',
    });
  });
  it.each(['en', 'ar'] as const)(
    'has distinct %s notice copy per code',
    (l) => {
      const m = getMessages(l);
      const texts = [
        'missing_intake',
        'invalid_translation',
        'not_permitted',
        'unavailable',
        'whatever',
      ].map((s) => m[registrationApprovalNoticeKey(s)]);
      expect(texts.every((t) => typeof t === 'string' && t.length > 0)).toBe(
        true,
      );
      expect(new Set(texts.slice(0, 4)).size).toBe(4);
      expect(registrationApprovalNoticeKey('whatever')).toBe(
        'registrationApproval.unavailable',
      );
    },
  );
  it('uses Egyptian Arabic without Eastern digits for intake states', () => {
    const ar = getMessages('ar');
    for (const key of Object.keys(ar).filter((k) =>
      k.startsWith('intake.sel.'),
    ))
      expect(/[٠-٩]/.test(ar[key as keyof typeof ar] as string)).toBe(false);
  });
});

describe('intake selection copy', () => {
  it.each(['en', 'ar'] as const)('covers every state in %s', (l) => {
    const m = getMessages(l) as Record<string, string>;
    for (const s of [
      'none',
      'assigned',
      'waiting_for_approval',
      'conflict',
      'not_found',
      'unavailable',
    ])
      expect(m[`intake.sel.state.${s}`]?.length).toBeGreaterThan(0);
  });
});
