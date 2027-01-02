// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { KeptKeys } from '../../../components/po/approval-detail/keys';
import {
  decider,
  WAYS,
} from '../../../lib/platform-owner/registration-approvals';

const A = '10000000-0000-4000-8000-00000000000a';
const B = '10000000-0000-4000-8000-00000000000b';
const actor = (role: string | null, ...activeWorkspaceIds: string[]) => ({
  role,
  activeWorkspaceIds,
});

describe('who decides about a registration', () => {
  it('the Platform Owner everywhere, a gym owner in their own gyms, nobody else', () => {
    expect(decider(actor('platform_owner'), A)).toBe('platform_owner');
    expect(decider(actor('workspace_owner', A), A)).toBe('workspace_owner');
    expect(decider(actor('workspace_owner', A), B)).toBeNull();
    for (const role of ['trainer', 'sales', null])
      expect(decider(actor(role, A), A)).toBeNull();
    expect(decider({ ...actor('platform_owner'), deleted: true }, A)).toBe(
      null,
    );
    expect(decider(null, A)).toBeNull();
  });
  it('a gym owner never gets a way to correct a payment, to make room or to start the gym again', () => {
    expect(Object.values(WAYS.workspace_owner)).toEqual([false, false, false]);
  });
});

describe('the key of a request', () => {
  beforeEach(() => sessionStorage.clear());
  it('is still there after a reload, for the same person in the same gym only', () => {
    new KeptKeys('me', A).set('p1:pending:2026-12-28:1500', 'k1');
    expect(new KeptKeys('me', A).get('p1:pending:2026-12-28:1500')).toBe('k1');
    expect(new KeptKeys('me', B).size).toBe(0);
    expect(new KeptKeys('other', A).size).toBe(0);
  });
  it('is gone for good after a definite refusal', () => {
    const keys = new KeptKeys('me', A);
    keys.set('p1', 'k1');
    keys.delete('p1');
    expect(new KeptKeys('me', A).size).toBe(0);
  });
  it('survives storage that holds nonsense', () => {
    sessionStorage.setItem(`approvals:me:${A}`, '[1,');
    expect(new KeptKeys('me', A).size).toBe(0);
    sessionStorage.setItem(`approvals:me:${A}`, '{"a":3,"b":"k"}');
    expect([...new KeptKeys('me', A)]).toEqual([['b', 'k']]);
  });
});
