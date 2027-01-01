import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { changeOwnPassword } from '../../../lib/auth/change-password';

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return data;
};
const good = {
  current: 'Old-pass1!',
  password: 'New-pass2!',
  confirm: 'New-pass2!',
};

function deps(over: Partial<Parameters<typeof changeOwnPassword>[0]> = {}) {
  return {
    currentEmail: vi.fn(async () => 'trainer@example.test'),
    verify: vi.fn(async () => 'ok' as const),
    update: vi.fn(async () => 'ok' as const),
    ...over,
  };
}

describe('changeOwnPassword (TP-PO-1 R6)', () => {
  it('verifies the current password before updating', async () => {
    const d = deps();
    expect(await changeOwnPassword(d, form(good))).toEqual({ status: 'ok' });
    expect(d.verify).toHaveBeenCalledWith('trainer@example.test', 'Old-pass1!');
    expect(d.update).toHaveBeenCalledWith('New-pass2!');
  });
  it('never updates when the current password is wrong', async () => {
    const d = deps({ verify: vi.fn(async () => 'invalid' as const) });
    expect(await changeOwnPassword(d, form(good))).toEqual({
      status: 'wrong_password',
    });
    expect(d.update).not.toHaveBeenCalled();
  });
  it('rejects mismatch, weak and unchanged passwords without calling auth', async () => {
    const d = deps();
    expect(
      await changeOwnPassword(d, form({ ...good, confirm: 'Other-pass3!' })),
    ).toEqual({ status: 'mismatch' });
    expect(
      await changeOwnPassword(
        d,
        form({ ...good, password: 'short', confirm: 'short' }),
      ),
    ).toEqual({ status: 'weak_password' });
    expect(
      await changeOwnPassword(
        d,
        form({
          current: 'Same-pass1!',
          password: 'Same-pass1!',
          confirm: 'Same-pass1!',
        }),
      ),
    ).toEqual({ status: 'same_password' });
    expect(d.verify).not.toHaveBeenCalled();
    expect(d.update).not.toHaveBeenCalled();
  });
  it('maps rate limits and missing sessions', async () => {
    expect(
      await changeOwnPassword(
        deps({ verify: vi.fn(async () => 'rate_limited' as const) }),
        form(good),
      ),
    ).toEqual({ status: 'rate_limited' });
    expect(
      await changeOwnPassword(
        deps({ currentEmail: vi.fn(async () => null) }),
        form(good),
      ),
    ).toEqual({ status: 'unavailable' });
    expect(
      await changeOwnPassword(
        deps({
          update: vi.fn(async () => {
            throw new Error('x');
          }),
        }),
        form(good),
      ),
    ).toEqual({ status: 'unavailable' });
  });
});
