import { describe, expect, it } from 'vitest';
import { evaluateRouteGate } from '../../lib/route-gate/rules';

const WS = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
const OTHER = '564fe80e-ebe1-41d6-a4b2-fefe5887b5f3';
const ID = '01e5aba6-c290-4258-a3cc-c91af0ef9667';
const wo = { role: 'workspace_owner' as const, activeWorkspaceIds: [WS] };
const po = { role: 'platform_owner' as const, activeWorkspaceIds: [] };
const trainer = { role: 'trainer' as const, activeWorkspaceIds: [WS] };
const sales = { role: 'sales' as const, activeWorkspaceIds: [WS] };
const client = { role: null, activeWorkspaceIds: [WS] };
const run = (
  who: typeof wo | typeof po | typeof trainer | typeof sales | typeof client,
  pathname: string,
  search = '',
) => evaluateRouteGate({ ...who, pathname, search });

describe('R-NOTFOUND-200 route gate (pure rules)', () => {
  it('denies registration approvals for staff before the route loading boundary streams', () => {
    expect(run(trainer, '/registration-approvals', `workspace=${WS}`)).toEqual({
      status: 'not_found',
      reason: 'approvals-role-denied',
    });
    expect(run(sales, '/registration-approvals', `workspace=${WS}`)).toEqual({
      status: 'not_found',
      reason: 'approvals-role-denied',
    });
    expect(run(wo, '/registration-approvals', `workspace=${WS}`).status).toBe(
      'ok',
    );
    expect(run(po, '/registration-approvals', `workspace=${WS}`).status).toBe(
      'ok',
    );
  });
  it('denies the standalone Payments route to Trainers and client actors', () => {
    expect(run(trainer, '/payments').status).toBe('not_found');
    expect(run(client, '/payments').status).toBe('not_found');
    expect(run(sales, '/payments').status).toBe('ok');
    expect(run(wo, '/payments').status).toBe('ok');
    expect(run(po, '/payments').status).toBe('ok');
  });
  it('limits the WO pricing portal to workspace owners and platform owners', () => {
    expect(run(wo, '/packages', `workspace=${WS}`).status).toBe('ok');
    expect(run(po, '/packages', `workspace=${WS}`).status).toBe('ok');
    expect(run(trainer, '/packages', `workspace=${WS}`)).toEqual({
      status: 'not_found',
      reason: 'packages-role-denied',
    });
    expect(run(sales, '/packages', `workspace=${WS}`).status).toBe('not_found');
    expect(run(client, '/packages', `workspace=${WS}`).status).toBe(
      'not_found',
    );
  });
  describe('pattern: malformed dynamic id', () => {
    it.each([
      '/clients/not-a-uuid',
      '/clients/xyz/progress',
      '/exercise-library/nope',
      '/exercise-library/nope/edit',
    ])('%s is not found for WO and PO', (path) => {
      expect(run(wo, path).status).toBe('not_found');
      expect(run(po, path).status).toBe('not_found');
    });
    it('payments detail and approval need a UUID', () => {
      expect(
        run(wo, '/payments/x', `workspace=${WS}&client=${ID}`).status,
      ).toBe('not_found');
      expect(
        run(wo, '/registration-approvals/x', `workspace=${WS}`).status,
      ).toBe('not_found');
    });
  });

  describe('pattern: required context query', () => {
    it('payment detail without workspace/client is not found', () => {
      expect(run(wo, `/payments/${ID}`).status).toBe('not_found');
      expect(run(wo, `/payments/${ID}`, `workspace=${WS}`).status).toBe(
        'not_found',
      );
      expect(
        run(wo, `/payments/${ID}`, `workspace=${WS}&client=${ID}`).status,
      ).toBe('ok');
    });
    it('F03-001: payment detail needs an existence check and rejects foreign workspaces', () => {
      const ok = run(wo, `/payments/${ID}`, `workspace=${WS}&client=${ID}`);
      expect(ok).toEqual({
        status: 'ok',
        needs: [
          {
            kind: 'payment',
            workspaceId: WS,
            clientId: ID,
            subscriptionId: ID,
          },
        ],
      });
      expect(
        run(wo, `/payments/${ID}`, `workspace=${OTHER}&client=${ID}`).status,
      ).toBe('not_found');
      expect(
        run(po, `/payments/${ID}`, `workspace=${OTHER}&client=${ID}`).status,
      ).toBe('ok');
      expect(
        run(wo, `/payments/${ID}`, `workspace=${WS}&client=nope`).status,
      ).toBe('not_found');
    });
    it('add client without workspace is not found', () => {
      expect(run(wo, '/clients/add').status).toBe('not_found');
      expect(run(wo, '/clients/add', `workspace=${WS}`).status).toBe('ok');
    });
  });

  describe('pattern: workspace query scope', () => {
    it('malformed workspace is not found on scoped routes', () => {
      for (const path of [
        '/clients',
        '/reports',
        '/payments',
        '/team',
        '/priority',
        '/settings',
      ])
        expect(run(wo, path, 'workspace=bad').status).toBe('not_found');
      expect(run(po, '/clients', 'workspace=bad').status).toBe('not_found');
    });
    it('WO foreign workspace is not found; own workspace passes', () => {
      expect(run(wo, '/clients', `workspace=${OTHER}`).status).toBe(
        'not_found',
      );
      expect(run(wo, '/clients', `workspace=${WS}`)).toEqual({
        status: 'ok',
        needs: [],
      });
    });
    it('PO valid workspace defers existence to an async need', () => {
      expect(run(po, '/clients', `workspace=${OTHER}`)).toEqual({
        status: 'ok',
        needs: [{ kind: 'po-workspace', workspaceId: OTHER }],
      });
    });
    it('PO is never 404 on routes whose page renders for PO (packages, forms)', () => {
      expect(run(po, '/packages', 'workspace=bad').status).toBe('ok');
      expect(run(po, '/forms', 'workspace=bad').status).toBe('ok');
      expect(run(wo, '/forms', 'workspace=bad').status).toBe('ok');
    });
    it('PO exercise-library: malformed is 404, unknown stays with the page', () => {
      expect(run(po, '/exercise-library', 'workspace=bad').status).toBe(
        'not_found',
      );
      expect(run(po, '/exercise-library', `workspace=${OTHER}`)).toEqual({
        status: 'ok',
        needs: [],
      });
    });
    it('the "all" sentinel on /reports is PO-only; empty and absent workspace stay with the page', () => {
      expect(run(po, '/reports', 'workspace=all')).toEqual({
        status: 'ok',
        needs: [],
      });
      expect(run(wo, '/reports', 'workspace=all').status).toBe('not_found');
      expect(run(wo, '/clients', 'workspace=all').status).toBe('not_found');
      expect(run(wo, '/payments', 'workspace=all').status).toBe('not_found');
      expect(run(po, '/clients', 'workspace=all').status).toBe('not_found');
      expect(run(wo, '/reports', `drilldown=${WS}`).status).toBe('not_found');
      expect(run(wo, '/reports', 'drilldown=').status).toBe('not_found');
      expect(run(po, '/reports', `workspace=all&drilldown=${WS}`).status).toBe(
        'ok',
      );
      expect(run(wo, '/clients', '')).toEqual({ status: 'ok', needs: [] });
      expect(run(wo, '/clients', 'workspace=')).toEqual({
        status: 'ok',
        needs: [],
      });
    });
    it('repeated workspace, client, scope or method params return 404 (CRIT-02/03)', () => {
      expect(run(wo, '/clients', 'workspace=bad&workspace=bad2').status).toBe(
        'not_found',
      );
      expect(run(po, '/clients', 'workspace=bad&workspace=bad2').status).toBe(
        'not_found',
      );
      expect(
        run(wo, '/reports', `workspace=${WS}&workspace=${WS}`).status,
      ).toBe('not_found');
      expect(
        run(
          po,
          `/registration-approvals/${ID}`,
          `workspace=${WS}&workspace=${OTHER}`,
        ).status,
      ).toBe('not_found');
      expect(
        run(
          wo,
          `/payments/${ID}`,
          `workspace=${WS}&workspace=${WS}&client=${ID}`,
        ).status,
      ).toBe('not_found');
      expect(
        run(wo, `/payments/${ID}`, `workspace=${WS}&client=${ID}&client=${ID}`)
          .status,
      ).toBe('not_found');
      expect(
        run(wo, `/exercise-library/${ID}`, `scope=global&scope=workspace`)
          .status,
      ).toBe('not_found');
      expect(
        run(wo, `/exercise-library/${ID}`, `workspace=${WS}&workspace=${WS}`)
          .status,
      ).toBe('not_found');
      expect(
        run(wo, '/clients/add', `workspace=${WS}&method=bogus`).status,
      ).toBe('not_found');
      expect(
        run(po, '/clients/add', `workspace=${WS}&method=bogus`).status,
      ).toBe('not_found');
      expect(
        run(wo, '/clients/add', `workspace=${WS}&method=manual&method=manual`)
          .status,
      ).toBe('not_found');
      expect(
        run(wo, '/clients/add', `workspace=${WS}&method=manual`).status,
      ).toBe('ok');
    });
  });

  describe('pattern: PO-only route', () => {
    it('WO is 404, PO is ok', () => {
      for (const path of [
        '/workspaces',
        '/workforce/quality',
        `/exercise-library/${ID}/edit`,
      ]) {
        expect(run(wo, path).status).toBe('not_found');
        expect(run(po, path).status).toBe('ok');
      }
    });
    it('routes that render an inline state for WO are not gated', () => {
      for (const path of [
        '/payroll',
        '/workforce/report',
        '/workforce/strikes',
        '/workforce/finalize',
      ])
        expect(run(wo, path).status).toBe('ok');
    });
  });

  describe('pattern: entity existence (async needs)', () => {
    it('both client detail and client progress require the client context (CRIT-03)', () => {
      expect(run(wo, `/clients/${ID}`)).toEqual({
        status: 'ok',
        needs: [{ kind: 'client', clientId: ID }],
      });
      expect(run(wo, `/clients/${ID}/progress`)).toEqual({
        status: 'ok',
        needs: [{ kind: 'client', clientId: ID }],
      });
    });
    it('registration approval detail requires approval existence (and po-workspace for PO only)', () => {
      expect(
        run(wo, `/registration-approvals/${ID}`, `workspace=${WS}`),
      ).toEqual({
        status: 'ok',
        needs: [{ kind: 'approval', workspaceId: WS, clientId: ID }],
      });
      expect(
        run(po, `/registration-approvals/${ID}`, `workspace=${WS}`),
      ).toEqual({
        status: 'ok',
        needs: [
          { kind: 'po-workspace', workspaceId: WS },
          { kind: 'approval', workspaceId: WS, clientId: ID },
        ],
      });
    });
    it('exercise detail enforces scope/workspace rules before the async read', () => {
      expect(run(wo, `/exercise-library/${ID}`, 'scope=bogus').status).toBe(
        'not_found',
      );
      expect(run(wo, `/exercise-library/${ID}`, `scope=workspace`).status).toBe(
        'not_found',
      );
      expect(
        run(wo, `/exercise-library/${ID}`, `workspace=${OTHER}`).status,
      ).toBe('not_found');
      expect(
        run(wo, `/exercise-library/${ID}`, `workspace=${WS}&scope=workspace`),
      ).toEqual({
        status: 'ok',
        needs: [
          {
            kind: 'exercise',
            exerciseId: ID,
            scope: 'workspace',
            workspaceId: WS,
            edit: false,
          },
        ],
      });
    });
  });

  it('static pages and unrelated paths are untouched', () => {
    expect(run(wo, '/').status).toBe('ok');
    expect(run(po, '/revenue').status).toBe('ok');
    expect(run(wo, '/clients/add/', `workspace=${WS}`).status).toBe('ok');
  });
});

import {
  flattenOwnerSidebarLinks,
  ownerSidebarGroups,
} from '../../components/shell/owner-navigation';

describe('P20W: the WO shell never links to PO-only routes', () => {
  it('has no /workspaces, /payroll or /workforce/(quality|report|strikes|finalize) href for a WO', () => {
    const links = flattenOwnerSidebarLinks(
      ownerSidebarGroups('workspace_owner').flatMap((g) => g.links),
    );
    expect(links.length).toBeGreaterThan(8);
    const hrefs = links.map((l) => l.href ?? '').join(' ');
    expect(hrefs).not.toMatch(
      /\/workspaces|\/payroll|\/workforce\/(quality|report|strikes|finalize)|\/edit/,
    );
  });
});
