import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { changeOwnPassword } from '../../../lib/auth/change-password';
import {
  GO_KEYS,
  isTypingTarget,
  shortcutGroups,
} from '../../../lib/trainer-portal/shortcuts';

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

describe('trainer shortcuts (prompt2 §33)', () => {
  it('has unique go-to letters that never include excluded destinations', () => {
    const keys = GO_KEYS.map((entry) => entry.key);
    expect(new Set(keys).size).toBe(keys.length);
    const targets = GO_KEYS.map((entry) => entry.to as string);
    for (const banned of [
      'payments',
      'registrationLinks',
      'approvals',
      'payroll',
    ])
      expect(targets).not.toContain(banned);
  });
  it('lists search, help and every go-to in both languages', () => {
    for (const locale of ['en', 'ar'] as const) {
      const groups = shortcutGroups(locale, (to) => `L:${to}`, true);
      expect(groups[0]!.rows[0]!.keys).toEqual(['⌘', 'K']);
      expect(groups[1]!.rows).toHaveLength(GO_KEYS.length);
      expect(groups[1]!.rows.every((row) => row.sequence)).toBe(true);
    }
    expect(shortcutGroups('en', String, false)[0]!.rows[0]!.keys[0]).toBe(
      'Ctrl',
    );
  });
  it('ignores letters typed into fields', () => {
    const input = { closest: () => ({}), isContentEditable: false };
    const body = { closest: () => null, isContentEditable: false };
    expect(isTypingTarget(input as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget(body as unknown as EventTarget)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
