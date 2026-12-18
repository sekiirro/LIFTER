import { describe, expect, it } from 'vitest';
import { evaluateRouteGate } from '../../lib/route-gate/rules';

const WORKSPACE = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';

describe('WO trainer check-ins route gate', () => {
  it('allows a workspace owner with an active workspace on /trainer-check-ins', () => {
    expect(
      evaluateRouteGate({
        pathname: '/trainer-check-ins',
        search: `workspace=${WORKSPACE}`,
        role: 'workspace_owner',
        activeWorkspaceIds: [WORKSPACE],
      }),
    ).toEqual({ status: 'ok', needs: [] });
  });
});
