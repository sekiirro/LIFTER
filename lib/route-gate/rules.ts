// R-NOTFOUND-200 (P20W): pre-Suspense not-found decisions for the app/(app) route family.
//
// `notFound()` thrown inside a segment wrapped by `loading.tsx` is emitted after the HTTP head
// has streamed (status 200). Only work done in `app/(app)/layout.tsx` (outside that Suspense)
// can still change the status. This module holds the PURE rules (no I/O) that mirror the
// notFound() conditions the pages themselves apply, so valid requests keep the persisted shell
// + skeleton UX and invalid ones answer 404. Async checks are returned as `needs` and resolved
// by `index.ts`. Rules never produce a 404 for a Platform Owner that the page would not.

export type GateRole =
  'workspace_owner' | 'platform_owner' | 'trainer' | 'sales' | null;

export type GateInput = {
  pathname: string;
  search: string;
  role: GateRole;
  activeWorkspaceIds: readonly string[];
};

export type GateNeed =
  | { kind: 'po-workspace'; workspaceId: string }
  | { kind: 'client'; clientId: string }
  | {
      kind: 'payment';
      workspaceId: string;
      clientId: string;
      subscriptionId: string;
    }
  | { kind: 'approval'; workspaceId: string; clientId: string }
  | {
      kind: 'exercise';
      exerciseId: string;
      scope: 'global' | 'workspace';
      workspaceId: string | null;
      edit: boolean;
    };

export type GateDecision =
  { status: 'ok'; needs: GateNeed[] } | { status: 'not_found'; reason: string };

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isGateUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

/** Routes whose page calls notFound() for a bad `?workspace=` value, per role (measured on Stack C). */
const WORKSPACE_PARAM_ROUTES: Record<
  string,
  { wo: boolean; po: boolean | 'shape' }
> = {
  '/clients': { wo: true, po: true },
  '/clients/add': { wo: true, po: true },
  '/reports': { wo: true, po: true },
  '/packages': { wo: true, po: false },
  '/payments': { wo: true, po: true },
  '/revenue': { wo: true, po: true },
  '/settings': { wo: true, po: true },
  '/branding': { wo: true, po: true },
  '/team': { wo: true, po: true },
  '/priority': { wo: true, po: true },
  '/registration-links': { wo: true, po: true },
  '/registration-approvals': { wo: true, po: true },
  '/food-library': { wo: true, po: true },
  '/nutrition-templates': { wo: true, po: true },
  '/exercise-library': { wo: true, po: 'shape' },
  '/exercise-library/new': { wo: true, po: false },
  '/workout-templates': { wo: true, po: 'shape' },
  '/workforce/check-ins': { wo: true, po: true },
  '/workspace-leaderboard': { wo: true, po: true },
  '/workspace-leaderboard/review': { wo: false, po: true },
  '/trainer-check-ins': { wo: true, po: true },
  '/catalog-variations': { wo: true, po: true },
};

/** Routes that are Platform-Owner-only: the page answers notFound() for a Workspace Owner. */
const PO_ONLY_ROUTES = new Set([
  '/workspaces',
  // Before Performance in Team; they lead there now.
  '/workforce/quality',
  '/workforce/report',
  '/workforce/strikes',
  '/workforce/finalize',
]);

function normalize(pathname: string): string {
  const trimmed = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return trimmed || '/';
}

function first(params: URLSearchParams, name: string): string | null {
  const all = params.getAll(name);
  return all.length === 1 ? all[0]! : null;
}

export function evaluateRouteGate(input: GateInput): GateDecision {
  const path = normalize(input.pathname);
  const params = new URLSearchParams(input.search);
  const needs: GateNeed[] = [];
  const isPo = input.role === 'platform_owner';

  // The approvals page only serves PO/WO actors. Decide before its segment
  // loading boundary streams a 200 shell for a page that will call notFound().
  if (
    path === '/registration-approvals' &&
    input.role !== 'platform_owner' &&
    input.role !== 'workspace_owner'
  )
    return { status: 'not_found', reason: 'approvals-role-denied' };
  // S91-PO-5 P12 makes packages a WO-facing read-only pricing portal.
  if (
    path === '/packages' &&
    input.role !== 'platform_owner' &&
    input.role !== 'workspace_owner'
  )
    return { status: 'not_found', reason: 'packages-role-denied' };
  if (path === '/payments' && (input.role === 'trainer' || input.role === null))
    return { status: 'not_found', reason: 'payments-role-denied' };

  if (PO_ONLY_ROUTES.has(path) && !isPo)
    return { status: 'not_found', reason: 'po-only-route' };

  // Dynamic segments -----------------------------------------------------------------
  const client = /^\/clients\/([^/]+)(?:\/progress)?$/.exec(path);
  if (client && client[1] !== 'add') {
    if (!isGateUuid(client[1]))
      return { status: 'not_found', reason: 'malformed-client-id' };
    needs.push({ kind: 'client', clientId: client[1].toLowerCase() });
    return { status: 'ok', needs };
  }

  const payment = /^\/payments\/([^/]+)$/.exec(path);
  if (payment) {
    if (!isGateUuid(payment[1]))
      return { status: 'not_found', reason: 'malformed-subscription-id' };
    if (params.getAll('workspace').length > 1)
      return { status: 'not_found', reason: 'repeated-workspace' };
    if (params.getAll('client').length > 1)
      return { status: 'not_found', reason: 'repeated-client' };
    const workspace = first(params, 'workspace');
    const paymentClient = first(params, 'client');
    if (!workspace || !paymentClient)
      return { status: 'not_found', reason: 'missing-payment-context' };
    if (!isGateUuid(workspace) || !isGateUuid(paymentClient))
      return { status: 'not_found', reason: 'malformed-payment-context' };
    if (!isPo && !input.activeWorkspaceIds.includes(workspace))
      return { status: 'not_found', reason: 'foreign-workspace' };
    needs.push({
      kind: 'payment',
      workspaceId: workspace,
      clientId: paymentClient.toLowerCase(),
      subscriptionId: payment[1].toLowerCase(),
    });
    return { status: 'ok', needs };
  }

  const approval = /^\/registration-approvals\/([^/]+)$/.exec(path);
  if (approval) {
    if (!isGateUuid(approval[1]))
      return { status: 'not_found', reason: 'malformed-approval-id' };
    if (params.getAll('workspace').length > 1)
      return { status: 'not_found', reason: 'repeated-workspace' };
    const workspace = first(params, 'workspace');
    if (!workspace) return { status: 'not_found', reason: 'missing-workspace' };
    if (!isGateUuid(workspace))
      return { status: 'not_found', reason: 'malformed-workspace' };
    if (!isPo && !input.activeWorkspaceIds.includes(workspace))
      return { status: 'not_found', reason: 'foreign-workspace' };
    if (isPo) needs.push({ kind: 'po-workspace', workspaceId: workspace });
    needs.push({
      kind: 'approval',
      workspaceId: workspace,
      clientId: approval[1].toLowerCase(),
    });
    return { status: 'ok', needs };
  }

  const exercise = /^\/exercise-library\/([^/]+)(\/edit)?$/.exec(path);
  if (exercise && exercise[1] !== 'new') {
    const edit = exercise[2] === '/edit';
    if (!isGateUuid(exercise[1]))
      return { status: 'not_found', reason: 'malformed-exercise-id' };
    if (edit) {
      if (!isPo) return { status: 'not_found', reason: 'po-only-route' };
      needs.push({
        kind: 'exercise',
        exerciseId: exercise[1],
        scope: 'global',
        workspaceId: null,
        edit: true,
      });
      return { status: 'ok', needs };
    }
    if (params.getAll('scope').length > 1)
      return { status: 'not_found', reason: 'repeated-scope' };
    if (params.getAll('workspace').length > 1)
      return { status: 'not_found', reason: 'repeated-workspace' };
    const scopeValue = params.get('scope');
    if (
      scopeValue !== null &&
      scopeValue !== 'workspace' &&
      scopeValue !== 'global'
    )
      return { status: 'not_found', reason: 'invalid-scope' };
    const scope = scopeValue === 'workspace' ? 'workspace' : 'global';
    const raw = params.get('workspace');
    if (raw !== null && raw !== '' && !isGateUuid(raw))
      return { status: 'not_found', reason: 'malformed-workspace' };
    const requested = raw ?? '';
    if (requested && !isPo && !input.activeWorkspaceIds.includes(requested))
      return { status: 'not_found', reason: 'foreign-workspace' };
    const workspaceId =
      requested || (isPo ? null : (input.activeWorkspaceIds[0] ?? null));
    if (!isPo && !workspaceId)
      return { status: 'not_found', reason: 'no-workspace' };
    if (scope === 'workspace' && !requested)
      return { status: 'not_found', reason: 'missing-workspace' };
    needs.push({
      kind: 'exercise',
      exerciseId: exercise[1],
      scope,
      workspaceId,
      edit: false,
    });
    return { status: 'ok', needs };
  }

  // Static routes with a workspace scope ---------------------------------------------
  const rule = WORKSPACE_PARAM_ROUTES[path];
  if (rule) {
    if ((isPo ? rule.po : rule.wo) && params.getAll('workspace').length > 1)
      return { status: 'not_found', reason: 'repeated-workspace' };
    if (path === '/reports' && !isPo && params.has('drilldown'))
      return { status: 'not_found', reason: 'wo-drilldown' };
    const workspace = first(params, 'workspace');
    if (path === '/clients/add') {
      if (!workspace)
        return { status: 'not_found', reason: 'missing-workspace' };
      const methods = params.getAll('method');
      if (
        methods.length > 1 ||
        (methods.length === 1 && methods[0] !== 'manual')
      )
        return { status: 'not_found', reason: 'invalid-method' };
    }
    if (workspace) {
      if (workspace === 'all' && isPo && path === '/reports') {
        // The PO "all" sentinel on /reports stays with the page.
      } else if (isPo ? rule.po : rule.wo) {
        if (!isGateUuid(workspace))
          return { status: 'not_found', reason: 'malformed-workspace' };
        if (!isPo && !input.activeWorkspaceIds.includes(workspace))
          return { status: 'not_found', reason: 'foreign-workspace' };
        if (isPo && rule.po === true)
          needs.push({ kind: 'po-workspace', workspaceId: workspace });
      }
    }
  }
  return { status: 'ok', needs };
}
